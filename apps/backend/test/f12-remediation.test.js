'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');

const support = require('../scripts/f12-docker-support');
const fixture = require('../scripts/apply-f12-public-fixture');
const provisioning = require('../scripts/f12-provisioning-parameterizer');
const harness = require('../scripts/f12-disposable-cluster-harness');
const verifier = require('../scripts/verify-f12-dedicated-schema');
const schemaSync = require('../scripts/verify-schema-sync');

const BACKEND_ROOT = path.resolve(__dirname, '..');

function fakeTrust() {
  return {
    executable: '/fake/docker',
    contextName: 'verified-local',
    endpoint: 'npipe:////./pipe/docker_engine',
    endpointScheme: 'npipe',
    daemon: { serverVersion: '24.0.0', osType: 'linux' },
  };
}

function firstFailure(result, fragment) {
  assert.ok(
    (result.failures || []).some((line) => line.includes(fragment)),
    `expected failure containing ${fragment}, got ${JSON.stringify(result.failures)}`,
  );
}

test('static contract parsing accepts the protected files', () => {
  const result = verifier.verifyStaticContract();
  assert.equal(result.ok, true, result.failures.join('\n'));
  assert.ok(result.evidence.some((line) => line.includes('protected manifest hash')));
});

test('provisioning parameterizer splits stages and substitutes only in memory', () => {
  const source = fs.readFileSync(provisioning.PROVISIONING_PATH, 'utf8');
  const stages = provisioning.buildStageScripts(source, harness.VERIFY_ROLE);
  assert.equal(stages.migrationRole, harness.VERIFY_ROLE);
  assert.ok(stages.stageA.includes('STAGE A - BOOTSTRAP PROVISIONING'));
  assert.ok(stages.stageB.includes('STAGE B - DEFiner-side OTP TABLE PRIVILEGE GRANT'));
  assert.ok(stages.stageC.includes('STAGE C - BOOTSTRAP CLEANUP'));
  assert.ok(!stages.stageA.includes('<migration_identity>'));
  assert.ok(!stages.stageC.includes('<migration_identity>'));
  assert.ok(stages.stageA.includes(`'${harness.VERIFY_ROLE}'`));
  assert.ok(stages.stageC.includes(`'${harness.VERIFY_ROLE}'`));
  assert.equal(source.includes("'<migration_identity>'"), true);
});

test('exact expected role and privilege configuration', () => {
  assert.equal(harness.VERIFY_ROLE, 'jeasr_f12_verify_migration_login');
  assert.equal(verifier.OWNER_ROLE, 'jeasr_resend_webhook_ingestor');
  assert.equal(verifier.RUNTIME_ROLE, 'jeasr_resend_webhook_login');
  assert.deepEqual(verifier.APPROVED_SELECT_COLUMNS.slice().sort(), [
    'attempt_id',
    'correlation_token',
    'owner_id',
    'provider_account_id',
    'provider_message_id',
    'purpose',
    'state',
    'fencing_generation',
  ].sort());
  assert.deepEqual(verifier.APPROVED_UPDATE_COLUMNS.slice().sort(), [
    'provider_message_id',
    'updated_at',
  ].sort());

  const base = {
    rolsuper: false,
    rolcreaterole: false,
    rolcreatedb: false,
    rolbypassrls: false,
    rolinherit: false,
    rolreplication: false,
  };
  const rows = [
    { rolname: verifier.VERIFY_ROLE, rolcanlogin: true, ...base },
    { rolname: verifier.OWNER_ROLE, rolcanlogin: false, ...base },
    { rolname: verifier.RUNTIME_ROLE, rolcanlogin: true, ...base },
  ];
  assert.deepEqual(checkRoleFailures(rows), []);
  assert.ok(checkRoleFailures(rows.map((row) => (
    row.rolname === verifier.OWNER_ROLE ? { ...row, rolcanlogin: true } : row
  ))).some((failure) => failure.includes('NOLOGIN')));
});

function checkRoleFailures(rows) {
  const failures = [];
  verifier.checkRoleAttributes(rows, failures);
  return failures;
}

test('structured result schema exposes all categories and fails until PASS', () => {
  const result = verifier.emptyResult('f12-test');
  assert.deepEqual(Object.keys(result).filter((key) => verifier.CATEGORIES.includes(key)), verifier.CATEGORIES);
  assert.equal(verifier.overallStatus(result), 'FAIL');
  assert.equal(verifier.evaluateResult(result).overall, 'FAIL');
});

test('missing category and NOT_RUN are never overall success', () => {
  const missing = verifier.emptyResult('f12-test');
  delete missing.cleanup;
  assert.equal(verifier.overallStatus(missing), 'FAIL');

  const notRun = verifier.emptyResult('f12-test');
  for (const name of verifier.CATEGORIES) {
    notRun[name] = verifier.category('PASS', ['ok'], [], []);
  }
  notRun.runtime_behavior = verifier.category('NOT_RUN', ['skipped'], [], []);
  assert.equal(verifier.overallStatus(notRun), 'FAIL');
});

test('mergeResults ignores phase placeholders but preserves explicit NOT_RUN', () => {
  const real = verifier.emptyResult('f12-test');
  verifier.put(real, 'catalog_invariants', verifier.category('PASS', ['real evidence'], [], []));
  const placeholder = verifier.emptyResult('f12-test');
  const merged = verifier.mergeResults([real, placeholder]);
  assert.equal(merged.catalog_invariants.status, 'PASS');
  assert.deepEqual(merged.catalog_invariants.evidence, ['real evidence']);

  const skipped = verifier.emptyResult('f12-test');
  verifier.put(
    skipped,
    'runtime_behavior',
    verifier.category('NOT_RUN', ['skipped by strict gate'], ['gate failure'], []),
  );
  const mergedSkip = verifier.mergeResults([skipped]);
  assert.equal(mergedSkip.runtime_behavior.status, 'NOT_RUN');
  assert.deepEqual(mergedSkip.runtime_behavior.evidence, ['skipped by strict gate']);
  assert.equal(verifier.overallStatus(mergedSkip), 'FAIL');
});

test('multiple simultaneous failures are preserved independently', () => {
  const first = verifier.emptyResult('f12-test');
  verifier.put(first, 'catalog_invariants', verifier.category('FAIL', ['a'], ['catalog broken'], []));
  verifier.put(first, 'migration_replay', verifier.category('PASS', ['b'], [], []));
  const second = verifier.emptyResult('f12-test');
  verifier.put(second, 'catalog_invariants', verifier.category('PASS', ['c'], [], []));
  verifier.put(second, 'migration_replay', verifier.category('FAIL', ['d'], ['diff failed'], []));
  const merged = verifier.mergeResults([first, second]);
  assert.equal(merged.catalog_invariants.status, 'FAIL');
  assert.equal(merged.migration_replay.status, 'FAIL');
  assert.ok(merged.catalog_invariants.failures.includes('catalog broken'));
  assert.ok(merged.migration_replay.failures.includes('diff failed'));
  assert.equal(verifier.overallStatus(merged), 'FAIL');
});

const allCleanupFlags = {
  containerRemoved: true,
  volumeRemoved: true,
  containerAbsent: true,
  volumeAbsent: true,
  ownershipOk: true,
  prismaCleanupOk: true,
  referenceCleanupOk: true,
  ddlEvidenceRemoved: true,
  credentialCleanupOk: true,
  pgpassCleanupOk: true,
  residueCleanupOk: true,
  stageCCleanupOk: true,
};

test('cleanup requires every destruction, ownership, credential, and residue proof', () => {
  assert.equal(harness.cleanupStatus(allCleanupFlags), 'PASS');
  for (const key of Object.keys(allCleanupFlags)) {
    assert.equal(
      harness.cleanupStatus({ ...allCleanupFlags, [key]: false }),
      'FAIL',
      `${key} failure must fail cleanup`,
    );
  }
});

test('cleanup-stale startup argument is parsed and read through its hyphenated key', () => {
  const enabled = harness.parseArgs([
    '--cleanup-stale',
    '--cleanup-receipt',
    'receipt.json',
    '--cleanup-run-id',
    'f12-test-run',
  ]);
  assert.equal(enabled['cleanup-stale'], true);
  assert.equal(enabled['cleanup-receipt'], 'receipt.json');
  assert.equal(enabled['cleanup-run-id'], 'f12-test-run');

  const disabled = harness.parseArgs(['--receipt-out', 'receipt.json']);
  assert.equal(disabled['cleanup-stale'], undefined);

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  assert.match(source, /if \(args\[['"]cleanup-stale['"]\]\) \{/);
  assert.doesNotMatch(source, /args\.cleanup-stale/);
});

test('Stage C is attempted only after a committed Stage A before any Stage C attempt', () => {
  assert.equal(harness.stageCAfterIntermediateFailure({
    stageACommitted: true,
    stageCStarted: false,
    databaseAccessible: true,
  }), true);
  assert.equal(harness.stageCAfterIntermediateFailure({
    stageACommitted: true,
    stageCStarted: true,
    databaseAccessible: true,
  }), false);
  assert.equal(harness.stageCAfterIntermediateFailure({
    stageACommitted: true,
    stageCStarted: false,
    databaseAccessible: false,
  }), false);
  assert.equal(harness.stageCAfterIntermediateFailure({
    stageACommitted: false,
    stageCStarted: false,
    databaseAccessible: true,
  }), false);
});

test('strict Stage C gate requires SQL success and all post-Stage-C categories', () => {
  const post = verifier.emptyResult('f12-test');
  for (const name of ['stage_c_lifecycle', 'catalog_invariants', 'acl_invariants']) {
    verifier.put(post, name, verifier.category('PASS', ['ok'], [], []));
  }
  const gate = harness.stageCGateResult({
    stageACommitted: true,
    stageCSqlOk: true,
    postStageResult: post,
  });
  assert.equal(gate.ok, true);
  firstFailure(harness.stageCGateResult({
    stageACommitted: false,
    stageCSqlOk: true,
    postStageResult: post,
  }), 'Stage A did not commit');
  firstFailure(harness.stageCGateResult({
    stageACommitted: true,
    stageCSqlOk: false,
    postStageResult: post,
  }), 'Stage C SQL');
  const notRunPost = verifier.emptyResult('f12-test');
  verifier.put(notRunPost, 'stage_c_lifecycle', verifier.category('NOT_RUN', ['not run'], [], []));
  verifier.put(notRunPost, 'catalog_invariants', verifier.category('PASS', ['ok'], [], []));
  verifier.put(notRunPost, 'acl_invariants', verifier.category('PASS', ['ok'], [], []));
  firstFailure(harness.stageCGateResult({
    stageACommitted: true,
    stageCSqlOk: true,
    postStageResult: notRunPost,
  }), 'stage_c_lifecycle did not PASS');
});

test('no cluster reuse uses observed tri-state absence', () => {
  assert.equal(harness.noClusterReuse({
    containerObservation: { state: 'ABSENT' },
    volumeObservation: { state: 'ABSENT' },
  }), true);
  for (const state of ['EXISTS_OWNED', 'EXISTS_UNOWNED', 'UNKNOWN']) {
    assert.equal(harness.noClusterReuse({
      containerObservation: { state },
      volumeObservation: { state: 'ABSENT' },
    }), false);
    assert.equal(harness.noClusterReuse({
      containerObservation: { state: 'ABSENT' },
      volumeObservation: { state },
    }), false);
  }
  assert.deepEqual(harness.staleResourcePrefixes(), {
    container: 'f12-verify-',
    volume: 'f12pgdata-f12-verify-',
  });
});

test('disposable DATABASE_URL guard', () => {
  const url = harness.buildDatabaseUrl({
    host: '127.0.0.1',
    port: 54321,
    user: harness.VERIFY_ROLE,
    password: 'synthetic-not-a-secret',
    database: 'jeasr_test',
  });
  const metadata = harness.assertLoopbackDisposableUrl(url);
  assert.equal(metadata.host, '127.0.0.1');
  assert.equal(metadata.database, 'jeasr_test');
  assert.equal(metadata.username, harness.VERIFY_ROLE);
  assert.throws(() => harness.assertLoopbackDisposableUrl(harness.buildDatabaseUrl({
    host: 'db.production.example',
    port: 5432,
    user: harness.VERIFY_ROLE,
    password: 'x',
    database: 'jeasr_test',
  })), /not loopback/);
  assert.throws(() => harness.assertLoopbackDisposableUrl(harness.buildDatabaseUrl({
    host: '127.0.0.1',
    port: 5432,
    user: harness.VERIFY_ROLE,
    password: 'x',
    database: 'jeasr_prod',
  })), /not jeasr_test/);
  assert.throws(() => harness.assertLoopbackDisposableUrl(harness.buildDatabaseUrl({
    host: '127.0.0.1',
    port: 5432,
    user: 'jeasr_app_role',
    password: 'x',
    database: 'jeasr_test',
  })), /not jeasr_f12_verify_migration_login/);
});

test('fixture source hashes are verified exactly', () => {
  const live = fixture.verifySources();
  assert.equal(live.ok, true, JSON.stringify(live.checked));
  assert.equal(live.checked.length, 4);
});

test('fixture source hash mismatch is rejected', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f12-fixture-hash-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const source of fixture.FIXTURE_SOURCES) {
    const target = path.join(root, 'apps', 'backend', 'prisma', 'migrations', source.directory);
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(path.join(target, 'migration.sql'), `-- altered ${source.directory}\n`);
  }
  const result = fixture.verifySources(root);
  assert.equal(result.ok, false);
  assert.equal(result.checked.length, 4);
  assert.ok(result.checked.every((entry) => entry.ok === false));
});

test('unexpected pre-existing public objects are rejected', () => {
  const failures = fixture.detectUnexpectedPreexisting([
    'otp_send_attempts',
    'otp_send_attempts_fencing_trg',
  ]);
  assert.equal(failures.length, 2);
  assert.ok(failures.some((line) => line.includes('otp_send_attempts')));
  assert.ok(failures.some((line) => line.includes('otp_send_attempts_fencing_trg')));
});

test('exact fixture catalog shape mismatch is rejected', () => {
  const result = fixture.validateFixtureCatalog({});
  assert.equal(result.ok, false);
  for (const prefix of ['columns:', 'constraints:', 'indexes:', 'triggers:']) {
    assert.ok(result.failures.some((line) => line.startsWith(prefix)), prefix);
  }
});

function sampleCatalog() {
  return {
    schema: [{ schema_name: 'public', owner: 'pg_database_owner' }],
    table: [{ table_identity: 'public."otp_send_attempts"', owner: 'postgres' }],
    columns: [{ column_name: 'attempt_id', data_type: 'uuid', ordinal_position: 1 }],
    constraints: [{ conname: 'ck', contype: 'c', definition: 'CHECK (state IS NOT NULL)' }],
    indexes: [{ indexname: 'idx', definition: 'CREATE INDEX idx ON public.otp_send_attempts' }],
    triggers: [{ tgname: 'trg', definition: 'CREATE TRIGGER trg BEFORE UPDATE' }],
    functions: [{ function_identity: 'public.fn', definition: 'CREATE FUNCTION public.fn()' }],
  };
}

test('source-derived reference catalog comparison checks every section and definition', () => {
  const expected = sampleCatalog();
  const actual = JSON.parse(JSON.stringify(expected));
  assert.equal(fixture.compareCatalogs(actual, expected).ok, true);

  actual.constraints[0].definition = 'CHECK (state IS NULL)';
  const changed = fixture.compareCatalogs(actual, expected);
  assert.equal(changed.ok, false);
  firstFailure(changed, 'constraints/ck: definition mismatch');

  const missing = JSON.parse(JSON.stringify(expected));
  missing.triggers = [];
  const missingResult = fixture.compareCatalogs(missing, expected);
  assert.equal(missingResult.ok, false);
  firstFailure(missingResult, 'triggers: missing trg');

  const emptyReference = fixture.compareCatalogs(expected, {});
  assert.equal(emptyReference.ok, false);
  firstFailure(emptyReference, 'schema: unexpected public');

  const guardedFailures = [];
  const guarded = verifier.compareFixtureCatalog(expected, null, 'runtime fixture', guardedFailures);
  assert.equal(guarded.ok, false);
  assert.ok(guardedFailures.some((line) => line.includes('source-derived expected catalog')));
});

function completeFixtureCatalog() {
  const correlationDefinition =
    "CHECK ((correlation_token ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'::text))";
  return {
    schema: [{ schema_name: 'public', owner: 'pg_database_owner' }],
    table: [{
      table_identity: 'public."otp_send_attempts"',
      schema_name: 'public',
      table_name: 'otp_send_attempts',
      owner: 'postgres',
      relpersistence: 'p',
      relrowsecurity: false,
      relforcerowsecurity: false,
    }],
    columns: fixture.EXPECTED_COLUMNS.map(([column_name, data_type, is_nullable, column_default], index) => ({
      column_name,
      data_type,
      udt_name: data_type,
      is_nullable,
      column_default,
      ordinal_position: index + 1,
      description: null,
    })),
    constraints: fixture.EXPECTED_CONSTRAINTS.map((conname) => ({
      conname,
      contype: 'c',
      definition:
        conname === 'otp_send_attempts_correlation_token_format_ck'
          ? correlationDefinition
          : `CHECK (${conname} IS NOT NULL)`,
    })),
    indexes: fixture.EXPECTED_INDEXES.map((indexname) => ({
      indexname,
      definition: `CREATE INDEX ${indexname} ON public.otp_send_attempts`,
    })),
    triggers: fixture.EXPECTED_TRIGGERS.map((tgname) => ({
      tgname,
      definition: `CREATE TRIGGER ${tgname} BEFORE UPDATE ON public.otp_send_attempts FOR EACH ROW EXECUTE FUNCTION ${tgname.replace('_trg', '_fn')}()`,
    })),
    functions: [
      {
        function_identity: 'public.otp_send_attempts_fencing_fn()',
        definition: 'CREATE FUNCTION public.otp_send_attempts_fencing_fn()',
      },
      {
        function_identity: 'public.otp_send_attempts_identity_immutable_fn()',
        definition: 'CREATE FUNCTION public.otp_send_attempts_identity_immutable_fn()',
      },
    ],
  };
}

test('public fixture catalog parser accepts the object-shaped SQL contract', () => {
  const expected = completeFixtureCatalog();
  const publicCatalog = fixture.parseCatalogJsonOutput(JSON.stringify(expected), 'public catalog');
  const referenceCatalog = fixture.parseCatalogJsonOutput(JSON.stringify(expected), 'reference catalog');
  assert.deepEqual(publicCatalog, expected);
  assert.deepEqual(referenceCatalog, expected);

  const validation = fixture.validateFixtureCatalog(publicCatalog);
  assert.equal(validation.ok, true, validation.failures.join('\n'));
  const comparison = fixture.compareCatalogs(publicCatalog, referenceCatalog, 'public fixture');
  assert.equal(comparison.ok, true, comparison.failures.join('\n'));

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'apply-f12-public-fixture.js'),
    'utf8',
  );
  assert.equal(source.includes("CATALOG_QUERY, { json: true })[0] || {}"), false);
  assert.equal(source.includes("CATALOG_QUERY, {\n        jsonText: true,"), true);
  assert.equal(source.includes("CATALOG_QUERY, { jsonText: true })[0] || {}"), false);
});

