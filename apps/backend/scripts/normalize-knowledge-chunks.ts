import { PrismaClient } from '@prisma/client';

const rawUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!rawUrl) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to local jeasr_test.');
const url = new URL(rawUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.pathname !== '/jeasr_test') {
  throw new Error('Refusing normalization outside localhost/jeasr_test.');
}
const apply = process.argv.includes('--apply');
const prisma = new PrismaClient({ datasources: { db: { url: rawUrl } } });

async function main() {
  const count = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT count(*)::bigint AS count FROM document_chunks
    WHERE normalized_content IS DISTINCT FROM normalize_arabic_search(content)`;
  const affected = Number(count[0]?.count ?? 0);
  console.log(`${affected} document chunk row(s) require normalization${apply ? '; applying in batches.' : '; dry run only.'}`);
  if (!apply || affected === 0) return;
  let updated = 0;
  while (updated < affected) {
    const batch = await prisma.$executeRaw`
      WITH batch AS (
        SELECT id FROM document_chunks
        WHERE normalized_content IS DISTINCT FROM normalize_arabic_search(content)
        ORDER BY id LIMIT 500
      )
      UPDATE document_chunks ch
      SET normalized_content = normalize_arabic_search(ch.content)
      FROM batch WHERE ch.id = batch.id`;
    if (!batch) break;
    updated += batch;
  }
  console.log(`Normalized ${updated} row(s).`);
}

main().finally(() => prisma.$disconnect());
