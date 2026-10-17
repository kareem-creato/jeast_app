import { PrismaClient } from '@prisma/client';
import { migrateMissingAccountCodes } from '../src/modules/auth/account-code-migration';

function assertTestDatabase(): string {
  const raw = process.env.TEST_DATABASE_URL;
  if (!raw) throw new Error('TEST_DATABASE_URL is required; refusing to run.');
  const url = new URL(raw);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || database !== 'jeasr_test') {
    throw new Error('Only local jeasr_test is permitted; refusing to run.');
  }
  return raw;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (!dryRun && process.env.CONFIRM_ACCOUNT_CODE_MIGRATION !== 'jeasr_test') {
    throw new Error('Actual migration requires CONFIRM_ACCOUNT_CODE_MIGRATION=jeasr_test.');
  }
  const prisma = new PrismaClient({ datasources: { db: { url: assertTestDatabase() } } });
  try {
    const result = await migrateMissingAccountCodes(prisma as any, { dryRun } as any);
    console.log(JSON.stringify({ database: 'jeasr_test', ...result }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Account code migration failed.');
  process.exitCode = 1;
});