test('public fixture catalog parser fails closed on missing, malformed, or unexpected shapes', () => {
  const complete = completeFixtureCatalog();
  for (const section of fixture.CATALOG_SECTIONS) {
    const missing = { ...complete };
    delete missing[section];
    assert.throws(
      () => fixture.parseCatalogJsonOutput(JSON.stringify(missing), 'public catalog'),
      new RegExp(`${section} must be an array`),
      `missing ${section} must fail`,
    );
  }
  assert.throws(
    () => fixture.parseCatalogJsonOutput('', 'public catalog'),
    /public catalog returned empty output/,
  );
  assert.throws(
    () => fixture.parseCatalogJsonOutput('{', 'public catalog'),
    /public catalog returned non-JSON output/,
  );
  assert.throws(
    () => fixture.parseCatalogJsonOutput(JSON.stringify([]), 'public catalog'),
    /public catalog must be a single JSON object/,
  );
  assert.throws(
    () => fixture.parseCatalogJsonOutput(JSON.stringify(null), 'reference catalog'),
    /reference catalog must be a single JSON object/,
  );
  assert.throws(
    () => fixture.parseCatalogJsonOutput(
      JSON.stringify({ ...complete, columns: {} }),
      'public catalog',
    ),
    /public catalog.columns must be an array/,
  );
  assert.throws(
    () => fixture.parseCatalogJsonOutput(
      `${JSON.stringify(complete)}\n${JSON.stringify(complete)}`,
      'public catalog',
    ),
    /public catalog returned non-JSON output/,
  );
});

test('public fixture catalog validation still enforces every catalog invariant', () => {
  const baseline = fixture.parseCatalogJsonOutput(
    JSON.stringify(completeFixtureCatalog()),
    'public catalog',
  );
  assert.equal(fixture.validateFixtureCatalog(baseline).ok, true);

  const invalidColumns = JSON.parse(JSON.stringify(baseline));
  invalidColumns.columns[0].data_type = 'integer';
  firstFailure(fixture.validateFixtureCatalog(invalidColumns), 'columns:');

  const invalidConstraints = JSON.parse(JSON.stringify(baseline));
  invalidConstraints.constraints = invalidConstraints.constraints.filter(
    (row) => row.conname !== 'otp_send_attempts_correlation_token_format_ck',
  );
  const constraintFailures = fixture.validateFixtureCatalog(invalidConstraints);
  firstFailure(constraintFailures, 'constraints: missing otp_send_attempts_correlation_token_format_ck');
  firstFailure(constraintFailures, 'constraints: correlation token UUIDv4 format predicate missing');

  const invalidIndexes = JSON.parse(JSON.stringify(baseline));
  invalidIndexes.indexes.pop();
  firstFailure(fixture.validateFixtureCatalog(invalidIndexes), 'indexes: missing');

  const invalidTriggers = JSON.parse(JSON.stringify(baseline));
  invalidTriggers.triggers.pop();
  firstFailure(fixture.validateFixtureCatalog(invalidTriggers), 'triggers: missing');

  const invalidTriggerFunction = JSON.parse(JSON.stringify(baseline));
  invalidTriggerFunction.triggers[0].definition = 'CREATE TRIGGER bad BEFORE UPDATE';
  firstFailure(
    fixture.validateFixtureCatalog(invalidTriggerFunction),
    'triggers: otp_send_attempts_fencing_trg does not call otp_send_attempts_fencing_fn',
  );

  const changedDefinition = JSON.parse(JSON.stringify(baseline));
  changedDefinition.indexes[0].definition = 'CREATE INDEX something_else';
  const definitionComparison = fixture.compareCatalogs(changedDefinition, baseline, 'public fixture');
  assert.equal(definitionComparison.ok, false);
  assert.ok(
    definitionComparison.failures.some((line) => line.includes('definition mismatch')),
    JSON.stringify(definitionComparison.failures),
  );
});

test('baseEnv strips Docker endpoint overrides even when supplied as extras', () => {
  const env = support.baseEnv(
    {
      PATH: '/bin',
      DOCKER_HOST: 'tcp://attacker:2375',
      DOCKER_CONTEXT: 'remote',
      DOCKER_TLS_VERIFY: '1',
      DOCKER_CERT_PATH: '/attacker',
    },
    {
      DOCKER_HOST: 'tcp://attacker-again:2375',
      DOCKER_CONTEXT: 'remote-again',
      DOCKER_API_VERSION: '9.99',
      KEEP_ME: 'yes',
    },
  );
  assert.equal(env.PATH, '/bin');
  assert.equal(env.KEEP_ME, 'yes');
  for (const key of support.DOCKER_OVERRIDE_KEYS) {
    assert.equal(Object.hasOwn(env, key), false, key);
  }
});

test('Docker executable resolution rejects ambiguity and non-absolute overrides', () => {
  assert.throws(
    () => support.resolveDockerExecutable({ dockerPath: 'docker', platform: 'linux' }),
    /absolute path/,
  );
  assert.throws(
    () => support.resolveDockerExecutable({
      platform: 'linux',
      runner: () => ({ status: 0, stdout: '/one/docker\n/two/docker\n', stderr: '' }),
      fsModule: { accessSync() {} },
    }),
    /ambiguous Docker executable/,
  );
  const resolved = support.resolveDockerExecutable({
    platform: 'linux',
    dockerPath: '/one/docker',
    fsModule: { existsSync: () => true, accessSync() {} },
  });
  assert.equal(resolved, '/one/docker');
});

test('local Docker endpoint classification accepts local transports only', () => {
  assert.equal(
    support.classifyLocalEndpoint('npipe:////./pipe/docker_engine').scheme,
    'npipe',
  );
  assert.equal(
    support.classifyLocalEndpoint('unix:///var/run/docker.sock', {
      fsModule: { existsSync: () => true },
    }).socketPath,
    '/var/run/docker.sock',
  );
  assert.throws(
    () => support.classifyLocalEndpoint('tcp://127.0.0.1:2375'),
    /refusing unverifiable\/non-local/,
  );
  assert.throws(
    () => support.classifyLocalEndpoint('ssh://user@host'),
    /refusing unverifiable\/non-local/,
  );
  assert.throws(
    () => support.classifyLocalEndpoint('unix:///missing/docker.sock', {
      fsModule: { existsSync: () => false },
    }),
    /does not exist/,
  );
});

function trustRunner(endpoint, daemon) {
  const calls = [];
  const runner = (command, args, options) => {
    calls.push({ command, args, env: options && options.env });
    if (args[0] === 'context' && args[1] === 'show') {
      return { status: 0, stdout: 'verified-local\n', stderr: '' };
    }
    if (args[0] === 'context' && args[1] === 'inspect') {
      return { status: 0, stdout: JSON.stringify(endpoint), stderr: '' };
    }
    if (args[2] === 'info') {
      return { status: 0, stdout: JSON.stringify(daemon), stderr: '' };
    }
    return { status: 0, stdout: '', stderr: '' };
  };
  return { calls, runner };
}

test('Docker trust preflight fails closed for remote or non-Linux daemons', () => {
  const common = {
    dockerPath: '/one/docker',
    platform: 'linux',
    fsModule: { existsSync: () => true, accessSync() {} },
    env: {
      PATH: '/bin',
      DOCKER_HOST: 'tcp://attacker:2375',
      DOCKER_CONTEXT: 'remote',
    },
  };
  const remote = trustRunner('tcp://1.2.3.4:2375', { ServerVersion: '24.0', OSType: 'linux' });
  assert.throws(
    () => support.validateDockerTrust({ ...common, runner: remote.runner }),
    /refusing unverifiable\/non-local/,
  );

  const windows = trustRunner('npipe:////./pipe/docker_engine', {
    ServerVersion: '24.0',
    OSType: 'windows',
  });
  assert.throws(
    () => support.validateDockerTrust({ ...common, runner: windows.runner }),
    /must be Linux/,
  );

  const valid = trustRunner('npipe:////./pipe/docker_engine', {
    ServerVersion: '24.0',
    OSType: 'linux',
  });
  const trust = support.validateDockerTrust({ ...common, runner: valid.runner });
  assert.equal(trust.contextName, 'verified-local');
  assert.equal(trust.endpointScheme, 'npipe');
  assert.equal(trust.daemon.serverVersion, '24.0');
  for (const call of valid.calls) {
    assert.equal(Object.hasOwn(call.env, 'DOCKER_HOST'), false);
    assert.equal(Object.hasOwn(call.env, 'DOCKER_CONTEXT'), false);
  }
});

test('all Docker commands are bound to the validated executable and context', () => {
  const calls = [];
  const runner = (command, args, options) => {
    calls.push({ command, args, env: options.env });
    return { status: 0, stdout: '[]', stderr: '' };
  };
  const result = support.runDocker(fakeTrust(), ['ps', '-a'], {
    runner,
    env: { PATH: '/bin', DOCKER_HOST: 'tcp://remote:2375' },
  });
  assert.equal(result.status, 0);
  assert.equal(calls[0].command, '/fake/docker');
  assert.deepEqual(calls[0].args, ['--context', 'verified-local', 'ps', '-a']);
  assert.equal(Object.hasOwn(calls[0].env, 'DOCKER_HOST'), false);
  assert.throws(
    () => support.dockerPrefix({ executable: '/fake/docker' }),
    /validated Docker trust/,
  );
});

