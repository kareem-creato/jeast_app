#!/usr/bin/env node
'use strict';

// F-12 AUDIT-01 remediation support.
//
// Node-built-in-only helpers for:
//   - fail-closed local Docker binary/context/endpoint validation;
//   - tri-state Docker resource inspection and ownership proof;
//   - short-lived credential files that never place passwords in argv.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ENV_ALLOWLIST = [
  'PATH',
  'SystemRoot',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERNAME',
  'USERDOMAIN',
  'HOME',
];

const DOCKER_OVERRIDE_KEYS = [
  'DOCKER_HOST',
  'DOCKER_CONTEXT',
  'DOCKER_API_VERSION',
  'DOCKER_TLS_VERIFY',
  'DOCKER_CERT_PATH',
  'DOCKER_CERT_PATH_MAC',
];

class DockerTrustError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DockerTrustError';
  }
}

function baseEnv(env = process.env, extra = {}) {
  const out = {};
  for (const key of ENV_ALLOWLIST) {
    if (env && env[key] !== undefined) out[key] = env[key];
  }
  for (const [key, value] of Object.entries(extra || {})) {
    if (DOCKER_OVERRIDE_KEYS.includes(key)) continue;
    out[key] = value;
  }
  for (const key of DOCKER_OVERRIDE_KEYS) delete out[key];
  return out;
}

function normalizeSpawnResult(result) {
  return {
    status: result && result.status !== undefined ? result.status : null,
    signal: result && result.signal !== undefined ? result.signal : null,
    stdout: result && result.stdout ? String(result.stdout) : '',
    stderr: result && result.stderr ? String(result.stderr) : '',
    error: result && result.error ? result.error : null,
  };
}

function looksAbsolute(candidate) {
  return (
    typeof candidate === 'string' &&
    (path.isAbsolute(candidate) ||
      /^[A-Za-z]:[\\/]/.test(candidate) ||
      candidate.startsWith('/'))
  );
}

function resolveDockerExecutable(options = {}) {
  const runner = options.runner || spawnSync;
  const env = options.env || process.env;
  const platform = options.platform || process.platform;
  const fsModule = options.fsModule || fs;
  const explicit = options.dockerPath;

  if (explicit !== undefined && explicit !== null && explicit !== '') {
    if (typeof explicit !== 'string' || !looksAbsolute(explicit)) {
      throw new DockerTrustError('Docker executable override must be an absolute path');
    }
    if (!fsModule.existsSync(explicit)) {
      throw new DockerTrustError('configured Docker executable does not exist');
    }
    if (platform !== 'win32') {
      try {
        fsModule.accessSync(explicit, fs.constants.X_OK);
      } catch {
        throw new DockerTrustError('configured Docker executable is not executable');
      }
    }
    return explicit;
  }

  const command = platform === 'win32' ? 'where' : 'which';
  const args = platform === 'win32' ? ['docker'] : ['-a', 'docker'];
  const result = normalizeSpawnResult(
    runner(command, args, {
      cwd: options.cwd,
      env: baseEnv(env),
      encoding: 'utf8',
      shell: false,
    }),
  );
  if (result.error || result.status !== 0) {
    throw new DockerTrustError(
      `could not resolve a unique Docker executable: ${result.stderr || result.error?.message || result.status}`,
    );
  }
  const candidates = [
    ...new Set(
      result.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .filter(looksAbsolute),
    ),
  ];
  if (candidates.length !== 1) {
    throw new DockerTrustError(
      `ambiguous Docker executable resolution: ${candidates.length} candidates`,
    );
  }
  const executable = candidates[0];
  if (platform !== 'win32') {
    try {
      fsModule.accessSync(executable, fs.constants.X_OK);
    } catch {
      throw new DockerTrustError('resolved Docker executable is not executable');
    }
  }
  return executable;
}

