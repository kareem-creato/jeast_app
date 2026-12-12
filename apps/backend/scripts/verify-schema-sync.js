'use strict';

const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const backendRoot = path.resolve(__dirname, '..');
const prismaCli = path.join(
  backendRoot,
  'node_modules',
  'prisma',
  'build',
  'index.js',
);
const schemaPath = path.join(backendRoot, 'prisma', 'schema.prisma');
const migrationsPath = path.join(backendRoot, 'prisma', 'migrations');

const DIFF_CLASSIFICATION = Object.freeze({
  EMPTY: 'empty',
  EXTENSIONS_ONLY: 'extensions-only',
  CORRELATION_INDEX_ARTIFACT: 'correlation-index-artifact',
  DRIFT: 'drift',
});

const CORRELATION_INDEX_NAME = 'otp_send_attempts_correlation_token_uq';

// Exact Prisma-generated SQL for the unpredicated target index. Matching is
// case-sensitive for quoted identifiers because PostgreSQL quoted identifiers
// are case-sensitive. Anchoring rejects IF NOT EXISTS, WHERE clauses, extra
// columns, qualification, renamed objects, and any other statement shape.
const CORRELATION_INDEX_STATEMENT =
  /^CREATE\s+UNIQUE\s+INDEX\s+"otp_send_attempts_correlation_token_uq"\s+ON\s+"otp_send_attempts"\s*\(\s*"correlation_token"\s*\)$/;

// Exact, statement-scoped migration-history forms. These are applied only to
// individual semicolon-terminated statements produced by a linear scan, never
// to the full migration corpus. Case-sensitive identifiers match the protected
// source.
const CORRELATION_PARTIAL_INDEX_STATEMENT =
  /^CREATE\s+UNIQUE\s+INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?"otp_send_attempts_correlation_token_uq"\s+ON\s+"otp_send_attempts"\s*\(\s*"correlation_token"\s*\)\s+WHERE\s+"correlation_token"\s+IS\s+NOT\s+NULL\s*;$/;

// A later migration that drops the partial index invalidates provenance even if
// the original CREATE statement is still present earlier in the history.
const CORRELATION_INDEX_DROP_STATEMENT =
  /^DROP\s+INDEX\s+(?:IF\s+EXISTS\s+)?"otp_send_attempts_correlation_token_uq"\s*;$/;

const DOLLAR_QUOTE_DELIMITER = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y;

function hasDeclaredExtensions(migrationSql, schemaSql) {
  return (
    /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+"vector"/i.test(migrationSql) &&
    /CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pg_trgm/i.test(migrationSql) &&
    /extensions\s*=\s*\[[^\]]*pgvector\(map:\s*"vector"\)[^\]]*pg_trgm/i.test(schemaSql)
  );
}

function readMigrationSql() {
  return fs
    .readdirSync(migrationsPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) =>
      fs.readFileSync(
        path.join(migrationsPath, entry.name, 'migration.sql'),
        'utf8',
      ),
    )
    .join('\n');
}

function normalizeDiffStatements(sql) {
  return (sql || '')
    .replace(/^\s*--[^\r\n]*(?:\r?\n|$)/gm, '')
    .trim()
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
}

// Linear single-pass normalization for the migration corpus. Comments are
// removed, quoted strings and dollar-quoted blocks are preserved, and only
// semicolons in executable SQL terminate a statement. The terminator is kept so
// an unterminated trailing fragment cannot be mistaken for a valid statement.
function normalizeMigrationStatements(sql) {
  const source = String(sql || '');
  const statements = [];
  let current = [];
  let i = 0;

  const flush = (terminated) => {
    const text = current.join('').trim();
    if (text) statements.push(terminated ? `${text};` : text);
    current = [];
  };

  const readQuoted = (quote) => {
    current.push(quote);
    i += 1;
    while (i < source.length) {
      const ch = source[i];
      current.push(ch);
      if (ch === '\\' && i + 1 < source.length) {
        current.push(source[i + 1]);
        i += 2;
        continue;
      }
      if (ch === quote) {
        if (source[i + 1] === quote) {
          current.push(source[i + 1]);
          i += 2;
          continue;
        }
        i += 1;
        return;
      }
      i += 1;
    }
  };

  while (i < source.length) {
    const ch = source[i];

    if (ch === '-' && source[i + 1] === '-') {
      i += 2;
      while (i < source.length && source[i] !== '\r' && source[i] !== '\n') i += 1;
      current.push(' ');
      continue;
    }

    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i = Math.min(i + 2, source.length);
      current.push(' ');
      continue;
    }

    if (ch === "'" || ch === '"') {
      readQuoted(ch);
      continue;
    }

    if (ch === '$') {
      DOLLAR_QUOTE_DELIMITER.lastIndex = i;
      const delimiter = DOLLAR_QUOTE_DELIMITER.exec(source);
      if (delimiter) {
        const tag = delimiter[0];
        const close = source.indexOf(tag, i + tag.length);
        const end = close === -1 ? source.length : close + tag.length;
        current.push(source.slice(i, end));
        i = end;
        continue;
      }
    }

    if (ch === ';') {
      flush(true);
      i += 1;
      continue;
    }

    current.push(ch);
    i += 1;
  }

  flush(false);
  return statements;
}