test('production Docker runner uses the spawnSync command/args/options contract', () => {
  const calls = [];
  const runner = (command, args, options) => {
    calls.push({ command, args, options });
    return { status: 0, stdout: '[]', stderr: '', signal: null };
  };
  const result = support.runDocker(fakeTrust(), ['ps', '-a'], {
    runner,
    cwd: '/work',
    env: { PATH: '/bin', DOCKER_HOST: 'tcp://remote:2375' },
    envExtra: { DOCKER_TLS_VERIFY: '1' },
    timeoutMs: 1234,
    input: 'payload',
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, '/fake/docker');
  assert.deepEqual(calls[0].args, ['--context', 'verified-local', 'ps', '-a']);
  assert.equal(calls[0].options.cwd, '/work');
  assert.equal(calls[0].options.timeout, 1234);
  assert.equal(calls[0].options.input, 'payload');
  assert.equal(calls[0].options.encoding, 'utf8');
  assert.equal(calls[0].options.shell, false);
  assert.equal(Object.hasOwn(calls[0].options.env, 'DOCKER_HOST'), false);
  assert.equal(Object.hasOwn(calls[0].options.env, 'DOCKER_TLS_VERIFY'), false);
  assert.equal(result.status, 0);
  assert.equal(result.signal, null);

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-docker-support.js'),
    'utf8',
  );
  assert.match(source, /return runRaw\(options\.runner \|\| spawnSync, executable, dockerArgs, options\);/);
  assert.doesNotMatch(source, /\(options\.runner \|\| spawnSync\)\(\[\.\.\.prefix/);
});

test('Docker runner propagates spawn errors, non-zero status, and signal termination', () => {
  const spawnError = Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' });
  const spawnFailure = support.runDocker(fakeTrust(), ['ps'], {
    runner: () => ({ status: null, stdout: '', stderr: '', error: spawnError, signal: null }),
  });
  assert.equal(spawnFailure.status, null);
  assert.equal(spawnFailure.error, spawnError);
  assert.equal(spawnFailure.signal, null);

  const nonZero = support.runDocker(fakeTrust(), ['ps'], {
    runner: () => ({ status: 1, stdout: '', stderr: 'permission denied', signal: null }),
  });
  assert.equal(nonZero.status, 1);
  assert.equal(nonZero.stderr, 'permission denied');

  const signaled = support.runDocker(fakeTrust(), ['ps'], {
    runner: () => ({ status: null, stdout: '', stderr: '', signal: 'SIGTERM' }),
  });
  assert.equal(signaled.status, null);
  assert.equal(signaled.signal, 'SIGTERM');
});

test('ownership receipts bind run ID, names, token hash, and container ID', () => {
  const runId = 'manual-001';
  const ownership = support.createRunOwnership(
    runId,
    `f12-verify-${runId}`,
    `f12pgdata-f12-verify-${runId}`,
  );
  assert.equal(support.validateOwnershipReceipt(ownership.receipt, runId).ok, true);
  const tampered = {
    ...ownership.receipt,
    ownershipTokenSha256: '0'.repeat(64),
  };
  firstFailure(support.validateOwnershipReceipt(tampered, runId), 'ownership token hash mismatch');
  firstFailure(support.validateOwnershipReceipt(ownership.receipt, 'other'), 'run ID mismatch');
  tampered.containerId = 'short';
  firstFailure(support.validateOwnershipReceipt(tampered, runId), 'container ID is malformed');
});

function ownedObservation(receipt, kind) {
  const labels = support.ownershipLabels(receipt);
  if (kind === 'container') {
    return {
      state: 'EXISTS',
      object: { Name: receipt.containerName, Id: receipt.containerId, Config: { Labels: labels } },
    };
  }
  return {
    state: 'EXISTS',
    object: { Name: receipt.volumeName, Labels: labels },
  };
}

test('ownership proof fails closed for label, identity, and tri-state mismatches', () => {
  const receipt = support.createRunOwnership(
    'manual-002',
    'f12-verify-manual-002',
    'f12pgdata-f12-verify-manual-002',
  ).receipt;
  receipt.containerId = 'a'.repeat(64);
  assert.deepEqual(support.ownershipFailuresForObservation('container', ownedObservation(receipt, 'container'), receipt), []);
  assert.deepEqual(support.ownershipFailuresForObservation('volume', ownedObservation(receipt, 'volume'), receipt), []);

  const badLabels = ownedObservation(receipt, 'container');
  badLabels.object.Config.Labels['jeasr.f12.run-id'] = 'someone-else';
  firstFailure(
    { failures: support.ownershipFailuresForObservation('container', badLabels, receipt) },
    'ownership label mismatch',
  );
  const badId = ownedObservation(receipt, 'container');
  badId.object.Id = 'b'.repeat(64);
  firstFailure(
    { failures: support.ownershipFailuresForObservation('container', badId, receipt) },
    'container ID differs',
  );
  firstFailure(
    { failures: support.ownershipFailuresForObservation('container', { state: 'UNKNOWN' }, receipt) },
    'not an existing resource',
  );

  assert.equal(harness.cleanupCandidateEligibility('container', ownedObservation(receipt, 'container'), receipt).ok, true);
  assert.equal(harness.cleanupCandidateEligibility('volume', ownedObservation(receipt, 'volume'), receipt).ok, true);
  assert.equal(harness.cleanupCandidateEligibility('volume', { state: 'UNKNOWN' }, receipt).ok, false);
  assert.equal(harness.cleanupCandidateEligibility('volume', { state: 'ABSENT' }, receipt).ok, false);
  const unowned = ownedObservation(receipt, 'volume');
  unowned.object.Labels = {};
  assert.equal(harness.cleanupCandidateEligibility('volume', unowned, receipt).ok, false);
});

test('Docker inspection distinguishes ABSENT, EXISTS, and UNKNOWN', () => {
  const trust = fakeTrust();
  const runner = (command, args) => {
    assert.equal(command, '/fake/docker');
    const name = args[4];
    if (name === 'missing') return { status: 1, stdout: '', stderr: 'Error: No such container: missing' };
    if (name === 'broken') return { status: 0, stdout: '{not-json', stderr: '' };
    if (name === 'error') return { status: 1, stdout: '', stderr: 'daemon unavailable' };
    return { status: 0, stdout: JSON.stringify({ Name: name }), stderr: '' };
  };
  assert.equal(support.inspectResource(trust, 'container', 'missing', { runner }).state, 'ABSENT');
  assert.equal(support.inspectResource(trust, 'container', 'exists', { runner }).state, 'EXISTS');
  assert.equal(support.inspectResource(trust, 'volume', 'broken', { runner }).state, 'UNKNOWN');
  assert.equal(support.inspectResource(trust, 'volume', 'error', { runner }).state, 'UNKNOWN');
  assert.throws(
    () => support.inspectResource(trust, 'image', 'x', { runner }),
    /unsupported inspect kind/,
  );
});

test('credentials are never placed in process arguments', () => {
  const secret = 'synthetic-secret-value';
  assert.equal(support.containsSecretInArgs(['--env', 'POSTGRES_PASSWORD=synthetic-secret-value'], [secret]), true);
  assert.equal(support.containsSecretInArgs(['--env-file', '/tmp/jeasr-f12.env'], [secret]), false);
  assert.throws(
    () => support.assertNoSecretInArgs(['--env', `POSTGRES_PASSWORD=${secret}`], [secret]),
    /refusing to place a credential/,
  );
  assert.equal(support.assertNoSecretInArgs(['psql', '-U', 'postgres'], [secret]), true);
});

function credentialFsError(code, message = code) {
  return Object.assign(new Error(message), { code });
}

function credentialFsFixture() {
  const files = new Map();
  const fsModule = {
    writeFileSync(filePath, content, options) {
      files.set(filePath, { content, options });
    },
    statSync(filePath) {
      if (!files.has(filePath)) throw credentialFsError('ENOENT');
      return { mode: 0o100600 };
    },
    lstatSync(filePath) {
      if (!files.has(filePath)) throw credentialFsError('ENOENT');
      return { mode: 0o100600 };
    },
    unlinkSync(filePath) {
      if (!files.has(filePath)) throw credentialFsError('ENOENT');
      files.delete(filePath);
    },
  };
  return { files, fsModule };
}

function createFakeHostFile(fsModule, password = 'synthetic-host-password') {
  return support.createHostPasswordFile({
    password,
    runId: 'manual-003',
    role: 'postgres',
    tempRoot: '/tmp',
    platform: 'posix',
    fsModule,
    runner: () => ({ status: 0, stdout: '', stderr: '' }),
  });
}

test('host password files are isolated, removed, and never need password argv', () => {
  const { files, fsModule } = credentialFsFixture();
  const calls = [];
  const file = support.createHostPasswordFile({
    password: 'synthetic-host-password',
    runId: 'manual-003',
    role: 'postgres',
    tempRoot: '/tmp',
    platform: 'posix',
    fsModule,
    runner: () => {
      calls.push('unexpected-runner-call');
      return { status: 0, stdout: '', stderr: '' };
    },
  });
  const stored = files.get(file.path);
  assert.equal(stored.content, 'POSTGRES_PASSWORD=synthetic-host-password\n');
  assert.equal(stored.options.mode, 0o600);
  assert.equal(stored.options.flag, 'wx');
  assert.deepEqual(calls, []);
  const cleanup = file.cleanup();
  assert.equal(cleanup.removed, true);
  assert.equal(cleanup.error, null);
  assert.equal(files.has(file.path), false);
});

test('host password cleanup proves absence and is idempotent when already absent', () => {
  const { files, fsModule } = credentialFsFixture();
  const file = createFakeHostFile(fsModule);
  const first = file.cleanup();
  assert.equal(first.removed, true);
  assert.equal(first.error, null);
  const second = file.cleanup();
  assert.equal(second.removed, true);
  assert.equal(second.error, null);
  assert.equal(files.has(file.path), false);
});

test('failed unlink with file still present fails helper and harness credential cleanup', () => {
  const password = 'synthetic-host-password-eprem';
  const { files, fsModule } = credentialFsFixture();
  fsModule.unlinkSync = () => {
    throw credentialFsError('EPERM', `cannot unlink credential containing ${password}`);
  };
  const file = createFakeHostFile(fsModule, password);
  const result = file.cleanup();
  assert.equal(result.removed, false);
  assert.equal(result.error, 'EPERM');
  assert.equal(files.has(file.path), true);
  const status = harness.hostCredentialCleanupStatus(result);
  assert.equal(status.ok, false);
  assert.equal(
    harness.cleanupStatus({ ...allCleanupFlags, credentialCleanupOk: status.ok }),
    'FAIL',
  );
});

test('uncertain post-delete inspection fails closed', () => {
  const { fsModule } = credentialFsFixture();
  fsModule.lstatSync = () => {
    throw credentialFsError('EACCES', 'inspection unavailable');
  };
  const file = createFakeHostFile(fsModule);
  const result = file.cleanup();
  assert.equal(result.removed, false);
  assert.equal(result.error, 'EACCES');
  const status = harness.hostCredentialCleanupStatus(result);
  assert.equal(status.ok, false);
  assert.equal(
    harness.cleanupStatus({ ...allCleanupFlags, credentialCleanupOk: status.ok }),
    'FAIL',
  );
});

test('credential cleanup failures do not expose password or file contents', () => {
  const password = 'TopSecretHostPassword_2026!';
  const { fsModule } = credentialFsFixture();
  fsModule.unlinkSync = () => {
    throw credentialFsError('EACCES', `POSTGRES_PASSWORD=${password} could not be removed`);
  };
  const file = createFakeHostFile(fsModule, password);
  const result = file.cleanup();
  const status = harness.hostCredentialCleanupStatus(result);
  const text = `${JSON.stringify(result)}\n${JSON.stringify(status)}`;
  assert.equal(result.removed, false);
  assert.equal(text.includes(password), false);
  assert.equal(text.includes('POSTGRES_PASSWORD='), false);
  assert.equal(
    harness.cleanupStatus({ ...allCleanupFlags, credentialCleanupOk: status.ok }),
    'FAIL',
  );
});

test('a Docker cleanup exception cannot prevent exact host credential cleanup', () => {
  const { files, fsModule } = credentialFsFixture();
  const file = createFakeHostFile(fsModule);
  const host = harness.runHostCredentialCleanup(file);
  const docker = harness.runDockerCleanupSafely(() => {
    throw new Error('daemon trust unavailable');
  }, 'signal-test');
  assert.equal(host.ok, true);
  assert.equal(host.error, null);
  assert.equal(files.has(file.path), false);
  assert.equal(docker.ownershipOk, false);
  assert.equal(docker.containerRemoved, false);
  assert.equal(docker.volumeRemoved, false);
  assert.equal(docker.containerAbsent, false);
  assert.equal(docker.volumeAbsent, false);
  assert.ok(docker.failures.some((line) => line.includes('DOCKER_CLEANUP_THREW')));
  assert.equal(
    harness.cleanupStatus({
      ...allCleanupFlags,
      containerRemoved: docker.containerRemoved,
      volumeRemoved: docker.volumeRemoved,
      containerAbsent: docker.containerAbsent,
      volumeAbsent: docker.volumeAbsent,
      ownershipOk: docker.ownershipOk,
      credentialCleanupOk: host.ok,
    }),
    'FAIL',
  );

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  const firstHostCleanup = source.indexOf(
    'const hostCleanup = runHostCredentialCleanup(state.hostPasswordFile);',
  );
  const resourceCleanup = source.indexOf('state.resourceCleanup = runDockerCleanupSafely(');
  const secondHostCleanup = source.indexOf(
    'const hostCleanup = runHostCredentialCleanup(state.hostPasswordFile);',
    firstHostCleanup + 1,
  );
  assert.ok(firstHostCleanup >= 0);
  assert.ok(resourceCleanup > firstHostCleanup);
  assert.ok(secondHostCleanup > firstHostCleanup);
});

test('host credential cleanup helper proves absence and fails closed on unlink failure', () => {
  const { files, fsModule } = credentialFsFixture();
  const file = createFakeHostFile(fsModule);
  const ok = harness.runHostCredentialCleanup(file);
  assert.equal(ok.ok, true);
  assert.equal(ok.error, null);
  assert.equal(ok.result.removed, true);
  assert.equal(files.has(file.path), false);

  const blocked = credentialFsFixture();
  blocked.fsModule.unlinkSync = () => {
    throw credentialFsError('EPERM');
  };
  const blockedFile = createFakeHostFile(blocked.fsModule, 'synthetic-unlink-password');
  const failed = harness.runHostCredentialCleanup(blockedFile);
  assert.equal(failed.ok, false);
  assert.equal(failed.error, 'EPERM');
  assert.equal(blocked.files.has(blockedFile.path), true);
});

test('host credential absence-inspection error is UNKNOWN/FAIL, never PASS', () => {
  const { fsModule } = credentialFsFixture();
  fsModule.lstatSync = () => {
    throw credentialFsError('EACCES');
  };
  const file = createFakeHostFile(fsModule);
  const status = harness.runHostCredentialCleanup(file);
  assert.equal(status.ok, false);
  assert.equal(status.error, 'EACCES');
  assert.equal(
    harness.cleanupStatus({ ...allCleanupFlags, credentialCleanupOk: status.ok }),
    'FAIL',
  );
});

test('container PGPASSFILE content travels through stdin, never argv', () => {
  const calls = [];
  const runner = (command, args, options) => {
    calls.push({ command, args, input: options && options.input });
    return { status: 0, stdout: '', stderr: '' };
  };
  const pgpass = support.createContainerPgpassFile(fakeTrust(), 'f12-verify-manual-004', {
    password: 'synthetic-container-password',
    runId: 'manual-004',
    role: 'postgres',
    runner,
  });
  const argv = (call) => [call.command, ...call.args];
  assert.ok(pgpass.path.startsWith('/tmp/.jeasr-f12-pgpass-'));
  assert.equal(calls.length, 1);
  assert.equal(support.containsSecretInArgs(argv(calls[0]), ['synthetic-container-password']), false);
  assert.ok(calls[0].input.includes('*:5432:jeasr_test:postgres:synthetic-container-password'));
  pgpass.cleanup();
  assert.equal(calls.length, 2);
  assert.equal(support.containsSecretInArgs(argv(calls[1]), ['synthetic-container-password']), false);
});

test('no credential value is interpolated into Docker argv by the operational scripts', () => {
  for (const relative of [
    'scripts/f12-disposable-cluster-harness.js',
    'scripts/apply-f12-public-fixture.js',
    'scripts/verify-f12-dedicated-schema.js',
  ]) {
    const source = fs.readFileSync(path.join(BACKEND_ROOT, relative), 'utf8');
    assert.equal(source.includes('PGPASSWORD='), false, `${relative} must not use PGPASSWORD argv/env transport`);
    assert.ok(source.includes('PGPASSFILE='), `${relative} must use a PGPASSFILE`);
  }
});

test('Prisma cleanup status requires authoritative enumeration and evidence removal', () => {
  const clean = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: [], error: null },
    final: { status: 'PASS', schemas: [], error: null },
    ddlEvidenceRemoved: true,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(clean.status, 'PASS');
  const residue = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: ['jeasr_schema_sync_x'], error: null },
    final: { status: 'PASS', schemas: [], error: null },
    ddlEvidenceRemoved: true,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(residue.status, 'FAIL');
  firstFailure(residue, 'immediate random-schema catalog enumeration');
  const evidence = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: [], error: null },
    final: { status: 'PASS', schemas: [], error: null },
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: 'still present',
  });
  assert.equal(evidence.status, 'FAIL');
  firstFailure(evidence, 'temporary DDL evidence objects were not removed');
  assert.equal(harness.randomSchemaEnumerationStatus({ status: 'PASS', schemas: ['x'] }), false);
});

