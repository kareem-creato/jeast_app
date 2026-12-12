#!/usr/bin/env node
'use strict';

// F-12 AUDIT-01 remediation: independent static, catalog, ACL and runtime
// verification for the dedicated jeasr_resend_webhook schema.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const support = require('./f12-docker-support');
const fixture = require('./apply-f12-public-fixture');

const BACKEND_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..', '..');
const SCHEMA_PATH = path.join(BACKEND_ROOT, 'prisma', 'schema.prisma');
const F12_MIGRATION_PATH = path.join(
  BACKEND_ROOT,
  'prisma',
  'migrations',
  '20261127100000_add_resend_webhook_f12_foundation',
  'migration.sql',
);
const F12_PROVISIONING_PATH = path.join(
  BACKEND_ROOT,
  'prisma',
  'provisioning',
  'resend-webhook-f12-identities.sql',
);
const VERIFY_SCHEMA_SYNC_PATH = path.join(BACKEND_ROOT, 'scripts', 'verify-schema-sync.js');
const MANIFEST_PATH = path.join(__dirname, 'f12-protected-manifest.json');
const MANIFEST_SHA256 = '9825f5cb02b76ebf19284fc1342d0b00d0df046fd6d3bc9b78e45501a55ebdf9';

const VERIFY_ROLE = 'jeasr_f12_verify_migration_login';
const OWNER_ROLE = 'jeasr_resend_webhook_ingestor';
const RUNTIME_ROLE = 'jeasr_resend_webhook_login';
const SCHEMA_NAME = 'jeasr_resend_webhook';
const DATABASE_NAME = 'jeasr_test';
const GUC = 'jeasr.resend_webhook_authorization';
const CORRELATION_INDEX = 'otp_send_attempts_correlation_token_uq';

const CATEGORIES = [
  'static_contract',
  'catalog_invariants',
  'acl_invariants',
  'migration_replay',
  'runtime_behavior',
  'stage_a_lifecycle',
  'stage_c_lifecycle',
  'cleanup',
];

const APPROVED_SELECT_COLUMNS = [
  'attempt_id',
  'correlation_token',
  'provider_account_id',
  'purpose',
  'owner_id',
  'fencing_generation',
  'state',
  'provider_message_id',
];

const APPROVED_UPDATE_COLUMNS = ['provider_message_id', 'updated_at'];

const EXPECTED_PROTECTED_HASHES = {
  'apps/backend/prisma/migrations/20261127100000_add_resend_webhook_f12_foundation/migration.sql':
    '18077fe6b16fd040808602109138698afa6ce7973de81cf31a172b2850b2b299',
  'apps/backend/prisma/provisioning/resend-webhook-f12-identities.sql':
    '3451f5dc38ffc6c9ba5e893e742afe495aca55a44ba100312176373208e56924',
  'apps/backend/scripts/verify-schema-sync.js':
    '9137fbada13d7b3e38b1a62991fb17c9bd9f1ee2beb2abf9d9f8e1aca8b62239',
  'apps/backend/prisma/schema.prisma':
    '06c431553150408db2039942c49c9c7ba5dc752d599b99789cf36f9dda172378',
  'apps/backend/package-lock.json':
    '0d07efde6ab5ba3482712d8c001b6b1d8d3f83ec51dd78719bbb368cd3e0ecb0',
  '.github/workflows/ci.yml':
    '5c4e8b7b71e4a1663dd2d53f15f578cfa222d18dd7f9f1fca4bdcb4d1cc849d1',
};

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function sha256File(filePath) {
  return sha256(fs.readFileSync(filePath));
}

function category(status = 'NOT_RUN', evidence = [], failures = [], artifacts = []) {
  return { status, evidence, failures, artifacts };
}

function emptyResult(runId = null) {
  const result = { runId, generatedAt: new Date().toISOString() };
  for (const name of CATEGORIES) {
    result[name] = category('NOT_RUN', ['not run in this phase'], [], []);
  }
  return result;
}

function put(result, name, value) {
  if (!CATEGORIES.includes(name)) throw new Error(`unknown result category ${name}`);
  result[name] = value;
  return result;
}

function isPlaceholder(entry) {
  return (
    entry &&
    entry.status === 'NOT_RUN' &&
    Array.isArray(entry.evidence) &&
    entry.evidence.includes('not run in this phase') &&
    (!entry.failures || entry.failures.length === 0)
  );
}

function mergeResults(results) {
  const list = Array.isArray(results) ? results : [];
  const merged = emptyResult(list.find((result) => result && result.runId)?.runId || null);
  for (const name of CATEGORIES) {
    const present = list.filter((result) => result && result[name]);
    if (present.length !== list.length || present.length === 0) {
      merged[name] = category('FAIL', [], ['missing category in one or more phase outputs'], []);
      continue;
    }
    const meaningful = present.filter((result) => !isPlaceholder(result[name]));
    if (meaningful.length === 0) continue;
    const statuses = meaningful.map((result) => result[name].status);
    if (statuses.includes('FAIL')) {
      merged[name].status = 'FAIL';
    } else if (statuses.every((status) => status === 'PASS')) {
      merged[name].status = 'PASS';
    } else {
      merged[name].status = 'NOT_RUN';
    }
    merged[name].evidence = [];
    merged[name].failures = [];
    merged[name].artifacts = [];
    for (const result of meaningful) {
      const entry = result[name];
      merged[name].evidence.push(...(entry.evidence || []));
      merged[name].failures.push(...(entry.failures || []));
      merged[name].artifacts.push(...(entry.artifacts || []));
    }
  }
  return merged;
}

function overallStatus(result) {
  if (!result || typeof result !== 'object') return 'FAIL';
  for (const name of CATEGORIES) {
    if (!result[name] || !result[name].status) return 'FAIL';
    if (result[name].status !== 'PASS') return 'FAIL';
  }
  return 'PASS';
}

function evaluateResult(result) {
  return { ...result, overall: overallStatus(result) };
}

function verifyProtectedManifest(root = REPO_ROOT) {
  const failures = [];
  const evidence = [];
  if (!fs.existsSync(MANIFEST_PATH)) {
    return { ok: false, failures: ['protected manifest is missing'], evidence };
  }
  const manifestText = fs.readFileSync(MANIFEST_PATH);
  const actualManifestHash = sha256(manifestText);
  if (actualManifestHash !== MANIFEST_SHA256) {
    failures.push(`protected manifest hash drift: ${actualManifestHash}`);
  } else {
    evidence.push(`protected manifest hash ${actualManifestHash}`);
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestText.toString('utf8'));
  } catch {
    return { ok: false, failures: ['protected manifest is not valid JSON'], evidence };
  }

  if (!manifest || manifest.version !== 1 || !manifest.files) {
    failures.push('protected manifest structure is invalid');
  } else {
    for (const [relative, expected] of Object.entries(manifest.files)) {
      const absolute = path.join(root, relative);
      if (!fs.existsSync(absolute)) {
        failures.push(`protected file missing: ${relative}`);
        continue;
      }
      const actual = sha256File(absolute);
      if (actual !== expected) failures.push(`protected hash drift: ${relative}`);
    }
    evidence.push(`checked ${Object.keys(manifest.files).length} protected files`);
  }

  for (const [relative, expected] of Object.entries(EXPECTED_PROTECTED_HASHES)) {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute)) {
      failures.push(`absolute protected file missing: ${relative}`);
      continue;
    }
    const actual = sha256File(absolute);
    if (actual !== expected) failures.push(`absolute protected hash drift: ${relative}`);
  }
  evidence.push(`checked ${Object.keys(EXPECTED_PROTECTED_HASHES).length} explicit protected hashes`);

  return { ok: failures.length === 0, failures, evidence };
}

