#!/usr/bin/env node
'use strict';

// F-12 AUDIT-01 remediation: exact-source public OTP fixture loader.
// This file never writes fixture DDL. It executes four existing migration files
// verbatim into public inside a disposable PostgreSQL database only.
//
// A second disposable database is built from the same verified source bytes and
// used as the catalog reference. This avoids hand-maintained duplicate DDL and
// avoids source DO blocks such as global pg_constraint name checks colliding
// between two schemas inside one database.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const support = require('./f12-docker-support');

const BACKEND_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(BACKEND_ROOT, '..', '..');
const MIGRATIONS_ROOT = path.join(BACKEND_ROOT, 'prisma', 'migrations');
const EXPECTED_DATABASE = 'jeasr_test';
const REFERENCE_DATABASE_PREFIX = 'jeasr_f12_fixture_ref_';

const FIXTURE_SOURCES = [
  {
    directory: '20261127000000_add_otp_recovery_proof_foundation',
    sha256: '1310c8c1f6e69be3a5e1f4157dbded2221c59b5834cf512352f8b55cf489ffd8',
  },
  {
    directory: '20261127010000_add_otp_send_fencing',
    sha256: '8a99e4d857cb03bc9d89f21cde88fd59a6196eca18fb0e98c02f815f85041fe2',
  },
  {
    directory: '20261127020000_add_otp_provider_message_uniqueness',
    sha256: '3af9d777af0d44edca0a2e4c5c3b03330fb965404eed054c27b8183fad6351b6',
  },
  {
    directory: '20261127030000_add_otp_correlation_token',
    sha256: '9079032730fe41935854106f08f7c3768c538c87cfb16a33d7eb9f14e0cdea60',
  },
];

const EXPECTED_COLUMNS = [
  ['attempt_id', 'uuid', 'NO', ''],
  ['token_hash', 'text', 'NO', ''],
  ['aggregate_key', 'text', 'NO', ''],
  ['purpose', 'text', 'NO', ''],
  ['subject_digest', 'text', 'NO', ''],
  ['recipient_hash', 'text', 'NO', ''],
  ['provider_account_id', 'text', 'YES', ''],
  ['message_id', 'text', 'NO', ''],
  ['provider_message_id', 'text', 'YES', ''],
  ['reserved_by', 'text', 'NO', ''],
  ['owner_id', 'text', 'YES', ''],
  ['state', 'text', 'NO', ''],
  ['aggregate_window_start', 'timestamp with time zone', 'NO', ''],
  ['cooldown_epoch', 'timestamp with time zone', 'NO', ''],
  ['hit_count_snapshot', 'integer', 'NO', '0'],
  ['idempotency_key', 'text', 'NO', ''],
  ['created_at', 'timestamp with time zone', 'NO', 'now()'],
  ['updated_at', 'timestamp with time zone', 'NO', 'now()'],
  ['fencing_generation', 'bigint', 'NO', '1'],
  ['correlation_token', 'text', 'YES', ''],
];

