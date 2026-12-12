import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import {
  AccountCodeCollisionError,
  createAccountCodeWithRetry,
} from './account-code';

jest.setTimeout(30_000);

const databaseUrl = process.env.TEST_DATABASE_URL;

function assertLocalTestDatabase(url: string): void {
  const parsed = new URL(url);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(
    parsed.hostname,
  );
  if (!localHost || !/(^|[_-])test($|[_-])/i.test(databaseName)) {
    throw new Error(
      'TEST_DATABASE_URL must target a local database whose name clearly identifies it as a test database.',
    );
  }
}

if (databaseUrl) assertLocalTestDatabase(databaseUrl);

const databaseDescribe = databaseUrl ? describe : describe.skip;

databaseDescribe('account code PostgreSQL constraints', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl! } },
    });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it('enforces format, case-insensitive uniqueness, immutable codes, and no deletion', async () => {
    class RollbackFixture extends Error {}

    await expect(
      prisma.$transaction(
        async (tx) => {
          const table = await tx.$queryRaw<Array<{ relation: string | null }>>`
          SELECT to_regclass('account_codes')::text AS relation
        `;
          if (!table[0]?.relation) {
            throw new Error(
              'Apply the expand migration to TEST_DATABASE_URL before running database tests.',
            );
          }

          const institution = await tx.institution.create({
            data: {
              name: 'Account code test fixture',
              slug: `account-code-test-${randomUUID()}`,
              code: `T-${randomUUID().slice(0, 8)}`,
            },
          });

          const insertCode = async (id: string, code: string) =>
            tx.$executeRaw`
            INSERT INTO "account_codes" ("id", "code", "account_type", "institution_id")
            VALUES (${id}, ${code}, 'student', ${institution.id})
          `;

          const createStudent = async (email: string) => {
            const id = randomUUID();
            await tx.$executeRaw`
            INSERT INTO "users" (
              "id", "email", "passwordHash", "name", "role", "status", "institutionId", "updatedAt"
            ) VALUES (
              ${id}, ${email}, 'test-only-hash', 'Temporary database test user',
              'STUDENT', 'ACTIVE', ${institution.id}, CURRENT_TIMESTAMP
            )
          `;
            return { id, email };
          };

          const expectSqlFailure = async (query: () => Promise<unknown>) => {
            await tx.$executeRawUnsafe('SAVEPOINT account_code_db_assertion');
            await expect(query()).rejects.toBeDefined();
            await tx.$executeRawUnsafe(
              'ROLLBACK TO SAVEPOINT account_code_db_assertion',
            );
            await tx.$executeRawUnsafe(
              'RELEASE SAVEPOINT account_code_db_assertion',
            );
          };

          const id = randomUUID();
          const validCode = 'A1b2C3d4E5';
          await insertCode(id, validCode);

          for (const invalid of [
            'Abc12D345', // 9 characters
            'Abcd12E3456', // 11 characters
            'abcde12345', // no uppercase character
            'Abcd!12345', // symbol and wrong counts
            ' Abcd12345 ', // spaces
            'Abcdef1234', // six letters and four digits
          ]) {
            await expectSqlFailure(() => insertCode(randomUUID(), invalid));
          }

          await expectSqlFailure(() => insertCode(randomUUID(), 'a1B2c3D4e5'));
          await expectSqlFailure(
            () =>
              tx.$executeRaw`UPDATE "account_codes" SET "code" = 'Z9y8X7w6V5' WHERE "id" = ${id}`,
          );
          await expectSqlFailure(
            () =>
              tx.$executeRaw`DELETE FROM "account_codes" WHERE "id" = ${id}`,
          );

          const deactivatedAccount = await createStudent(
            `inactive-${randomUUID()}@example.test`,
          );
          const deactivatedCodeId = randomUUID();
          await tx.$executeRaw`
          INSERT INTO "account_codes" ("id", "code", "account_type", "account_id", "institution_id")
          VALUES (${deactivatedCodeId}, 'A1b2C3d4E6', 'student', ${deactivatedAccount.id}, ${institution.id})
        `;
          await tx.$executeRaw`UPDATE "users" SET "status" = 'INACTIVE' WHERE "id" = ${deactivatedAccount.id}`;
          const deactivatedRows = await tx.$queryRaw<Array<{ status: string }>>`
          SELECT "status" FROM "account_codes" WHERE "id" = ${deactivatedCodeId}
        `;
          const deactivatedCode = deactivatedRows[0];
          expect(deactivatedCode?.status).toBe('disabled');

          const deletedAccount = await createStudent(
            `deleted-${randomUUID()}@example.test`,
          );
          const deletedCodeId = randomUUID();
          await tx.$executeRaw`
          INSERT INTO "account_codes" ("id", "code", "account_type", "account_id", "institution_id")
          VALUES (${deletedCodeId}, 'A1b2C3d4E7', 'student', ${deletedAccount.id}, ${institution.id})
        `;
          await tx.$executeRaw`DELETE FROM "users" WHERE "id" = ${deletedAccount.id}`;
          const retainedRows = await tx.$queryRaw<
            Array<{ accountId: string | null; status: string }>
          >`
          SELECT "account_id" AS "accountId", "status" FROM "account_codes" WHERE "id" = ${deletedCodeId}
        `;
          const retainedCode = retainedRows[0];
          expect(retainedCode).toMatchObject({
            accountId: null,
            status: 'disabled',
          });

          throw new RollbackFixture(
            'Rollback all temporary rows after constraint assertions.',
          );
        },
        { maxWait: 30_000, timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(RollbackFixture);
  });

  it('rolls back the account row when code collisions exceed the retry limit', async () => {
    const accountEmail = `collision-${randomUUID()}@example.test`;

    await expect(
      prisma.$transaction(
        async (tx) => {
          const table = await tx.$queryRaw<Array<{ relation: string | null }>>`
          SELECT to_regclass('account_codes')::text AS relation
        `;
          if (!table[0]?.relation) {
            throw new Error(
              'Apply the expand migration to TEST_DATABASE_URL before running database tests.',
            );
          }

          const institution = await tx.institution.create({
            data: {
              name: 'Account code rollback fixture',
              slug: `account-code-rollback-${randomUUID()}`,
              code: `R-${randomUUID().slice(0, 8)}`,
            },
          });
          await tx.$executeRaw`
          INSERT INTO "account_codes" ("id", "code", "account_type", "institution_id")
          VALUES (${randomUUID()}, 'A1b2C3d4E8', 'student', ${institution.id})
        `;

          const accountId = randomUUID();
          await tx.$executeRaw`
          INSERT INTO "users" (
            "id", "email", "passwordHash", "name", "role", "status", "institutionId", "updatedAt"
          ) VALUES (
            ${accountId}, ${accountEmail}, 'test-only-hash', 'Temporary rollback account',
            'STUDENT', 'ACTIVE', ${institution.id}, CURRENT_TIMESTAMP
          )
        `;

          await createAccountCodeWithRetry(
            tx,
            {
              accountType: 'student',
              accountId: accountId,
              institutionId: institution.id,
            },
            { maxAttempts: 2, generate: () => 'A1b2C3d4E8' },
          );
        },
        { maxWait: 30_000, timeout: 30_000 },
      ),
    ).rejects.toBeInstanceOf(AccountCodeCollisionError);

    const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*) AS "count" FROM "users" WHERE "email" = ${accountEmail}
    `;
    expect(rows[0]?.count).toBe(0n);
  });
});