function verifyStaticContract(root = REPO_ROOT) {
  const failures = [];
  const evidence = [];
  const manifest = verifyProtectedManifest(root);
  failures.push(...manifest.failures);
  evidence.push(...manifest.evidence);

  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  if (/multiSchema/i.test(schema)) failures.push('schema.prisma contains multiSchema');
  if (/@@schema/i.test(schema)) failures.push('schema.prisma contains @@schema');
  if (/model\s+\w*ResendWebhook\w*|model\s+\w*WebhookInbox\w*/i.test(schema)) {
    failures.push('schema.prisma contains an F-12 webhook model');
  }
  if (!/generator client\s*\{[^}]*prisma-client-js/s.test(schema)) {
    failures.push('generator client block changed');
  }
  if (!/datasource db\s*\{[^}]*provider\s*=\s*"postgresql"/s.test(schema)) {
    failures.push('datasource provider changed');
  }

  const migration = fs.readFileSync(F12_MIGRATION_PATH, 'utf8');
  const provisioningSql = fs.readFileSync(F12_PROVISIONING_PATH, 'utf8');
  const requiredMigrationFragments = [
    OWNER_ROLE,
    RUNTIME_ROLE,
    'SET LOCAL ROLE jeasr_resend_webhook_ingestor',
    'SECURITY DEFINER',
    'SECURITY INVOKER',
    'SET search_path = pg_catalog, jeasr_resend_webhook',
    `session_user <> '${RUNTIME_ROLE}'`,
    `current_user <> '${OWNER_ROLE}'`,
    `${GUC}`,
    'WHERE "correlation_token" = v_correlation_token;',
    'a."fencing_generation" = v_generation',
    'a."owner_id" = v_owner_id',
    'a."state" = v_state',
    'ON CONFLICT (provider, environment, provider_account_id, svix_id) DO NOTHING',
    'REVOKE ALL ON FUNCTION jeasr_resend_webhook.process_resend_signed_event(',
    `GRANT USAGE ON SCHEMA ${SCHEMA_NAME} TO ${RUNTIME_ROLE}`,
    'RESET ROLE;',
    'COMMIT;',
  ];
  for (const fragment of requiredMigrationFragments) {
    if (!migration.includes(fragment)) failures.push(`F-12 migration missing fragment: ${fragment}`);
  }

  const functionMatches = migration.match(/CREATE FUNCTION jeasr_resend_webhook\.process_resend_signed_event\(/g) || [];
  if (functionMatches.length !== 1) {
    failures.push(`expected exactly one orchestration function, found ${functionMatches.length}`);
  }

  const auditFn = migration.match(/CREATE FUNCTION jeasr_resend_webhook\.resend_webhook_audit_append_only_fn\(\)([\s\S]*?)\$f12_audit_fn\$/);
  if (!auditFn || !/SECURITY INVOKER/.test(auditFn[1])) {
    failures.push('audit trigger function is not SECURITY INVOKER');
  }

  const auditTrigger = migration.match(/CREATE TRIGGER "resend_webhook_audit_append_only_trg"([\s\S]*?)EXECUTE FUNCTION jeasr_resend_webhook\.resend_webhook_audit_append_only_fn\(\);/);
  if (!auditTrigger || !/BEFORE INSERT OR UPDATE OR DELETE/.test(auditTrigger[1])) {
    failures.push('append-only audit trigger registration changed');
  }

  const auditSanitizers = [
    'v_event_type := CASE',
    'v_provider_email_id := CASE',
    'v_correlation_token := CASE',
    'event_id, attempt_id, correlation_token, provider_email_id,\n      classification, reason_code, ingestion_decision,',
  ];
  for (const fragment of auditSanitizers) {
    if (!migration.includes(fragment)) failures.push(`AUDIT-02 sanitized-value fragment missing: ${fragment}`);
  }

  for (const fragment of [
    `CREATE SCHEMA ${SCHEMA_NAME}`,
    'WITH SET TRUE, INHERIT FALSE, ADMIN FALSE',
    'Bootstrap ONLY',
    'REVOKE jeasr_resend_webhook_ingestor FROM %I',
  ]) {
    if (!provisioningSql.includes(fragment)) failures.push(`provisioning contract fragment missing: ${fragment}`);
  }
  evidence.push('static SQL contract fragments verified');

  return { ok: failures.length === 0, failures, evidence };
}

function trustFor(options) {
  if (options.trust) return options.trust;
  options.trust = support.validateDockerTrust({
    dockerPath: options.dockerPath,
    contextName: options.dockerContext,
    env: process.env,
    cwd: options.root || REPO_ROOT,
    timeoutMs: options.timeoutMs || 120000,
  });
  return options.trust;
}

function dockerExec(options, args, input) {
  const result = support.runDocker(trustFor(options), args, {
    cwd: options.root || REPO_ROOT,
    env: process.env,
    timeoutMs: options.timeoutMs || 120000,
    input,
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    error: result.error ? result.error.message || String(result.error) : null,
  };
}

function psql(options, sql, mode = 'json') {
  const trust = trustFor(options);
  const user = options.user || 'postgres';
  const password = options.password;
  const pgpass = support.createContainerPgpassFile(trust, options.container, {
    password,
    database: DATABASE_NAME,
    user,
    runId: options.runId || 'verifier',
    role: user,
    cwd: options.root || REPO_ROOT,
    env: process.env,
    timeoutMs: options.timeoutMs || 120000,
  });
  const args = [
    'exec',
    '-i',
    '-e',
    `PGPASSFILE=${pgpass.path}`,
    options.container,
    'psql',
    '-X',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    user,
    '-d',
    DATABASE_NAME,
    mode === 'json' ? '-At' : '-At',
  ];
  support.assertNoSecretInArgs(args, [password]);
  let result;
  try {
    result = support.runDocker(trust, args, {
      cwd: options.root || REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs || 120000,
      input: sql,
    });
  } finally {
    try {
      const cleanup = pgpass.cleanup();
      if (Array.isArray(options.pgpassCleanups)) {
        options.pgpassCleanups.push({
          path: pgpass.path,
          status: cleanup && cleanup.status !== undefined ? cleanup.status : null,
          error: cleanup && cleanup.error ? String(cleanup.error.message || cleanup.error) : null,
        });
      }
    } catch (error) {
      if (Array.isArray(options.pgpassCleanups)) {
        options.pgpassCleanups.push({
          path: pgpass.path,
          status: null,
          error: error && error.message ? error.message : String(error),
        });
      }
    }
  }
  if (options.allowFailure) return result;
  if (result.error || result.status !== 0) {
    throw new Error(
      `psql failed for ${user}: ${[result.stderr, result.stdout, result.error?.message || result.error]
        .filter(Boolean)
        .join('\n')}`,
    );
  }
  if (mode !== 'json') return result.stdout;
  const text = String(result.stdout || '').trim();
  if (!text) return [];
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`psql returned non-JSON output: ${text.slice(0, 500)}`);
  }
}