test('fixture reference database cleanup must prove drop and absence', () => {
  assert.equal(harness.referenceDatabaseCleanupStatus({ referenceDatabases: [] }).ok, true);
  firstFailure(
    harness.referenceDatabaseCleanupStatus({ referenceDatabases: ['jeasr_f12_fixture_ref_x'] }),
    'reference databases remain',
  );
  assert.equal(fixture.referenceCleanupStatus({ dropped: true, absent: true }).ok, true);
  assert.equal(fixture.referenceCleanupStatus({ dropped: true, absent: false }).ok, false);
});

test('runtime outcome classification is exact, not substring-based', () => {
  assert.equal(verifier.classifyOutcome('ATTACHED|SUCCESS|EXACT_CORRELATION_ATTACHED', 'ATTACHED|SUCCESS|EXACT_CORRELATION_ATTACHED').ok, true);
  const wrong = verifier.classifyOutcome('CONFLICT|SUCCESS|ATTACHED', 'ATTACHED|SUCCESS|EXACT_CORRELATION_ATTACHED');
  assert.equal(wrong.ok, false);
  assert.ok(wrong.failure.includes('expected exact outcome'), wrong.failure);
});

test('SQL denial classification requires SQLSTATE, message, and a working control connection', () => {
  const denial = {
    status: 1,
    stdout: 'denial_control\n1\n',
    stderr: 'ERROR:  42501: permission denied for table resend_webhook_inbox',
    error: null,
  };
  assert.equal(verifier.classifySqlDenial(denial, '42501', 'permission denied for table resend_webhook_inbox').ok, true);
  assert.equal(verifier.classifySqlDenial(denial, '23505', 'permission denied').ok, false);
  assert.equal(verifier.classifySqlDenial({ ...denial, status: 0 }, '42501', 'permission denied').ok, false);
  const spawnFailure = {
    status: null,
    stdout: '',
    stderr: '',
    error: { message: 'spawn ENOENT' },
  };
  assert.equal(verifier.classifySqlDenial(spawnFailure, '42501', 'permission denied').ok, false);
  const duplicate = {
    status: 1,
    stdout: '1\n',
    stderr: 'ERROR:  23505: duplicate key value violates unique constraint "otp_send_attempts_correlation_token_uq"',
    error: null,
  };
  assert.equal(
    verifier.classifySqlDenial(duplicate, '23505', 'otp_send_attempts_correlation_token_uq').ok,
    true,
  );
  assert.equal(verifier.classifySqlDenial({ ...denial, stdout: '' }, '42501', 'permission denied').ok, false);
});

test('temporary sentinel cleanup proves both role and membership absence', () => {
  assert.equal(verifier.sentinelCleanupStatus([{ role_exists: false, membership_exists: false }]).ok, true);
  assert.equal(verifier.sentinelCleanupStatus([{ role_exists: true, membership_exists: false }]).ok, false);
  assert.equal(verifier.sentinelCleanupStatus([{ role_exists: false, membership_exists: true }]).ok, false);
});

test('trigger catalog query is PostgreSQL 16 compatible and preserves comparison fields', () => {
  const source = fixture.CATALOG_QUERY;
  assert.equal(source.includes('t.tgowner'), false);

  const triggerStart = source.indexOf("'triggers'");
  const functionStart = source.indexOf("'functions'");
  assert.ok(triggerStart >= 0 && functionStart > triggerStart);
  const triggerSection = source.slice(triggerStart, functionStart);
  for (const fragment of [
    't.tgname',
    'pg_get_triggerdef(t.oid) AS definition',
    'p.proname AS function_identity',
    't.tgtype',
    't.tgenabled',
    't.tgisinternal',
    'ORDER BY t.tgname',
  ]) {
    assert.ok(triggerSection.includes(fragment), fragment);
  }
  assert.equal(triggerSection.includes('r.rolname AS owner'), false);
  const triggerColumns = [...triggerSection.matchAll(/\bt\.([a-z_]+)\b/g)].map((match) => match[1]);
  const allowedTriggerColumns = new Set([
    'tgname',
    'oid',
    'tgfoid',
    'tgrelid',
    'tgtype',
    'tgenabled',
    'tgisinternal',
  ]);
  for (const column of triggerColumns) {
    assert.equal(allowedTriggerColumns.has(column), true, `unsupported trigger column ${column}`);
  }

  const tableSection = source.slice(source.indexOf("'table'"), source.indexOf("'columns'"));
  assert.ok(tableSection.includes('JOIN pg_roles r ON r.oid = c.relowner'));
  const functionsSection = source.slice(functionStart);
  assert.ok(functionsSection.includes('JOIN pg_roles r ON r.oid = p.proowner'));
});

test('reference database absence is proven only by an empty row array', () => {
  assert.equal(fixture.referenceDatabaseAbsentFromInspection([], null), true);
  assert.equal(
    fixture.referenceDatabaseAbsentFromInspection([{ datname: 'jeasr_f12_fixture_ref_x' }], null),
    false,
  );
  assert.equal(
    fixture.referenceDatabaseAbsentFromInspection({ datname: 'jeasr_f12_fixture_ref_x' }, null),
    false,
  );
  assert.equal(
    fixture.referenceDatabaseAbsentFromInspection(null, 'psql returned non-JSON output'),
    false,
  );
  const failed = fixture.referenceCleanupStatus({
    dropped: true,
    absent: fixture.referenceDatabaseAbsentFromInspection(null, 'query failed'),
    error: 'query failed',
  });
  assert.equal(failed.ok, false);
  firstFailure(failed, 'absence was not proven');
});

test('random-schema enumeration call sites pass the run-scoped admin password', () => {
  const calls = [];
  const psqlCall = (sql, options) => {
    calls.push({ sql, options });
    return { schemas: [] };
  };
  for (const name of ['enumerate-random-schemas-immediate', 'enumerate-random-schemas-final']) {
    const result = harness.enumerateRandomSchemasWith(psqlCall, name, 'synthetic-admin-password');
    assert.equal(result.status, 'PASS');
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.name, 'enumerate-random-schemas-immediate');
  assert.equal(calls[1].options.name, 'enumerate-random-schemas-final');
  for (const call of calls) {
    assert.equal(call.options.password, 'synthetic-admin-password');
    assert.equal(call.options.json, true);
  }

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  assert.ok(
    source.includes("enumerateRandomSchemas('enumerate-random-schemas-immediate', adminPassword)"),
  );
  assert.ok(
    source.includes("enumerateRandomSchemas('enumerate-random-schemas-final', adminPassword)"),
  );
});

test('random-schema enumeration without credentials fails before Docker execution', () => {
  const runnerCalls = [];
  const psqlCall = (_sql, options) => {
    support.createContainerPgpassFile(fakeTrust(), 'f12-verify-fake', {
      password: options.password,
      runId: 'missing-password-test',
      role: 'postgres',
      runner: () => {
        runnerCalls.push('docker');
        return { status: 0, stdout: '', stderr: '' };
      },
    });
    return { schemas: [] };
  };
  const result = harness.enumerateRandomSchemasWith(
    psqlCall,
    'enumerate-random-schemas-final',
    undefined,
  );
  assert.equal(result.status, 'FAIL');
  assert.equal(result.error, 'container pgpass file requires a password');
  assert.deepEqual(result.schemas, []);
  assert.deepEqual(runnerCalls, []);
});

test('enumeration failures stay explicit and never become successful cleanup evidence', () => {
  const failed = harness.enumerateRandomSchemasWith(
    () => {
      throw new Error('synthetic enumeration failure');
    },
    'enumerate-random-schemas-final',
    'synthetic-admin-password',
  );
  assert.equal(failed.status, 'FAIL');
  assert.deepEqual(failed.schemas, []);
  assert.equal(failed.error, 'synthetic enumeration failure');
  const status = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: [], error: null },
    final: failed,
    ddlEvidenceState: 'REMOVED',
    ddlEvidenceRemoved: true,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(status.status, 'FAIL');
  firstFailure(status, 'final random-schema catalog enumeration failed');
  assert.equal(
    status.evidence.some((line) => line.includes('final random-schema catalog enumeration found zero schemas')),
    false,
  );
});

test('final residue inspection uses a safe role lookup and fails closed on an absent owner role', () => {
  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  assert.ok(source.includes("to_regrole('${OWNER_ROLE}')"));
  assert.ok(source.includes("'ownerRoleExists'"));
  assert.equal(source.includes("'${OWNER_ROLE}'::regrole"), false);
  assert.equal(source.includes("'${VERIFY_ROLE}'::regrole"), false);

  const absent = harness.finalResidueCleanupStatus({
    ownerRoleExists: false,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: [],
    temporaryOwnerMembership: [],
  });
  assert.equal(absent.ok, false);
  firstFailure(absent, 'owner role was absent or unknown');
  assert.deepEqual(absent.randomSchemas, []);

  const present = harness.finalResidueCleanupStatus({
    ownerRoleExists: true,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: ['jeasr_resend_webhook'],
    temporaryOwnerMembership: [],
  });
  assert.equal(present.ok, true);

  const membership = harness.finalResidueCleanupStatus({
    ownerRoleExists: true,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: ['jeasr_resend_webhook'],
    temporaryOwnerMembership: [{ member: 'm', role: 'r' }],
  });
  assert.equal(membership.ok, false);
  firstFailure(membership, 'temporary owner membership remains');

  const queryFailure = harness.finalResidueCleanupStatus({ error: 'synthetic query failure' });
  assert.equal(queryFailure.ok, false);
  firstFailure(queryFailure, 'final residue query failed');
});

test('final residue parser consumes the object-shaped SQL contract', () => {
  const residue = {
    ownerRoleExists: true,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: ['jeasr_resend_webhook'],
    temporaryOwnerMembership: [],
  };
  const parsed = harness.finalResidueOutcome(residue);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.residue, residue);
  assert.equal(parsed.error, null);

  const fromCommand = harness.finalResidueOutcome({
    status: 0,
    stdout: JSON.stringify(residue),
    stderr: '',
    error: null,
  });
  assert.equal(fromCommand.ok, true);
  assert.deepEqual(fromCommand.residue, residue);

  const cleanup = harness.finalResidueCleanupStatus(fromCommand.residue);
  assert.equal(cleanup.ok, true);
  assert.deepEqual(cleanup.randomSchemas, []);
  assert.deepEqual(cleanup.referenceDatabases, []);
  assert.deepEqual(cleanup.temporaryOwnerMembership, []);
});

test('final residue empty arrays are accepted only with authenticated success', () => {
  const calls = [];
  const residue = {
    ownerRoleExists: true,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: ['jeasr_resend_webhook'],
    temporaryOwnerMembership: [],
  };
  const psqlCall = (sql, options) => {
    calls.push({ sql, options });
    return { status: 0, stdout: JSON.stringify(residue), stderr: '', error: null };
  };
  const outcome = harness.captureFinalResidueWith(
    psqlCall,
    'capture-final-residue',
    'synthetic-admin-password',
  );
  assert.equal(outcome.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.name, 'capture-final-residue');
  assert.equal(calls[0].options.password, 'synthetic-admin-password');
  assert.equal(calls[0].options.json, true);
  assert.equal(calls[0].options.allowFailure, true);
  assert.ok(calls[0].sql.includes(harness.finalResidueQuery()));

  const successfulEnumeration = harness.enumerateRandomSchemasWith(
    () => ({ schemas: [] }),
    'enumerate-random-schemas-final',
    'synthetic-admin-password',
  );
  assert.equal(successfulEnumeration.status, 'PASS');
  const cleanupWithSuccessfulEnumeration = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: [], error: null },
    final: successfulEnumeration,
    ddlEvidenceState: 'NOT_INSTALLED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(cleanupWithSuccessfulEnumeration.status, 'PASS');

  const failedEnumeration = harness.enumerateRandomSchemasWith(
    () => ({ status: 0, stdout: '{}', stderr: '', error: null }),
    'enumerate-random-schemas-final',
    'synthetic-admin-password',
  );
  assert.equal(failedEnumeration.status, 'FAIL');
  const cleanupWithFailedEnumeration = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: [], error: null },
    final: failedEnumeration,
    ddlEvidenceState: 'NOT_INSTALLED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(cleanupWithFailedEnumeration.status, 'FAIL');
  firstFailure(cleanupWithFailedEnumeration, 'final random-schema catalog enumeration failed');

  const withResidue = harness.finalResidueOutcome({
    ...residue,
    randomSchemas: ['jeasr_schema_sync_residue'],
  });
  assert.equal(withResidue.ok, true);
  const residueCleanup = harness.finalResidueCleanupStatus(withResidue.residue);
  assert.equal(residueCleanup.ok, false);
  firstFailure(residueCleanup, 'random schema residue remains');
});

test('final residue parser fails closed on malformed or failed results', () => {
  const valid = {
    ownerRoleExists: true,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: ['jeasr_resend_webhook'],
    temporaryOwnerMembership: [],
  };
  const malformed = [
    undefined,
    null,
    [],
    {},
    { ...valid, ownerRoleExists: 'true' },
    { ...valid, ownerRoleExists: undefined },
    { ...valid, randomSchemas: null },
    { ...valid, randomSchemas: 'none' },
    { ...valid, referenceDatabases: {} },
    { ...valid, dedicatedSchemas: null },
    { ...valid, temporaryOwnerMembership: 'none' },
    { status: 0, stdout: '', stderr: '', error: null },
    { status: 0, stdout: 'not-json', stderr: '', error: null },
    {
      status: 0,
      stdout: `${JSON.stringify(valid)}\n${JSON.stringify(valid)}`,
      stderr: '',
      error: null,
    },
    { status: 1, stdout: JSON.stringify(valid), stderr: 'query failed', error: null },
    { status: 0, stdout: '', stderr: '', error: new Error('synthetic query error') },
    'not-an-object',
  ];
  for (const response of malformed) {
    const outcome = harness.finalResidueOutcome(response);
    assert.equal(outcome.ok, false, `response ${JSON.stringify(response)} must fail`);
    assert.ok(outcome.error);
  }

  const thrown = harness.captureFinalResidueWith(
    () => {
      throw new Error('synthetic residue failure');
    },
    'capture-final-residue',
    'synthetic-admin-password',
  );
  assert.equal(thrown.ok, false);
  assert.ok(thrown.error);
  assert.equal(thrown.error.includes('synthetic-admin-password'), false);

  const redacted = harness.captureFinalResidueWith(
    () => ({
      status: 0,
      stdout: '',
      stderr: '',
      error: new Error('failed with synthetic-admin-password'),
    }),
    'capture-final-residue',
    'synthetic-admin-password',
  );
  assert.equal(redacted.ok, false);
  assert.equal(redacted.error.includes('synthetic-admin-password'), false);
  assert.ok(redacted.error.includes('[REDACTED]'));

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  assert.equal(source.includes('residueResult[0] || {}'), false);
  assert.ok(source.includes("captureFinalResidueWith(psql, 'capture-final-residue', adminPassword)"));
});

