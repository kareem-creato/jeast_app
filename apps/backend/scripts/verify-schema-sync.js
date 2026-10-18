const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL must point to the migrated jeasr_test database.');
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(databaseUrl);
} catch {
  console.error('DATABASE_URL is invalid.');
  process.exit(1);
}

const databaseName = parsedUrl.pathname.replace(/^\//, '').split('/')[0];
if (
  !['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsedUrl.hostname) ||
  databaseName !== 'jeasr_test'
) {
  console.error('Refusing schema verification outside localhost/jeasr_test.');
  process.exit(1);
}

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
const fs = require('node:fs');
const migrationSql = fs
  .readdirSync(migrationsPath, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) =>
    fs.readFileSync(
      path.join(migrationsPath, entry.name, 'migration.sql'),
      'utf8',
    ),
  )
  .join('\n');
const schemaSql = fs.readFileSync(schemaPath, 'utf8');
if (
  !/CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+"vector"/i.test(migrationSql) ||
  !/extensions\s*=\s*\[pgvector\(map:\s*"vector"\)\]/i.test(schemaSql)
) {
  console.error(
    'The pgvector extension must be declared in both migration history and schema.prisma.',
  );
  process.exit(1);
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
}

if (result.error) {
  console.error('Could not start Prisma schema verification.');
  process.exit(1);
}
if (result.status === 2) {
  // pgvector is installed database-wide in public; replaying migrations in a
  // namespaced shadow schema cannot see that extension's objects in that schema.
  // Its presence is checked above, so ignore only that known cross-schema diff.
  const normalizedSql = (result.stdout || '')
    .replace(/^\s*--[^\r\n]*(?:\r?\n|$)/gm, '')
    .trim();
  if (
    /^CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+"vector";?$/i.test(normalizedSql)
  ) {
    console.log(
      'Only the expected database-wide pgvector extension visibility differs in the shadow schema.',
    );
    console.log('The migration history matches schema.prisma.');
    process.exit(0);
  }
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  console.error(
    'The migration history differs from schema.prisma. Add a migration to reconcile them.',
  );
  process.exit(1);
}
if (result.status !== 0) {
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  console.error('Prisma schema verification failed.');
  process.exit(result.status || 1);
}

console.log('The migration history matches schema.prisma.');
