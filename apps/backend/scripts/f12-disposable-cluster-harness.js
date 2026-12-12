#!/usr/bin/env node
'use strict';

// F-12 AUDIT-01 remediation: manual opt-in disposable verification harness.
//
// This harness creates a unique local Docker PostgreSQL container, provisions
// only disposable fixtures/roles, invokes the existing schema-sync verifier
// unchanged, runs the independent F-12 verifier, and destroys the entire
// container and named data volume on every exit path.
//
// It never reads .env, never uses a persistent database, never mounts repository
// secrets or production volumes, and never contacts Resend, Svix, or SMTP.
//
// Destructive commands require validated ownership receipts and labels. Docker
// binary/context/endpoint trust is proven before any Docker mutation. Database
// passwords are transported through short-lived files, never process argv.

const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');

const support = require('./f12-docker-support');
const fixture = require('./apply-f12-public-fixture');
const provisioning = require('./f12-provisioning-parameterizer');
const f12Verify = require('./verify-f12-dedicated-schema');

const BACKEND_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..', '..');

const PINNED_IMAGE =
  'pgvector/pgvector:0.8.0-pg16@sha256:a132765ec351c65111b5b675928a3a0515a466a40f97277329db8b8209ad8bc9';
const PINNED_IMAGE_TAG = 'pgvector/pgvector:0.8.0-pg16';
const CONTAINER_PREFIX = 'f12-verify-';
const VOLUME_PREFIX = 'f12pgdata-f12-verify-';
const DATABASE_NAME = 'jeasr_test';
const ADMIN_USER = 'postgres';
const VERIFY_ROLE = 'jeasr_f12_verify_migration_login';
const OWNER_ROLE = 'jeasr_resend_webhook_ingestor';
const RUNTIME_ROLE = 'jeasr_resend_webhook_login';
const SCHEMA_NAME = 'jeasr_resend_webhook';
const DEFAULT_TIMEOUT_MS = 180000;
const READY_ATTEMPTS = 90;
const READY_INTERVAL_MS = 1000;

const STAGE_C_REASON = Object.freeze({
  NORMAL_STAGE_C_VERIFIED: 'NORMAL_STAGE_C_VERIFIED',
  CLEANUP_RETRY_AFTER_INTERMEDIATE_FAILURE: 'CLEANUP_RETRY_AFTER_INTERMEDIATE_FAILURE',
  CLEANUP_FAILED: 'CLEANUP_FAILED',
  STAGE_C_VERIFICATION_FAILED: 'STAGE_C_VERIFICATION_FAILED',
  NOT_REACHED: 'NOT_REACHED',
});

class StepFailure extends Error {
  constructor(step, message, details) {
    super(message);
    this.name = 'StepFailure';
    this.step = step;
    this.details = details || null;
  }
}

function safeEnv(extra = {}) {
  return support.baseEnv(process.env, extra);
}

function randomPassword() {
  return `F12-${crypto.randomBytes(24).toString('base64url')}`;
}

function sqlLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function buildDatabaseUrl({ host, port, user, password, database, schema = 'public' }) {
  const url = new URL('postgresql://');
  url.hostname = host;
  url.port = String(port);
  url.username = encodeURIComponent(user);
  url.password = encodeURIComponent(password);
  url.pathname = `/${database}`;
  url.searchParams.set('schema', schema);
  return url.toString();
}

function assertLoopbackDisposableUrl(rawUrl) {
  const url = new URL(rawUrl);
  const host = url.hostname;
  const database = url.pathname.replace(/^\//, '').split('/')[0];
  const username = decodeURIComponent(url.username);
  const problems = [];
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
    problems.push(`host ${host} is not loopback`);
  }
  if (database !== DATABASE_NAME) problems.push(`database ${database} is not ${DATABASE_NAME}`);
  if (username !== VERIFY_ROLE) problems.push(`login ${username} is not ${VERIFY_ROLE}`);
  if (problems.length) throw new Error(`disposable DATABASE_URL refused: ${problems.join('; ')}`);
  return { host, database, username, schema: url.searchParams.get('schema') };
}

function assertRunId(runId) {
  if (
    typeof runId !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(runId) ||
    runId.length > 100
  ) {
    throw new StepFailure('run-id', 'run ID must be a Docker-safe identifier of at most 100 characters');
  }
  return runId;
}

function stageCAfterIntermediateFailure({ stageACommitted, stageCStarted, databaseAccessible }) {
  return stageACommitted === true && stageCStarted !== true && databaseAccessible === true;
}

function noClusterReuse({ containerObservation, volumeObservation }) {
  return (
    containerObservation?.state === 'ABSENT' &&
    volumeObservation?.state === 'ABSENT'
  );
}

function staleResourcePrefixes() {
  return { container: CONTAINER_PREFIX, volume: VOLUME_PREFIX };
}

function cleanupCandidateEligibility(kind, observation, receipt) {
  const failures = [];
  if (!observation || observation.state !== 'EXISTS') {
    return { ok: false, failures: [`${kind} is not an existing resource`] };
  }
  const expectedName = kind === 'container' ? receipt?.containerName : receipt?.volumeName;
  const observedName = kind === 'container' ? observation.object?.Name : observation.object?.Name;
  if (!expectedName || observedName !== expectedName) {
    failures.push(`${kind} name does not match ownership receipt`);
  }
  failures.push(...support.ownershipFailuresForObservation(kind, observation, receipt));
  return { ok: failures.length === 0, failures };
}

function randomSchemaEnumerationStatus(enumeration) {
  return (
    enumeration &&
    enumeration.status === 'PASS' &&
    Array.isArray(enumeration.schemas) &&
    enumeration.schemas.length === 0
  );
}

function immediateEnumerationRequired(enumeration) {
  return !enumeration || enumeration.status === 'NOT_RUN';
}

function prismaCleanupStatus({
  immediate,
  final,
  ddlEvidenceState,
  ddlEvidenceRemoved,
  ddlEvidenceRemovalError,
  outputWarnings = [],
}) {
  const failures = [];
  const evidence = [];
  if (!randomSchemaEnumerationStatus(immediate)) {
    failures.push(`immediate random-schema catalog enumeration failed: ${JSON.stringify(immediate || {})}`);
  } else {
    evidence.push('immediate random-schema catalog enumeration found zero schemas');
  }
  if (!randomSchemaEnumerationStatus(final)) {
    failures.push(`final random-schema catalog enumeration failed: ${JSON.stringify(final || {})}`);
  } else {
    evidence.push('final random-schema catalog enumeration found zero schemas');
  }
  const ddlEvidence = ddlEvidenceCleanupStatus({
    ddlEvidenceState,
    ddlEvidenceRemoved,
    ddlEvidenceRemovalError,
  });
  failures.push(...ddlEvidence.failures);
  evidence.push(...ddlEvidence.evidence);
  for (const warning of outputWarnings || []) {
    evidence.push(`Prisma cleanup output marker: ${warning}`);
  }
  return {
    status: failures.length ? 'FAIL' : 'PASS',
    failures,
    evidence,
    ddlEvidence: ddlEvidence.state,
    ddlEvidenceOk: ddlEvidence.ok,
  };
}

function referenceDatabaseCleanupStatus(residue) {
  const failures = [];
  const databases = (residue && residue.referenceDatabases) || [];
  if (databases.length) failures.push(`fixture reference databases remain: ${databases.join(', ')}`);
  return { ok: failures.length === 0, failures };
}

function cleanupStatus({
  containerRemoved,
  volumeRemoved,
  containerAbsent,
  volumeAbsent,
  ownershipOk,
  prismaCleanupOk,
  referenceCleanupOk,
  ddlEvidenceOk,
  ddlEvidenceRemoved,
  credentialCleanupOk,
  pgpassCleanupOk,
  residueCleanupOk,
  stageCCleanupOk,
}) {
  const ddlEvidenceCleanupOk =
    ddlEvidenceOk === undefined ? ddlEvidenceRemoved === true : ddlEvidenceOk === true;
  const ok =
    containerRemoved === true &&
    volumeRemoved === true &&
    containerAbsent === true &&
    volumeAbsent === true &&
    ownershipOk === true &&
    prismaCleanupOk === true &&
    referenceCleanupOk === true &&
    ddlEvidenceCleanupOk === true &&
    credentialCleanupOk === true &&
    pgpassCleanupOk === true &&
    residueCleanupOk === true &&
    stageCCleanupOk === true;
  return ok ? 'PASS' : 'FAIL';
}

function hostCredentialCleanupStatus(result) {
  if (result && result.removed === true) return { ok: true, error: null };
  const raw = typeof result?.error === 'string' ? result.error : '';
  const cleaned = raw.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 64);
  return {
    ok: false,
    error: cleaned || 'HOST_CREDENTIAL_CLEANUP_FAILED',
  };
}