test('DDL evidence cleanup state distinguishes never installed, removed, and failed removal', () => {
  const base = {
    immediate: { status: 'PASS', schemas: [], error: null },
    final: { status: 'PASS', schemas: [], error: null },
  };
  const notInstalled = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: 'NOT_INSTALLED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(notInstalled.status, 'PASS');
  assert.equal(notInstalled.ddlEvidence, 'NOT_INSTALLED');
  assert.equal(notInstalled.ddlEvidenceOk, true);
  assert.ok(notInstalled.evidence.some((line) => line.includes('not installed')));
  assert.equal(notInstalled.evidence.some((line) => line.includes('objects removed')), false);

  const removed = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: 'REMOVED',
    ddlEvidenceRemoved: true,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(removed.status, 'PASS');
  assert.equal(removed.ddlEvidence, 'REMOVED');
  assert.ok(removed.evidence.some((line) => line.includes('objects removed')));

  const failed = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: 'REMOVAL_FAILED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: 'synthetic removal failure',
  });
  assert.equal(failed.status, 'FAIL');
  assert.equal(failed.ddlEvidence, 'REMOVAL_FAILED');
  firstFailure(failed, 'temporary DDL evidence objects were not removed');

  const inconsistent = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: 'NOT_INSTALLED',
    ddlEvidenceRemoved: true,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(inconsistent.status, 'FAIL');
  assert.equal(inconsistent.ddlEvidence, 'INCONSISTENT');

  assert.equal(harness.cleanupStatus({ ...allCleanupFlags, residueCleanupOk: false }), 'FAIL');
  assert.equal(
    harness.cleanupStatus({ ...allCleanupFlags, ddlEvidenceOk: false, ddlEvidenceRemoved: true }),
    'FAIL',
  );
});

test('finally-path DDL removal outcome only succeeds on a verified zero-status result', () => {
  const redact = (value) =>
    String(value).split('synthetic-admin-password').join('[REDACTED]');

  const success = harness.ddlEvidenceRemovalOutcome(
    { status: 0, stdout: '', stderr: '', error: null },
    redact,
  );
  assert.deepEqual(success, { ok: true, state: 'REMOVED', removed: true, error: null });

  const nonZero = harness.ddlEvidenceRemovalOutcome(
    { status: 1, stdout: '', stderr: 'DROP failed: synthetic-admin-password', error: null },
    redact,
  );
  assert.equal(nonZero.ok, false);
  assert.equal(nonZero.state, 'REMOVAL_FAILED');
  assert.equal(nonZero.removed, false);
  assert.ok(nonZero.error.includes('DROP failed'));
  assert.equal(nonZero.error.includes('synthetic-admin-password'), false);
  assert.ok(nonZero.error.includes('[REDACTED]'));

  const errorResult = harness.ddlEvidenceRemovalOutcome(
    { status: 0, stdout: '', stderr: '', error: new Error('leaked synthetic-admin-password') },
    redact,
  );
  assert.equal(errorResult.ok, false);
  assert.equal(errorResult.state, 'REMOVAL_FAILED');
  assert.equal(errorResult.removed, false);
  assert.equal(errorResult.error.includes('synthetic-admin-password'), false);

  for (const malformed of [undefined, null, {}, [], 'unexpected', { status: '0' }]) {
    const outcome = harness.ddlEvidenceRemovalOutcome(malformed, redact);
    assert.equal(outcome.ok, false, `malformed result ${JSON.stringify(malformed)} must fail`);
    assert.equal(outcome.state, 'REMOVAL_FAILED');
    assert.equal(outcome.removed, false);
    assert.ok(outcome.error);
  }
});

test('malformed random-schema enumeration responses fail closed', () => {
  const valid = harness.enumerateRandomSchemasWith(
    () => ({ schemas: [] }),
    'enumerate-random-schemas-immediate',
    'synthetic-admin-password',
  );
  assert.equal(valid.status, 'PASS');
  assert.deepEqual(valid.schemas, []);
  assert.equal(valid.error, null);

  const validWithResidue = harness.enumerateRandomSchemasWith(
    () => ({ schemas: ['jeasr_schema_sync_residue'] }),
    'enumerate-random-schemas-final',
    'synthetic-admin-password',
  );
  assert.equal(validWithResidue.status, 'PASS');
  assert.deepEqual(validWithResidue.schemas, ['jeasr_schema_sync_residue']);

  const validCommandResult = harness.enumerateRandomSchemasWith(
    () => ({
      status: 0,
      stdout: '{"schemas" : []}',
      stderr: '',
      error: null,
    }),
    'enumerate-random-schemas-final',
    'synthetic-admin-password',
  );
  assert.equal(validCommandResult.status, 'PASS');
  assert.deepEqual(validCommandResult.schemas, []);

  const malformedResponses = [
    [],
    [{ schemas: [] }],
    [{}, {}],
    {},
    { schemas: null },
    { schemas: 'none' },
    null,
    undefined,
    'not-an-object',
    { status: 0, stdout: '', stderr: '', error: null },
    { status: 0, stdout: 'not-json', stderr: '', error: null },
    { status: 0, stdout: '{"schemas":[]}\n{"schemas":[]}', stderr: '', error: null },
    { status: 2, stdout: '', stderr: 'psql failed', error: null },
    { status: 0, stdout: '', stderr: '', error: new Error('synthetic command failure') },
  ];
  for (const response of malformedResponses) {
    const result = harness.enumerateRandomSchemasWith(
      () => response,
      'enumerate-random-schemas-final',
      'synthetic-admin-password',
    );
    assert.equal(result.status, 'FAIL', `response ${JSON.stringify(response)} must fail`);
    assert.deepEqual(result.schemas, []);
    assert.ok(result.error);
    assert.equal(result.error.includes('synthetic-admin-password'), false);
  }

  const thrown = harness.enumerateRandomSchemasWith(
    () => {
      throw new Error('synthetic enumeration failure');
    },
    'enumerate-random-schemas-final',
    'synthetic-admin-password',
  );
  assert.equal(thrown.status, 'FAIL');
  assert.equal(thrown.error, 'synthetic enumeration failure');
});

test('DDL cleanup aggregation fails for unverified and failed removal but passes verified removal', () => {
  const base = {
    immediate: { status: 'PASS', schemas: [], error: null },
    final: { status: 'PASS', schemas: [], error: null },
  };

  const unverified = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: 'INSTALL_ATTEMPTED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(unverified.status, 'FAIL');
  assert.equal(unverified.ddlEvidence, 'REMOVAL_UNVERIFIED');
  assert.equal(unverified.ddlEvidenceOk, false);
  assert.equal(
    harness.cleanupStatus({
      ...allCleanupFlags,
      prismaCleanupOk: unverified.status === 'PASS',
      ddlEvidenceOk: unverified.ddlEvidenceOk,
      ddlEvidenceRemoved: false,
    }),
    'FAIL',
  );

  const failedOutcome = harness.ddlEvidenceRemovalOutcome({
    status: 2,
    stdout: '',
    stderr: 'drop failed',
    error: null,
  });
  assert.equal(failedOutcome.state, 'REMOVAL_FAILED');
  const failed = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: failedOutcome.state,
    ddlEvidenceRemoved: failedOutcome.removed,
    ddlEvidenceRemovalError: failedOutcome.error,
  });
  assert.equal(failed.status, 'FAIL');
  assert.equal(failed.ddlEvidence, 'REMOVAL_FAILED');
  firstFailure(failed, 'temporary DDL evidence objects were not removed');
  assert.equal(
    harness.cleanupStatus({
      ...allCleanupFlags,
      prismaCleanupOk: false,
      ddlEvidenceOk: false,
      ddlEvidenceRemoved: false,
    }),
    'FAIL',
  );

  const successOutcome = harness.ddlEvidenceRemovalOutcome({
    status: 0,
    stdout: '',
    stderr: '',
    error: null,
  });
  const success = harness.prismaCleanupStatus({
    ...base,
    ddlEvidenceState: successOutcome.state,
    ddlEvidenceRemoved: successOutcome.removed,
    ddlEvidenceRemovalError: successOutcome.error,
  });
  assert.equal(success.status, 'PASS');
  assert.equal(success.ddlEvidence, 'REMOVED');
  assert.equal(
    harness.cleanupStatus({
      ...allCleanupFlags,
      prismaCleanupOk: true,
      ddlEvidenceOk: true,
      ddlEvidenceRemoved: true,
    }),
    'PASS',
  );
});