function classifyLocalEndpoint(endpoint, options = {}) {
  const fsModule = options.fsModule || fs;
  if (typeof endpoint !== 'string' || endpoint.trim() === '') {
    throw new DockerTrustError('Docker context endpoint is empty');
  }
  const value = endpoint.trim().replace(/\/+$/, '');
  const npipe = /^npipe:\/\/\/+\.?\/pipe\/[A-Za-z0-9._-]+$/i.exec(value);
  if (npipe) return { scheme: 'npipe', endpoint: value };

  const unix = /^unix:\/\/(\/[A-Za-z0-9._/-]+)$/i.exec(value);
  if (unix) {
    const socketPath = unix[1];
    if (!fsModule.existsSync(socketPath)) {
      throw new DockerTrustError(`Docker unix socket does not exist: ${socketPath}`);
    }
    return { scheme: 'unix', endpoint: value, socketPath };
  }

  throw new DockerTrustError(`refusing unverifiable/non-local Docker endpoint: ${value}`);
}

function runRaw(runner, executable, args, options = {}) {
  return normalizeSpawnResult(
    runner(executable, args, {
      cwd: options.cwd,
      env: baseEnv(options.env || process.env, options.envExtra),
      encoding: 'utf8',
      shell: false,
      timeout: options.timeoutMs,
      input: options.input,
    }),
  );
}

function parseJsonOrText(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value.replace(/^"|"$/g, '');
  }
}

function validateDockerTrust(options = {}) {
  const runner = options.runner || spawnSync;
  const env = options.env || process.env;
  const fsModule = options.fsModule || fs;
  const executable = resolveDockerExecutable({ ...options, runner, env, fsModule });

  let contextName = options.contextName;
  if (contextName !== undefined && contextName !== null && contextName !== '') {
    if (!/^[A-Za-z0-9._-]+$/.test(contextName)) {
      throw new DockerTrustError('invalid Docker context name');
    }
  } else {
    const shown = runRaw(runner, executable, ['context', 'show'], {
      env,
      cwd: options.cwd,
      timeoutMs: options.timeoutMs,
    });
    if (shown.error || shown.status !== 0) {
      throw new DockerTrustError(
        `could not determine current Docker context: ${shown.stderr || shown.error?.message || shown.status}`,
      );
    }
    contextName = shown.stdout.trim();
    if (!/^[A-Za-z0-9._-]+$/.test(contextName)) {
      throw new DockerTrustError(`unexpected Docker context name: ${contextName}`);
    }
  }

  const inspected = runRaw(
    runner,
    executable,
    ['context', 'inspect', contextName, '--format', '{{json .Endpoints.docker.Host}}'],
    { env, cwd: options.cwd, timeoutMs: options.timeoutMs },
  );
  if (inspected.error || inspected.status !== 0) {
    throw new DockerTrustError(
      `could not inspect Docker context endpoint: ${inspected.stderr || inspected.error?.message || inspected.status}`,
    );
  }
  const endpoint = parseJsonOrText(inspected.stdout);
  const localEndpoint = classifyLocalEndpoint(endpoint, { fsModule });

  const info = runRaw(
    runner,
    executable,
    ['--context', contextName, 'info', '--format', '{{json .}}'],
    { env, cwd: options.cwd, timeoutMs: options.timeoutMs },
  );
  if (info.error || info.status !== 0) {
    throw new DockerTrustError(
      `Docker daemon verification failed: ${info.stderr || info.error?.message || info.status}`,
    );
  }
  let daemon;
  try {
    daemon = JSON.parse(info.stdout);
  } catch {
    throw new DockerTrustError('Docker daemon info was not valid JSON');
  }
  if (!daemon || typeof daemon.ServerVersion !== 'string' || daemon.ServerVersion === '') {
    throw new DockerTrustError('Docker daemon server version could not be proven');
  }
  if (daemon.OSType !== 'linux') {
    throw new DockerTrustError(`Docker daemon must be Linux; observed ${daemon.OSType || 'unknown'}`);
  }

  return {
    executable,
    contextName,
    endpoint: localEndpoint.endpoint,
    endpointScheme: localEndpoint.scheme,
    daemon: {
      name: daemon.Name || null,
      serverVersion: daemon.ServerVersion,
      osType: daemon.OSType,
    },
  };
}