function isExtensionStatement(statement) {
  return /^CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+(?:"vector"|"pg_trgm"|pg_trgm)$/.test(
    statement,
  );
}

function isCorrelationIndexStatement(statement) {
  return CORRELATION_INDEX_STATEMENT.test(statement);
}

function hasMatchingPartialUniqueIndex(migrationSql) {
  const statements = normalizeMigrationStatements(migrationSql);
  if (statements.some((statement) => CORRELATION_INDEX_DROP_STATEMENT.test(statement))) {
    return false;
  }
  return statements.some((statement) =>
    CORRELATION_PARTIAL_INDEX_STATEMENT.test(statement),
  );
}

function classifyDiff(sql, migrationSql) {
  const statements = normalizeDiffStatements(sql);
  if (statements.length === 0) return DIFF_CLASSIFICATION.EMPTY;
  if (statements.every(isExtensionStatement)) {
    return DIFF_CLASSIFICATION.EXTENSIONS_ONLY;
  }
  const correlationIndexStatements = statements.filter(isCorrelationIndexStatement);
  if (
    correlationIndexStatements.length === 1 &&
    statements.every(
      (statement) =>
        isExtensionStatement(statement) || isCorrelationIndexStatement(statement),
    ) &&
    hasMatchingPartialUniqueIndex(migrationSql)
  ) {
    return DIFF_CLASSIFICATION.CORRELATION_INDEX_ARTIFACT;
  }
  return DIFF_CLASSIFICATION.DRIFT;
}

function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL must point to the migrated jeasr_test database.');
    process.exit(1);
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    console.error('DATABASE_URL is invalid.');
    process.exit(1);
    return;
  }

  const databaseName = parsedUrl.pathname.replace(/^\//, '').split('/')[0];
  if (
    !['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsedUrl.hostname) ||
    databaseName !== 'jeasr_test'
  ) {
    console.error('Refusing schema verification outside localhost/jeasr_test.');
    process.exit(1);
    return;
  }

  const migrationSql = readMigrationSql();
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  if (!hasDeclaredExtensions(migrationSql, schemaSql)) {
    console.error(
      'The pgvector and pg_trgm extensions must be declared in both migration history and schema.prisma.',
    );
    process.exit(1);
    return;
  }

  const shadowUrl = new URL(databaseUrl);
  const shadowSchema = `jeasr_schema_sync_${randomUUID().replaceAll('-', '')}`;
  shadowUrl.searchParams.set('schema', shadowSchema);
  const result = spawnSync(
    process.execPath,
    [
      prismaCli,
      'migrate',
      'diff',
      '--from-migrations',
      migrationsPath,
      '--to-schema-datamodel',
      schemaPath,
      '--shadow-database-url',
      shadowUrl.toString(),
      '--script',
      '--exit-code',
    ],
    { cwd: backendRoot, env: process.env, encoding: 'utf8' },
  );
  const cleanup = spawnSync(
    process.execPath,
    [prismaCli, 'db', 'execute', '--schema', schemaPath, '--stdin'],
    {
      cwd: backendRoot,
      env: process.env,
      encoding: 'utf8',
      input: `DROP SCHEMA IF EXISTS "${shadowSchema}" CASCADE;`,
    },
  );

  if (cleanup.status !== 0) {
    if (cleanup.stderr) process.stderr.write(cleanup.stderr);
    console.error('Could not remove the temporary schema used for verification.');
    process.exit(1);
    return;
  }

  if (result.error) {
    console.error('Could not start Prisma schema verification.');
    process.exit(1);
    return;
  }

  if (result.status === 2) {
    const classification = classifyDiff(result.stdout, migrationSql);
    if (classification === DIFF_CLASSIFICATION.EXTENSIONS_ONLY) {
      console.log(
        'Only declared PostgreSQL extension visibility differs in the shadow schema.',
      );
      console.log('The migration history matches schema.prisma.');
      process.exit(0);
      return;
    }
    if (classification === DIFF_CLASSIFICATION.CORRELATION_INDEX_ARTIFACT) {
      console.log(
        'Only declared extension visibility and the proven partial correlation-token unique index differ in the shadow schema.',
      );
      console.log('The migration history matches schema.prisma.');
      process.exit(0);
      return;
    }
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    console.error(
      'The migration history differs from schema.prisma. Add a migration to reconcile them.',
    );
    process.exit(1);
    return;
  }

  if (result.status !== 0) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    console.error('Prisma schema verification failed.');
    process.exit(result.status || 1);
    return;
  }

  console.log('The migration history matches schema.prisma.');
}

if (require.main === module) main();

module.exports = {
  DIFF_CLASSIFICATION,
  CORRELATION_INDEX_NAME,
  backendRoot,
  prismaCli,
  schemaPath,
  migrationsPath,
  hasDeclaredExtensions,
  readMigrationSql,
  normalizeDiffStatements,
  normalizeMigrationStatements,
  isExtensionStatement,
  isCorrelationIndexStatement,
  hasMatchingPartialUniqueIndex,
  classifyDiff,
  main,
};