test('expected constraint contract covers all four fixture migrations exactly', () => {
  const expected = [
    'otp_send_attempts_correlation_token_format_ck',
    'otp_send_attempts_idempotency_key_key',
    'otp_send_attempts_message_id_key',
    'otp_send_attempts_owner_ck',
    'otp_send_attempts_pkey',
    'otp_send_attempts_provider_message_ck',
    'otp_send_attempts_purpose_check',
    'otp_send_attempts_recipient_hash_check',
    'otp_send_attempts_state_check',
    'otp_send_attempts_subject_digest_check',
    'otp_send_attempts_token_hash_check',
    'otp_send_attempts_token_hash_key',
  ];
  assert.equal(fixture.EXPECTED_CONSTRAINTS.length, 12);
  assert.equal(new Set(fixture.EXPECTED_CONSTRAINTS).size, 12);
  assert.deepEqual(fixture.EXPECTED_CONSTRAINTS.slice().sort(), expected.slice().sort());

  const migrationDir = path.join(BACKEND_ROOT, 'prisma', 'migrations');
  const readMigration = (name) =>
    fs.readFileSync(path.join(migrationDir, name, 'migration.sql'), 'utf8');
  const foundation = readMigration('20261127000000_add_otp_recovery_proof_foundation');
  const fencing = readMigration('20261127010000_add_otp_send_fencing');
  const uniqueness = readMigration('20261127020000_add_otp_provider_message_uniqueness');
  const correlation = readMigration('20261127030000_add_otp_correlation_token');

  assert.match(foundation, /"attempt_id"\s+UUID\s+PRIMARY KEY/);
  assert.match(foundation, /"token_hash"[^\n]*\bUNIQUE\b[^\n]*\bCHECK \(/);
  assert.match(foundation, /"message_id"[^\n]*\bUNIQUE\b/);
  assert.match(foundation, /"idempotency_key"[^\n]*\bUNIQUE\b/);
  for (const column of ['purpose', 'subject_digest', 'recipient_hash', 'state']) {
    assert.match(foundation, new RegExp(`"${column}"[^\\n]*\\bCHECK \\(`), column);
  }
  for (const name of ['otp_send_attempts_owner_ck', 'otp_send_attempts_provider_message_ck']) {
    assert.ok(foundation.includes(`CONSTRAINT "${name}"`), name);
  }
  assert.doesNotMatch(fencing, /CONSTRAINT|ADD CONSTRAINT|CHECK \(/);
  assert.doesNotMatch(uniqueness, /CONSTRAINT|ADD CONSTRAINT|CHECK \(/);
  assert.ok(correlation.includes('ADD CONSTRAINT "otp_send_attempts_correlation_token_format_ck"'));

  for (const name of [
    'otp_send_attempts_pkey',
    'otp_send_attempts_token_hash_key',
    'otp_send_attempts_message_id_key',
    'otp_send_attempts_idempotency_key_key',
    'otp_send_attempts_purpose_check',
    'otp_send_attempts_subject_digest_check',
    'otp_send_attempts_recipient_hash_check',
    'otp_send_attempts_state_check',
  ]) {
    assert.ok(expected.includes(name), name);
  }
});

test('all 12 constraints are required and catalog comparison remains strict', () => {
  const complete = completeFixtureCatalog();
  const validation = fixture.validateFixtureCatalog(complete);
  assert.equal(validation.ok, true, validation.failures.join('\n'));
  const reference = JSON.parse(JSON.stringify(complete));
  assert.equal(fixture.compareCatalogs(complete, reference).ok, true);

  const newlyAdded = [
    'otp_send_attempts_purpose_check',
    'otp_send_attempts_recipient_hash_check',
    'otp_send_attempts_state_check',
    'otp_send_attempts_subject_digest_check',
    'otp_send_attempts_token_hash_check',
  ];
  for (const name of newlyAdded) {
    const missing = {
      ...complete,
      constraints: complete.constraints.filter((row) => row.conname !== name),
    };
    const result = fixture.validateFixtureCatalog(missing);
    assert.equal(result.ok, false, `${name} must be required`);
    firstFailure(result, `constraints: missing ${name}`);
  }

  const extra = JSON.parse(JSON.stringify(complete));
  extra.constraints.push({
    conname: 'otp_send_attempts_unexpected_ck',
    contype: 'c',
    definition: 'CHECK (true)',
  });
  const extraResult = fixture.validateFixtureCatalog(extra);
  assert.equal(extraResult.ok, false);
  firstFailure(extraResult, 'constraints: unexpected otp_send_attempts_unexpected_ck');

  for (const section of fixture.CATALOG_SECTIONS) {
    const changed = JSON.parse(JSON.stringify(complete));
    changed[section] = [];
    const comparison = fixture.compareCatalogs(changed, reference, 'public fixture');
    assert.equal(comparison.ok, false, `${section} must remain strictly compared`);
    firstFailure(comparison, `public fixture/${section}: missing`);
  }
});

test('immediate enumeration is retryable only from NOT_RUN and stays authoritative', () => {
  assert.equal(harness.immediateEnumerationRequired(undefined), true);
  assert.equal(harness.immediateEnumerationRequired({ status: 'NOT_RUN' }), true);
  assert.equal(harness.immediateEnumerationRequired({ status: 'PASS', schemas: [] }), false);
  assert.equal(harness.immediateEnumerationRequired({ status: 'FAIL', schemas: [], error: 'x' }), false);

  const notRun = harness.prismaCleanupStatus({
    immediate: { status: 'NOT_RUN', schemas: [], error: null },
    final: { status: 'PASS', schemas: [], error: null },
    ddlEvidenceState: 'NOT_INSTALLED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: null,
  });
  assert.equal(notRun.status, 'FAIL');
  firstFailure(notRun, 'immediate random-schema catalog enumeration failed');
  assert.equal(harness.cleanupStatus({ ...allCleanupFlags, prismaCleanupOk: false }), 'FAIL');

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  assert.ok(source.includes('if (state.databaseAccessible) {'));
  assert.ok(source.includes('if (immediateEnumerationRequired(state.prismaCleanup.immediate)) {'));
  assert.ok(source.includes("'enumerate-random-schemas-immediate',\n            adminPassword,"));
});

test('immediate enumeration failures fail closed for every malformed transport', () => {
  const password = 'synthetic-admin-password';
  const responses = [
    { status: 2, stdout: '', stderr: 'psql failed', error: null },
    { status: 0, stdout: '', stderr: '', error: new Error(`failed with ${password}`) },
    { status: 0, stdout: 'not-json', stderr: '', error: null },
    { status: 0, stdout: '{"schemas":[]}\n{"schemas":[]}', stderr: '', error: null },
    {},
    { schemas: null },
    { schemas: 'none' },
    [],
    null,
    'not-an-object',
  ];
  for (const response of responses) {
    const result = harness.enumerateRandomSchemasWith(
      () => response,
      'enumerate-random-schemas-immediate',
      password,
    );
    assert.equal(result.status, 'FAIL', `response ${JSON.stringify(response)} must fail`);
    assert.deepEqual(result.schemas, []);
    assert.ok(result.error);
    assert.equal(result.error.includes(password), false);
  }
  const thrown = harness.enumerateRandomSchemasWith(
    () => {
      throw new Error('synthetic enumeration failure');
    },
    'enumerate-random-schemas-immediate',
    password,
  );
  assert.equal(thrown.status, 'FAIL');
  assert.ok(thrown.error);
});

test('immediate and final enumeration failures are represented independently', () => {
  const base = {
    ddlEvidenceState: 'NOT_INSTALLED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: null,
  };
  const passImmediateFailFinal = harness.prismaCleanupStatus({
    ...base,
    immediate: { status: 'PASS', schemas: [], error: null },
    final: { status: 'FAIL', schemas: [], error: 'synthetic final failure' },
  });
  assert.equal(passImmediateFailFinal.status, 'FAIL');
  firstFailure(passImmediateFailFinal, 'final random-schema catalog enumeration failed');
  assert.ok(passImmediateFailFinal.evidence.some((line) => line.includes('immediate random-schema catalog enumeration found zero schemas')));

  const failImmediatePassFinal = harness.prismaCleanupStatus({
    ...base,
    immediate: { status: 'FAIL', schemas: [], error: 'synthetic immediate failure' },
    final: { status: 'PASS', schemas: [], error: null },
  });
  assert.equal(failImmediatePassFinal.status, 'FAIL');
  firstFailure(failImmediatePassFinal, 'immediate random-schema catalog enumeration failed');
  assert.ok(failImmediatePassFinal.evidence.some((line) => line.includes('final random-schema catalog enumeration found zero schemas')));
});

test('final residue owner-role evaluation is lifecycle-aware and fail-closed', () => {
  const preStageA = { stageACommitted: false, ddlEvidenceState: 'NOT_INSTALLED' };
  const emptyResidue = {
    ownerRoleExists: false,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: [],
    temporaryOwnerMembership: [],
  };
  const accepted = harness.finalResidueCleanupStatus(emptyResidue, preStageA);
  assert.equal(accepted.ok, true, accepted.failures.join('\n'));
  assert.equal(accepted.ownerRoleStatus, 'NOT_REQUIRED');
  assert.equal(accepted.ownerRoleRequired, false);

  const unexpectedOwner = harness.finalResidueCleanupStatus(
    { ...emptyResidue, ownerRoleExists: true },
    preStageA,
  );
  assert.equal(unexpectedOwner.ok, false);
  assert.equal(unexpectedOwner.ownerRoleStatus, 'FAIL');
  firstFailure(unexpectedOwner, 'owner role was unexpectedly present before Stage A committed');

  const dedicatedResidue = harness.finalResidueCleanupStatus(
    { ...emptyResidue, dedicatedSchemas: ['jeasr_resend_webhook'] },
    preStageA,
  );
  assert.equal(dedicatedResidue.ok, false);
  firstFailure(dedicatedResidue, 'dedicated schema residue remains before Stage A committed');

  const committedLifecycle = { stageACommitted: true, ddlEvidenceState: 'REMOVED' };
  const committedAbsent = harness.finalResidueCleanupStatus(emptyResidue, committedLifecycle);
  assert.equal(committedAbsent.ok, false);
  assert.equal(committedAbsent.ownerRoleStatus, 'FAIL');
  firstFailure(committedAbsent, 'owner role was absent or unknown');

  const committedPresent = harness.finalResidueCleanupStatus(
    { ...emptyResidue, ownerRoleExists: true },
    committedLifecycle,
  );
  assert.equal(committedPresent.ok, true, committedPresent.failures.join('\n'));
  assert.equal(committedPresent.ownerRoleStatus, 'PASS');

  const membership = harness.finalResidueCleanupStatus(
    {
      ...emptyResidue,
      ownerRoleExists: true,
      temporaryOwnerMembership: [{ member: 'm', role: 'r' }],
    },
    committedLifecycle,
  );
  assert.equal(membership.ok, false);
  firstFailure(membership, 'temporary owner membership remains');

  const installedWithoutOwner = harness.finalResidueCleanupStatus(emptyResidue, {
    stageACommitted: true,
    ddlEvidenceState: 'INSTALLED',
  });
  assert.equal(installedWithoutOwner.ok, false);
  assert.equal(installedWithoutOwner.ownerRoleStatus, 'FAIL');

  const unknownLifecycle = harness.finalResidueCleanupStatus(emptyResidue);
  assert.equal(unknownLifecycle.ok, false);
  assert.equal(unknownLifecycle.ownerRoleStatus, 'FAIL');

  const removalFailed = harness.prismaCleanupStatus({
    immediate: { status: 'PASS', schemas: [], error: null },
    final: { status: 'PASS', schemas: [], error: null },
    ddlEvidenceState: 'REMOVAL_FAILED',
    ddlEvidenceRemoved: false,
    ddlEvidenceRemovalError: 'synthetic removal failure',
  });
  assert.equal(removalFailed.status, 'FAIL');
  assert.equal(
    harness.cleanupStatus({
      ...allCleanupFlags,
      prismaCleanupOk: false,
      residueCleanupOk: accepted.ok,
      ddlEvidenceOk: false,
      ddlEvidenceRemoved: false,
    }),
    'FAIL',
  );

  const source = fs.readFileSync(
    path.join(BACKEND_ROOT, 'scripts', 'f12-disposable-cluster-harness.js'),
    'utf8',
  );
  assert.ok(source.includes("lifecycle.stageACommitted === false && lifecycle.ddlEvidenceState === 'NOT_INSTALLED'"));
  assert.ok(source.includes('finalResidueCleanup=${JSON.stringify(residueCleanup)}'));
  assert.ok(source.includes('finalResidueEvaluation: residueCleanup'));
});

test('Gate B failure path performs both enumerations and preserves lifecycle evidence', async () => {
  const originalSupport = {
    validateDockerTrust: support.validateDockerTrust,
    inspectResource: support.inspectResource,
    runDocker: support.runDocker,
    createHostPasswordFile: support.createHostPasswordFile,
    createContainerPgpassFile: support.createContainerPgpassFile,
  };
  const originalFixtureApply = fixture.applyPublicFixture;
  const originalCreateServer = net.createServer;
  const dockerCalls = [];
  const pgpassCalls = [];
  let hostPassword = null;
  const syntheticResidue = {
    ownerRoleExists: false,
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: [],
    temporaryOwnerMembership: [],
  };
  const dockerOk = (stdout = '') => ({ status: 0, stdout, stderr: '', error: null });

  try {
    net.createServer = () => {
      const server = new EventEmitter();
      server.listen = (_port, host, callback) => {
        assert.equal(host, '127.0.0.1');
        setImmediate(callback);
        return server;
      };
      server.address = () => ({ port: 54321 });
      server.close = (callback) => {
        if (typeof callback === 'function') callback();
        return server;
      };
      return server;
    };
    support.validateDockerTrust = () => fakeTrust();
    support.createHostPasswordFile = (options) => {
      hostPassword = options.password;
      return {
        path: '/fake/host-password-file',
        cleanup: () => ({ removed: true, error: null }),
      };
    };
    support.createContainerPgpassFile = (_trust, _container, options) => {
      if (typeof options.password !== 'string' || !options.password) {
        throw new Error('container pgpass file requires a password');
      }
      pgpassCalls.push({ role: options.role, password: options.password });
      return {
        path: `/fake/pgpass/${options.role}`,
        cleanup: () => ({ status: 0, error: null }),
      };
    };
    support.inspectResource = () => ({ state: 'ABSENT', object: null, error: null });
    support.runDocker = (_trust, args, options = {}) => {
      dockerCalls.push({
        args: [...args],
        input: typeof options.input === 'string' ? options.input : null,
      });
      if (args[0] === 'container' && args[1] === 'inspect') {
        return dockerOk(JSON.stringify([{
          NetworkSettings: { Ports: { '5432/tcp': [{ HostIp: '127.0.0.1' }] } },
        }]));
      }
      const input = typeof options.input === 'string' ? options.input : '';
      if (input.includes("'ownerRoleExists'")) return dockerOk(JSON.stringify(syntheticResidue));
      if (input.includes("'schemas'")) return dockerOk('{"schemas":[]}');
      return dockerOk();
    };
    fixture.applyPublicFixture = () => ({
      status: 'FAIL',
      failures: ['synthetic gate B failure'],
    });

    const harnessRun = harness.createHarness({
      runId: 'f12-synthetic-gate-b',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    });
    const result = await harnessRun.run();

    assert.equal(result.overall, 'FAIL');
    assert.equal(result.harness.failedStep, 'apply-public-fixture');
    assert.equal(result.harness.stageACommitted, false);
    assert.equal(result.harness.stageCAttempted, false);
    assert.equal(result.harness.prisma, null);

    assert.equal(result.harness.prismaCleanup.status, 'PASS');
    assert.ok(result.harness.prismaCleanup.evidence.some((line) =>
      line.includes('immediate random-schema catalog enumeration found zero schemas')));
    assert.ok(result.harness.prismaCleanup.evidence.some((line) =>
      line.includes('final random-schema catalog enumeration found zero schemas')));
    assert.equal(result.harness.prismaCleanup.ddlEvidence, 'NOT_INSTALLED');
    assert.equal(result.harness.prismaCleanup.ddlEvidenceOk, true);
    assert.equal(result.harness.finalResidueEvaluation.ownerRoleStatus, 'NOT_REQUIRED');
    assert.equal(result.harness.finalResidueEvaluation.ownerRoleRequired, false);
    assert.equal(result.harness.finalResidueEvaluation.ok, true);

    const immediateSteps = result.harness.steps.filter(
      (step) => step.name === 'enumerate-random-schemas-immediate',
    );
    const finalSteps = result.harness.steps.filter(
      (step) => step.name === 'enumerate-random-schemas-final',
    );
    assert.equal(immediateSteps.length, 1);
    assert.equal(finalSteps.length, 1);
    assert.equal(immediateSteps[0].status, 'PASS');
    assert.equal(finalSteps[0].status, 'PASS');
    const enumerationQuery = harness.randomSchemaEnumerationQuery();
    const expectedInputSha256 = crypto.createHash('sha256').update(enumerationQuery).digest('hex');
    const expectedInputBytes = Buffer.byteLength(enumerationQuery);
    for (const step of [...immediateSteps, ...finalSteps]) {
      assert.equal(step.inputSha256, expectedInputSha256);
      assert.equal(step.inputBytes, expectedInputBytes);
    }

    const enumerationCalls = dockerCalls.filter(
      (call) => call.input === enumerationQuery,
    );
    assert.equal(enumerationCalls.length, 2);
    for (const call of enumerationCalls) {
      assert.ok(call.args.includes('psql'));
      assert.ok(call.args.includes('-X'));
      assert.ok(call.args.includes('-v'));
      assert.ok(call.args.includes('ON_ERROR_STOP=1'));
      assert.ok(call.args.some((arg) => arg.startsWith('PGPASSFILE=')));
      assert.equal(call.args[call.args.indexOf('-U') + 1], 'postgres');
      assert.equal(call.args[call.args.indexOf('-d') + 1], 'jeasr_test');
    }

    const postgresPgpassCalls = pgpassCalls.filter((call) => call.role === 'postgres');
    assert.ok(postgresPgpassCalls.length >= 2);
    assert.ok(hostPassword);
    for (const call of postgresPgpassCalls) assert.equal(call.password, hostPassword);

    assert.equal(result.cleanup.failures.some((line) => line.includes('immediate random-schema catalog enumeration failed')), false);
    assert.equal(result.cleanup.failures.some((line) => line.includes('owner role was absent or unknown')), false);
    const serialized = JSON.stringify(result);
    assert.ok(serialized.includes('exact-source public fixture validation failed'));
    assert.ok(serialized.includes('NOT_REQUIRED'));
    assert.ok(serialized.includes('finalResidueCleanup='));
  } finally {
    Object.assign(support, originalSupport);
    fixture.applyPublicFixture = originalFixtureApply;
    net.createServer = originalCreateServer;
  }
});

function makeSyntheticPassResult(runId, overrides = {}) {
  const result = verifier.emptyResult(runId);
  for (const name of verifier.CATEGORIES) {
    verifier.put(result, name, verifier.category('PASS', ['synthetic pass'], [], []));
  }
  for (const [name, value] of Object.entries(overrides)) {
    verifier.put(result, name, value);
  }
  return result;
}

function installSyntheticHarnessEnvironment(config = {}) {
  const original = {
    validateDockerTrust: support.validateDockerTrust,
    inspectResource: support.inspectResource,
    runDocker: support.runDocker,
    createHostPasswordFile: support.createHostPasswordFile,
    createContainerPgpassFile: support.createContainerPgpassFile,
    applyPublicFixture: fixture.applyPublicFixture,
    netCreateServer: net.createServer,
    spawnSync: childProcess.spawnSync,
    runPreStageCChecks: verifier.runPreStageCChecks,
    runPostStageCChecks: verifier.runPostStageCChecks,
    runRuntimeChecks: verifier.runRuntimeChecks,
  };
  const dockerOk = (stdout = '') => ({ status: 0, stdout, stderr: '', error: null });
  const dockerCalls = [];
  const events = [];
  const verifierCalls = [];
  const spawnCalls = [];
  const pgpassCalls = [];
  const syntheticResidue = {
    ownerRoleExists: config.ownerRoleExists !== undefined
      ? config.ownerRoleExists
      : !(config.fixtureResult && config.fixtureResult.status === 'FAIL'),
    randomSchemas: [],
    referenceDatabases: [],
    dedicatedSchemas: [],
    temporaryOwnerMembership: [],
  };
  const replayEvidence = {
    shadowSchemas: [{ tag: 'CREATE SCHEMA', identity: 'jeasr_schema_sync_synthetic' }],
    otpTables: [{
      tag: 'CREATE TABLE',
      schema: 'jeasr_schema_sync_synthetic',
      identity: 'jeasr_schema_sync_synthetic.otp_send_attempts',
    }],
    allCreateTags: ['CREATE SCHEMA', 'CREATE TABLE'],
  };
  const defaultFixtureResult = {
    status: 'PASS',
    referenceDatabase: 'jeasr_f12_fixture_ref_synthetic',
    referenceCatalog: { synthetic: true },
    referenceCleanup: { dropped: true, absent: true, error: null },
  };

  support.validateDockerTrust = () => fakeTrust();
  support.createHostPasswordFile = (options) => ({
    path: '/fake/host-password-file',
    cleanup: () => ({ removed: true, error: null }),
    password: options.password,
  });
  support.createContainerPgpassFile = (_trust, _container, options) => {
    if (typeof options.password !== 'string' || !options.password) {
      throw new Error('container pgpass file requires a password');
    }
    pgpassCalls.push({ role: options.role, password: options.password });
    return {
      path: `/fake/pgpass/${options.role}-${pgpassCalls.length}`,
      cleanup: () => ({ status: 0, error: null }),
    };
  };
  support.inspectResource = () => ({ state: 'ABSENT', object: null, error: null });
  support.runDocker = (_trust, args, options = {}) => {
    const input = typeof options.input === 'string' ? options.input : '';
    dockerCalls.push({ args: [...args], input: input || null });
    events.push({ type: 'docker', input: input || null });
    if (args[0] === 'container' && args[1] === 'inspect') {
      return dockerOk(JSON.stringify([{
        NetworkSettings: { Ports: { '5432/tcp': [{ HostIp: '127.0.0.1' }] } },
      }]));
    }
    if (input.includes('STAGE B - DEFiner-side OTP TABLE PRIVILEGE GRANT') && config.stageBResult) {
      return config.stageBResult;
    }
    if (input.includes('STAGE C - BOOTSTRAP CLEANUP') && config.stageCResult) {
      return config.stageCResult;
    }
    if (input.includes("'ownerRoleExists'")) return dockerOk(JSON.stringify(syntheticResidue));
    if (input.includes("'shadowSchemas'")) return dockerOk(JSON.stringify([replayEvidence]));
    if (input.includes("'schemas'")) return dockerOk('{"schemas":[]}');
    return dockerOk();
  };
  fixture.applyPublicFixture = () => config.fixtureResult || defaultFixtureResult;
  net.createServer = () => {
    const server = new EventEmitter();
    server.listen = (_port, host, callback) => {
      assert.equal(host, '127.0.0.1');
      setImmediate(callback);
      return server;
    };
    server.address = () => ({ port: 54321 });
    server.close = (callback) => {
      if (typeof callback === 'function') callback();
      return server;
    };
    return server;
  };
  childProcess.spawnSync = (command, args, options) => {
    spawnCalls.push({ command, args, options });
    events.push({ type: 'schema-sync' });
    return config.spawnResult || dockerOk('synthetic schema-sync output');
  };
  verifier.runPreStageCChecks = (options) => {
    verifierCalls.push({ name: 'pre', options });
    events.push({ type: 'pre-stage-c' });
    return typeof config.preResult === 'function'
      ? config.preResult(options)
      : config.preResult || makeSyntheticPassResult(options.runId);
  };
  verifier.runPostStageCChecks = (options) => {
    verifierCalls.push({ name: 'post', options });
    events.push({ type: 'post-stage-c' });
    return typeof config.postResult === 'function'
      ? config.postResult(options)
      : config.postResult || makeSyntheticPassResult(options.runId);
  };
  verifier.runRuntimeChecks = (options) => {
    verifierCalls.push({ name: 'runtime', options });
    events.push({ type: 'runtime' });
    return typeof config.runtimeResult === 'function'
      ? config.runtimeResult(options)
      : config.runtimeResult || makeSyntheticPassResult(options.runId);
  };

  return {
    dockerCalls,
    events,
    verifierCalls,
    spawnCalls,
    pgpassCalls,
    restore() {
      Object.assign(support, original);
      fixture.applyPublicFixture = original.applyPublicFixture;
      net.createServer = original.netCreateServer;
      childProcess.spawnSync = original.spawnSync;
      verifier.runPreStageCChecks = original.runPreStageCChecks;
      verifier.runPostStageCChecks = original.runPostStageCChecks;
      verifier.runRuntimeChecks = original.runRuntimeChecks;
    },
  };
}

test('harness defers full ACL verification until after schema-sync and preserves serialized lifecycle fields', async () => {
  const env = installSyntheticHarnessEnvironment();
  try {
    const result = await harness.createHarness({
      runId: 'f12-synthetic-no-premature-acl',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    }).run();

    const schemaSyncIndex = env.events.findIndex((event) => event.type === 'schema-sync');
    const preIndex = env.events.findIndex((event) => event.type === 'pre-stage-c');
    const postIndex = env.events.findIndex((event) => event.type === 'post-stage-c');
    const runtimeIndex = env.events.findIndex((event) => event.type === 'runtime');
    assert.ok(schemaSyncIndex >= 0);
    assert.ok(preIndex > schemaSyncIndex);
    assert.ok(postIndex > preIndex);
    assert.ok(runtimeIndex > postIndex);

    const prematureAclEvents = env.events
      .slice(0, schemaSyncIndex)
      .filter((event) => typeof event.input === 'string' && (
        event.input.includes('resend_webhook_inbox') ||
        event.input.includes('has_table_privilege') ||
        event.input.includes('selectColumns')
      ));
    assert.deepEqual(prematureAclEvents, []);
    assert.equal(result.harness.steps.some((step) => step.name === 'verify-stage-b-acl'), false);
    assert.deepEqual(env.verifierCalls.map((call) => call.name), ['pre', 'post', 'runtime']);

    assert.equal(
      result.overall,
      'PASS',
      `${JSON.stringify(Object.fromEntries(verifier.CATEGORIES.map((name) => [name, result[name].status])))} ${JSON.stringify(Object.fromEntries(verifier.CATEGORIES.map((name) => [name, result[name].failures])))}`,
    );
    assert.equal(result.harness.stageCCleanupCompleted, true);
    assert.equal(result.harness.stageCVerificationCompleted, true);
    assert.equal(
      result.harness.stageCCompletionReason,
      harness.STAGE_C_REASON.NORMAL_STAGE_C_VERIFIED,
    );
    assert.equal(result.harness.stageCEvidence.reason, harness.STAGE_C_REASON.NORMAL_STAGE_C_VERIFIED);

    const serialized = JSON.stringify(result);
    assert.ok(serialized.includes('"stageCCleanupCompleted":true'));
    assert.ok(serialized.includes('"stageCVerificationCompleted":true'));
    assert.equal(serialized.includes('stageCCompleted'), false);
  } finally {
    env.restore();
  }
});

test('pg_trgm is left to migration replay while vector provisioning and gates remain intact', async () => {
  const env = installSyntheticHarnessEnvironment();
  try {
    const result = await harness.createHarness({
      runId: 'f12-synthetic-pg-trgm-replay',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    }).run();

    const extensionEvents = env.events.filter((event) =>
      typeof event.input === 'string' && event.input.includes('CREATE EXTENSION IF NOT EXISTS'));
    assert.equal(extensionEvents.length, 1);
    assert.ok(extensionEvents[0].input.includes('CREATE EXTENSION IF NOT EXISTS "vector";'));
    assert.doesNotMatch(
      extensionEvents[0].input,
      /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pg_trgm/i,
    );

    const extensionIndex = env.events.indexOf(extensionEvents[0]);
    const schemaSyncIndex = env.events.findIndex((event) => event.type === 'schema-sync');
    assert.ok(extensionIndex >= 0);
    assert.ok(schemaSyncIndex > extensionIndex);

    const migration = fs.readFileSync(
      path.join(
        BACKEND_ROOT,
        'prisma',
        'migrations',
        '20261021170000_student_document_search',
        'migration.sql',
      ),
      'utf8',
    );
    assert.match(migration, /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pg_trgm\s*;/i);
    assert.match(
      migration,
      /CREATE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+document_chunks_normalized_content_trgm_idx/i,
    );
    assert.match(migration, /USING\s+GIN\s*\(\s*normalized_content\s+gin_trgm_ops\s*\)/i);

    const verifierSource = fs.readFileSync(
      path.join(BACKEND_ROOT, 'scripts', 'verify-schema-sync.js'),
      'utf8',
    );
    assert.ok(
      verifierSource.includes('/CREATE\\s+EXTENSION\\s+IF\\s+NOT\\s+EXISTS\\s+"vector"/i'),
    );
    assert.ok(
      verifierSource.includes('/CREATE\\s+EXTENSION\\s+IF\\s+NOT\\s+EXISTS\\s+pg_trgm/i'),
    );
    assert.ok(
      verifierSource.includes(
        '/extensions\\s*=\\s*\\[[^\\]]*pgvector\\(map:\\s*"vector"\\)[^\\]]*pg_trgm/i',
      ),
    );
    assert.ok(
      verifierSource.includes(
        "const shadowSchema = `jeasr_schema_sync_${randomUUID().replaceAll('-', '')}`;",
      ),
    );

    for (const name of verifier.CATEGORIES) {
      assert.equal(result[name].status, 'PASS', `${name}: ${result[name].failures.join('; ')}`);
    }
    assert.deepEqual(env.verifierCalls.map((call) => call.name), ['pre', 'post', 'runtime']);
    assert.equal(result.harness.stageCCleanupCompleted, true);
    assert.equal(result.harness.stageCVerificationCompleted, true);
    assert.equal(result.harness.prismaCleanup.status, 'PASS');
    assert.equal(result.harness.prismaCleanup.ddlEvidenceOk, true);
    assert.equal(result.cleanup.failures.length, 0);
  } finally {
    env.restore();
  }
});

test('post-migration pre-Stage-C verifier runs the full ACL query and fails on a bad invariant', () => {
  const originalCreateContainerPgpassFile = support.createContainerPgpassFile;
  const originalRunDocker = support.runDocker;
  const sqlInputs = [];
  const base = {
    rolsuper: false,
    rolcreaterole: false,
    rolcreatedb: false,
    rolreplication: false,
    rolbypassrls: false,
    rolinherit: false,
  };
  const roles = [
    { rolname: verifier.VERIFY_ROLE, rolcanlogin: true, ...base },
    { rolname: verifier.OWNER_ROLE, rolcanlogin: false, ...base },
    { rolname: verifier.RUNTIME_ROLE, rolcanlogin: true, ...base },
  ];
  const membership = [{
    role_name: verifier.OWNER_ROLE,
    member_name: verifier.VERIFY_ROLE,
    grantor_name: 'postgres',
    set_option: true,
    inherit_option: false,
    admin_option: false,
  }];
  const safeSearchPath = ['search_path=pg_catalog, jeasr_resend_webhook'];
  const catalog = {
    schemaOwner: verifier.OWNER_ROLE,
    objects: [
      { nspname: verifier.SCHEMA_NAME, relname: 'resend_webhook_inbox', owner: verifier.OWNER_ROLE },
      { nspname: verifier.SCHEMA_NAME, relname: 'resend_webhook_audit', owner: verifier.OWNER_ROLE },
    ],
    functions: [
      {
        proname: 'process_resend_signed_event',
        prosecdef: true,
        proconfig: safeSearchPath,
        owner: verifier.OWNER_ROLE,
      },
      {
        proname: 'resend_webhook_audit_append_only_fn',
        prosecdef: false,
        proconfig: safeSearchPath,
        owner: verifier.OWNER_ROLE,
      },
    ],
    triggers: [{
      tgname: 'resend_webhook_audit_append_only_trg',
      definition: 'BEFORE INSERT OR UPDATE OR DELETE ON resend_webhook_audit',
    }],
    inboxConstraints: [{ conname: 'resend_webhook_inbox_dedupe_uq' }],
    otpNamespaces: [{ nspname: 'public' }],
  };
  const acl = {
    selectColumns: [...verifier.APPROVED_SELECT_COLUMNS],
    updateColumns: [...verifier.APPROVED_UPDATE_COLUMNS],
    ownerTablePrivileges: [],
    publicExecute: [],
    runtimeExecute: ['process_resend_signed_event'],
    runtimeUsage: true,
    runtimeDml: {
      inboxSelect: false,
      inboxInsert: false,
      inboxUpdate: false,
      inboxDelete: false,
      auditSelect: false,
      auditInsert: false,
      auditUpdate: false,
      auditDelete: false,
      otpSelect: false,
      otpUpdate: false,
    },
  };
  let aclResponse = acl;

  try {
    support.createContainerPgpassFile = () => ({
      path: '/fake/verifier-pgpass',
      cleanup: () => ({ status: 0, error: null }),
    });
    support.runDocker = (_trust, _args, options = {}) => {
      const input = typeof options.input === 'string' ? options.input : '';
      sqlInputs.push(input);
      if (input.includes('rolcanlogin')) return { status: 0, stdout: JSON.stringify(roles), stderr: '', error: null };
      if (input.includes('pg_auth_members') && input.includes('m.member IN (')) {
        return { status: 0, stdout: '[]', stderr: '', error: null };
      }
      if (input.includes('pg_auth_members')) {
        return { status: 0, stdout: JSON.stringify(membership), stderr: '', error: null };
      }
      if (input.includes("'schemaOwner'")) {
        return { status: 0, stdout: JSON.stringify([catalog]), stderr: '', error: null };
      }
      if (input.includes("'selectColumns'")) {
        return { status: 0, stdout: JSON.stringify([aclResponse]), stderr: '', error: null };
      }
      throw new Error(`unexpected verifier SQL: ${input.slice(0, 120)}`);
    };

    const options = {
      runId: 'f12-verifier-pre-stage-c',
      container: 'f12-synthetic',
      user: 'postgres',
      password: 'synthetic-password',
      verificationPassword: 'synthetic-password',
      runtimePassword: 'synthetic-password',
      bootstrapRole: 'postgres',
      trust: fakeTrust(),
      timeoutMs: 1000,
      root: path.resolve(BACKEND_ROOT, '..', '..'),
    };
    const result = verifier.runPreStageCChecks(options);
    assert.equal(result.static_contract.status, 'PASS');
    assert.equal(result.stage_a_lifecycle.status, 'PASS');
    assert.equal(result.catalog_invariants.status, 'PASS', JSON.stringify(result.catalog_invariants.failures));
    assert.equal(result.acl_invariants.status, 'PASS', JSON.stringify(result.acl_invariants.failures));
    assert.ok(sqlInputs.some((input) => input.includes('has_table_privilege')));
    assert.ok(sqlInputs.some((input) => input.includes(verifier.RUNTIME_ROLE)));

    aclResponse = { ...acl, runtimeExecute: ['unexpected_function'] };
    const failed = verifier.runPreStageCChecks(options);
    assert.equal(failed.acl_invariants.status, 'FAIL');
    assert.ok(failed.acl_invariants.failures.some((line) => line.includes('runtime does not have exactly one function EXECUTE grant')));
  } finally {
    support.createContainerPgpassFile = originalCreateContainerPgpassFile;
    support.runDocker = originalRunDocker;
  }
});

test('missing-relation ACL SQL fails closed and a Stage B failure leaves verification NOT_RUN', async () => {
  const missingRelation = {
    status: 3,
    stdout: '',
    stderr: 'ERROR:  42P01: relation "jeasr_resend_webhook.resend_webhook_inbox" does not exist',
    error: null,
  };
  const originalCreateContainerPgpassFile = support.createContainerPgpassFile;
  const originalRunDocker = support.runDocker;
  try {
    support.createContainerPgpassFile = () => ({
      path: '/fake/verifier-pgpass',
      cleanup: () => ({ status: 0, error: null }),
    });
    support.runDocker = () => missingRelation;
    assert.throws(
      () => verifier.psql({
        runId: 'f12-missing-relation',
        container: 'f12-synthetic',
        user: 'postgres',
        password: 'synthetic-password',
        trust: fakeTrust(),
        timeoutMs: 1000,
        root: path.resolve(BACKEND_ROOT, '..', '..'),
      }, verifier.aclQuery()),
      /relation "jeasr_resend_webhook\.resend_webhook_inbox" does not exist/,
    );
  } finally {
    support.createContainerPgpassFile = originalCreateContainerPgpassFile;
    support.runDocker = originalRunDocker;
  }

  const env = installSyntheticHarnessEnvironment({ stageBResult: missingRelation });
  try {
    const result = await harness.createHarness({
      runId: 'f12-synthetic-stage-b-failure',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    }).run();

    assert.equal(result.overall, 'FAIL');
    assert.equal(result.harness.failedStep, 'stage-b-definer-grants');
    assert.ok(result.harness.failure.includes('relation "jeasr_resend_webhook.resend_webhook_inbox" does not exist'));
    assert.equal(result.harness.steps.some((step) => step.name === 'verify-stage-b-acl'), false);
    assert.equal(result.harness.stageACommitted, true);
    assert.equal(result.harness.stageCAttempted, true);
    assert.equal(result.harness.stageCCleanupCompleted, true);
    assert.equal(result.harness.stageCVerificationCompleted, false);
    assert.equal(
      result.harness.stageCCompletionReason,
      harness.STAGE_C_REASON.CLEANUP_RETRY_AFTER_INTERMEDIATE_FAILURE,
    );
    assert.equal(result.harness.stageCEvidence.reason, harness.STAGE_C_REASON.CLEANUP_RETRY_AFTER_INTERMEDIATE_FAILURE);
    assert.equal(result.acl_invariants.status, 'NOT_RUN');
    assert.equal(result.runtime_behavior.status, 'NOT_RUN');
    assert.equal(env.verifierCalls.length, 0);
    assert.equal(env.spawnCalls.length, 0);
    assert.ok(env.dockerCalls.some((call) => (
      call.input && call.input.includes('STAGE C - BOOTSTRAP CLEANUP')
    )));
    assert.equal(env.dockerCalls.some((call) => (
      call.input && call.input.includes('resend_webhook_inbox')
    )), false);
  } finally {
    env.restore();
  }
});

test('failed post-migration ACL invariant prevents Stage C verification and runtime checks', async () => {
  const badPostResult = (options) => makeSyntheticPassResult(options.runId, {
    acl_invariants: verifier.category(
      'FAIL',
      ['synthetic post-Stage-C ACL evidence'],
      ['runtime has forbidden DML/SELECT privilege: otpSelect'],
      [],
    ),
  });
  const env = installSyntheticHarnessEnvironment({ postResult: badPostResult });
  try {
    const result = await harness.createHarness({
      runId: 'f12-synthetic-bad-post-acl',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    }).run();

    assert.equal(result.overall, 'FAIL');
    assert.equal(result.acl_invariants.status, 'FAIL');
    assert.equal(result.harness.stageCCleanupCompleted, true);
    assert.equal(result.harness.stageCVerificationCompleted, false);
    assert.equal(
      result.harness.stageCCompletionReason,
      harness.STAGE_C_REASON.STAGE_C_VERIFICATION_FAILED,
    );
    assert.equal(result.harness.stageCEvidence.reason, harness.STAGE_C_REASON.STAGE_C_VERIFICATION_FAILED);
    assert.equal(result.runtime_behavior.status, 'NOT_RUN');
    assert.equal(env.verifierCalls.filter((call) => call.name === 'runtime').length, 0);
    assert.equal(result.cleanup.status, 'PASS', JSON.stringify(result.cleanup.failures));
  } finally {
    env.restore();
  }
});

test('failed Stage C cleanup is CLEANUP_FAILED and never counts as verification', async () => {
  const stageCFailure = {
    status: 3,
    stdout: '',
    stderr: 'ERROR: synthetic Stage C membership revoke failure',
    error: null,
  };
  const env = installSyntheticHarnessEnvironment({ stageCResult: stageCFailure });
  try {
    const result = await harness.createHarness({
      runId: 'f12-synthetic-stage-c-cleanup-failure',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    }).run();

    assert.equal(result.overall, 'FAIL');
    assert.equal(result.harness.stageCCleanupCompleted, false);
    assert.equal(result.harness.stageCVerificationCompleted, false);
    assert.equal(result.harness.stageCCompletionReason, harness.STAGE_C_REASON.CLEANUP_FAILED);
    assert.equal(result.harness.stageCEvidence.reason, harness.STAGE_C_REASON.CLEANUP_FAILED);
    assert.equal(result.cleanup.status, 'FAIL');
    assert.ok(result.cleanup.failures.some((line) => line.includes('Stage C bootstrap cleanup was not completed')));
    assert.equal(env.verifierCalls.filter((call) => call.name === 'runtime').length, 0);
  } finally {
    env.restore();
  }
});

test('failure before Stage A reports NOT_REACHED instead of cleanup or verification success', async () => {
  const env = installSyntheticHarnessEnvironment({
    fixtureResult: { status: 'FAIL', failures: ['synthetic fixture refusal'] },
  });
  try {
    const result = await harness.createHarness({
      runId: 'f12-synthetic-before-stage-a',
      dockerPath: '/fake/docker',
      dockerContext: 'verified-local',
    }).run();

    assert.equal(result.overall, 'FAIL');
    assert.equal(result.harness.stageACommitted, false);
    assert.equal(result.harness.stageCAttempted, false);
    assert.equal(result.harness.stageCCleanupCompleted, false);
    assert.equal(result.harness.stageCVerificationCompleted, false);
    assert.equal(result.harness.stageCCompletionReason, harness.STAGE_C_REASON.NOT_REACHED);
    assert.equal(env.verifierCalls.length, 0);
  } finally {
    env.restore();
  }
});

test('F12 OTP source reconciliation: Prisma relation and updatedAt corrections', () => {
  const schema = fs.readFileSync(path.join(BACKEND_ROOT, 'prisma', 'schema.prisma'), 'utf8');

  assert.match(
    schema,
    /updatedAt\s+DateTime\s+@default\(now\(\)\)\s+@updatedAt\s+@map\("updated_at"\)\s+@db\.Timestamptz\(6\)/,
  );

  const noActionRelations = schema.match(/@relation\([^)\n]*onUpdate:\s*NoAction\)/g) || [];
  assert.equal(noActionRelations.length, 3, 'exactly three OTP relations target NoAction');

  const attemptRelations = schema.match(
    /attempt\s+OtpSendAttempt\s+@relation\(fields:\s*\[attemptId\][^)]*onUpdate:\s*NoAction\)/g,
  ) || [];
  assert.equal(attemptRelations.length, 2, 'both OTP attempt relations target NoAction');

  const proofRelations = schema.match(
    /proof\s+OtpRecoveryProof\s+@relation\(fields:\s*\[proofId\][^)]*onUpdate:\s*NoAction\)/g,
  ) || [];
  assert.equal(proofRelations.length, 1, 'the OTP proof relation targets NoAction');

  for (const fragment of [
    'fields: [attemptId], references: [attemptId], onDelete: Restrict, onUpdate: NoAction',
    'fields: [proofId], references: [proofId], onDelete: Restrict, onUpdate: NoAction',
  ]) {
    assert.ok(schema.includes(fragment), `missing relation fragment: ${fragment}`);
  }
});