function runHostCredentialCleanup(hostPasswordFile) {
  if (!hostPasswordFile) return { ok: true, error: null, result: null };
  try {
    const result = hostPasswordFile.cleanup();
    const status = hostCredentialCleanupStatus(result);
    return { ok: status.ok, error: status.error, result };
  } catch {
    return { ok: false, error: 'HOST_CREDENTIAL_CLEANUP_THREW', result: null };
  }
}

function failedDockerCleanup(reason = 'normal') {
  return {
    reason,
    ownershipOk: false,
    containerRemoved: false,
    volumeRemoved: false,
    containerAbsent: false,
    volumeAbsent: false,
    before: null,
    after: null,
    failures: [`${reason}: DOCKER_CLEANUP_THREW; absence not proven`],
  };
}

function runDockerCleanupSafely(dockerCleanup, reason = 'normal') {
  if (typeof dockerCleanup !== 'function') return failedDockerCleanup(reason);
  try {
    const result = dockerCleanup();
    if (!result || typeof result !== 'object') return failedDockerCleanup(reason);
    return result;
  } catch {
    return failedDockerCleanup(reason);
  }
}

function stageCGateResult({ stageACommitted, stageCSqlOk, postStageResult }) {
  const failures = [];
  if (stageACommitted !== true) failures.push('Stage A did not commit');
  if (stageCSqlOk !== true) failures.push('Stage C SQL did not complete successfully');
  for (const name of ['stage_c_lifecycle', 'catalog_invariants', 'acl_invariants']) {
    if (postStageResult && postStageResult[name]?.status === 'PASS') continue;
    failures.push(`post-Stage-C ${name} did not PASS`);
  }
  return { ok: failures.length === 0, failures };
}

function allocateLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : null;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function redactor(secrets) {
  const values = [...new Set(secrets.filter(Boolean).map(String))].sort((a, b) => b.length - a.length);
  return (value) => {
    let text = typeof value === 'string' ? value : String(value ?? '');
    for (const secret of values) {
      if (secret) text = text.split(secret).join('[REDACTED]');
    }
    return text;
  };
}

function randomSchemaEnumerationQuery() {
  return `SELECT json_build_object(
           'schemas', (SELECT coalesce(json_agg(nspname), '[]'::json)
             FROM pg_namespace WHERE nspname LIKE 'jeasr_schema_sync_%')
         )::text;`;
}

// The JSON-building SQL contracts in this harness return one parsed JSON
// object. Accept only that canonical shape; never coerce a missing or
// malformed result into an empty collection.
function parseJsonContractResult(raw, label, redact) {
  const isCommandResult =
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    (Object.prototype.hasOwnProperty.call(raw, 'status') ||
      Object.prototype.hasOwnProperty.call(raw, 'stdout') ||
      Object.prototype.hasOwnProperty.call(raw, 'stderr') ||
      (Object.prototype.hasOwnProperty.call(raw, 'error') && raw.error != null));
  if (!isCommandResult) return { ok: true, value: raw };

  if (raw.error != null) {
    const detail = raw.error && raw.error.message ? raw.error.message : String(raw.error);
    return { ok: false, error: redact(detail) };
  }
  if (raw.status !== 0) {
    return { ok: false, error: redact(`${label} exited with ${raw.status}`) };
  }
  const text = typeof raw.stdout === 'string' ? raw.stdout.trim() : '';
  if (!text) return { ok: false, error: redact(`${label} returned empty output`) };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, error: redact(`${label} returned non-JSON output`) };
  }
}

function randomSchemaEnumerationOutcome(raw, redact = (value) => value) {
  const decoded = parseJsonContractResult(raw, 'random-schema enumeration', redact);
  if (!decoded.ok) return { status: 'FAIL', schemas: [], error: decoded.error };
  const value = decoded.value;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !Array.isArray(value.schemas)
  ) {
    return {
      status: 'FAIL',
      schemas: [],
      error: redact('random-schema enumeration returned an unexpected result shape'),
    };
  }
  return { status: 'PASS', schemas: value.schemas, error: null };
}

function enumerateRandomSchemasWith(psqlCall, name, password) {
  const redact = redactor([password]);
  try {
    const raw = psqlCall(randomSchemaEnumerationQuery(), { name, json: true, password });
    return randomSchemaEnumerationOutcome(raw, redact);
  } catch (error) {
    return {
      status: 'FAIL',
      schemas: [],
      error: redact(error && error.message ? error.message : String(error)),
    };
  }
}

function ddlEvidenceCleanupStatus({
  ddlEvidenceState,
  ddlEvidenceRemoved,
  ddlEvidenceRemovalError,
} = {}) {
  const state = ddlEvidenceState || (ddlEvidenceRemoved === true ? 'REMOVED' : 'REMOVAL_FAILED');
  if (state === 'NOT_INSTALLED') {
    if (ddlEvidenceRemoved === true) {
      return {
        state: 'INCONSISTENT',
        ok: false,
        evidence: [],
        failures: ['temporary DDL evidence state is inconsistent: never installed but marked removed'],
      };
    }
    return {
      state: 'NOT_INSTALLED',
      ok: true,
      evidence: ['temporary DDL evidence objects were not installed; no removal was required'],
      failures: [],
    };
  }
  if (state === 'REMOVED' && ddlEvidenceRemoved === true) {
    return {
      state: 'REMOVED',
      ok: true,
      evidence: ['temporary DDL evidence objects removed'],
      failures: [],
    };
  }
  const detail = ddlEvidenceRemovalError || 'removal was not verified';
  return {
    state: state === 'REMOVAL_FAILED' ? 'REMOVAL_FAILED' : 'REMOVAL_UNVERIFIED',
    ok: false,
    evidence: [],
    failures: [`temporary DDL evidence objects were not removed: ${detail}`],
  };
}

function ddlEvidenceRemovalOutcome(result, redactValue = (value) => value) {
  const redact = typeof redactValue === 'function' ? redactValue : (value) => value;
  if (
    result &&
    typeof result === 'object' &&
    !Array.isArray(result) &&
    result.error == null &&
    result.status === 0
  ) {
    return { ok: true, state: 'REMOVED', removed: true, error: null };
  }

  let detail = 'DDL evidence removal returned no usable result';
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    if (result.error != null) {
      detail = result.error && result.error.message ? result.error.message : String(result.error);
    } else if (typeof result.status === 'number') {
      const output = [result.stderr, result.stdout]
        .filter((value) => typeof value === 'string' && value.trim())
        .join('\n')
        .trim();
      detail = output || `DDL evidence removal exited with ${result.status}`;
    } else {
      detail = 'DDL evidence removal returned an unexpected result shape';
    }
  } else if (result !== null && result !== undefined) {
    detail = 'DDL evidence removal returned an unexpected result shape';
  }

  return {
    ok: false,
    state: 'REMOVAL_FAILED',
    removed: false,
    error: redact(detail),
  };
}

function finalResidueCleanupStatus(residue, lifecycle = {}) {
  // Fail closed unless the caller explicitly proves the pre-Stage-A lifecycle.
  // A missing/unknown lifecycle still requires the durable owner role.
  const ownerRoleNotRequired =
    lifecycle.stageACommitted === false && lifecycle.ddlEvidenceState === 'NOT_INSTALLED';
  const base = {
    ownerRoleRequired: !ownerRoleNotRequired,
    dedicatedSchemas: [],
  };
  if (!residue || typeof residue !== 'object' || residue.error) {
    const detail = residue && residue.error ? residue.error : 'residue inspection did not return a result';
    return {
      ...base,
      ok: false,
      failures: [`final residue query failed: ${detail}`],
      ownerRoleStatus: 'NOT_RUN',
      ownerRoleExists: null,
      randomSchemas: [],
      referenceDatabases: [],
      temporaryOwnerMembership: [],
    };
  }
  const failures = [];
  const expectedArrays = [
    'randomSchemas',
    'referenceDatabases',
    'dedicatedSchemas',
    'temporaryOwnerMembership',
  ];
  const shapeOk = expectedArrays.every((key) => Array.isArray(residue[key]));
  const ownerRoleBoolean = typeof residue.ownerRoleExists === 'boolean';
  if (!shapeOk || !ownerRoleBoolean) {
    failures.push('final residue result had an unexpected shape');
  }
  let ownerRoleStatus = 'FAIL';
  if (ownerRoleBoolean) {
    if (ownerRoleNotRequired) {
      if (residue.ownerRoleExists === false) {
        ownerRoleStatus = 'NOT_REQUIRED';
      } else {
        failures.push('final residue owner role was unexpectedly present before Stage A committed');
      }
    } else if (residue.ownerRoleExists === true) {
      ownerRoleStatus = 'PASS';
    } else {
      failures.push(
        'final residue owner role was absent or unknown; cleanup invariants could not be fully established',
      );
    }
  }
  const randomSchemas = Array.isArray(residue.randomSchemas) ? residue.randomSchemas : [];
  const referenceDatabases = Array.isArray(residue.referenceDatabases) ? residue.referenceDatabases : [];
  const dedicatedSchemas = Array.isArray(residue.dedicatedSchemas) ? residue.dedicatedSchemas : [];
  const temporaryOwnerMembership = Array.isArray(residue.temporaryOwnerMembership)
    ? residue.temporaryOwnerMembership
    : [];
  failures.push(...referenceDatabaseCleanupStatus(residue).failures);
  if (randomSchemas.length) failures.push('random schema residue remains');
  if (ownerRoleNotRequired && dedicatedSchemas.length) {
    failures.push('dedicated schema residue remains before Stage A committed');
  }
  if (temporaryOwnerMembership.length) failures.push('temporary owner membership remains');
  return {
    ...base,
    ok: failures.length === 0,
    failures,
    ownerRoleStatus,
    ownerRoleExists: residue.ownerRoleExists,
    randomSchemas,
    referenceDatabases,
    dedicatedSchemas,
    temporaryOwnerMembership,
  };
}