function dockerPrefix(trust) {
  if (!trust || typeof trust.executable !== 'string' || typeof trust.contextName !== 'string') {
    throw new DockerTrustError('validated Docker trust context is required');
  }
  return [trust.executable, '--context', trust.contextName];
}

function runDocker(trust, args, options = {}) {
  const prefix = dockerPrefix(trust);
  const executable = prefix[0];
  const dockerArgs = [...prefix.slice(1), ...args];
  return runRaw(options.runner || spawnSync, executable, dockerArgs, options);
}

function assertSqlIdentifier(value, label = 'SQL identifier') {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new DockerTrustError(`${label} is not a safe SQL identifier`);
  }
  return value;
}

function createRunOwnership(runId, containerName, volumeName, options = {}) {
  const cryptoModule = options.crypto || crypto;
  const token = cryptoModule.randomBytes(32).toString('hex');
  const tokenSha256 = cryptoModule.createHash('sha256').update(token).digest('hex');
  const receipt = {
    schemaVersion: 1,
    kind: 'jeasr-f12-disposable-ownership',
    runId,
    containerName,
    containerId: null,
    volumeName,
    ownershipToken: token,
    ownershipTokenSha256: tokenSha256,
    createdAt: new Date().toISOString(),
  };
  return { token, tokenSha256, receipt };
}

function validateOwnershipReceipt(receipt, expectedRunId) {
  const failures = [];
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    return { ok: false, failures: ['ownership receipt is not an object'] };
  }
  if (receipt.schemaVersion !== 1) failures.push('ownership receipt schemaVersion must be 1');
  if (receipt.kind !== 'jeasr-f12-disposable-ownership') {
    failures.push('ownership receipt kind is invalid');
  }
  if (typeof expectedRunId !== 'string' || expectedRunId === '') {
    failures.push('explicit run ID is required');
  } else {
    if (typeof receipt.runId !== 'string' || receipt.runId !== expectedRunId) {
      failures.push('ownership receipt run ID mismatch');
    }
    if (
      typeof receipt.containerName !== 'string' ||
      receipt.containerName !== `f12-verify-${expectedRunId}`
    ) {
      failures.push('ownership container name mismatch');
    }
    if (
      typeof receipt.volumeName !== 'string' ||
      receipt.volumeName !== `f12pgdata-f12-verify-${expectedRunId}`
    ) {
      failures.push('ownership volume name mismatch');
    }
  }
  if (typeof receipt.ownershipToken !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.ownershipToken)) {
    failures.push('ownership token is malformed');
  } else {
    const actualHash = crypto.createHash('sha256').update(receipt.ownershipToken).digest('hex');
    if (actualHash !== receipt.ownershipTokenSha256) failures.push('ownership token hash mismatch');
  }
  if (receipt.containerId !== null) {
    if (typeof receipt.containerId !== 'string' || !/^[a-f0-9]{32,}$/.test(receipt.containerId)) {
      failures.push('ownership container ID is malformed');
    }
  }
  return { ok: failures.length === 0, failures, receipt };
}

function ownershipLabels(receipt) {
  return {
    'jeasr.f12.verification': 'true',
    'jeasr.f12.run-id': receipt.runId,
    'jeasr.f12.ownership-token-sha256': receipt.ownershipTokenSha256,
  };
}

function ownershipMountLabelArguments(receipt) {
  const labels = ownershipLabels(receipt);
  return [
    '--mount',
    [
      'type=volume',
      `src=${receipt.volumeName}`,
      'dst=/var/lib/postgresql/data',
      ...Object.entries(labels).map(([key, value]) => `volume-label=${key}=${value}`),
    ].join(','),
  ];
}

function ownershipLabelArguments(receipt) {
  const labels = ownershipLabels(receipt);
  const out = [];
  for (const [key, value] of Object.entries(labels)) {
    out.push('--label', `${key}=${value}`);
  }
  return out;
}