test('F12 OTP source reconciliation: exact correlation index accepted only with matching partial index', () => {
  const migration = fs.readFileSync(
    path.join(
      BACKEND_ROOT,
      'prisma',
      'migrations',
      '20261127030000_add_otp_correlation_token',
      'migration.sql',
    ),
    'utf8',
  );
  const exactDiff = [
    '-- CreateExtension',
    'CREATE EXTENSION IF NOT EXISTS "pg_trgm";',
    '-- CreateExtension',
    'CREATE EXTENSION IF NOT EXISTS "vector";',
    '-- CreateIndex',
    'CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("correlation_token");',
    '',
  ].join('\n');

  assert.equal(
    schemaSync.classifyDiff(exactDiff, migration),
    schemaSync.DIFF_CLASSIFICATION.CORRELATION_INDEX_ARTIFACT,
  );
  assert.equal(
    schemaSync.classifyDiff(exactDiff, ''),
    schemaSync.DIFF_CLASSIFICATION.DRIFT,
    'must refuse the statement when partial-index provenance is absent',
  );
  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(migration),
    true,
  );
});

test('F12 OTP source reconciliation: fail-closed rejection of changed or extra SQL', () => {
  const migration = fs.readFileSync(
    path.join(
      BACKEND_ROOT,
      'prisma',
      'migrations',
      '20261127030000_add_otp_correlation_token',
      'migration.sql',
    ),
    'utf8',
  );
  const exactIndex = 'CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("correlation_token");';
  const diffWith = (statement) => `-- CreateIndex\n${statement}\n`;

  const rejectedDiffs = [
    diffWith('DROP INDEX "otp_send_attempts_correlation_token_uq";'),
    diffWith('CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq_other" ON "otp_send_attempts"("correlation_token");'),
    diffWith('CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts_other"("correlation_token");'),
    diffWith('CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("other_token");'),
    diffWith('CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("correlation_token", "owner_id");'),
    diffWith('CREATE INDEX "otp_send_attempts_owner_id_idx" ON "otp_send_attempts"("owner_id");'),
    diffWith('CREATE UNIQUE INDEX "OTP_SEND_ATTEMPTS_CORRELATION_TOKEN_UQ" ON "otp_send_attempts"("correlation_token");'),
    diffWith('CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "OTP_SEND_ATTEMPTS"("correlation_token");'),
    diffWith(`SELECT 1;\n${exactIndex}`),
    `${diffWith(exactIndex)}ALTER TABLE "otp_send_attempts" DROP COLUMN "state";\n`,
  ];
  for (const diff of rejectedDiffs) {
    assert.equal(
      schemaSync.classifyDiff(diff, migration),
      schemaSync.DIFF_CLASSIFICATION.DRIFT,
      `unexpectedly accepted diff: ${diff}`,
    );
  }

  const missingPredicate = migration.replace(
    'WHERE "correlation_token" IS NOT NULL',
    'WHERE "correlation_token" IS NULL',
  );
  assert.equal(
    schemaSync.classifyDiff(diffWith(exactIndex), missingPredicate),
    schemaSync.DIFF_CLASSIFICATION.DRIFT,
  );
  const noPredicate = migration.replace(/\s+WHERE "correlation_token" IS NOT NULL/, '');
  assert.equal(
    schemaSync.classifyDiff(diffWith(exactIndex), noPredicate),
    schemaSync.DIFF_CLASSIFICATION.DRIFT,
  );

  const uppercaseProvenance = migration
    .replace(/"otp_send_attempts_correlation_token_uq"/g, '"OTP_SEND_ATTEMPTS_CORRELATION_TOKEN_UQ"')
    .replace(/"otp_send_attempts"/g, '"OTP_SEND_ATTEMPTS"')
    .replace(/"correlation_token"/g, '"CORRELATION_TOKEN"');
  assert.equal(
    schemaSync.classifyDiff(diffWith(exactIndex), uppercaseProvenance),
    schemaSync.DIFF_CLASSIFICATION.DRIFT,
    'quoted identifiers in provenance must be case-sensitive',
  );

  const droppedIndexMigration = `${migration}\nDROP INDEX IF EXISTS "otp_send_attempts_correlation_token_uq";\n`;
  assert.equal(
    schemaSync.classifyDiff(diffWith(exactIndex), droppedIndexMigration),
    schemaSync.DIFF_CLASSIFICATION.DRIFT,
    'a later DROP INDEX must invalidate partial-index provenance',
  );
});