function jsonAgg(innerSql) {
  return `SELECT coalesce(json_agg(x), '[]'::json)::text FROM (${innerSql}) x;`;
}

function roleAttributesQuery() {
  return jsonAgg(`
    SELECT r.rolname, r.rolcanlogin, r.rolsuper, r.rolcreaterole, r.rolcreatedb,
           r.rolreplication, r.rolbypassrls, r.rolinherit
      FROM pg_roles r
     WHERE r.rolname IN ('${VERIFY_ROLE}','${OWNER_ROLE}','${RUNTIME_ROLE}')
  `);
}

function membershipQuery(memberRole = null) {
  const memberFilter = memberRole ? `AND m.member = '${memberRole}'::regrole` : '';
  return jsonAgg(`
    SELECT m.roleid::regrole::text AS role_name,
           m.member::regrole::text AS member_name,
           m.grantor::regrole::text AS grantor_name,
           m.set_option, m.inherit_option, m.admin_option
      FROM pg_auth_members m
     WHERE m.roleid = '${OWNER_ROLE}'::regrole
       AND m.member = '${VERIFY_ROLE}'::regrole
       ${memberFilter}
  `);
}

function forbiddenMembershipQuery() {
  return jsonAgg(`
    SELECT m.member::regrole::text AS member_name, m.roleid::regrole::text AS role_name
      FROM pg_auth_members m
     WHERE m.member IN ('${VERIFY_ROLE}'::regrole, '${RUNTIME_ROLE}'::regrole)
       AND (
         m.roleid IN ('${OWNER_ROLE}'::regrole, 'jeasr_app_role'::regrole,
                      'jeasr_otp_proof_ingestor'::regrole, 'jeasr_otp_recovery_operator'::regrole)
         OR m.roleid::regrole::text ~* 'f11|recovery.*decision'
       )
  `);
}

function catalogQuery() {
  return `SELECT json_build_object(
    'schemaOwner', (SELECT n.nspowner::regrole::text FROM pg_namespace n WHERE n.nspname = '${SCHEMA_NAME}'),
    'objects', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
      SELECT n.nspname, c.relname, r.rolname AS owner
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_roles r ON r.oid = c.relowner
       WHERE n.nspname = '${SCHEMA_NAME}'
         AND c.relname IN ('resend_webhook_inbox','resend_webhook_audit')
    ) x),
    'functions', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
      SELECT n.nspname, p.proname, p.prosecdef, p.proconfig, r.rolname AS owner
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        JOIN pg_roles r ON r.oid = p.proowner
       WHERE n.nspname = '${SCHEMA_NAME}'
         AND p.proname IN ('process_resend_signed_event','resend_webhook_audit_append_only_fn')
    ) x),
    'triggers', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
      SELECT t.tgname, c.relname AS table_name, pg_get_triggerdef(t.oid) AS definition
        FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = '${SCHEMA_NAME}' AND NOT t.tgisinternal
    ) x),
    'inboxConstraints', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
      SELECT conname, pg_get_constraintdef(oid) AS definition
        FROM pg_constraint
       WHERE conrelid = '${SCHEMA_NAME}.resend_webhook_inbox'::regclass
    ) x),
    'otpNamespaces', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
      SELECT n.nspname, c.relname
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE c.relname = 'otp_send_attempts' AND c.relkind = 'r'
    ) x)
  )::text;`;
}

function aclQuery() {
  return `SELECT json_build_object(
    'selectColumns', (SELECT coalesce(json_agg(x.column_name), '[]'::json) FROM information_schema.column_privileges x
       WHERE x.table_schema = 'public' AND x.table_name = 'otp_send_attempts'
         AND x.grantee = '${OWNER_ROLE}' AND x.privilege_type = 'SELECT'),
    'updateColumns', (SELECT coalesce(json_agg(x.column_name), '[]'::json) FROM information_schema.column_privileges x
       WHERE x.table_schema = 'public' AND x.table_name = 'otp_send_attempts'
         AND x.grantee = '${OWNER_ROLE}' AND x.privilege_type = 'UPDATE'),
    'ownerTablePrivileges', (SELECT coalesce(json_agg(x.privilege_type), '[]'::json) FROM information_schema.table_privileges x
       WHERE x.table_schema = 'public' AND x.table_name = 'otp_send_attempts'
         AND x.grantee = '${OWNER_ROLE}'),
    'publicExecute', (SELECT coalesce(json_agg(x.routine_name), '[]'::json) FROM information_schema.routine_privileges x
       WHERE x.specific_schema = '${SCHEMA_NAME}' AND x.grantee = 'PUBLIC' AND x.privilege_type = 'EXECUTE'),
    'runtimeExecute', (SELECT coalesce(json_agg(x.routine_name), '[]'::json) FROM information_schema.routine_privileges x
       WHERE x.specific_schema = '${SCHEMA_NAME}' AND x.grantee = '${RUNTIME_ROLE}' AND x.privilege_type = 'EXECUTE'),
    'runtimeUsage', (SELECT has_schema_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}', 'USAGE')),
    'runtimeDml', (SELECT json_build_object(
      'inboxSelect', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_inbox', 'SELECT'),
      'inboxInsert', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_inbox', 'INSERT'),
      'inboxUpdate', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_inbox', 'UPDATE'),
      'inboxDelete', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_inbox', 'DELETE'),
      'auditSelect', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_audit', 'SELECT'),
      'auditInsert', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_audit', 'INSERT'),
      'auditUpdate', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_audit', 'UPDATE'),
      'auditDelete', has_table_privilege('${RUNTIME_ROLE}', '${SCHEMA_NAME}.resend_webhook_audit', 'DELETE'),
      'otpSelect', has_table_privilege('${RUNTIME_ROLE}', 'public.otp_send_attempts', 'SELECT'),
      'otpUpdate', has_table_privilege('${RUNTIME_ROLE}', 'public.otp_send_attempts', 'UPDATE')
    ))
  )::text;`;
}

function sorted(values) {
  return [...(values || [])].sort();
}

function sameSet(actual, expected) {
  return JSON.stringify(sorted(actual)) === JSON.stringify(sorted(expected));
}

function checkRoleAttributes(rows, failures) {
  const byName = Object.fromEntries((rows || []).map((row) => [row.rolname, row]));
  const verification = byName[VERIFY_ROLE];
  const owner = byName[OWNER_ROLE];
  const runtime = byName[RUNTIME_ROLE];
  if (!verification || verification.rolcanlogin !== true) failures.push(`${VERIFY_ROLE} must be LOGIN`);
  if (!owner || owner.rolcanlogin !== false) failures.push(`${OWNER_ROLE} must be NOLOGIN`);
  if (!runtime || runtime.rolcanlogin !== true) failures.push(`${RUNTIME_ROLE} must be LOGIN`);
  for (const [name, row] of Object.entries({ verification, owner, runtime })) {
    if (!row) continue;
    if (row.rolsuper || row.rolcreaterole || row.rolcreatedb || row.rolreplication || row.rolbypassrls) {
      failures.push(`${name} has a forbidden role attribute`);
    }
  }
  if (verification && verification.rolinherit !== false) failures.push(`${VERIFY_ROLE} must be NOINHERIT`);
  if (owner && owner.rolinherit !== false) failures.push(`${OWNER_ROLE} must be NOINHERIT`);
  if (runtime && runtime.rolinherit !== false) failures.push(`${RUNTIME_ROLE} must be NOINHERIT`);
}