function finalResidueQuery() {
  return `SELECT json_build_object(
             'ownerRoleExists', to_regrole('${OWNER_ROLE}') IS NOT NULL,
             'randomSchemas', (SELECT coalesce(json_agg(nspname), '[]'::json)
               FROM pg_namespace WHERE nspname LIKE 'jeasr_schema_sync_%'),
             'referenceDatabases', (SELECT coalesce(json_agg(datname), '[]'::json)
               FROM pg_database WHERE datname LIKE 'jeasr_f12_fixture_ref_%'),
             'dedicatedSchemas', (SELECT coalesce(json_agg(nspname), '[]'::json)
               FROM pg_namespace WHERE nspname = '${SCHEMA_NAME}'),
             'temporaryOwnerMembership', (
               SELECT coalesce(json_agg(json_build_object(
                 'member', m.member::regrole::text, 'role', m.roleid::regrole::text
               )), '[]'::json)
                 FROM pg_auth_members m
                WHERE to_regrole('${OWNER_ROLE}') IS NOT NULL
                  AND m.roleid = to_regrole('${OWNER_ROLE}')
                  AND m.member = to_regrole('${VERIFY_ROLE}')
             )
           )::text;`;
}

const FINAL_RESIDUE_ARRAY_FIELDS = [
  'randomSchemas',
  'referenceDatabases',
  'dedicatedSchemas',
  'temporaryOwnerMembership',
];

function finalResidueOutcome(raw, redact = (value) => value) {
  const decoded = parseJsonContractResult(raw, 'final residue query', redact);
  if (!decoded.ok) return { ok: false, residue: { error: decoded.error }, error: decoded.error };
  const value = decoded.value;
  const shapeOk =
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.ownerRoleExists === 'boolean' &&
    FINAL_RESIDUE_ARRAY_FIELDS.every((key) => Array.isArray(value[key]));
  if (!shapeOk) {
    const error = redact('final residue result had an unexpected shape');
    return { ok: false, residue: { error }, error };
  }
  return { ok: true, residue: value, error: null };
}

function captureFinalResidueWith(psqlCall, name, password) {
  const redact = redactor([password]);
  try {
    const raw = psqlCall(finalResidueQuery(), {
      name,
      password,
      json: true,
      allowFailure: true,
    });
    return finalResidueOutcome(raw, redact);
  } catch (error) {
    const detail = redact(error && error.message ? error.message : String(error));
    return { ok: false, residue: { error: detail }, error: detail };
  }
}