function ownershipFailuresForObservation(kind, observation, receipt) {
  const failures = [];
  if (!observation || observation.state !== 'EXISTS') {
    failures.push(`${kind} observation is not an existing resource`);
    return failures;
  }
  const labels =
    kind === 'container'
      ? observation.object?.Config?.Labels || {}
      : observation.object?.Labels || {};
  const expected = ownershipLabels(receipt);
  for (const [key, value] of Object.entries(expected)) {
    if (labels[key] !== value) failures.push(`${kind} ownership label mismatch: ${key}`);
  }
  if (kind === 'container' && receipt.containerId && observation.object?.Id !== receipt.containerId) {
    failures.push('container ID differs from ownership receipt');
  }
  return failures;
}

function inspectResource(trust, kind, name, options = {}) {
  if (!['container', 'volume'].includes(kind)) {
    throw new DockerTrustError(`unsupported inspect kind: ${kind}`);
  }
  const result = runDocker(
    trust,
    [kind, 'inspect', name, '--format', '{{json .}}'],
    options,
  );
  if (result.status === 0 && !result.error) {
    try {
      return { state: 'EXISTS', object: JSON.parse(result.stdout), error: null };
    } catch {
      return {
        state: 'UNKNOWN',
        object: null,
        error: `${kind} inspect returned invalid JSON`,
      };
    }
  }
  const text = `${result.stderr || ''}\n${result.stdout || ''}\n${result.error?.message || ''}`;
  if (/no such (container|volume)|not found/i.test(text)) {
    return { state: 'ABSENT', object: null, error: null };
  }
  return {
    state: 'UNKNOWN',
    object: null,
    error: text.trim() || `${kind} inspection failed with ${result.status}`,
  };
}

function createHostPasswordFile(options = {}) {
  const fsModule = options.fsModule || fs;
  const cryptoModule = options.crypto || crypto;
  const runner = options.runner || spawnSync;
  const platform = options.platform || process.platform;
  const tempRoot = options.tempRoot || os.tmpdir();
  if (typeof options.password !== 'string' || options.password === '') {
    throw new DockerTrustError('host password file requires a password');
  }
  const safeRole = String(options.role || 'password').replace(/[^A-Za-z0-9_-]/g, '_');
  const safeRun = String(options.runId || 'run').replace(/[^A-Za-z0-9_-]/g, '_');
  const fileName = `jeasr-f12-${safeRun}-${safeRole}-${cryptoModule.randomBytes(8).toString('hex')}.env`;
  const filePath = path.join(tempRoot, fileName);
  fsModule.writeFileSync(filePath, `POSTGRES_PASSWORD=${options.password}\n`, {
    encoding: 'utf8',
    flag: 'wx',
    mode: 0o600,
  });

  function cleanupErrorCode(error, fallback) {
    const raw = error && error.code ? String(error.code) : fallback;
    const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 64);
    return cleaned || fallback;
  }

  function assertCredentialFileAbsent() {
    try {
      fsModule.lstatSync(filePath);
      return { absent: false, error: 'CREDENTIAL_FILE_STILL_PRESENT' };
    } catch (error) {
      if (error && error.code === 'ENOENT') return { absent: true, error: null };
      return {
        absent: false,
        error: cleanupErrorCode(error, 'CREDENTIAL_FILE_INSPECTION_FAILED'),
      };
    }
  }

  function cleanupCreatedCredentialFile() {
    let unlinkError = null;
    try {
      fsModule.unlinkSync(filePath);
    } catch (error) {
      unlinkError = cleanupErrorCode(error, 'CREDENTIAL_FILE_UNLINK_FAILED');
    }
    const absence = assertCredentialFileAbsent();
    if (absence.absent) return { removed: true, error: null };
    return {
      removed: false,
      error: unlinkError || absence.error || 'CREDENTIAL_FILE_STILL_PRESENT',
    };
  }

  if (platform === 'win32') {
    let identity = null;
    const whoami = normalizeSpawnResult(
      runner('whoami', [], {
        env: baseEnv(options.env || process.env),
        encoding: 'utf8',
        shell: false,
      }),
    );
    if (whoami.status === 0 && whoami.stdout.trim()) identity = whoami.stdout.trim();
    if (!identity) {
      cleanupCreatedCredentialFile();
      throw new DockerTrustError(
        'could not determine Windows identity for credential ACL hardening',
      );
    }
    const icacls = normalizeSpawnResult(
      runner(
        'icacls',
        [filePath, '/inheritance:r', '/grant:r', `${identity}:(F)`],
        {
          env: baseEnv(options.env || process.env),
          encoding: 'utf8',
          shell: false,
        },
      ),
    );
    if (icacls.status !== 0 || icacls.error) {
      cleanupCreatedCredentialFile();
      throw new DockerTrustError('Windows credential ACL hardening failed');
    }
  } else {
    const mode = fsModule.statSync(filePath).mode & 0o777;
    if ((mode & 0o077) !== 0) {
      cleanupCreatedCredentialFile();
      throw new DockerTrustError('credential file permissions are too broad');
    }
  }

  return {
    path: filePath,
    cleanup() {
      return cleanupCreatedCredentialFile();
    },
  };
}