const EXPECTED_CONSTRAINTS = [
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

const EXPECTED_INDEXES = [
  'otp_send_attempts_aggregate_idempotency_key',
  'otp_send_attempts_aggregate_state_idx',
  'otp_send_attempts_active_per_aggregate_uq',
  'otp_send_attempts_correlation_token_uq',
  'otp_send_attempts_idempotency_key_key',
  'otp_send_attempts_message_id_key',
  'otp_send_attempts_pkey',
  'otp_send_attempts_provider_account_message_uq',
  'otp_send_attempts_subject_digest_idx',
  'otp_send_attempts_token_hash_key',
];

const EXPECTED_TRIGGERS = [
  'otp_send_attempts_fencing_trg',
  'otp_send_attempts_identity_immutable_trg',
];

const RELEVANT_PREEXISTING_NAMES = new Set([
  'otp_send_attempts',
  ...EXPECTED_CONSTRAINTS,
  ...EXPECTED_INDEXES,
  ...EXPECTED_TRIGGERS,
  'otp_send_attempts_fencing_fn',
  'otp_send_attempts_identity_immutable_fn',
]);

const CATALOG_SECTIONS = [
  'schema',
  'table',
  'columns',
  'constraints',
  'indexes',
  'triggers',
  'functions',
];

const CATALOG_KEYS = {
  schema: 'schema_name',
  table: 'table_identity',
  columns: 'column_name',
  constraints: 'conname',
  indexes: 'indexname',
  triggers: 'tgname',
  functions: 'function_identity',
};

// CATALOG_QUERY returns one JSON object, not an array of rows. Parse and
// validate that exact contract instead of coercing malformed output to {}.
function parseCatalogJsonOutput(rawOutput, label = 'catalog') {
  const text = typeof rawOutput === 'string' ? rawOutput.trim() : '';
  if (!text) {
    throw new Error(`${label} returned empty output`);
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${label} returned non-JSON output`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be a single JSON object`);
  }
  for (const section of CATALOG_SECTIONS) {
    if (!Array.isArray(value[section])) {
      throw new Error(`${label}.${section} must be an array`);
    }
  }
  return value;
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function sourcePaths(root = REPO_ROOT) {
  return FIXTURE_SOURCES.map((source) => ({
    ...source,
    file: path.join(
      root,
      'apps',
      'backend',
      'prisma',
      'migrations',
      source.directory,
      'migration.sql',
    ),
  }));
}

function readVerifiedSources(root = REPO_ROOT) {
  const checked = [];
  const sources = [];
  for (const source of sourcePaths(root)) {
    let sql = null;
    let actual = null;
    if (fs.existsSync(source.file)) {
      const buffer = fs.readFileSync(source.file);
      sql = buffer.toString('utf8');
      actual = sha256Buffer(buffer);
    }
    const ok = actual === source.sha256;
    checked.push({
      directory: source.directory,
      expected: source.sha256,
      actual,
      ok,
    });
    sources.push({ ...source, sql, ok });
  }
  return { ok: checked.every((entry) => entry.ok), checked, sources };
}

function verifySources(root = REPO_ROOT) {
  const verified = readVerifiedSources(root);
  return { ok: verified.ok, checked: verified.checked };
}

function compareStringSets(actual, expected, label, failures) {
  const actualSet = new Set(actual || []);
  const expectedSet = new Set(expected || []);
  for (const name of expectedSet) {
    if (!actualSet.has(name)) failures.push(`${label}: missing ${name}`);
  }
  for (const name of actualSet) {
    if (!expectedSet.has(name)) failures.push(`${label}: unexpected ${name}`);
  }
}

function normalizeText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDefinition(value) {
  if (typeof value === 'string') return normalizeText(value);
  if (Array.isArray(value)) return value.map(normalizeDefinition).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = normalizeDefinition(value[key]);
    return out;
  }
  return value;
}

function normalizeCatalog(catalog) {
  const out = {};
  for (const section of CATALOG_SECTIONS) {
    const rows = Array.isArray(catalog && catalog[section]) ? catalog[section] : [];
    out[section] = rows.map((row) => normalizeDefinition(row));
  }
  return out;
}

function catalogSectionMap(catalog, section) {
  const keyField = CATALOG_KEYS[section];
  const rows = Array.isArray(catalog && catalog[section]) ? catalog[section] : [];
  const map = new Map();
  const failures = [];
  for (const row of rows) {
    const key = normalizeText(row && row[keyField]);
    if (!key) {
      failures.push(`${section}: object without ${keyField}`);
      continue;
    }
    if (map.has(key)) failures.push(`${section}: duplicate object ${key}`);
    map.set(key, normalizeDefinition(row));
  }
  return { map, failures };
}

