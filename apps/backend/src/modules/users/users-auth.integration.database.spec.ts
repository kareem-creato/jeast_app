import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';

jest.setTimeout(30_000);

const databaseUrl = process.env.TEST_DATABASE_URL;
const enabled = databaseUrl ? describe : describe.skip;

function assertJeasrTest(url: string) {
  const parsed = new URL(url);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || databaseName !== 'jeasr_test') {
    throw new Error('TEST_DATABASE_URL must target local jeasr_test only.');
  }
}

if (databaseUrl) assertJeasrTest(databaseUrl);

enabled('JWT identity integration over HTTP and PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET = 'jeasr-test-only-jwt-secret-never-use-outside-tests';
    process.env.LOGIN_EVENT_HASH_SECRET = 'jeasr-test-only-login-event-hmac-secret';
    process.env.LOGIN_MIN_RESPONSE_MS = '1';
    const { AppModule } = jest.requireActual('../../app.module') as typeof import('../../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      const testInstitutions = await prisma.institution.findMany({
        where: { slug: { startsWith: 'jwt-id-' } },
        select: { id: true },
      });
      const institutionIds = testInstitutions.map((institution) => institution.id);
      if (institutionIds.length) {
        await prisma.accountCode.updateMany({ where: { institutionId: { in: institutionIds } }, data: { status: 'disabled' } });
        await prisma.user.updateMany({ where: { institutionId: { in: institutionIds } }, data: { status: UserStatus.INACTIVE } });
      }
      await prisma.$disconnect();
    }
  });

  it('authenticates ADMIN, FACULTY, and STUDENT and exposes matching JWT identity to protected routes', async () => {
    const suffix = randomUUID().replace(/-/g, '');
    const institution = await prisma.institution.create({ data: {
      name: 'JWT identity integration fixture',
      slug: `jwt-id-${suffix}`,
      code: `JWT-${suffix.slice(0, 12)}`,
    } });
    const password = 'IntegrationFixturePassword123!';
    const passwordHash = await bcrypt.hash(password, 4);
    const users = [
      { role: Role.ADMIN, email: `admin-${suffix}@example.test`, code: `ABCDE${suffix.slice(0, 5).replace(/\D/g, '1')}` },
      { role: Role.FACULTY, email: `faculty-${suffix}@example.test`, code: `FGHIJ${suffix.slice(5, 10).replace(/\D/g, '2')}` },
      { role: Role.STUDENT, email: `student-${suffix}@example.test`, code: `KLMNO${suffix.slice(10, 15).replace(/\D/g, '3')}` },
    ];
    const fixtures: Array<{ id: string; role: Role; email: string; code: string }> = [];
    for (const fixture of users) {
      const code = fixture.code.padEnd(10, '4').slice(0, 10);
      const user = await prisma.user.create({ data: {
        email: fixture.email,
        passwordHash,
        name: `JWT ${fixture.role} integration fixture`,
        role: fixture.role,
        status: UserStatus.ACTIVE,
        accountCode: code,
        institutionId: institution.id,
      } });
      if (fixture.role !== Role.ADMIN) {
        await prisma.accountCode.create({ data: {
          code,
          accountType: fixture.role === Role.STUDENT ? 'student' : 'faculty',
          accountId: user.id,
          institutionId: institution.id,
        } });
      }
      fixtures.push({ id: user.id, role: fixture.role, email: user.email, code });
    }

    for (const fixture of fixtures) {
      const login = fixture.role === Role.ADMIN
        ? await request(app.getHttpServer()).post('/auth/login/admin').send({ institutionSlug: institution.slug, email: fixture.email, password })
        : await request(app.getHttpServer()).post('/auth/login').send({ institutionSlug: institution.slug, accountCode: fixture.code, password });
      expect(login.status).toBe(201);
      expect(login.body.accessToken).toEqual(expect.any(String));
      const authorization = `Bearer ${login.body.accessToken}`;

      const me = await request(app.getHttpServer()).get('/auth/me').set('Authorization', authorization).expect(200);
      expect(me.body.user.id).toBe(fixture.id);
      expect(me.body.user.userId).toBe(fixture.id);

      const profile = await request(app.getHttpServer()).get('/users/profile').set('Authorization', authorization).expect(200);
      expect(profile.body.id).toBe(fixture.id);

      const protectedPath = fixture.role === Role.ADMIN
        ? '/institution-admin/account-email-deliveries'
        : fixture.role === Role.FACULTY ? '/faculty/dashboard' : '/student/status';
      const protectedResponse = await request(app.getHttpServer()).get(protectedPath).set('Authorization', authorization).expect(200);
      if (fixture.role === Role.FACULTY) expect(protectedResponse.body.faculty.id).toBe(fixture.id);
      if (fixture.role === Role.STUDENT) expect(protectedResponse.body.studentEmail).toBe(fixture.email);
    }
  });
});