function createHarness(options = {}) {
  const secrets = [];
  const redact = () => redactor(secrets);
  const runId = assertRunId(options.runId || `f12-verify-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}`);
  const container = `${CONTAINER_PREFIX}${runId}`;
  const volume = `${VOLUME_PREFIX}${runId}`;
  const timeoutMs = Number(options.timeoutMs || DEFAULT_TIMEOUT_MS);
  const phaseResults = [];
  const ownership = support.createRunOwnership(runId, container, volume);
  const state = {
    runId,
    container,
    volume,
    trust: null,
    dockerTrustEvidence: null,
    ownership,
    stageACommitted: false,
    stageCStarted: false,
    stageCCleanupCompleted: false,
    stageCVerificationCompleted: false,
    stageCCompletionReason: STAGE_C_REASON.NOT_REACHED,
    stageCCleanupOk: false,
    databaseAccessible: false,
    containerObservation: null,
    volumeObservation: null,
    eventTriggerInstalled: false,
    prismaResult: null,
    replayEvidence: null,
    prismaCleanup: {
      immediate: { status: 'NOT_RUN', schemas: [], error: null },
      final: { status: 'NOT_RUN', schemas: [], error: null },
      outputWarnings: [],
      ddlEvidenceState: 'NOT_INSTALLED',
      ddlEvidenceRemoved: false,
      ddlEvidenceRemovalError: null,
    },
    fixtureResult: null,
    preStageResult: null,
    postStageResult: null,
    stageCSqlResult: null,
    runtimeResult: null,
    stageCEvidence: null,
    residue: null,
    resourceCleanup: null,
    hostPasswordFile: null,
    pgpassCleanups: [],
    credentialCleanupOk: false,
    hostCredentialCleanupError: null,
    failure: null,
  };

  function recordStep(name, result, extra = {}) {
    const r = redact();
    const step = {
      name,
      status: result.error ? 'ERROR' : result.status === 0 ? 'PASS' : 'FAIL',
      exitCode: result.status === null ? null : result.status,
      stdout: r(result.stdout || ''),
      stderr: r(result.stderr || ''),
      error: result.error ? r(result.error.message || result.error) : null,
      startedAt: extra.startedAt || null,
      endedAt: extra.endedAt || new Date().toISOString(),
      inputSha256: extra.input ? crypto.createHash('sha256').update(extra.input).digest('hex') : null,
      inputBytes: extra.input ? Buffer.byteLength(extra.input) : null,
    };
    steps.push(step);
    return step;
  }

  const steps = [];

  function preflightDockerTrust() {
    if (state.trust) return state.trust;
    state.trust = support.validateDockerTrust({
      dockerPath: options.dockerPath,
      contextName: options.dockerContext,
      env: process.env,
      cwd: REPO_ROOT,
      timeoutMs,
    });
    state.dockerTrustEvidence = {
      executable: state.trust.executable,
      contextName: state.trust.contextName,
      endpointScheme: state.trust.endpointScheme,
      endpoint: state.trust.endpoint,
      serverVersion: state.trust.daemon.serverVersion,
      osType: state.trust.daemon.osType,
    };
    return state.trust;
  }

  function docker(args, { name, input, allowFailure = false, timeoutMs: stepTimeout } = {}) {
    preflightDockerTrust();
    support.assertNoSecretInArgs(args, secrets);
    const startedAt = new Date().toISOString();
    const normalized = support.runDocker(state.trust, args, {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: stepTimeout || timeoutMs,
      input,
    });
    if (name) recordStep(name, normalized, { startedAt, input });
    if (!allowFailure && (normalized.error || normalized.status !== 0)) {
      const message = [normalized.stderr, normalized.stdout, normalized.error && normalized.error.message]
        .filter(Boolean)
        .join('\n')
        .trim();
      throw new StepFailure(name || 'docker', message || `docker exited with ${normalized.status}`);
    }
    return normalized;
  }

  function psql(sql, { user = ADMIN_USER, password, name = 'psql', allowFailure = false, json = false } = {}) {
    preflightDockerTrust();
    const pgpass = support.createContainerPgpassFile(state.trust, container, {
      password,
      user,
      database: DATABASE_NAME,
      runId,
      role: user,
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs,
    });
    const args = [
      'exec',
      '-i',
      '-e',
      `PGPASSFILE=${pgpass.path}`,
      container,
      'psql',
      '-X',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      user,
      '-d',
      DATABASE_NAME,
      '-At',
    ];
    support.assertNoSecretInArgs(args, secrets);
    try {
      const result = docker(args, { name, input: sql, allowFailure });
      if (json && !result.error && result.status === 0) {
        const text = String(result.stdout || '').trim();
        if (!text) return [];
        try {
          return JSON.parse(text);
        } catch {
          throw new StepFailure(name || 'psql', 'psql returned non-JSON output');
        }
      }
      return result;
    } finally {
      try {
        const cleanup = pgpass.cleanup();
        state.pgpassCleanups.push({
          path: pgpass.path,
          status: cleanup && cleanup.status !== undefined ? cleanup.status : null,
          error: cleanup && cleanup.error ? redact()(cleanup.error.message || String(cleanup.error)) : null,
        });
      } catch (error) {
        state.pgpassCleanups.push({
          path: pgpass.path,
          status: null,
          error: redact()(error && error.message ? error.message : String(error)),
        });
      }
    }
  }

  function observeResource(kind, name) {
    const observation = support.inspectResource(preflightDockerTrust(), kind, name, {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs,
    });
    if (observation.state === 'EXISTS') {
      const failures = support.ownershipFailuresForObservation(kind, observation, ownership.receipt);
      observation.state = failures.length ? 'EXISTS_UNOWNED' : 'EXISTS_OWNED';
      observation.ownershipFailures = failures;
      if (kind === 'container' && observation.state === 'EXISTS_OWNED') {
        ownership.receipt.containerId = observation.object.Id;
      }
    } else {
      observation.ownershipFailures = [];
    }
    recordStep(`inspect-${kind}-${name}`, {
      status: observation.state === 'UNKNOWN' ? null : 0,
      stdout: JSON.stringify({ state: observation.state, ownershipFailures: observation.ownershipFailures }),
      stderr: observation.error || '',
      error: null,
    });
    return observation;
  }

  function observeResources() {
    state.containerObservation = observeResource('container', container);
    state.volumeObservation = observeResource('volume', volume);
    return {
      containerObservation: state.containerObservation,
      volumeObservation: state.volumeObservation,
    };
  }

  function destroyObservedResource(kind, observation) {
    const failures = [];
    if (observation.state === 'UNKNOWN') {
      failures.push(`${kind} state is UNKNOWN; refusal to delete or infer absence`);
      return { removed: false, absent: false, failures };
    }
    if (observation.state === 'EXISTS_UNOWNED') {
      failures.push(`${kind} is unowned; refusal to delete`);
      return { removed: false, absent: false, failures };
    }
    if (observation.state === 'ABSENT') {
      return { removed: true, absent: true, failures };
    }
    const args = kind === 'container'
      ? ['rm', '-f', ownership.receipt.containerId || container]
      : ['volume', 'rm', '-f', volume];
    const result = docker(args, { name: `destroy-${kind}`, allowFailure: true });
    if (result.error || result.status !== 0) {
      failures.push(`${kind} removal failed: ${result.stderr || result.error?.message || result.status}`);
      return { removed: false, absent: false, failures };
    }
    return { removed: true, absent: false, failures };
  }

  function safeDestroyOwnedResources(reason) {
    const before = observeResources();
    let ownershipOk = true;
    for (const observation of [before.containerObservation, before.volumeObservation]) {
      if (observation.state === 'UNKNOWN' || observation.state === 'EXISTS_UNOWNED') ownershipOk = false;
    }
    const containerDestruction = destroyObservedResource('container', before.containerObservation);
    const volumeDestruction = destroyObservedResource('volume', before.volumeObservation);
    const after = observeResources();
    const failures = [
      ...containerDestruction.failures,
      ...volumeDestruction.failures,
    ];
    if (after.containerObservation.state === 'UNKNOWN') failures.push('post-delete container state is UNKNOWN');
    if (after.volumeObservation.state === 'UNKNOWN') failures.push('post-delete volume state is UNKNOWN');
    if (after.containerObservation.state === 'EXISTS_OWNED' || after.containerObservation.state === 'EXISTS_UNOWNED') {
      failures.push('container still exists after removal');
    }
    if (after.volumeObservation.state === 'EXISTS_OWNED' || after.volumeObservation.state === 'EXISTS_UNOWNED') {
      failures.push('named data volume still exists after removal');
    }
    if (!ownershipOk) failures.unshift(`${reason}: ownership proof failed; no unowned resource was deleted`);
    return {
      reason,
      ownershipOk,
      containerRemoved: containerDestruction.removed,
      volumeRemoved: volumeDestruction.removed,
      containerAbsent: after.containerObservation.state === 'ABSENT',
      volumeAbsent: after.volumeObservation.state === 'ABSENT',
      before,
      after,
      failures,
    };
  }

  function enumerateRandomSchemas(name, password) {
    return enumerateRandomSchemasWith(psql, name, password);
  }

  async function run() {
    const startedAt = new Date().toISOString();
    const adminPassword = randomPassword();
    const verificationPassword = randomPassword();
    const runtimePassword = randomPassword();
    secrets.push(adminPassword, verificationPassword, runtimePassword);

    let hostPort = null;
    let databaseUrl = null;
    let urlMetadata = null;

    try {
      state.hostPasswordFile = support.createHostPasswordFile({
        password: adminPassword,
        runId,
        role: 'postgres',
        env: process.env,
      });

      const observations = observeResources();
      if (!noClusterReuse(observations)) {
        throw new StepFailure(
          'preflight-no-reuse',
          `refusing to reuse or inspect-ambiguously resolve resources: container=${observations.containerObservation.state} volume=${observations.volumeObservation.state}`,
        );
      }

      hostPort = await allocateLoopbackPort();
      databaseUrl = buildDatabaseUrl({
        host: '127.0.0.1',
        port: hostPort,
        user: VERIFY_ROLE,
        password: verificationPassword,
        database: DATABASE_NAME,
      });
      secrets.push(databaseUrl);
      urlMetadata = assertLoopbackDisposableUrl(databaseUrl);

      docker(
        [
          'run',
          '--detach',
          '--name',
          container,
          '--hostname',
          container,
          '--publish',
          `127.0.0.1:${hostPort}:5432`,
          '--env',
          `POSTGRES_USER=${ADMIN_USER}`,
          '--env-file',
          state.hostPasswordFile.path,
          '--env',
          `POSTGRES_DB=${DATABASE_NAME}`,
          ...support.ownershipMountLabelArguments(ownership.receipt),
          ...support.ownershipLabelArguments(ownership.receipt),
          PINNED_IMAGE,
        ],
        { name: 'create-disposable-container' },
      );
      observeResources();

      let ready = false;
      for (let attempt = 1; attempt <= READY_ATTEMPTS; attempt += 1) {
        const probe = docker(
          ['exec', container, 'pg_isready', '-U', ADMIN_USER, '-d', DATABASE_NAME],
          { name: `wait-ready-${attempt}`, allowFailure: true, timeoutMs: 20000 },
        );
        if (probe.status === 0) {
          ready = true;
          break;
        }
        sleepSync(READY_INTERVAL_MS);
      }
      if (!ready) throw new StepFailure('wait-ready', 'disposable PostgreSQL did not become ready');
      state.databaseAccessible = true;

      const inspect = docker(['container', 'inspect', container], { name: 'inspect-publish-binding' });
      let inspectData;
      try {
        inspectData = JSON.parse(inspect.stdout)[0];
      } catch {
        throw new StepFailure('inspect-publish-binding', 'docker inspect output was not valid JSON');
      }
      const bindings = inspectData.NetworkSettings?.Ports?.['5432/tcp'] || [];
      const loopbackOnly =
        Array.isArray(bindings) &&
        bindings.length > 0 &&
        bindings.every((binding) => String(binding.HostIp) === '127.0.0.1');
      if (!loopbackOnly) {
        throw new StepFailure('inspect-publish-binding', 'database port is not bound only to loopback');
      }

      psql(
        `CREATE EXTENSION IF NOT EXISTS "vector";`,
        { name: 'provision-extensions', password: adminPassword },
      );

      psql(
        `DO $bootstrap$
         BEGIN
           IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${VERIFY_ROLE}') THEN
             CREATE ROLE ${VERIFY_ROLE}
               LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
           END IF;
           ALTER ROLE ${VERIFY_ROLE} WITH PASSWORD ${sqlLiteral(verificationPassword)};

           IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_otp_proof_ingestor') THEN
             CREATE ROLE jeasr_otp_proof_ingestor NOLOGIN NOINHERIT;
           END IF;
           IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_otp_recovery_operator') THEN
             CREATE ROLE jeasr_otp_recovery_operator NOLOGIN NOINHERIT;
           END IF;
           IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_app_role') THEN
             CREATE ROLE jeasr_app_role NOLOGIN NOINHERIT;
           END IF;
           IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${RUNTIME_ROLE}') THEN
             CREATE ROLE ${RUNTIME_ROLE}
               LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
           END IF;
           ALTER ROLE ${RUNTIME_ROLE} WITH PASSWORD ${sqlLiteral(runtimePassword)};
         END
         $bootstrap$;
         GRANT CONNECT ON DATABASE ${DATABASE_NAME} TO ${VERIFY_ROLE};
         GRANT CREATE ON DATABASE ${DATABASE_NAME} TO ${VERIFY_ROLE};
         `,
        { name: 'provision-disposable-identities', password: adminPassword },
      );

      const fixtureResult = fixture.applyPublicFixture({
        container,
        database: DATABASE_NAME,
        adminUser: ADMIN_USER,
        adminPassword,
        runId,
        trust: state.trust,
        timeoutMs,
        root: REPO_ROOT,
        pgpassCleanups: state.pgpassCleanups,
      });
      state.fixtureResult = fixtureResult;
      recordStep('apply-public-fixture', {
        status: fixtureResult.status === 'PASS' ? 0 : 1,
        stdout: redact()(JSON.stringify(fixtureResult)),
        stderr: '',
        error: null,
      });
      if (fixtureResult.status !== 'PASS') {
        throw new StepFailure('apply-public-fixture', 'exact-source public fixture validation failed');
      }

      const stageScripts = provisioning.buildStageScriptsFromFile(
        provisioning.PROVISIONING_PATH,
        VERIFY_ROLE,
      );
      psql(stageScripts.stageA, { name: 'stage-a-bootstrap', password: adminPassword });
      state.stageACommitted = true;

      psql(stageScripts.stageB, { name: 'stage-b-definer-grants', password: adminPassword });

      // Full ACL verification is intentionally deferred until after migration
      // replay. The Stage B ACL subset is covered by the same post-replay
      // invariants in runPreStageCChecks(); aclQuery() also depends on F-12
      // tables that the foundation migration creates later.

      state.prismaCleanup.ddlEvidenceState = 'INSTALL_ATTEMPTED';
      psql(
        `CREATE TABLE public.f12_harness_ddl_events (
           event_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
           command_tag TEXT NOT NULL,
           object_type TEXT,
           schema_name TEXT,
           object_identity TEXT,
           recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
         );
         CREATE FUNCTION public.f12_harness_ddl_logger()
         RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER
         SET search_path = pg_catalog, public
         AS $f12_ddl_logger$
         BEGIN
           INSERT INTO public.f12_harness_ddl_events
             (command_tag, object_type, schema_name, object_identity)
           SELECT TG_TAG, c.object_type, c.schema_name, c.object_identity
             FROM pg_event_trigger_ddl_commands() c;
         END
         $f12_ddl_logger$;
         CREATE EVENT TRIGGER f12_harness_ddl_capture
           ON ddl_command_end
           WHEN TAG IN ('CREATE SCHEMA', 'CREATE TABLE')
           EXECUTE FUNCTION public.f12_harness_ddl_logger();
        `,
        { name: 'install-ddl-evidence-capture', password: adminPassword },
      );
      state.eventTriggerInstalled = true;
      state.prismaCleanup.ddlEvidenceState = 'INSTALLED';

      const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      const prismaStartedAt = new Date().toISOString();
      const prismaRaw = require('node:child_process').spawnSync(npmCommand, ['run', 'verify:schema-sync'], {
        cwd: BACKEND_ROOT,
        env: safeEnv({ DATABASE_URL: databaseUrl }),
        encoding: 'utf8',
        timeout: 240000,
        shell: process.platform === 'win32',
      });
      state.prismaResult = {
        command: `${npmCommand} run verify:schema-sync`,
        status: prismaRaw.status,
        stdout: redact()(prismaRaw.stdout || ''),
        stderr: redact()(prismaRaw.stderr || ''),
        error: prismaRaw.error ? redact()(prismaRaw.error.message || String(prismaRaw.error)) : null,
        startedAt: prismaStartedAt,
        endedAt: new Date().toISOString(),
      };
      steps.push({
        name: 'verify-schema-sync',
        status: prismaRaw.error ? 'ERROR' : prismaRaw.status === 0 ? 'PASS' : 'FAIL',
        exitCode: prismaRaw.status,
        stdout: state.prismaResult.stdout,
        stderr: state.prismaResult.stderr,
        error: state.prismaResult.error,
        startedAt: prismaStartedAt,
        endedAt: state.prismaResult.endedAt,
      });
      const prismaOutput = `${prismaRaw.stdout || ''}\n${prismaRaw.stderr || ''}`;
      if (/could not remove the temporary schema/i.test(prismaOutput)) {
        state.prismaCleanup.outputWarnings.push('could not remove the temporary schema');
      }
      state.prismaCleanup.immediate = enumerateRandomSchemas('enumerate-random-schemas-immediate', adminPassword);

      state.replayEvidence = psql(
        `SELECT json_build_object(
           'shadowSchemas', (SELECT coalesce(json_agg(json_build_object(
               'tag', command_tag, 'identity', object_identity
             )), '[]'::json) FROM public.f12_harness_ddl_events
              WHERE command_tag = 'CREATE SCHEMA' AND object_identity ILIKE '%jeasr_schema_sync_%'),
           'otpTables', (SELECT coalesce(json_agg(json_build_object(
               'tag', command_tag, 'schema', schema_name, 'identity', object_identity
             )), '[]'::json) FROM public.f12_harness_ddl_events
              WHERE command_tag = 'CREATE TABLE' AND object_identity ILIKE '%otp_send_attempts%'),
           'allCreateTags', (SELECT coalesce(json_agg(DISTINCT command_tag), '[]'::json)
              FROM public.f12_harness_ddl_events)
         )::text;`,
        { name: 'capture-shadow-replay-evidence', password: adminPassword, json: true },
      )[0];

      try {
        psql(
          `DROP EVENT TRIGGER IF EXISTS f12_harness_ddl_capture;
           DROP FUNCTION IF EXISTS public.f12_harness_ddl_logger();
           DROP TABLE IF EXISTS public.f12_harness_ddl_events;`,
          { name: 'remove-ddl-evidence-capture', password: adminPassword },
        );
        state.eventTriggerInstalled = false;
        state.prismaCleanup.ddlEvidenceState = 'REMOVED';
        state.prismaCleanup.ddlEvidenceRemoved = true;
      } catch (error) {
        state.prismaCleanup.ddlEvidenceState = 'REMOVAL_FAILED';
        state.prismaCleanup.ddlEvidenceRemovalError = redact()(error && error.message ? error.message : String(error));
        throw error;
      }

      if (prismaRaw.error || prismaRaw.status !== 0) {
        throw new StepFailure(
          'verify-schema-sync',
          prismaRaw.error ? prismaRaw.error.message : `Prisma verifier exited with ${prismaRaw.status}`,
        );
      }

      state.preStageResult = f12Verify.runPreStageCChecks({
        runId,
        container,
        user: ADMIN_USER,
        password: adminPassword,
        bootstrapUser: ADMIN_USER,
        bootstrapPassword: adminPassword,
        verificationPassword,
        runtimePassword,
        bootstrapRole: ADMIN_USER,
        trust: state.trust,
        timeoutMs,
        root: REPO_ROOT,
        pgpassCleanups: state.pgpassCleanups,
      });

      const stageCResult = psql(stageScripts.stageC, {
        name: 'stage-c-bootstrap-cleanup',
        password: adminPassword,
        allowFailure: true,
      });
      state.stageCStarted = true;
      state.stageCCleanupCompleted = stageCResult.status === 0 && !stageCResult.error;
      state.stageCCleanupOk = state.stageCCleanupCompleted;
      if (!state.stageCCleanupCompleted) {
        state.stageCCompletionReason = STAGE_C_REASON.CLEANUP_FAILED;
      }
      state.stageCSqlResult = f12Verify.emptyResult(runId);
      f12Verify.put(
        state.stageCSqlResult,
        'stage_c_lifecycle',
        f12Verify.category(
          state.stageCCleanupCompleted ? 'PASS' : 'FAIL',
          [`stageCSqlExitCode=${stageCResult.status}`],
          state.stageCCleanupCompleted ? [] : [redact()(stageCResult.stderr || stageCResult.error?.message || 'Stage C SQL failed')],
        ),
      );
      state.stageCEvidence = {
        executedBy: ADMIN_USER,
        parameterizedRole: VERIFY_ROLE,
        membershipAbsentCheck: 'deferred to post-stage-c verifier',
        reason: state.stageCCompletionReason,
      };

      state.postStageResult = f12Verify.runPostStageCChecks({
        runId,
        container,
        user: ADMIN_USER,
        password: adminPassword,
        bootstrapUser: ADMIN_USER,
        bootstrapPassword: adminPassword,
        verificationPassword,
        runtimePassword,
        bootstrapRole: ADMIN_USER,
        trust: state.trust,
        timeoutMs,
        root: REPO_ROOT,
        pgpassCleanups: state.pgpassCleanups,
      });

      const gate = stageCGateResult({
        stageACommitted: state.stageACommitted,
        stageCSqlOk: state.stageCCleanupCompleted,
        postStageResult: state.postStageResult,
      });
      if (gate.ok) {
        state.stageCVerificationCompleted = true;
        state.stageCCompletionReason = STAGE_C_REASON.NORMAL_STAGE_C_VERIFIED;
        state.stageCEvidence = { ...state.stageCEvidence, reason: state.stageCCompletionReason };
        state.runtimeResult = f12Verify.runRuntimeChecks({
          runId,
          container,
          user: ADMIN_USER,
          password: adminPassword,
          bootstrapUser: ADMIN_USER,
          bootstrapPassword: adminPassword,
          verificationPassword,
          runtimePassword,
          bootstrapRole: ADMIN_USER,
          trust: state.trust,
          timeoutMs,
          root: REPO_ROOT,
          pgpassCleanups: state.pgpassCleanups,
          expectedFixtureCatalog: fixtureResult.referenceCatalog,
        });
      } else {
        state.stageCCompletionReason = state.stageCCleanupCompleted
          ? STAGE_C_REASON.STAGE_C_VERIFICATION_FAILED
          : STAGE_C_REASON.CLEANUP_FAILED;
        state.stageCEvidence = { ...state.stageCEvidence, reason: state.stageCCompletionReason };
        state.runtimeResult = f12Verify.emptyResult(runId);
        f12Verify.put(
          state.runtimeResult,
          'runtime_behavior',
          f12Verify.category(
            'NOT_RUN',
            ['runtime checks skipped because the Stage C gate failed'],
            gate.failures,
          ),
        );
      }
    } catch (error) {
      state.failure = error;
      if (state.stageCStarted && state.stageCCleanupCompleted && !state.stageCVerificationCompleted) {
        state.stageCCompletionReason = STAGE_C_REASON.STAGE_C_VERIFICATION_FAILED;
        state.stageCEvidence = { ...(state.stageCEvidence || {}), reason: state.stageCCompletionReason };
      }
    } finally {
      const hostCleanup = runHostCredentialCleanup(state.hostPasswordFile);
      state.credentialCleanupOk = hostCleanup.ok;
      state.hostCredentialCleanupError = hostCleanup.error;
      recordStep('cleanup-host-credential-file', {
        status: hostCleanup.ok ? 0 : 1,
        stdout: JSON.stringify({
          removed: hostCleanup.result ? hostCleanup.result.removed : null,
          error: hostCleanup.error,
        }),
        stderr: '',
        error: null,
      });

      if (state.eventTriggerInstalled && state.databaseAccessible) {
        try {
          const removalResult = psql(
            `DROP EVENT TRIGGER IF EXISTS f12_harness_ddl_capture;
             DROP FUNCTION IF EXISTS public.f12_harness_ddl_logger();
             DROP TABLE IF EXISTS public.f12_harness_ddl_events;`,
            { name: 'finally-remove-ddl-evidence-capture', password: adminPassword, allowFailure: true },
          );
          const outcome = ddlEvidenceRemovalOutcome(removalResult, redact());
          if (outcome.ok) state.eventTriggerInstalled = false;
          state.prismaCleanup.ddlEvidenceState = outcome.state;
          state.prismaCleanup.ddlEvidenceRemoved = outcome.removed;
          state.prismaCleanup.ddlEvidenceRemovalError = outcome.error;
        } catch (error) {
          state.prismaCleanup.ddlEvidenceState = 'REMOVAL_FAILED';
          state.prismaCleanup.ddlEvidenceRemoved = false;
          state.prismaCleanup.ddlEvidenceRemovalError = redact()(error && error.message ? error.message : String(error));
        }
      }

      if (stageCAfterIntermediateFailure(state)) {
        try {
          const stageScripts = provisioning.buildStageScriptsFromFile(
            provisioning.PROVISIONING_PATH,
            VERIFY_ROLE,
          );
          const stageCRetry = psql(stageScripts.stageC, {
            name: 'finally-stage-c-bootstrap-cleanup',
            password: adminPassword,
            allowFailure: true,
          });
          state.stageCStarted = true;
          state.stageCCleanupCompleted = stageCRetry.status === 0 && !stageCRetry.error;
          state.stageCVerificationCompleted = false;
          state.stageCCompletionReason = state.stageCCleanupCompleted
            ? STAGE_C_REASON.CLEANUP_RETRY_AFTER_INTERMEDIATE_FAILURE
            : STAGE_C_REASON.CLEANUP_FAILED;
          state.stageCCleanupOk = state.stageCCleanupCompleted;
          state.stageCSqlResult = f12Verify.emptyResult(runId);
          f12Verify.put(
            state.stageCSqlResult,
            'stage_c_lifecycle',
            f12Verify.category(
              state.stageCCleanupCompleted ? 'PASS' : 'FAIL',
              [`stageCRetryExitCode=${stageCRetry.status}`],
              state.stageCCleanupCompleted ? [] : [redact()(stageCRetry.stderr || stageCRetry.error?.message || 'Stage C retry failed')],
            ),
          );
          state.stageCEvidence = {
            executedBy: ADMIN_USER,
            parameterizedRole: VERIFY_ROLE,
            reason: state.stageCCompletionReason,
            stageCRetryExitCode: stageCRetry.status,
          };
        } catch (error) {
          state.stageCEvidence = {
            error: redact()(error.message || String(error)),
            reason: STAGE_C_REASON.CLEANUP_FAILED,
          };
          state.stageCCleanupCompleted = false;
          state.stageCVerificationCompleted = false;
          state.stageCCompletionReason = STAGE_C_REASON.CLEANUP_FAILED;
          state.stageCCleanupOk = false;
        }
      } else if (!stageCAfterIntermediateFailure(state) && state.stageACommitted && state.stageCCleanupCompleted) {
        state.stageCCleanupOk = true;
      } else if (!state.stageACommitted) {
        state.stageCCleanupOk = true;
      }

      if (state.databaseAccessible) {
        if (immediateEnumerationRequired(state.prismaCleanup.immediate)) {
          state.prismaCleanup.immediate = enumerateRandomSchemas(
            'enumerate-random-schemas-immediate',
            adminPassword,
          );
        }
        state.prismaCleanup.final = enumerateRandomSchemas('enumerate-random-schemas-final', adminPassword);
        const residueOutcome = captureFinalResidueWith(psql, 'capture-final-residue', adminPassword);
        state.residue = residueOutcome.residue;
      }

      state.resourceCleanup = runDockerCleanupSafely(
        () => safeDestroyOwnedResources('normal'),
        'normal',
      );
      state.databaseAccessible = false;

      const pgpassCleanupOk = state.pgpassCleanups.every(
        (entry) => !entry.error && (entry.status === 0 || entry.status === null),
      );

      const prismaCleanup = prismaCleanupStatus({
        immediate: state.prismaCleanup.immediate,
        final: state.prismaCleanup.final,
        ddlEvidenceState: state.prismaCleanup.ddlEvidenceState,
        ddlEvidenceRemoved: state.prismaCleanup.ddlEvidenceRemoved,
        ddlEvidenceRemovalError: state.prismaCleanup.ddlEvidenceRemovalError,
        outputWarnings: state.prismaCleanup.outputWarnings,
      });
      const fixtureReferenceCleanup = fixture.referenceCleanupStatus(
        state.fixtureResult?.referenceCleanup || { dropped: false, absent: false, error: 'fixture was not applied' },
      );
      const residueCleanup = finalResidueCleanupStatus(state.residue, {
        stageACommitted: state.stageACommitted,
        ddlEvidenceState: state.prismaCleanup.ddlEvidenceState,
      });
      const residueCleanupOk = residueCleanup.ok;

      const status = cleanupStatus({
        containerRemoved: state.resourceCleanup.containerRemoved,
        volumeRemoved: state.resourceCleanup.volumeRemoved,
        containerAbsent: state.resourceCleanup.containerAbsent,
        volumeAbsent: state.resourceCleanup.volumeAbsent,
        ownershipOk: state.resourceCleanup.ownershipOk,
        prismaCleanupOk: prismaCleanup.status === 'PASS',
        referenceCleanupOk: fixtureReferenceCleanup.ok,
        ddlEvidenceOk: prismaCleanup.ddlEvidenceOk,
        ddlEvidenceRemoved: state.prismaCleanup.ddlEvidenceRemoved,
        credentialCleanupOk: state.credentialCleanupOk,
        pgpassCleanupOk,
        residueCleanupOk,
        stageCCleanupOk: state.stageCCleanupOk,
      });
      const cleanupFailures = [
        ...state.resourceCleanup.failures,
        ...prismaCleanup.failures,
        ...fixtureReferenceCleanup.failures,
        ...residueCleanup.failures,
      ];
      if (!state.credentialCleanupOk) {
        cleanupFailures.push(
          `host password file cleanup failed: ${state.hostCredentialCleanupError || 'absence not proven'}`,
        );
      }
      if (!pgpassCleanupOk) cleanupFailures.push('container PGPASSFILE cleanup failed');
      if (!state.stageCCleanupOk) cleanupFailures.push('Stage C bootstrap cleanup was not completed');

      const cleanupResult = f12Verify.emptyResult(runId);
      f12Verify.put(
        cleanupResult,
        'cleanup',
        f12Verify.category(
          status,
          [
            `dockerTrust=${JSON.stringify(state.dockerTrustEvidence || { status: 'NOT_RUN' })}`,
            `cleanupOwnership=${JSON.stringify({
              runId: ownership.receipt.runId,
              containerName: ownership.receipt.containerName,
              containerId: ownership.receipt.containerId,
              volumeName: ownership.receipt.volumeName,
              ownershipTokenSha256: ownership.receipt.ownershipTokenSha256,
            })}`,
            `resourceCleanup=${JSON.stringify({
              ownershipOk: state.resourceCleanup.ownershipOk,
              containerRemoved: state.resourceCleanup.containerRemoved,
              volumeRemoved: state.resourceCleanup.volumeRemoved,
              containerAbsent: state.resourceCleanup.containerAbsent,
              volumeAbsent: state.resourceCleanup.volumeAbsent,
            })}`,
            `prismaCleanup=${JSON.stringify(prismaCleanup)}`,
            `credentialCleanup=${JSON.stringify({
              hostPasswordFile: state.credentialCleanupOk,
              hostPasswordError: state.hostCredentialCleanupError,
              pgpassFiles: pgpassCleanupOk,
              count: state.pgpassCleanups.length,
            })}`,
            `fixtureReferenceCleanup=${JSON.stringify(fixtureReferenceCleanup)}`,
            `finalResidue=${JSON.stringify(state.residue || { status: 'NOT_RUN' })}`,
            `finalResidueCleanup=${JSON.stringify(residueCleanup)}`,
            `image=${PINNED_IMAGE}`,
          ],
          cleanupFailures,
          [container, volume],
        ),
      );

      const replayFailures = [];
      const replayEvidence = [];
      if (!state.prismaResult) {
        replayFailures.push('existing schema-sync verifier was not invoked');
      } else {
        replayEvidence.push(`exitCode=${state.prismaResult.status}`);
        replayEvidence.push(`version=package-lock pinned Prisma 6.4.0`);
        replayEvidence.push(`url=${JSON.stringify(urlMetadata)}`);
        replayEvidence.push(`shadowEvidence=${JSON.stringify(state.replayEvidence || {})}`);
        if (state.prismaResult.status !== 0) {
          replayFailures.push(`Prisma verifier exited with ${state.prismaResult.status}`);
        }
        if (!state.replayEvidence || !Array.isArray(state.replayEvidence.shadowSchemas)) {
          replayFailures.push('shadow schema replay identity was not captured');
        }
        const otpTables = state.replayEvidence?.otpTables || [];
        if (!otpTables.some((row) => String(row.schema || '').startsWith('jeasr_schema_sync_'))) {
          replayFailures.push('replay-side otp_send_attempts namespace was not proven distinct from public');
        }
      }
      const migrationReplayResult = f12Verify.emptyResult(runId);
      f12Verify.put(
        migrationReplayResult,
        'migration_replay',
        f12Verify.category(
          replayFailures.length ? 'FAIL' : 'PASS',
          replayEvidence,
          replayFailures,
          ['scripts/verify-schema-sync.js'],
        ),
      );

      if (state.failure && !state.stageCSqlResult) {
        const stageCResult = f12Verify.emptyResult(runId);
        f12Verify.put(
          stageCResult,
          'stage_c_lifecycle',
          f12Verify.category(
            'FAIL',
            [JSON.stringify(state.stageCEvidence || {})],
            [state.failure.message || String(state.failure)],
          ),
        );
        phaseResults.push(stageCResult);
      }

      if (state.preStageResult) phaseResults.push(state.preStageResult);
      if (state.stageCSqlResult) phaseResults.push(state.stageCSqlResult);
      if (state.postStageResult) phaseResults.push(state.postStageResult);
      if (state.runtimeResult) phaseResults.push(state.runtimeResult);
      phaseResults.push(migrationReplayResult, cleanupResult);

      const merged = f12Verify.mergeResults(phaseResults);
      merged.runId = runId;
      merged.harness = {
        image: PINNED_IMAGE,
        imageTag: PINNED_IMAGE_TAG,
        container,
        volume,
        hostPort,
        databaseUrlMetadata: urlMetadata,
        dockerTrust: state.dockerTrustEvidence,
        stageACommitted: state.stageACommitted,
        stageCAttempted: state.stageCStarted,
        stageCCleanupCompleted: state.stageCCleanupCompleted,
        stageCVerificationCompleted: state.stageCVerificationCompleted,
        stageCCompletionReason: state.stageCCompletionReason,
        stageCEvidence: state.stageCEvidence,
        prisma: state.prismaResult,
        prismaCleanup,
        replayEvidence: state.replayEvidence,
        fixtureReference: state.fixtureResult
          ? {
              database: state.fixtureResult.referenceDatabase,
              cleanup: state.fixtureResult.referenceCleanup,
            }
          : null,
        finalResidue: state.residue,
        finalResidueEvaluation: residueCleanup,
        pgpassCleanups: state.pgpassCleanups,
        cleanupOwnership: {
          runId: ownership.receipt.runId,
          containerName: ownership.receipt.containerName,
          containerId: ownership.receipt.containerId,
          volumeName: ownership.receipt.volumeName,
          ownershipToken: ownership.receipt.ownershipToken,
          ownershipTokenSha256: ownership.receipt.ownershipTokenSha256,
          createdAt: ownership.receipt.createdAt,
        },
        failedStep: state.failure ? state.failure.step || 'harness' : null,
        failure: state.failure ? redact()(state.failure.message || String(state.failure)) : null,
        steps,
      };
      return f12Verify.evaluateResult(merged);
    }
  }

  function emergencyCleanup(reason = 'signal') {
    const hostCleanup = runHostCredentialCleanup(state.hostPasswordFile);
    state.credentialCleanupOk = hostCleanup.ok;
    state.hostCredentialCleanupError = hostCleanup.error;
    if (stageCAfterIntermediateFailure(state)) {
      try {
        const stageScripts = provisioning.buildStageScriptsFromFile(
          provisioning.PROVISIONING_PATH,
          VERIFY_ROLE,
        );
        const stageCEmergency = psql(stageScripts.stageC, {
          name: `${reason}-stage-c-bootstrap-cleanup`,
          password: secrets[0],
          allowFailure: true,
        });
        const cleanupCompleted = stageCEmergency.status === 0 && !stageCEmergency.error;
        state.stageCStarted = true;
        state.stageCCleanupCompleted = cleanupCompleted;
        state.stageCVerificationCompleted = false;
        state.stageCCompletionReason = cleanupCompleted
          ? STAGE_C_REASON.CLEANUP_RETRY_AFTER_INTERMEDIATE_FAILURE
          : STAGE_C_REASON.CLEANUP_FAILED;
        state.stageCCleanupOk = cleanupCompleted;
      } catch {
        state.stageCCleanupCompleted = false;
        state.stageCVerificationCompleted = false;
        state.stageCCompletionReason = STAGE_C_REASON.CLEANUP_FAILED;
        state.stageCCleanupOk = false;
      }
    }
    const cleanup = runDockerCleanupSafely(() => safeDestroyOwnedResources(reason), reason);
    state.databaseAccessible = false;
    return {
      runId,
      container,
      volume,
      hostCredentialCleanupOk: hostCleanup.ok,
      hostCredentialCleanupError: hostCleanup.error,
      ownershipOk: cleanup.ownershipOk,
      containerRemoved: cleanup.containerRemoved,
      volumeRemoved: cleanup.volumeRemoved,
      containerAbsent: cleanup.containerAbsent,
      volumeAbsent: cleanup.volumeAbsent,
      failures: [
        ...cleanup.failures,
        ...(hostCleanup.ok ? [] : [hostCleanup.error]),
      ],
    };
  }

  return {
    runId,
    container,
    volume,
    receipt: ownership.receipt,
    run,
    emergencyCleanup,
  };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    if (key === 'help' || key === 'cleanup-stale') {
      out[key] = true;
      continue;
    }
    out[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
    if (out[key] !== true) i += 1;
  }
  return out;
}

