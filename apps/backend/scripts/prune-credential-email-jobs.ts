import { PrismaClient } from '@prisma/client';
import { getCredentialEmailJobRetentionDays, pruneCredentialEmailJobs } from '../src/modules/institution-admin/credential-email-retention';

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
    const result = await pruneCredentialEmailJobs(prisma, new Date(), getCredentialEmailJobRetentionDays());
    console.log(JSON.stringify({ database: 'jeasr_test', cutoff: result.cutoff.toISOString(), expiredPendingCount: result.expiredPendingCount, deletedCount: result.deletedCount }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Credential email job cleanup failed.');
  process.exitCode = 1;
});