function compareCatalogs(actual, expected, label = 'fixture catalog') {
  const failures = [];
  const normalizedActual = normalizeCatalog(actual);
  const normalizedExpected = normalizeCatalog(expected);
  for (const section of CATALOG_SECTIONS) {
    const left = catalogSectionMap(normalizedActual, section);
    const right = catalogSectionMap(normalizedExpected, section);
    failures.push(...left.failures.map((line) => `${label}/${line}`));
    failures.push(...right.failures.map((line) => `${label}/reference ${line}`));
    compareStringSets(
      [...left.map.keys()],
      [...right.map.keys()],
      `${label}/${section}`,
      failures,
    );
    for (const key of [...left.map.keys()].sort()) {
      if (!right.map.has(key)) continue;
      const actualDefinition = JSON.stringify(left.map.get(key));
      const expectedDefinition = JSON.stringify(right.map.get(key));
      if (actualDefinition !== expectedDefinition) {
        failures.push(`${label}/${section}/${key}: definition mismatch`);
      }
    }
  }
  return { ok: failures.length === 0, failures };
}

function validateFixtureCatalog(catalog) {
  const failures = [];
  const columns = (catalog && catalog.columns) || [];
  const actualColumns = columns.map((column) => [
    column.column_name,
    column.data_type,
    column.is_nullable,
    String(column.column_default || '').trim(),
  ]);
  const expectedColumns = EXPECTED_COLUMNS.map((column) => column.slice());
  if (JSON.stringify(actualColumns.slice().sort()) !== JSON.stringify(expectedColumns.sort())) {
    failures.push('columns: exact column/type/nullability/default set mismatch');
  }
  compareStringSets(
    ((catalog && catalog.constraints) || []).map((row) => row.conname),
    EXPECTED_CONSTRAINTS,
    'constraints',
    failures,
  );
  compareStringSets(
    ((catalog && catalog.indexes) || []).map((row) => row.indexname),
    EXPECTED_INDEXES,
    'indexes',
    failures,
  );
  compareStringSets(
    ((catalog && catalog.triggers) || []).map((row) => row.tgname),
    EXPECTED_TRIGGERS,
    'triggers',
    failures,
  );
  const correlation = ((catalog && catalog.constraints) || []).find(
    (row) => row.conname === 'otp_send_attempts_correlation_token_format_ck',
  );
  if (!correlation || !normalizeText(correlation.definition).includes('[89ab][0-9a-f]{3}')) {
    failures.push('constraints: correlation token UUIDv4 format predicate missing');
  }
  for (const [triggerName, functionName] of [
    ['otp_send_attempts_fencing_trg', 'otp_send_attempts_fencing_fn'],
    ['otp_send_attempts_identity_immutable_trg', 'otp_send_attempts_identity_immutable_fn'],
  ]) {
    const trigger = ((catalog && catalog.triggers) || []).find((row) => row.tgname === triggerName);
    if (!trigger || !normalizeText(trigger.definition).includes(functionName)) {
      failures.push(`triggers: ${triggerName} does not call ${functionName}`);
    }
  }
  return { ok: failures.length === 0, failures };
}