function checkCatalog(catalog, failures) {
  if (catalog.schemaOwner !== OWNER_ROLE) failures.push('dedicated schema owner is incorrect');
  const objectNames = sorted((catalog.objects || []).map((row) => `${row.nspname}.${row.relname}`));
  const expectedObjects = [`${SCHEMA_NAME}.resend_webhook_audit`, `${SCHEMA_NAME}.resend_webhook_inbox`];
  if (JSON.stringify(objectNames) !== JSON.stringify(sorted(expectedObjects))) {
    failures.push('F-12 tables are missing, extra, or outside the dedicated schema');
  }
  for (const row of catalog.objects || []) {
    if (row.owner !== OWNER_ROLE) failures.push(`wrong owner for ${row.relname}`);
  }

  const functions = Object.fromEntries((catalog.functions || []).map((row) => [row.proname, row]));
  const orchestration = functions.process_resend_signed_event;
  const auditFunction = functions.resend_webhook_audit_append_only_fn;
  if (!orchestration || !orchestration.prosecdef) failures.push('orchestration function is not SECURITY DEFINER');
  if (!orchestration || orchestration.owner !== OWNER_ROLE) failures.push('orchestration function owner is incorrect');
  if (!auditFunction || auditFunction.prosecdef) failures.push('audit trigger function must be SECURITY INVOKER');
  if (!orchestration || !Array.isArray(orchestration.proconfig) || !orchestration.proconfig.includes('search_path=pg_catalog, jeasr_resend_webhook')) {
    failures.push('orchestration function search_path is not fixed and safe');
  }
  if (!auditFunction || !Array.isArray(auditFunction.proconfig) || !auditFunction.proconfig.includes('search_path=pg_catalog, jeasr_resend_webhook')) {
    failures.push('audit function search_path is not fixed and safe');
  }

  const triggerNames = sorted((catalog.triggers || []).map((row) => row.tgname));
  if (JSON.stringify(triggerNames) !== JSON.stringify(['resend_webhook_audit_append_only_trg'])) {
    failures.push('unexpected F-12 trigger set');
  }
  const trigger = (catalog.triggers || []).find((row) => row.tgname === 'resend_webhook_audit_append_only_trg');
  if (!trigger || !/BEFORE INSERT OR UPDATE OR DELETE/.test(trigger.definition)) {
    failures.push('append-only audit trigger registration is incorrect');
  }

  const constraintNames = sorted((catalog.inboxConstraints || []).map((row) => row.conname));
  if (!constraintNames.includes('resend_webhook_inbox_dedupe_uq')) {
    failures.push('inbox dedupe uniqueness constraint is missing');
  }

  const otpNamespaces = (catalog.otpNamespaces || []).map((row) => row.nspname);
  if (!otpNamespaces.includes('public')) failures.push('public.otp_send_attempts is absent');
  for (const namespace of otpNamespaces) {
    if (namespace !== 'public' && !namespace.startsWith('jeasr_schema_sync_')) {
      failures.push(`unexpected otp_send_attempts in schema ${namespace}`);
    }
  }
}

function checkAcl(acl, failures) {
  if (!sameSet(acl.selectColumns, APPROVED_SELECT_COLUMNS)) failures.push('exact SELECT column grant set mismatch');
  if (!sameSet(acl.updateColumns, APPROVED_UPDATE_COLUMNS)) failures.push('exact UPDATE column grant set mismatch');
  if ((acl.ownerTablePrivileges || []).length) failures.push('definer has an unexpected table-level OTP grant');
  if ((acl.publicExecute || []).length) failures.push('PUBLIC retains EXECUTE on an F-12 function');
  if (!sameSet(acl.runtimeExecute, ['process_resend_signed_event'])) {
    failures.push('runtime does not have exactly one function EXECUTE grant');
  }
  if (acl.runtimeUsage !== true) failures.push('runtime lacks schema USAGE');
  for (const [name, value] of Object.entries(acl.runtimeDml || {})) {
    if (value !== false) failures.push(`runtime has forbidden DML/SELECT privilege: ${name}`);
  }
}

function runPreStageCChecks(options) {
  const result = emptyResult(options.runId);
  const staticCheck = verifyStaticContract(options.root || REPO_ROOT);
  put(
    result,
    'static_contract',
    category(staticCheck.ok ? 'PASS' : 'FAIL', staticCheck.evidence, staticCheck.failures, [MANIFEST_PATH]),
  );

  try {
    const roles = psql(options, roleAttributesQuery());
    const membership = psql(options, membershipQuery());
    const forbidden = psql(options, forbiddenMembershipQuery());
    const lifecycleFailures = [];
    checkRoleAttributes(roles, lifecycleFailures);
    if (membership.length !== 1) {
      lifecycleFailures.push('Stage A temporary owner membership is not present exactly once');
    } else {
      const row = membership[0];
      if (row.role_name !== OWNER_ROLE || row.member_name !== VERIFY_ROLE) {
        lifecycleFailures.push('Stage A membership role/member is incorrect');
      }
      if (!row.set_option) lifecycleFailures.push('Stage A membership lacks SET TRUE');
      if (row.inherit_option !== false) lifecycleFailures.push('Stage A membership lacks INHERIT FALSE');
      if (row.admin_option !== false) lifecycleFailures.push('Stage A membership lacks ADMIN FALSE');
      if (row.grantor_name !== (options.bootstrapRole || 'postgres')) {
        lifecycleFailures.push('Stage A grantor is not Bootstrap');
      }
    }
    if ((forbidden || []).length) lifecycleFailures.push('forbidden verification/runtime membership found');
    put(
      result,
      'stage_a_lifecycle',
      category(lifecycleFailures.length ? 'FAIL' : 'PASS', [
        `roles=${JSON.stringify(roles)}`,
        `membership=${JSON.stringify(membership)}`,
        `forbidden=${JSON.stringify(forbidden)}`,
      ], lifecycleFailures),
    );

    const catalog = psql(options, catalogQuery())[0] || {};
    const catalogFailures = [];
    checkCatalog(catalog, catalogFailures);
    put(
      result,
      'catalog_invariants',
      category(catalogFailures.length ? 'FAIL' : 'PASS', [JSON.stringify(catalog)], catalogFailures),
    );

    const acl = psql(options, aclQuery())[0] || {};
    const aclFailures = [];
    checkAcl(acl, aclFailures);
    put(
      result,
      'acl_invariants',
      category(aclFailures.length ? 'FAIL' : 'PASS', [JSON.stringify(acl)], aclFailures),
    );
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    for (const name of ['stage_a_lifecycle', 'catalog_invariants', 'acl_invariants']) {
      put(result, name, category('FAIL', [], [message]));
    }
  }
  return result;
}

