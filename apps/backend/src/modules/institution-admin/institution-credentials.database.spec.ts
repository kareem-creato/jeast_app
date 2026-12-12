import { randomUUID } from 'node:crypto';
import { PrismaClient, Role } from '@prisma/client';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { InstitutionAccountsService } from './institution-accounts.service';
import { pruneCredentialEmailJobs } from './credential-email-retention';

jest.setTimeout(30_000);

const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.pathname.replace(/^\//, '') !== 'jeasr_test'
  ) {
    throw new Error('TEST_DATABASE_URL must target local jeasr_test.');
  }
}
const databaseDescribe = databaseUrl ? describe : describe.skip;

databaseDescribe('institution credential queue PostgreSQL integration', () => {
  let prisma: PrismaClient;
  const oldEncryptionKey = process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
  beforeAll(() => {
    process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = 'b'.repeat(64);
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
  });
  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (oldEncryptionKey === undefined)
      delete process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
    else process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = oldEncryptionKey;
  });

  it('serializes two real PostgreSQL transactions on the same advisory lock without writing rows', async () => {
    const lockKey = `credential-resend-lock-test:${randomUUID()}`;
    const first = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL AS locked`;
        await tx.$queryRaw`SELECT pg_sleep(0.25) IS NULL AS slept`;
      },
      { maxWait: 30_000, timeout: 30_000 },
    );
    await new Promise((resolve) => setTimeout(resolve, 40));
    const startedAt = Date.now();
    const second = prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL AS locked`;
        await tx.$queryRaw`SELECT pg_sleep(0.25) IS NULL AS slept`;
      },
      { maxWait: 30_000, timeout: 30_000 },
    );
    await Promise.all([first, second]);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(400);
  });

  it('keeps account creation when SMTP fails, retries, isolates status, and invalidates sessions on resend', async () => {
    class RollbackFixture extends Error {}
    const token = randomUUID();
    const smtp = {
      sendAccountCredentialsEmail: jest
        .fn()
        .mockRejectedValue(new Error('mock smtp down')),
    };
    let rollbackError: unknown;
    await prisma
      .$transaction(
        async (tx) => {
          const scopedPrisma = new Proxy(tx as any, {
            get(target, property) {
              if (property === '$transaction')
                return (callback: (client: any) => unknown) => callback(target);
              const value = Reflect.get(target, property, target);
              return typeof value === 'function' ? value.bind(target) : value;
            },
          });
          const institution = await tx.institution.create({
            data: {
              name: 'Credentials Test',
              slug: `credentials-${token}`,
              code: `C-${token.slice(0, 8)}`,
            },
          });
          const adminId = randomUUID();
          const otherInstitution = await tx.institution.create({
            data: {
              name: 'Other Test',
              slug: `other-${token}`,
              code: `O-${token.slice(0, 8)}`,
            },
          });
          const otherAdminId = randomUUID();
          await tx.$executeRaw`
        INSERT INTO "users" ("id", "name", "email", "passwordHash", "role", "status", "institutionId", "updatedAt")
        VALUES (${adminId}, 'Test Admin', ${`admin-${token}@example.test`}, 'test-only-hash', 'ADMIN'::"Role", 'ACTIVE'::"UserStatus", ${institution.id}, CURRENT_TIMESTAMP)
      `;
          await tx.$executeRaw`
        INSERT INTO "users" ("id", "name", "email", "passwordHash", "role", "status", "institutionId", "updatedAt")
        VALUES (${otherAdminId}, 'Other Admin', ${`other-admin-${token}@example.test`}, 'test-only-hash', 'ADMIN'::"Role", 'ACTIVE'::"UserStatus", ${otherInstitution.id}, CURRENT_TIMESTAMP)
      `;
          const actor = {
            userId: adminId,
            institutionId: institution.id,
            role: Role.ADMIN,
          };
          const service = new InstitutionAccountsService(
            scopedPrisma,
            smtp as any,
          );
          const rawPassword = 'FirstStrongPassword123!';
          const create = await TenantContextService.runWithTenant(
            { institutionId: institution.id, userId: adminId },
            () =>
              service.createFacultyAccount(
                {
                  name: 'Test Faculty',
                  username: `faculty-${token}`,
                  email: `faculty-${token}@example.test`,
                  password: rawPassword,
                  academicTitle: 'Lecturer',
                },
                actor,
              ),
          );
          expect(create.requiresConfirmation).toBe(false);
          expect(create.emailDelivery).toBe('failed');
          expect(JSON.stringify(create)).not.toContain(rawPassword);
          const [user] = await tx.$queryRaw<
            Array<{
              id: string;
              tokenVersion: number;
              passwordHash: string;
              mustChangePassword: boolean;
            }>
          >`
        SELECT "id", "token_version" AS "tokenVersion", "passwordHash", "must_change_password" AS "mustChangePassword" FROM "users" WHERE "id" = ${create.user.id}
      `;
          const job = await tx.credentialEmailJob.findFirstOrThrow({
            where: { accountId: user.id },
          });
          expect(job.status).toBe('failed');
          expect(job.attemptCount).toBe(3);
          expect(job.encryptedSecret).toBe('');
          expect(job.iv).toBe('');
          expect(job.authTag).toBe('');
          expect(user.passwordHash).not.toContain(rawPassword);

          const beforeVersion = user.tokenVersion;
          smtp.sendAccountCredentialsEmail.mockResolvedValue(undefined);
          const resent = await TenantContextService.runWithTenant(
            { institutionId: institution.id, userId: adminId },
            () =>
              service.resendCredentials(
                user.id,
                'SecondStrongPassword123!',
                actor,
              ),
          );
          expect(resent.emailDelivery).toBe('sent');
          expect(JSON.stringify(resent)).not.toContain(
            'SecondStrongPassword123!',
          );
          const [changed] = await tx.$queryRaw<
            Array<{ tokenVersion: number; mustChangePassword: boolean }>
          >`
        SELECT "token_version" AS "tokenVersion", "must_change_password" AS "mustChangePassword" FROM "users" WHERE "id" = ${user.id}
      `;
          expect(changed.mustChangePassword).toBe(true);
          expect(changed.tokenVersion).toBe(beforeVersion + 1);
          expect(
            (
              await tx.credentialEmailJob.findFirstOrThrow({
                where: { accountId: user.id },
                orderBy: { createdAt: 'desc' },
              })
            ).encryptedSecret,
          ).toBe('');

          const staleJob = await tx.credentialEmailJob.create({
            data: {
              accountId: user.id,
              institutionId: institution.id,
              recipient: `faculty-${token}@example.test`,
              status: 'pending',
              encryptedSecret: 'ciphertext-test-only',
              iv: '00112233445566778899aabb',
              authTag: 'test-tag',
            },
          });
          await tx.credentialEmailJob.update({
            where: { id: staleJob.id },
            data: {
              updatedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
            },
          });
          const cleanup = await pruneCredentialEmailJobs(tx, new Date(), 30);
          const expiredJob = await tx.credentialEmailJob.findUniqueOrThrow({
            where: { id: staleJob.id },
          });
          expect(cleanup.expiredPendingCount).toBe(1);
          expect(expiredJob).toMatchObject({
            status: 'failed',
            encryptedSecret: '',
            iv: '',
            authTag: '',
            lastError: 'delivery_expired',
          });

          await expect(
            TenantContextService.runWithTenant(
              { institutionId: otherInstitution.id, userId: otherAdminId },
              () =>
                service.resendCredentials(user.id, 'ThirdStrongPassword123!', {
                  userId: otherAdminId,
                  institutionId: otherInstitution.id,
                  role: Role.ADMIN,
                }),
            ),
          ).rejects.toThrow();
          await expect(
            service.getCredentialDeliveryStatuses({
              userId: randomUUID(),
              institutionId: institution.id,
              role: Role.FACULTY,
            }),
          ).rejects.toThrow();
          expect(
            await TenantContextService.runWithTenant(
              { institutionId: otherInstitution.id, userId: otherAdminId },
              () =>
                service.getCredentialDeliveryStatuses({
                  userId: otherAdminId,
                  institutionId: otherInstitution.id,
                  role: Role.ADMIN,
                }),
            ),
          ).toHaveLength(0);
          throw new RollbackFixture();
        },
        { maxWait: 30_000, timeout: 30_000 },
      )
      .catch((error) => {
        rollbackError = error;
      });
    if (!(rollbackError instanceof RollbackFixture)) throw rollbackError;
  }, 30_000);
});
