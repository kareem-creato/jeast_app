import { randomUUID } from 'node:crypto';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { PrismaService } from '../../core/database/prisma.service';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl) {
  const url = new URL(databaseUrl);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || databaseName !== 'jeasr_test') {
    throw new Error('TEST_DATABASE_URL must target the local jeasr_test database.');
  }
}

const databaseDescribe = databaseUrl ? describe : describe.skip;

databaseDescribe('authentication PostgreSQL integration', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  it('separates code/admin login, audits attempts without passwords, rate limits, and rolls fixtures back', async () => {
    class RollbackFixture extends Error {}
    const suffix = randomUUID();
    const code = 'Abcde12345';
    const studentEmail = `student-${suffix}@example.test`;
    const adminEmail = `admin-${suffix}@example.test`;
    const password = 'DatabaseStrong123!';
    let fixture: { institutionId: string; studentId: string; adminId: string } | undefined;
    const jwt = { sign: jest.fn().mockReturnValue('test-session-token') } as any;
    const email = { sendOtpEmail: jest.fn() } as any;
    const oldHashKey = process.env.LOGIN_EVENT_HASH_SECRET;
    process.env.LOGIN_EVENT_HASH_SECRET = 'integration-test-key';
    let rollbackError: unknown;

    await prisma.$transaction(async (tx) => {
      const institution = await tx.institution.create({
        data: { name: 'Auth integration test', slug: `auth-${suffix}`, code: `A-${suffix.slice(0, 8)}` },
        select: { id: true, slug: true },
      });
      const studentId = randomUUID();
      const adminId = randomUUID();
      const passwordHash = await bcrypt.hash(password, 12);
      await tx.$executeRaw`
        INSERT INTO "users" ("id", "email", "passwordHash", "name", "role", "status", "institutionId", "must_change_password", "updatedAt")
        VALUES
          (${studentId}, ${studentEmail}, ${passwordHash}, 'Test Student', 'STUDENT'::"Role", 'ACTIVE'::"UserStatus", ${institution.id}, TRUE, CURRENT_TIMESTAMP),
          (${adminId}, ${adminEmail}, ${passwordHash}, 'Test Admin', 'ADMIN'::"Role", 'ACTIVE'::"UserStatus", ${institution.id}, FALSE, CURRENT_TIMESTAMP)
      `;
      await tx.$executeRaw`
        INSERT INTO "account_codes" ("id", "code", "account_type", "account_id", "institution_id")
        VALUES (${randomUUID()}, ${code}, 'student', ${studentId}, ${institution.id})
      `;

      const service = new AuthService(tx as unknown as PrismaService, jwt, email);
      const codeResult = await service.login({
        institutionSlug: institution.slug,
        accountCode: code.toLowerCase(),
        password,
      });
      expect(codeResult.user.role).toBe(Role.STUDENT);
      expect(codeResult.mustChangePassword).toBe(true);
      expect(codeResult.accessToken).toBe('test-session-token');

      const adminResult = await service.loginInstitutionAdmin({
        institutionSlug: institution.slug,
        email: adminEmail,
        password,
      });
      expect(adminResult.user.role).toBe(Role.ADMIN);

      await expect(service.login({
        institutionSlug: institution.slug, accountCode: adminEmail, password,
      } as any)).rejects.toThrow('بيانات الدخول غير صحيحة');
      await expect(service.loginInstitutionAdmin({
        institutionSlug: institution.slug, email: code, password,
      } as any)).rejects.toThrow('بيانات الدخول غير صحيحة');

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await expect(service.login({
          institutionSlug: institution.slug, accountCode: code, password: 'WrongDatabase123!',
        })).rejects.toThrow('بيانات الدخول غير صحيحة');
      }
      await expect(service.login({
        institutionSlug: institution.slug, accountCode: code, password,
      })).rejects.toThrow('بيانات الدخول غير صحيحة');

      const events = await tx.loginEvent.findMany({
        where: { institutionId: institution.id },
        select: { accountCode: true, identifierHash: true, loginType: true, success: true, failureReason: true },
      });
      expect(events).toHaveLength(10);
      expect(events.some((event) => event.success && event.loginType === 'code')).toBe(true);
      expect(events.some((event) => event.success && event.loginType === 'admin_email')).toBe(true);
      expect(events.some((event) => event.failureReason === 'rate_limited')).toBe(true);
      expect(events.every((event) => event.identifierHash?.length === 64)).toBe(true);
      expect(JSON.stringify(events)).not.toContain(password);
      expect(JSON.stringify(events)).not.toContain(adminEmail);
      expect(email.sendOtpEmail).not.toHaveBeenCalled();

      fixture = { institutionId: institution.id, studentId, adminId };
      throw new RollbackFixture();
    }, { timeout: 30000 }).catch((error) => {
      rollbackError = error;
    }).finally(() => {
      if (oldHashKey === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
      else process.env.LOGIN_EVENT_HASH_SECRET = oldHashKey;
    });

    if (!(rollbackError instanceof RollbackFixture)) {
      throw new Error(`Authentication integration failed: ${String((rollbackError as Error)?.message ?? rollbackError)}`);
    }
    expect(fixture).toBeDefined();
    const [userCount, codeCount, eventCount, institutionCount] = await Promise.all([
      prisma.user.count({ where: { id: { in: [fixture!.studentId, fixture!.adminId] } } }),
      prisma.accountCode.count({ where: { accountId: fixture!.studentId } }),
      prisma.loginEvent.count({ where: { institutionId: fixture!.institutionId } }),
      prisma.institution.count({ where: { id: fixture!.institutionId } }),
    ]);
    expect([userCount, codeCount, eventCount, institutionCount]).toEqual([0, 0, 0, 0]);
  }, 30000);
});