function runPostStageCChecks(options) {
  const result = emptyResult(options.runId);
  try {
    const membership = psql(options, membershipQuery());
    const roles = psql(options, roleAttributesQuery());
    const forbidden = psql(options, forbiddenMembershipQuery());
    const failures = [];
    checkRoleAttributes(roles, failures);
    if (membership.length !== 0) failures.push('Stage C did not remove temporary owner membership');
    if ((forbidden || []).length) failures.push('forbidden membership remains after Stage C');

    const verification = {
      ...options,
      user: VERIFY_ROLE,
      password: options.verificationPassword,
      allowFailure: true,
    };
    const setRole = psql(verification, `SET ROLE ${OWNER_ROLE}; SELECT 1;`, 'text');
    if (setRole.status === 0) failures.push('verification identity retained owner SET ROLE after Stage C');

    put(
      result,
      'stage_c_lifecycle',
      category(failures.length ? 'FAIL' : 'PASS', [
        `membership=${JSON.stringify(membership)}`,
        `forbidden=${JSON.stringify(forbidden)}`,
        `postStageCSetRoleStatus=${setRole.status}`,
      ], failures),
    );

    const catalog = psql(options, catalogQuery())[0] || {};
    const catalogFailures = [];
    checkCatalog(catalog, catalogFailures);
    put(result, 'catalog_invariants', category(catalogFailures.length ? 'FAIL' : 'PASS', [JSON.stringify(catalog)], catalogFailures));

    const acl = psql(options, aclQuery())[0] || {};
    const aclFailures = [];
    checkAcl(acl, aclFailures);
    put(result, 'acl_invariants', category(aclFailures.length ? 'FAIL' : 'PASS', [JSON.stringify(acl)], aclFailures));
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    for (const name of ['stage_c_lifecycle', 'catalog_invariants', 'acl_invariants']) {
      put(result, name, category('FAIL', [], [message]));
    }
  }
  return result;
}

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

function sqlString(value) {
  if (value === null || value === undefined) return 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
}

function insertAttemptSql(attempt) {
  return `
 INSERT INTO public."otp_send_attempts" (
   "attempt_id","token_hash","aggregate_key","purpose","subject_digest","recipient_hash",
   "provider_account_id","message_id","provider_message_id","reserved_by","owner_id","state",
   "aggregate_window_start","cooldown_epoch","hit_count_snapshot","idempotency_key",
   "created_at","updated_at","fencing_generation","correlation_token"
 ) VALUES (
   ${sqlString(attempt.attemptId)}::uuid,
   ${sqlString(attempt.tokenHash)}, ${sqlString(attempt.aggregateKey)}, ${sqlString(attempt.purpose)},
   ${sqlString(attempt.subjectDigest)}, ${sqlString(attempt.recipientHash)},
   ${sqlString(attempt.providerAccountId)}, ${sqlString(attempt.messageId)},
   ${sqlString(attempt.providerMessageId)}, ${sqlString(attempt.reservedBy)},
   ${sqlString(attempt.ownerId)}, ${sqlString(attempt.state)}, now(), now(), 0,
   ${sqlString(attempt.idempotencyKey)}, now(), now(), ${attempt.fencingGeneration},
   ${sqlString(attempt.correlationToken)}
 );
 `;
}

function makeAttempt(overrides = {}) {
  const id = crypto.randomUUID();
  return {
    attemptId: crypto.randomUUID(),
    tokenHash: randomHex(32),
    aggregateKey: `agg-${id}`,
    purpose: 'email',
    subjectDigest: randomHex(24),
    recipientHash: randomHex(32),
    providerAccountId: 'resend:v1:testacct:test',
    messageId: `msg-${id}`,
    providerMessageId: null,
    reservedBy: 'f12-runtime-test',
    ownerId: `synthetic-owner-${id}`,
    state: 'SENDING',
    fencingGeneration: 1,
    correlationToken: crypto.randomUUID(),
    idempotencyKey: `idem-${id}`,
    ...overrides,
  };
}

function callFunctionSql(attempt, overrides = {}) {
  const provider = sqlString(overrides.provider ?? 'RESEND');
  const environment = sqlString(overrides.environment ?? 'test');
  const providerAccountId = sqlString(overrides.providerAccountId ?? attempt.providerAccountId);
  const svixId = sqlString(overrides.svixId ?? `svix-${crypto.randomUUID()}`);
  const eventType = overrides.eventTypeRaw || sqlString(overrides.eventType ?? 'email.sent');
  const providerEmailId = overrides.providerEmailIdRaw || sqlString(overrides.providerEmailId ?? `pm-${crypto.randomUUID()}`);
  const correlationToken = overrides.correlationTokenRaw || sqlString(overrides.correlationToken ?? attempt.correlationToken);
  const payloadHash = sqlString(overrides.payloadHash ?? randomHex(32));
  const expectedPurpose = sqlString(overrides.expectedPurpose ?? attempt.purpose);
  const receivedAt = overrides.receivedAtRaw || 'now()';
  const args = [
    provider,
    environment,
    providerAccountId,
    svixId,
    eventType,
    providerEmailId,
    correlationToken,
    payloadHash,
    expectedPurpose,
    receivedAt,
  ].join(', ');
  return `SELECT o_outcome || '|' || o_http_class || '|' || o_reason_code FROM jeasr_resend_webhook.process_resend_signed_event(${args});`;
}

function runtimePsql(options, sql, extra = {}) {
  return psql(
    {
      ...options,
      user: RUNTIME_ROLE,
      password: options.runtimePassword,
      ...extra,
    },
    `SET ${GUC} = 'authorized';\n${sql}`,
    'text',
  );
}

function classifyOutcome(output, expected) {
  const text = String(output ?? '').trim();
  if (text === expected) return { ok: true, text };
  return { ok: false, text, failure: `expected exact outcome ${expected}, got ${text}` };
}

function expectOutcome(options, attempt, expected, args, label, evidence, failures) {
  const output = runtimePsql(options, callFunctionSql(attempt, args));
  const classified = classifyOutcome(output, expected);
  if (!classified.ok) failures.push(`${label}: ${classified.failure}`);
  else evidence.push(`${label}: ${expected}`);
  return { text: classified.text, output };
}

function normalizeResult(result) {
  return {
    status: result && result.status !== undefined ? result.status : null,
    stdout: String(result?.stdout || ''),
    stderr: String(result?.stderr || ''),
    error: result?.error || null,
  };
}

function classifySqlDenial(result, expectedSqlState, expectedMessage) {
  const normalized = normalizeResult(result);
  const text = `${normalized.stdout}\n${normalized.stderr}`;
  if (normalized.status === 0) {
    return { ok: false, failure: 'statement unexpectedly succeeded', result: normalized };
  }
  const sqlStatePattern = new RegExp(`(?:ERROR:\\s*${expectedSqlState}:|SQLSTATE:\\s*${expectedSqlState}\\b)`, 'i');
  if (normalized.error && !sqlStatePattern.test(text)) {
    return {
      ok: false,
      failure: `spawn/connection failure was not an expected ${expectedSqlState} denial: ${normalized.error.message || normalized.error}`,
      result: normalized,
    };
  }
  if (!sqlStatePattern.test(text)) {
    const observed = text.match(/\b(?:ERROR:\s*)?([0-9A-Z]{5}):\s/) || text.match(/SQLSTATE:\s*([0-9A-Z]{5})/i);
    return {
      ok: false,
      failure: `expected SQLSTATE ${expectedSqlState}, observed ${observed ? observed[1] : 'none'}: ${text.trim().slice(0, 300)}`,
      result: normalized,
    };
  }
  let messagePattern;
  try {
    messagePattern = new RegExp(expectedMessage, 'i');
  } catch {
    return { ok: false, failure: `invalid expected message pattern: ${expectedMessage}`, result: normalized };
  }
  if (!messagePattern.test(text)) {
    return {
      ok: false,
      failure: `expected message pattern ${expectedMessage} was not observed: ${text.trim().slice(0, 300)}`,
      result: normalized,
    };
  }
  if (!/\b1\b/.test(normalized.stdout)) {
    return { ok: false, failure: 'control query did not confirm a usable connection', result: normalized };
  }
  return { ok: true, evidence: `${expectedSqlState}: ${expectedMessage}`, result: normalized };
}