function createContainerPgpassFile(trust, container, options = {}) {
  const cryptoModule = options.crypto || crypto;
  const runner = options.runner || spawnSync;
  if (typeof options.password !== 'string' || options.password === '') {
    throw new DockerTrustError('container pgpass file requires a password');
  }
  const database = assertSqlIdentifier(options.database || 'jeasr_test', 'database');
  const user = assertSqlIdentifier(options.user || 'postgres', 'user');
  const safeRun = String(options.runId || 'run').replace(/[^A-Za-z0-9_-]/g, '_');
  const safeRole = String(options.role || 'role').replace(/[^A-Za-z0-9_-]/g, '_');
  const filePath = `/tmp/.jeasr-f12-pgpass-${safeRun}-${safeRole}-${cryptoModule.randomBytes(8).toString('hex')}`;
  const content = `*:5432:${database}:${user}:${options.password}\n`;
  const result = runDocker(
    trust,
    ['exec', '-i', container, 'sh', '-c', 'umask 077; cat > "$1"; chmod 600 "$1"', 'sh', filePath],
    { runner, cwd: options.cwd, env: options.env, timeoutMs: options.timeoutMs, input: content },
  );
  if (result.error || result.status !== 0) {
    throw new DockerTrustError(
      `could not create container pgpass file: ${result.stderr || result.error?.message || result.status}`,
    );
  }
  return {
    path: filePath,
    cleanup() {
      return runDocker(
        trust,
        ['exec', '-i', container, 'sh', '-c', 'rm -f -- "$1"', 'sh', filePath],
        { runner, cwd: options.cwd, env: options.env, timeoutMs: options.timeoutMs },
      );
    },
  };
}

function containsSecretInArgs(args, secrets) {
  const values = (secrets || []).filter(Boolean).map(String);
  return (args || []).some((arg) =>
    values.some((secret) => String(arg).includes(secret)),
  );
}

function assertNoSecretInArgs(args, secrets) {
  if (containsSecretInArgs(args, secrets)) {
    throw new DockerTrustError('refusing to place a credential in process arguments');
  }
  return true;
}

module.exports = {
  DockerTrustError,
  ENV_ALLOWLIST,
  DOCKER_OVERRIDE_KEYS,
  baseEnv,
  normalizeSpawnResult,
  resolveDockerExecutable,
  classifyLocalEndpoint,
  validateDockerTrust,
  dockerPrefix,
  runDocker,
  assertSqlIdentifier,
  createRunOwnership,
  validateOwnershipReceipt,
  ownershipLabels,
  ownershipMountLabelArguments,
  ownershipLabelArguments,
  ownershipFailuresForObservation,
  inspectResource,
  createHostPasswordFile,
  createContainerPgpassFile,
  containsSecretInArgs,
  assertNoSecretInArgs,
};