function detectUnexpectedPreexisting(objects) {
  const failures = [];
  for (const name of RELEVANT_PREEXISTING_NAMES) {
    if ((objects || []).includes(name)) {
      failures.push(`unexpected pre-existing public object: ${name}`);
    }
  }
  return failures;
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

function dockerExecPsql(options, sql, { json = false, jsonText = false, database } = {}) {
  const trust = trustFor(options);
  const container = options.container;
  const user = options.adminUser || 'postgres';
  const password = options.adminPassword;
  const targetDatabase = database || options.database || EXPECTED_DATABASE;
  const pgpass = support.createContainerPgpassFile(trust, container, {
    password,
    database: targetDatabase,
    user,
    runId: options.runId || 'fixture',
    role: 'admin',
    cwd: options.root || REPO_ROOT,
    env: process.env,
    timeoutMs: options.timeoutMs || 120000,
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
    targetDatabase,
    json || jsonText ? '-At' : '-q',
  ];
  support.assertNoSecretInArgs(args, [password]);
  try {
    const result = support.runDocker(trust, args, {
      cwd: options.root || REPO_ROOT,
      env: process.env,
      timeoutMs: options.timeoutMs || 120000,
      input: sql,
    });
    if (result.error || result.status !== 0) {
      const message = [result.stderr, result.stdout, result.error && result.error.message]
        .filter(Boolean)
        .join('\n')
        .trim();
      throw new Error(`psql failed: ${message}`);
    }
    if (jsonText) return String(result.stdout || '');
    if (!json) return result.stdout || '';
    const text = String(result.stdout || '').trim();
    if (!text) return [];
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`psql returned non-JSON output: ${text.slice(0, 500)}`);
    }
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
}

const PREEXISTING_QUERY = `
SELECT coalesce(json_agg(name), '[]'::json)::text FROM (
  SELECT c.relname AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname IN (
       'otp_send_attempts','otp_send_attempts_fencing_fn','otp_send_attempts_identity_immutable_fn'
     )
  UNION ALL
  SELECT c.relname AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'i'
     AND c.relname IN ('otp_send_attempts_pkey','otp_send_attempts_token_hash_key',
       'otp_send_attempts_message_id_key','otp_send_attempts_idempotency_key_key',
       'otp_send_attempts_aggregate_state_idx','otp_send_attempts_subject_digest_idx',
       'otp_send_attempts_aggregate_idempotency_key','otp_send_attempts_active_per_aggregate_uq',
       'otp_send_attempts_provider_account_message_uq','otp_send_attempts_correlation_token_uq')
  UNION ALL
  SELECT t.tgname AS name FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND NOT t.tgisinternal
     AND t.tgname IN ('otp_send_attempts_fencing_trg','otp_send_attempts_identity_immutable_trg')
) s;
`;

const CATALOG_QUERY = `
SELECT json_build_object(
  'schema', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT n.nspname AS schema_name, n.nspowner::regrole::text AS owner
      FROM pg_namespace n WHERE n.nspname = 'public'
  ) x),
  'table', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT n.nspname || '.' || c.relname AS table_identity,
           n.nspname AS schema_name, c.relname AS table_name,
           r.rolname AS owner, c.relpersistence, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_roles r ON r.oid = c.relowner
     WHERE n.nspname = 'public' AND c.relname = 'otp_send_attempts' AND c.relkind = 'r'
  ) x),
  'columns', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT c.column_name, c.data_type, c.udt_name, c.is_nullable,
           coalesce(c.column_default, '') AS column_default,
           c.ordinal_position,
           coalesce(col_description(format('%I.%I', c.table_schema, c.table_name)::regclass,
                                    c.ordinal_position), '') AS column_comment
      FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.table_name = 'otp_send_attempts'
     ORDER BY c.ordinal_position
  ) x),
  'constraints', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT k.conname, k.contype, k.convalidated, k.condeferrable, k.condeferred,
           pg_get_constraintdef(k.oid) AS definition,
           k.conrelid::regclass::text AS table_identity
      FROM pg_constraint k
     WHERE k.conrelid = 'public."otp_send_attempts"'::regclass
     ORDER BY k.conname
  ) x),
  'indexes', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT i.relname AS indexname,
           pg_get_indexdef(i.oid) AS definition,
           pg_get_expr(x.indpred, x.indrelid) AS predicate,
           x.indisunique, x.indisprimary, x.indisvalid, x.indisready,
           t.spcname AS tablespace, r.rolname AS owner,
           x.indrelid::regclass::text AS table_identity
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_roles r ON r.oid = i.relowner
      LEFT JOIN pg_tablespace t ON t.oid = i.reltablespace
     WHERE x.indrelid = 'public."otp_send_attempts"'::regclass
     ORDER BY i.relname
  ) x),
  'triggers', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT t.tgname, pg_get_triggerdef(t.oid) AS definition,
           n.nspname || '.' || p.proname AS function_identity,
           t.tgtype, t.tgenabled, t.tgisinternal
      FROM pg_trigger t
      JOIN pg_proc p ON p.oid = t.tgfoid
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE t.tgrelid = 'public."otp_send_attempts"'::regclass AND NOT t.tgisinternal
     ORDER BY t.tgname
  ) x),
  'functions', (SELECT coalesce(json_agg(x), '[]'::json) FROM (
    SELECT n.nspname || '.' || p.proname AS function_identity,
           n.nspname AS schema_name, p.proname, r.rolname AS owner,
           pg_get_functiondef(p.oid) AS definition,
           p.prosecdef, p.proisstrict, p.provolatile, p.proconfig
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN pg_roles r ON r.oid = p.proowner
     WHERE n.nspname = 'public'
       AND p.proname IN (
         'otp_send_attempts_identity_immutable_fn',
         'otp_send_attempts_fencing_fn',
         'otp_recovery_proofs_ingest_guard_fn',
         'otp_recovery_proofs_identity_immutable_fn',
         'otp_recovery_proofs_no_delete_fn',
         'otp_recovery_audits_append_only_fn'
       )
     ORDER BY p.proname
  ) x)
)::text;
`;

function referenceDatabaseName() {
  return support.assertSqlIdentifier(
    `${REFERENCE_DATABASE_PREFIX}${crypto.randomBytes(8).toString('hex')}`,
    'fixture reference database',
  );
}

function databaseAbsentQuery(database) {
  const safe = support.assertSqlIdentifier(database, 'fixture reference database');
  return `SELECT coalesce(json_agg(x), '[]'::json)::text FROM (
    SELECT datname FROM pg_database WHERE datname = '${safe}'
  ) x;`;
}

function referenceDatabaseAbsentFromInspection(rows, error = null) {
  if (error) return false;
  return Array.isArray(rows) && rows.length === 0;
}

function referenceCleanupStatus(result) {
  const failures = [];
  if (!result || result.dropped !== true) failures.push('fixture reference database was not dropped');
  if (!result || result.absent !== true) failures.push('fixture reference database absence was not proven');
  if (result && result.error) failures.push(`fixture reference database cleanup error: ${result.error}`);
  return { ok: failures.length === 0, failures };
}

function applyPublicFixture(options) {
  if (options.database !== EXPECTED_DATABASE) {
    throw new Error(`fixture loader refuses database ${options.database}; expected ${EXPECTED_DATABASE}`);
  }

  const verified = readVerifiedSources(options.root || REPO_ROOT);
  if (!verified.ok) {
    return {
      status: 'FAIL',
      sources: verified.checked,
      failures: ['fixture source hash mismatch'],
    };
  }

  const preexisting = dockerExecPsql(options, PREEXISTING_QUERY, { json: true });
  const preexistingFailures = detectUnexpectedPreexisting(
    Array.isArray(preexisting[0]) ? preexisting[0] : preexisting,
  );
  if (preexistingFailures.length) {
    return { status: 'FAIL', sources: verified.checked, failures: preexistingFailures };
  }

  const referenceDatabase = referenceDatabaseName();
  const sourceSql = verified.sources.map((source) => `SET search_path = public, pg_catalog;\n${source.sql}\n`);
  let referenceCatalog = null;
  let referenceCleanup = { dropped: false, absent: false, error: null };
  let result = null;
  const failures = [];

  dockerExecPsql(
    options,
    `CREATE DATABASE "${referenceDatabase}";`,
  );

  try {
    for (const sql of sourceSql) {
      dockerExecPsql(options, sql, { database: referenceDatabase });
    }
    referenceCatalog = parseCatalogJsonOutput(
      dockerExecPsql(options, CATALOG_QUERY, {
        jsonText: true,
        database: referenceDatabase,
      }),
      'reference catalog',
    );

    for (const sql of sourceSql) {
      dockerExecPsql(options, sql);
    }

    const catalog = parseCatalogJsonOutput(
      dockerExecPsql(options, CATALOG_QUERY, { jsonText: true }),
      'public catalog',
    );
    const shape = validateFixtureCatalog(catalog);
    failures.push(...shape.failures);
    const exact = compareCatalogs(catalog, referenceCatalog, 'public fixture');
    failures.push(...exact.failures);

    result = {
      status: failures.length ? 'FAIL' : 'PASS',
      sources: verified.checked,
      referenceDatabase,
      referenceCatalog,
      catalog,
      preexisting,
      failures,
      referenceCleanup,
    };
  } catch (error) {
    failures.push(`fixture application error: ${error && error.message ? error.message : String(error)}`);
    result = {
      status: 'FAIL',
      sources: verified.checked,
      referenceDatabase,
      referenceCatalog,
      failures,
      referenceCleanup,
    };
  } finally {
    try {
      const dropped = dockerExecPsql(
        options,
        `DROP DATABASE IF EXISTS "${referenceDatabase}" WITH (FORCE);`,
      );
      void dropped;
      referenceCleanup.dropped = true;
    } catch (error) {
      referenceCleanup.error = error && error.message ? error.message : String(error);
    }
    try {
      const rows = dockerExecPsql(options, databaseAbsentQuery(referenceDatabase), { json: true });
      referenceCleanup.absent = referenceDatabaseAbsentFromInspection(rows);
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      referenceCleanup.error = referenceCleanup.error || message;
      referenceCleanup.absent = referenceDatabaseAbsentFromInspection(null, message);
    }
    const cleanupGate = referenceCleanupStatus(referenceCleanup);
    failures.push(...cleanupGate.failures);
  }
  if (result) {
    result.status = failures.length ? 'FAIL' : 'PASS';
    result.failures = failures;
    result.referenceCleanup = referenceCleanup;
  }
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
      'Usage: F12_CONTAINER=<container> F12_DATABASE=jeasr_test F12_ADMIN_USER=<user> F12_ADMIN_PASSWORD=<pw> node scripts/apply-f12-public-fixture.js\n',
    );
    return;
  }
  const options = {
    container: process.env.F12_CONTAINER,
    database: process.env.F12_DATABASE || EXPECTED_DATABASE,
    adminUser: process.env.F12_ADMIN_USER || 'postgres',
    adminPassword: process.env.F12_ADMIN_PASSWORD,
    dockerPath: process.env.F12_DOCKER_PATH,
    dockerContext: process.env.F12_DOCKER_CONTEXT,
    timeoutMs: Number(process.env.F12_COMMAND_TIMEOUT_MS || 120000),
    root: REPO_ROOT,
  };
  if (!options.container || !options.adminPassword) {
    throw new Error('F12_CONTAINER and F12_ADMIN_PASSWORD are required');
  }
  const result = applyPublicFixture(options);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.status !== 'PASS') process.exitCode = 1;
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
  FIXTURE_SOURCES,
  EXPECTED_COLUMNS,
  EXPECTED_CONSTRAINTS,
  EXPECTED_INDEXES,
  EXPECTED_TRIGGERS,
  EXPECTED_DATABASE,
  REFERENCE_DATABASE_PREFIX,
  CATALOG_SECTIONS,
  sourcePaths,
  readVerifiedSources,
  verifySources,
  compareStringSets,
  normalizeText,
  normalizeDefinition,
  normalizeCatalog,
  parseCatalogJsonOutput,
  compareCatalogs,
  validateFixtureCatalog,
  detectUnexpectedPreexisting,
  dockerExecPsql,
  PREEXISTING_QUERY,
  CATALOG_QUERY,
  referenceDatabaseName,
  databaseAbsentQuery,
  referenceDatabaseAbsentFromInspection,
  referenceCleanupStatus,
  applyPublicFixture,
};