function expectSqlDenied(options, spec, evidence, failures) {
  const bootstrap = options;
  if (spec.object) {
    const exists = psql(bootstrap, jsonAgg(`
      SELECT 1 AS present WHERE to_regclass(${sqlString(spec.object)}) IS NOT NULL
    `))[0];
    if (!exists) {
      failures.push(`${spec.label}: target object ${spec.object} is missing`);
      return;
    }
  }
  const connection = spec.connection || {
    user: RUNTIME_ROLE,
    password: options.runtimePassword,
    prefixSql: `SET ${GUC} = 'authorized';`,
  };
  const sql = [
    spec.prefixSql || connection.prefixSql || '',
    '\\set VERBOSITY verbose',
    'SELECT 1 AS denial_control;',
    spec.sql,
  ].filter(Boolean).join('\n');
  const result = psql(
    {
      ...options,
      user: connection.user,
      password: connection.password,
      allowFailure: true,
    },
    sql,
    'text',
  );
  const classified = classifySqlDenial(result, spec.expectedSqlState, spec.expectedMessage);
  if (!classified.ok) failures.push(`${spec.label}: ${classified.failure}`);
  else evidence.push(`${spec.label}: ${classified.evidence}`);
}

function sentinelCleanupStatus(rows) {
  const row = Array.isArray(rows) && rows[0] ? rows[0] : {};
  const failures = [];
  if (row.role_exists !== false) failures.push('temporary sentinel role still exists');
  if (row.membership_exists !== false) failures.push('temporary sentinel membership still exists');
  return { ok: failures.length === 0, failures };
}

function compareFixtureCatalog(actual, expected, label, failures) {
  if (!expected) {
    failures.push(`${label}: source-derived expected catalog was not supplied`);
    return { ok: false };
  }
  const comparison = fixture.compareCatalogs(actual, expected, label);
  failures.push(...comparison.failures);
  return comparison;
}

