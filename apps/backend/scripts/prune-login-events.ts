import { PrismaClient } from '@prisma/client';
import { getAuthLimits } from '../src/modules/auth/auth-limits';
import { pruneLoginEvents } from '../src/modules/auth/login-event-retention';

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
  const prisma = new PrismaClient({ datasources: { db: { url: assertTestDatabase() } } });
  try {
    const { cutoff, deletedCount } = await pruneLoginEvents(
      prisma,
      new Date(),
      getAuthLimits().loginEventRetentionMonths,
    );
    console.log(JSON.stringify({ database: 'jeasr_test', cutoff: cutoff.toISOString(), deletedCount }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Login event cleanup failed.');
  process.exitCode = 1;
});
