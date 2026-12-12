import { randomUUID } from 'node:crypto';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { InstitutionAccountsService } from './institution-accounts.service';

jest.setTimeout(30_000);

const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl) {
  const url = new URL(databaseUrl);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    databaseName !== 'jeasr_test'
  ) {
    throw new Error(
      'TEST_DATABASE_URL must target the local jeasr_test database.',
    );
  }
}

const databaseDescribe = databaseUrl ? describe : describe.skip;

databaseDescribe('institution account creation PostgreSQL integration', () => {
  let prisma: PrismaClient;
  const oldEncryptionKey = process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;

  beforeAll(() => {
    process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = 'f'.repeat(64);
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (oldEncryptionKey === undefined)
      delete process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
    else process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = oldEncryptionKey;
  });

  it('creates faculty and student plus codes and audit rows atomically, then rolls all fixtures back', async () => {
    class RollbackFixture extends Error {}
    const token = randomUUID();
    const emails = [
      `faculty-${token}@example.test`,
      `student-${token}@example.test`,
      `student-${token}@example.test`,
    ];
    let ids:
      | {
          institutionId: string;
          facultyId: string;
          studentId: string;
          duplicateStudentId: string;
        }
      | undefined;
    const service = new InstitutionAccountsService(prisma as any);

    let transactionError: unknown;
    await prisma
      .$transaction(
        async (tx) => {
          const institution = await tx.institution.create({
            data: {
              name: 'Phase 3A integration test',
              slug: `phase3a-${token}`,
              code: `T-${token.slice(0, 8)}`,
            },
            select: { id: true },
          });
          const department = await tx.department.create({
            data: {
              name: 'Integration department',
              code: `D-${token.slice(0, 8)}`,
              institutionId: institution.id,
            },
            select: { id: true },
          });
          const academicLevel = await tx.academicLevel.create({
            data: {
              name: 'Integration year',
              orderIndex: 1,
              institutionId: institution.id,
              departmentId: department.id,
            },
            select: { id: true },
          });
          const actor = {
            userId: randomUUID(),
            institutionId: institution.id,
            role: Role.ADMIN,
          };
          await tx.$executeRaw`
          INSERT INTO "users" (
            "id", "name", "email", "passwordHash", "role", "status", "institutionId", "updatedAt"
          ) VALUES (
            ${actor.userId}, 'Integration Admin', ${`admin-${token}@example.test`}, 'test-only-hash',
            'ADMIN'::"Role", 'ACTIVE'::"UserStatus", ${institution.id}, CURRENT_TIMESTAMP
          )
        `;
          const run = async () => {
            const faculty = await service.createFacultyAccountInTransaction(
              tx,
              {
                name: 'Integration Faculty',
                email: emails[0],
                password: 'IntegrationStrong123!',
                academicTitle: 'أستاذ مساعد',
              },
              actor,
            );
            const student = await service.createStudentAccountInTransaction(
              tx,
              {
                name: 'Integration Student',
                email: emails[1],
                password: 'IntegrationStrong123!',
                departmentId: department.id,
                academicLevelId: academicLevel.id,
              },
              actor,
            );
            const duplicateStudent =
              await service.createStudentAccountInTransaction(
                tx,
                {
                  name: 'Integration Student Sharing Email',
                  email: emails[2],
                  password: 'IntegrationStrong123!',
                  departmentId: department.id,
                  academicLevelId: academicLevel.id,
                  confirmDuplicateEmail: true,
                },
                actor,
              );
            if (
              faculty.requiresConfirmation ||
              student.requiresConfirmation ||
              duplicateStudent.requiresConfirmation
            ) {
              throw new Error('Unexpected duplicate warning.');
            }
            expect(duplicateStudent.duplicateEmailAccounts).toHaveLength(1);

            const sharedEmailAdminId = randomUUID();
            await tx.$executeRaw`
            INSERT INTO "users" (
              "id", "name", "email", "passwordHash", "role", "status", "institutionId", "updatedAt"
            ) VALUES (
              ${sharedEmailAdminId}, 'Admin sharing personal email', ${emails[2]}, 'test-only-hash',
              'ADMIN'::"Role", 'ACTIVE'::"UserStatus", ${institution.id}, CURRENT_TIMESTAMP
            )
          `;

            expect(faculty.user.role).toBe(Role.FACULTY);
            expect(faculty.user.academicTitle).toBe('أستاذ مساعد');
            expect(student.user.role).toBe(Role.STUDENT);
            expect(duplicateStudent.user.role).toBe(Role.STUDENT);
            expect(faculty.user.publicId).not.toBe(student.user.publicId);
            expect(student.user.publicId).not.toBe(
              duplicateStudent.user.publicId,
            );
            expect(faculty.user.mustChangePassword).toBe(true);
            expect(student.user.mustChangePassword).toBe(true);

            const stored = await tx.user.findMany({
              where: {
                id: {
                  in: [
                    faculty.user.id,
                    student.user.id,
                    duplicateStudent.user.id,
                  ],
                },
              },
              select: {
                email: true,
                passwordHash: true,
                mustChangePassword: true,
                accountCode: true,
              },
            });
            expect(stored).toHaveLength(3);
            for (const user of stored) {
              expect(
                await bcrypt.compare(
                  'IntegrationStrong123!',
                  user.passwordHash,
                ),
              ).toBe(true);
              expect(user.mustChangePassword).toBe(true);
              expect(user.accountCode).toMatch(/^[A-Za-z0-9]{10}$/);
            }
            expect(
              await tx.accountCode.count({
                where: { institutionId: institution.id },
              }),
            ).toBe(3);
            expect(
              await tx.accountAuditLog.count({
                where: { institutionId: institution.id },
              }),
            ).toBe(3);

            ids = {
              institutionId: institution.id,
              facultyId: faculty.user.id,
              studentId: student.user.id,
              duplicateStudentId: duplicateStudent.user.id,
            };
            throw new RollbackFixture();
          };
          await TenantContextService.runWithTenant(
            { institutionId: institution.id, userId: actor.userId },
            run,
          );
        },
        { maxWait: 30_000, timeout: 30_000 },
      )
      .catch((error) => {
        transactionError = error;
      });
    if (!(transactionError instanceof RollbackFixture)) {
      const original =
        transactionError instanceof Error
          ? `${transactionError.name}: ${transactionError.message}\n${transactionError.stack ?? ''}`
          : String(transactionError);
      throw new Error(
        `Integration transaction failed. Original error: ${original}`,
        { cause: transactionError },
      );
    }

    expect(ids).toBeDefined();
    const [userCount, codeCount, auditCount, institutionCount, emailJobCount] =
      await Promise.all([
        prisma.user.count({ where: { email: { in: emails } } }),
        prisma.accountCode.count({
          where: {
            accountId: {
              in: [ids!.facultyId, ids!.studentId, ids!.duplicateStudentId],
            },
          },
        }),
        prisma.accountAuditLog.count({
          where: { institutionId: ids!.institutionId },
        }),
        prisma.institution.count({ where: { id: ids!.institutionId } }),
        prisma.credentialEmailJob.count({
          where: {
            accountId: {
              in: [ids!.facultyId, ids!.studentId, ids!.duplicateStudentId],
            },
          },
        }),
      ]);
    expect([
      userCount,
      codeCount,
      auditCount,
      institutionCount,
      emailJobCount,
    ]).toEqual([0, 0, 0, 0, 0]);
  });
});