function runRuntimeChecks(options) {
  const result = emptyResult(options.runId);
  const evidence = [];
  const failures = [];
  const bootstrap = options;
  const expectedFixtureCatalog = options.expectedFixtureCatalog || null;
  let sentinel = null;
  let sentinelPrepared = false;

  try {
    const catalogBefore = psql(bootstrap, fixture.CATALOG_QUERY, 'json')[0] || {};
    compareFixtureCatalog(catalogBefore, expectedFixtureCatalog, 'runtime initial fixture', failures);

    const primary = makeAttempt();
    psql(bootstrap, insertAttemptSql(primary));
    const before = psql(bootstrap, jsonAgg(`
      SELECT attempt_id::text, owner_id, fencing_generation, state, correlation_token, provider_account_id,
             updated_at::text AS updated_at
        FROM public."otp_send_attempts" WHERE attempt_id = '${primary.attemptId}'::uuid
    `))[0];
    const svixId = `svix-${crypto.randomUUID()}`;
    const providerEmailId = `pm-${crypto.randomUUID()}`;
    const attach = expectOutcome(
      options,
      primary,
      'ATTACHED|SUCCESS|EXACT_CORRELATION_ATTACHED',
      { svixId, providerEmailId },
      'exact_correlation_attach',
      evidence,
      failures,
    );
    void attach;
    const after = psql(bootstrap, jsonAgg(`
      SELECT attempt_id::text, owner_id, fencing_generation, state, correlation_token, provider_account_id,
             provider_message_id, updated_at::text AS updated_at
        FROM public."otp_send_attempts" WHERE attempt_id = '${primary.attemptId}'::uuid
    `))[0];
    if (!after || after.provider_message_id !== providerEmailId) {
      failures.push('successful attach did not set provider_message_id');
    }
    if (!before || !after || before.updated_at === after.updated_at) {
      failures.push('successful attach did not update updated_at');
    }
    if (!before || !after || ['attempt_id', 'owner_id', 'fencing_generation', 'state', 'correlation_token', 'provider_account_id']
      .some((key) => before[key] !== after[key])) {
      failures.push('successful attach changed a protected OTP field');
    }

    expectOutcome(options, primary, 'DUPLICATE|SUCCESS|DUPLICATE_SVIX_ID', { svixId, providerEmailId }, 'duplicate_svix', evidence, failures);
    expectOutcome(options, primary, 'UNSUPPORTED|SUCCESS|UNSUPPORTED_EVENT_TYPE', { eventType: 'unknown.event' }, 'unsupported_event', evidence, failures);
    expectOutcome(
      options,
      primary,
      'QUARANTINED|SUCCESS|INVALID_PROVIDER_EMAIL_ID',
      { providerEmailIdRaw: `('bad' || chr(1) || 'email')`, correlationTokenRaw: `'not-a-uuid'` },
      'audit02_constrained_fields',
      evidence,
      failures,
    );
    expectOutcome(options, primary, 'QUARANTINED|SUCCESS|MISSING_CORRELATION_TOKEN', { correlationTokenRaw: 'NULL' }, 'missing_correlation', evidence, failures);
    expectOutcome(options, primary, 'UNCORRELATED|SUCCESS|NO_MATCHING_ATTEMPT', { correlationToken: crypto.randomUUID() }, 'zero_matching_attempts', evidence, failures);
    expectOutcome(options, primary, 'CONFLICT|SUCCESS|PROVIDER_ACCOUNT_MISMATCH', { providerAccountId: 'resend:v1:otheracct:test' }, 'wrong_provider_account', evidence, failures);
    expectOutcome(options, primary, 'CONFLICT|SUCCESS|PURPOSE_MISMATCH', { expectedPurpose: 'institutional-email' }, 'wrong_purpose', evidence, failures);

    const missingOwner = makeAttempt({ ownerId: null, state: 'PENDING' });
    psql(bootstrap, insertAttemptSql(missingOwner));
    expectOutcome(options, missingOwner, 'CONFLICT|SUCCESS|MISSING_ATTEMPT_OWNER', {}, 'missing_owner', evidence, failures);

    const invalidGeneration = makeAttempt({ fencingGeneration: 0 });
    psql(bootstrap, insertAttemptSql(invalidGeneration));
    expectOutcome(options, invalidGeneration, 'CONFLICT|SUCCESS|INVALID_FENCING_GENERATION', {}, 'invalid_generation', evidence, failures);

    const disallowedState = makeAttempt({ state: 'ACCEPTED' });
    psql(bootstrap, insertAttemptSql(disallowedState));
    expectOutcome(options, disallowedState, 'CONFLICT|SUCCESS|DISALLOWED_ATTEMPT_STATE', {}, 'disallowed_state', evidence, failures);

    const existingMessage = makeAttempt({ providerMessageId: `pm-existing-${crypto.randomUUID()}` });
    psql(bootstrap, insertAttemptSql(existingMessage));
    expectOutcome(options, existingMessage, 'CONFLICT|SUCCESS|PROVIDER_MESSAGE_ID_CONFLICT', { providerEmailId: `pm-new-${crypto.randomUUID()}` }, 'existing_provider_message_conflict', evidence, failures);

    const fencingProbe = makeAttempt();
    psql(bootstrap, insertAttemptSql(fencingProbe));
    const fencingCatalogBefore = psql(bootstrap, fixture.CATALOG_QUERY, 'json')[0] || {};
    psql(bootstrap, `
      CREATE FUNCTION public.f12_fencing_conflict_probe_fn() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW."attempt_id" = '${fencingProbe.attemptId}'::uuid THEN
          RETURN NULL;
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER f12_fencing_conflict_probe_trg
        BEFORE UPDATE ON public."otp_send_attempts"
        FOR EACH ROW EXECUTE FUNCTION public.f12_fencing_conflict_probe_fn();
    `);
    try {
      expectOutcome(options, fencingProbe, 'CONFLICT|SUCCESS|FENCED_ATTEMPT_CHANGED', {}, 'fenced_update_affects_no_rows', evidence, failures);
    } finally {
      psql(
        { ...bootstrap, allowFailure: true },
        'DROP TRIGGER IF EXISTS f12_fencing_conflict_probe_trg ON public."otp_send_attempts"; DROP FUNCTION IF EXISTS public.f12_fencing_conflict_probe_fn();',
        'text',
      );
      const fencingCatalogAfter = psql(bootstrap, fixture.CATALOG_QUERY, 'json')[0] || {};
      compareFixtureCatalog(fencingCatalogAfter, fencingCatalogBefore, 'fencing probe restoration', failures);
      compareFixtureCatalog(fencingCatalogAfter, expectedFixtureCatalog, 'fencing probe source fixture', failures);
    }

    const duplicateToken = crypto.randomUUID();
    const duplicateFirst = makeAttempt({ correlationToken: duplicateToken });
    const duplicateSecond = makeAttempt({ correlationToken: duplicateToken });
    const indexDefinitionBefore = psql(bootstrap, jsonAgg(`
      SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = '${CORRELATION_INDEX}'
    `), 'json')[0];
    psql(bootstrap, insertAttemptSql(duplicateFirst));
    const duplicateInsert = psql(
      { ...bootstrap, allowFailure: true },
      insertAttemptSql(duplicateSecond),
      'text',
    );
    const duplicateClassification = classifySqlDenial(
      duplicateInsert,
      '23505',
      CORRELATION_INDEX,
    );
    if (!duplicateClassification.ok) failures.push(`correlation_token_uniqueness_enforced: ${duplicateClassification.failure}`);
    else evidence.push('correlation_token_uniqueness_enforced: 23505 duplicate key rejected by source-derived unique index');
    const originalAfterDuplicate = psql(bootstrap, jsonAgg(`
      SELECT attempt_id::text, correlation_token, state, fencing_generation
        FROM public."otp_send_attempts" WHERE attempt_id = '${duplicateFirst.attemptId}'::uuid
    `))[0];
    if (!originalAfterDuplicate || originalAfterDuplicate.correlation_token !== duplicateToken || originalAfterDuplicate.state !== 'SENDING') {
      failures.push('duplicate-token rejection modified the original attempt');
    }
    const indexDefinitionAfter = psql(bootstrap, jsonAgg(`
      SELECT indexname, indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND indexname = '${CORRELATION_INDEX}'
    `), 'json')[0];
    if (JSON.stringify(indexDefinitionAfter) !== JSON.stringify(indexDefinitionBefore)) {
      failures.push('correlation-token unique index definition changed during runtime test');
    } else {
      evidence.push('correlation-token unique index definition unchanged');
    }
    evidence.push('MULTIPLE_MATCHING_ATTEMPTS branch is unreachable while the source-derived unique index is enforced');

    expectSqlDenied(options, {
      label: 'missing_GUC_authorization',
      sql: callFunctionSql(primary),
      connection: {
        user: RUNTIME_ROLE,
        password: options.runtimePassword,
        prefixSql: '',
      },
      expectedSqlState: '42501',
      expectedMessage: 'F-12 orchestration is not authorized',
    }, evidence, failures);

    expectSqlDenied(options, {
      label: 'wrong_session_user',
      sql: callFunctionSql(primary),
      connection: {
        user: options.bootstrapUser || 'postgres',
        password: options.bootstrapPassword,
        prefixSql: `SET ${GUC} = 'authorized';\nSET ROLE ${OWNER_ROLE};`,
      },
      expectedSqlState: '42501',
      expectedMessage: 'F-12 orchestration is not authorized',
    }, evidence, failures);

    sentinel = `f12_sentinel_${randomHex(6)}`;
    psql(bootstrap, `
      CREATE ROLE ${sentinel} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
      GRANT ${sentinel} TO ${RUNTIME_ROLE} WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;
    `);
    sentinelPrepared = true;
    expectSqlDenied(options, {
      label: 'wrong_current_user',
      sql: callFunctionSql(primary),
      connection: {
        user: RUNTIME_ROLE,
        password: options.runtimePassword,
        prefixSql: `SET ${GUC} = 'authorized';\nSET ROLE ${sentinel};`,
      },
      expectedSqlState: '42501',
      expectedMessage: 'F-12 orchestration is not authorized',
    }, evidence, failures);

    const directDenials = [
      ['inbox_select', `${SCHEMA_NAME}.resend_webhook_inbox`, 'SELECT event_id FROM jeasr_resend_webhook.resend_webhook_inbox LIMIT 1;', 'permission denied for table resend_webhook_inbox'],
      ['inbox_insert', `${SCHEMA_NAME}.resend_webhook_inbox`, `INSERT INTO jeasr_resend_webhook.resend_webhook_inbox (provider, environment, provider_account_id, svix_id, classification, reason_code, payload_hash) VALUES ('RESEND','test','resend:v1:testacct:test','neg-${crypto.randomUUID()}','RECEIVED','X','${randomHex(32)}');`, 'permission denied for table resend_webhook_inbox'],
      ['inbox_update', `${SCHEMA_NAME}.resend_webhook_inbox`, `UPDATE jeasr_resend_webhook.resend_webhook_inbox SET event_type = NULL WHERE event_id = -1;`, 'permission denied for table resend_webhook_inbox'],
      ['inbox_delete', `${SCHEMA_NAME}.resend_webhook_inbox`, `DELETE FROM jeasr_resend_webhook.resend_webhook_inbox WHERE event_id = -1;`, 'permission denied for table resend_webhook_inbox'],
      ['audit_select', `${SCHEMA_NAME}.resend_webhook_audit`, 'SELECT audit_id FROM jeasr_resend_webhook.resend_webhook_audit LIMIT 1;', 'permission denied for table resend_webhook_audit'],
      ['audit_insert', `${SCHEMA_NAME}.resend_webhook_audit`, `INSERT INTO jeasr_resend_webhook.resend_webhook_audit (event_id, classification, reason_code, ingestion_decision, session_identity, execution_identity) VALUES (-1,'ATTACHED','X','ATTACH','x','x');`, 'permission denied for table resend_webhook_audit'],
      ['audit_update', `${SCHEMA_NAME}.resend_webhook_audit`, 'UPDATE jeasr_resend_webhook.resend_webhook_audit SET created_at = now() WHERE audit_id = -1;', 'permission denied for table resend_webhook_audit'],
      ['audit_delete', `${SCHEMA_NAME}.resend_webhook_audit`, 'DELETE FROM jeasr_resend_webhook.resend_webhook_audit WHERE audit_id = -1;', 'permission denied for table resend_webhook_audit'],
      ['otp_select', 'public.otp_send_attempts', 'SELECT attempt_id FROM public.otp_send_attempts LIMIT 1;', 'permission denied for table otp_send_attempts'],
      ['otp_update', 'public.otp_send_attempts', 'UPDATE public.otp_send_attempts SET updated_at = now() WHERE attempt_id = \'00000000-0000-0000-0000-000000000000\'::uuid;', 'permission denied for table otp_send_attempts'],
    ];
    for (const [label, object, sql, message] of directDenials) {
      expectSqlDenied(options, {
        label: `direct_dml_${label}`,
        object,
        sql,
        expectedSqlState: '42501',
        expectedMessage: message,
      }, evidence, failures);
    }
    expectSqlDenied(options, {
      label: 'runtime_set_role_owner',
      sql: `SET ROLE ${OWNER_ROLE};`,
      expectedSqlState: '42501',
      expectedMessage: 'permission denied to set role',
    }, evidence, failures);

    const appendOnlyCheck = psql(bootstrap, jsonAgg(`
      SELECT tgname, pg_get_triggerdef(t.oid) AS definition
        FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = '${SCHEMA_NAME}' AND c.relname = 'resend_webhook_audit' AND NOT t.tgisinternal
    `))[0];
    if (!appendOnlyCheck || !/BEFORE INSERT OR UPDATE OR DELETE/.test(appendOnlyCheck.definition || '')) {
      failures.push('audit append-only trigger registration changed');
    } else {
      evidence.push('audit append-only trigger registration verified');
    }

    expectSqlDenied(options, {
      label: 'audit_append_only_rejects_update',
      object: `${SCHEMA_NAME}.resend_webhook_audit`,
      connection: {
        user: options.bootstrapUser || 'postgres',
        password: options.bootstrapPassword,
        prefixSql: '',
      },
      sql: `UPDATE ${SCHEMA_NAME}.resend_webhook_audit SET created_at = now()
              WHERE audit_id = (SELECT min(audit_id) FROM ${SCHEMA_NAME}.resend_webhook_audit);`,
      expectedSqlState: '0A000',
      expectedMessage: 'append-only',
    }, evidence, failures);

    const finalCatalog = psql(bootstrap, fixture.CATALOG_QUERY, 'json')[0] || {};
    compareFixtureCatalog(finalCatalog, expectedFixtureCatalog, 'runtime final fixture', failures);
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    failures.push(`runtime check exception: ${message}`);
  } finally {
    if (sentinelPrepared && sentinel) {
      try {
        psql(
          { ...bootstrap, allowFailure: true },
          `
            REVOKE ${sentinel} FROM ${RUNTIME_ROLE};
            DROP ROLE IF EXISTS ${sentinel};
          `,
          'text',
        );
        const rows = psql(bootstrap, jsonAgg(`
          SELECT
            EXISTS(SELECT 1 FROM pg_roles WHERE rolname = '${sentinel}') AS role_exists,
            EXISTS(SELECT 1 FROM pg_auth_members m
                    JOIN pg_roles r ON r.oid = m.member
                   WHERE r.rolname = '${sentinel}') AS membership_exists
        `), 'json');
        const cleanup = sentinelCleanupStatus(rows);
        failures.push(...cleanup.failures);
        if (cleanup.ok) evidence.push('temporary sentinel role and membership removed');
      } catch (error) {
        failures.push(`sentinel cleanup error: ${error && error.message ? error.message : String(error)}`);
      }
    }
  }

  put(result, 'runtime_behavior', category(failures.length ? 'FAIL' : 'PASS', evidence, failures));
  return result;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    if (key === 'help') {
      out.help = true;
      continue;
    }
    out[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true;
    if (out[key] !== true) i += 1;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(
      'Usage: node scripts/verify-f12-dedicated-schema.js --phase pre-stage-c|post-stage-c|runtime [--run-id ID] [--out FILE]\n',
    );
    return;
  }
  const phase = args.phase;
  if (!['pre-stage-c', 'post-stage-c', 'runtime'].includes(phase)) {
    throw new Error('--phase must be pre-stage-c, post-stage-c, or runtime');
  }
  const options = {
    runId: args['run-id'] || null,
    container: process.env.F12_CONTAINER,
    user: process.env.F12_ADMIN_USER || 'postgres',
    password: process.env.F12_ADMIN_PASSWORD,
    bootstrapUser: process.env.F12_ADMIN_USER || 'postgres',
    bootstrapPassword: process.env.F12_ADMIN_PASSWORD,
    verificationPassword: process.env.F12_VERIFY_PASSWORD,
    runtimePassword: process.env.F12_RUNTIME_PASSWORD,
    dockerPath: process.env.F12_DOCKER_PATH,
    dockerContext: process.env.F12_DOCKER_CONTEXT,
    timeoutMs: Number(process.env.F12_COMMAND_TIMEOUT_MS || 120000),
    root: REPO_ROOT,
  };
  if (!options.container || !options.password) {
    throw new Error('F12_CONTAINER and F12_ADMIN_PASSWORD are required');
  }

  let result;
  if (phase === 'pre-stage-c') result = runPreStageCChecks(options);
  else if (phase === 'post-stage-c') result = runPostStageCChecks(options);
  else result = runRuntimeChecks(options);

  const evaluated = evaluateResult(result);
  const text = `${JSON.stringify(evaluated, null, 2)}\n`;
  if (args.out && typeof args.out === 'string') fs.writeFileSync(args.out, text);
  process.stdout.write(text);
  if (evaluated.overall !== 'PASS') process.exitCode = 1;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error && error.message ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  CATEGORIES,
  VERIFY_ROLE,
  OWNER_ROLE,
  RUNTIME_ROLE,
  SCHEMA_NAME,
  DATABASE_NAME,
  GUC,
  CORRELATION_INDEX,
  MANIFEST_SHA256,
  APPROVED_SELECT_COLUMNS,
  APPROVED_UPDATE_COLUMNS,
  EXPECTED_PROTECTED_HASHES,
  category,
  emptyResult,
  put,
  mergeResults,
  overallStatus,
  evaluateResult,
  verifyProtectedManifest,
  verifyStaticContract,
  dockerExec,
  psql,
  aclQuery,
  catalogQuery,
  sameSet,
  checkRoleAttributes,
  checkCatalog,
  checkAcl,
  classifyOutcome,
  classifySqlDenial,
  expectSqlDenied,
  sentinelCleanupStatus,
  compareFixtureCatalog,
  runPreStageCChecks,
  runPostStageCChecks,
  runRuntimeChecks,
};