function dockerList(trust, args, name, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const result = support.runDocker(trust, args, {
    cwd: REPO_ROOT,
    env: process.env,
    timeoutMs,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`${name} failed: ${result.stderr || result.error?.message || result.status}`);
  }
  return String(result.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

async function cleanupStale(options = {}) {
  const receiptPath = options.receiptPath;
  const runId = options.runId;
  const errors = [];
  let receipt = null;
  let validation = { ok: false, failures: ['cleanup receipt was not supplied'] };

  if (typeof receiptPath !== 'string' || typeof runId !== 'string' || runId === '') {
    errors.push('--cleanup-receipt and --cleanup-run-id are both required');
  } else {
    try {
      receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8'));
      validation = support.validateOwnershipReceipt(receipt, runId);
      errors.push(...validation.failures);
    } catch (error) {
      errors.push(`could not read ownership receipt: ${error && error.message ? error.message : String(error)}`);
    }
  }
  if (!validation.ok || !receipt) {
    return {
      status: 'FAIL',
      deletedNothing: true,
      receipt: null,
      discoveredContainers: [],
      discoveredVolumes: [],
      removed: { containers: [], volumes: [] },
      refusedUnowned: [],
      residue: [],
      errors,
    };
  }

  const prefixes = staleResourcePrefixes();
  let trust;
  try {
    trust = support.validateDockerTrust({
      dockerPath: options.dockerPath,
      contextName: options.dockerContext,
      env: process.env,
      cwd: REPO_ROOT,
      timeoutMs: options.timeoutMs || DEFAULT_TIMEOUT_MS,
    });
  } catch (error) {
    return {
      status: 'FAIL',
      deletedNothing: true,
      receipt: receiptSummary(receipt),
      errors: [`Docker trust preflight failed: ${error.message || String(error)}`],
    };
  }

  const discoveredContainers = dockerList(
    trust,
    ['ps', '-a', '--filter', `name=^/${prefixes.container}`, '--format', '{{.Names}}'],
    'list-stale-containers',
    options.timeoutMs,
  );
  const discoveredVolumes = dockerList(
    trust,
    ['volume', 'ls', '--filter', `name=^${prefixes.volume}`, '--format', '{{.Name}}'],
    'list-stale-volumes',
    options.timeoutMs,
  );

  const removed = { containers: [], volumes: [] };
  const refusedUnowned = [];
  const residue = [];

  for (const name of discoveredContainers) {
    const observation = support.inspectResource(trust, 'container', name, {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs,
    });
    const eligibility = cleanupCandidateEligibility('container', observation, receipt);
    if (!eligibility.ok) {
      refusedUnowned.push({ kind: 'container', name, failures: eligibility.failures });
      continue;
    }
    const result = support.runDocker(trust, ['rm', '-f', receipt.containerId || name], {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs,
    });
    if (result.error || result.status !== 0) {
      errors.push(`container ${name}: ${result.stderr || result.error?.message || result.status}`);
      continue;
    }
    removed.containers.push(name);
    const after = support.inspectResource(trust, 'container', name, {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs,
    });
    if (after.state !== 'ABSENT') residue.push({ kind: 'container', name, state: after.state });
  }

  for (const name of discoveredVolumes) {
    const observation = support.inspectResource(trust, 'volume', name, {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs,
    });
    const eligibility = cleanupCandidateEligibility('volume', observation, receipt);
    if (!eligibility.ok) {
      refusedUnowned.push({ kind: 'volume', name, failures: eligibility.failures });
      continue;
    }
    const result = support.runDocker(trust, ['volume', 'rm', '-f', name], {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs,
    });
    if (result.error || result.status !== 0) {
      errors.push(`volume ${name}: ${result.stderr || result.error?.message || result.status}`);
      continue;
    }
    removed.volumes.push(name);
    const after = support.inspectResource(trust, 'volume', name, {
      cwd: REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs,
    });
    if (after.state !== 'ABSENT') residue.push({ kind: 'volume', name, state: after.state });
  }

  if (refusedUnowned.length) errors.push('one or more prefix candidates lacked exact ownership proof');
  if (residue.length) errors.push('one or more exact resources remain after stale cleanup');
  return {
    status: errors.length ? 'FAIL' : 'PASS',
    deletedNothing: false,
    receipt: receiptSummary(receipt),
    prefixes,
    discoveredContainers,
    discoveredVolumes,
    removed,
    refusedUnowned,
    residue,
    errors,
  };
}

function receiptSummary(receipt) {
  if (!receipt) return null;
  return {
    runId: receipt.runId,
    containerName: receipt.containerName,
    containerId: receipt.containerId,
    volumeName: receipt.volumeName,
    ownershipTokenSha256: receipt.ownershipTokenSha256,
    createdAt: receipt.createdAt,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(
      [
        'Usage:',
        '  node scripts/f12-disposable-cluster-harness.js --receipt-out FILE [--run-id ID] [--out FILE]',
        '    [--docker-path PATH] [--docker-context NAME]',
        '  node scripts/f12-disposable-cluster-harness.js --cleanup-stale',
        '    --cleanup-receipt FILE --cleanup-run-id ID [--docker-path PATH] [--docker-context NAME]',
        '',
        'Requires no DATABASE_URL; the harness generates disposable credentials.',
        'The pinned image is documented in docs/F12_SCHEMA_VERIFICATION.md.',
        '',
      ].join('\n'),
    );
    return;
  }
  if (args['cleanup-stale']) {
    const result = await cleanupStale({
      receiptPath: args['cleanup-receipt'],
      runId: args['cleanup-run-id'],
      dockerPath: args['docker-path'],
      dockerContext: args['docker-context'],
    });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (result.status !== 'PASS') process.exitCode = 1;
    return;
  }

  if (
    typeof args['receipt-out'] !== 'string' ||
    args['receipt-out'] === '' ||
    args['receipt-out'] === true
  ) {
    throw new Error('--receipt-out FILE is required before any Docker mutation');
  }

  const harness = createHarness({
    runId: typeof args['run-id'] === 'string' ? args['run-id'] : undefined,
    dockerPath: args['docker-path'],
    dockerContext: args['docker-context'],
  });
  fs.writeFileSync(
    args['receipt-out'],
    `${JSON.stringify(harness.receipt, null, 2)}\n`,
    { encoding: 'utf8', flag: 'wx', mode: 0o600 },
  );
  const onSignal = (signal) => {
    const cleanup = harness.emergencyCleanup(`signal-${signal.toLowerCase()}`);
    process.stderr.write(
      `${JSON.stringify({
        interrupted: signal,
        cleanup,
        staleRecovery: 'node scripts/f12-disposable-cluster-harness.js --cleanup-stale --cleanup-receipt FILE --cleanup-run-id ID',
      })}\n`,
    );
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  process.once('SIGINT', () => onSignal('SIGINT'));
  process.once('SIGTERM', () => onSignal('SIGTERM'));
  process.once('SIGHUP', () => onSignal('SIGHUP'));

  const result = await harness.run();
  const text = `${JSON.stringify(result, null, 2)}\n`;
  if (typeof args.out === 'string') fs.writeFileSync(args.out, text);
  process.stdout.write(text);
  if (result.overall !== 'PASS') process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error && error.message ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  PINNED_IMAGE,
  PINNED_IMAGE_TAG,
  CONTAINER_PREFIX,
  VOLUME_PREFIX,
  DATABASE_NAME,
  VERIFY_ROLE,
  StepFailure,
  STAGE_C_REASON,
  buildDatabaseUrl,
  assertLoopbackDisposableUrl,
  assertRunId,
  stageCAfterIntermediateFailure,
  cleanupStatus,
  hostCredentialCleanupStatus,
  runHostCredentialCleanup,
  runDockerCleanupSafely,
  noClusterReuse,
  staleResourcePrefixes,
  cleanupCandidateEligibility,
  randomSchemaEnumerationStatus,
  immediateEnumerationRequired,
  randomSchemaEnumerationQuery,
  parseJsonContractResult,
  randomSchemaEnumerationOutcome,
  enumerateRandomSchemasWith,
  ddlEvidenceCleanupStatus,
  ddlEvidenceRemovalOutcome,
  prismaCleanupStatus,
  referenceDatabaseCleanupStatus,
  finalResidueQuery,
  finalResidueOutcome,
  captureFinalResidueWith,
  finalResidueCleanupStatus,
  stageCGateResult,
  createHarness,
  cleanupStale,
  parseArgs,
};