test('F12 OTP source reconciliation: extension-only and empty diff behavior unchanged', () => {
  const extensionOnly = [
    '-- CreateExtension',
    'CREATE EXTENSION IF NOT EXISTS "pg_trgm";',
    '-- CreateExtension',
    'CREATE EXTENSION IF NOT EXISTS "vector";',
    '',
  ].join('\n');

  assert.equal(schemaSync.classifyDiff('', ''), schemaSync.DIFF_CLASSIFICATION.EMPTY);
  assert.equal(
    schemaSync.classifyDiff(extensionOnly, ''),
    schemaSync.DIFF_CLASSIFICATION.EXTENSIONS_ONLY,
  );
  assert.equal(
    schemaSync.isExtensionStatement('CREATE EXTENSION IF NOT EXISTS "vector"'),
    true,
  );
  assert.equal(
    schemaSync.isExtensionStatement('CREATE EXTENSION IF NOT EXISTS "other"'),
    false,
  );
  assert.equal(
    schemaSync.isExtensionStatement('CREATE EXTENSION IF NOT EXISTS "VECTOR"'),
    false,
    'quoted extension identifiers must be case-sensitive',
  );
  assert.equal(
    schemaSync.isCorrelationIndexStatement(
      'CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("correlation_token")',
    ),
    true,
  );
  assert.equal(
    schemaSync.isCorrelationIndexStatement(
      'CREATE UNIQUE INDEX IF NOT EXISTS "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("correlation_token")',
    ),
    false,
  );
});

test('F12 OTP source reconciliation: bounded statement scan keeps classification under 100 ms', () => {
  const migrationCorpus = schemaSync.readMigrationSql();
  assert.ok(
    migrationCorpus.length >= 100000,
    `expected the full migration corpus, received ${migrationCorpus.length} bytes`,
  );

  const directDiagnosticDiff = [
    '-- CreateExtension',
    'CREATE EXTENSION IF NOT EXISTS "vector";',
    '-- CreateExtension',
    'CREATE EXTENSION IF NOT EXISTS "pg_trgm";',
    '-- CreateIndex',
    'CREATE UNIQUE INDEX "otp_send_attempts_correlation_token_uq" ON "otp_send_attempts"("correlation_token");',
    '',
  ].join('\n');

  const startedAt = process.hrtime.bigint();
  const classification = schemaSync.classifyDiff(
    directDiagnosticDiff,
    migrationCorpus,
  );
  const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;

  assert.equal(
    classification,
    schemaSync.DIFF_CLASSIFICATION.CORRELATION_INDEX_ARTIFACT,
  );
  assert.ok(
    elapsedMs < 100,
    `classifyDiff took ${elapsedMs.toFixed(3)} ms; expected under 100 ms`,
  );
});

test('F12 OTP source reconciliation: provenance checks are statement-scoped and linear', () => {
  const migrationCorpus = schemaSync.readMigrationSql();
  const correlationIndex = 'otp_send_attempts_correlation_token_uq';
  const partialCreate = `CREATE UNIQUE INDEX IF NOT EXISTS "${correlationIndex}"
  ON "otp_send_attempts" ("correlation_token")
  WHERE "correlation_token" IS NOT NULL;`;

  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(migrationCorpus),
    true,
    'the protected partial unique index must retain provenance',
  );

  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(
      `${migrationCorpus}\nDROP INDEX IF EXISTS "${correlationIndex}";\n`,
    ),
    false,
    'a matching DROP INDEX statement must invalidate provenance',
  );

  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(
      `${migrationCorpus}\nDROP INDEX "otp_send_attempts_owner_id_idx";\n`,
    ),
    true,
    'an unrelated DROP INDEX statement must not invalidate provenance',
  );

  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(
      `-- DROP INDEX "${correlationIndex}";\n${migrationCorpus}`,
    ),
    true,
    'a DROP INDEX appearing only in a line comment must not invalidate provenance',
  );

  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(
      `/* DROP INDEX "${correlationIndex}"; */\n${migrationCorpus}`,
    ),
    true,
    'a DROP INDEX appearing only in a block comment must not invalidate provenance',
  );

  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(
      `${migrationCorpus}\nDROP INDEX "${correlationIndex}";\n${partialCreate}\n`,
    ),
    false,
    'a stale CREATE after a DROP must not be accepted',
  );

  const uppercaseProvenance = migrationCorpus
    .replace(/"otp_send_attempts_correlation_token_uq"/g, '"OTP_SEND_ATTEMPTS_CORRELATION_TOKEN_UQ"')
    .replace(/"otp_send_attempts"/g, '"OTP_SEND_ATTEMPTS"')
    .replace(/"correlation_token"/g, '"CORRELATION_TOKEN"');
  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(uppercaseProvenance),
    false,
    'quoted provenance identifiers must remain case-sensitive',
  );

  const unterminatedProvenance = migrationCorpus.replace(
    /CREATE\s+UNIQUE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+"otp_send_attempts_correlation_token_uq"\s+ON\s+"otp_send_attempts"\s*\(\s*"correlation_token"\s*\)\s+WHERE\s+"correlation_token"\s+IS\s+NOT\s+NULL\s*;/,
    partialCreate.replace(/;$/, ''),
  );
  assert.equal(
    schemaSync.hasMatchingPartialUniqueIndex(unterminatedProvenance),
    false,
    'an unterminated CREATE statement must not be accepted',
  );
});
