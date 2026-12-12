import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { EmailService } from './email.service';

jest.setTimeout(30_000);
const databaseUrl = process.env.TEST_DATABASE_URL;
const enabled = databaseUrl ? describe : describe.skip;

if (databaseUrl) {
  const target = new URL(databaseUrl);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
    target.pathname !== '/jeasr_test'
  ) {
    throw new Error('TEST_DATABASE_URL must target localhost/jeasr_test only.');
  }
}

type Fixture = {
  institutionId: string;
  slug: string;
  userId: string;
  email: string;
  code: string;
  password: string;
  role: Role;
};
const device = () => randomBytes(32).toString('base64url');

enabled('login OTP and trusted device PostgreSQL/Supertest integration', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const codes = new Map<string, string>();
  const fixtures: Fixture[] = [];
  const fixtureInstitutionIds: string[] = [];
  const sendLoginOtpEmail = jest.fn(async (to: string, code: string) => {
    codes.set(to, code);
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET =
      'jeasr-test-only-otp-jwt-secret-never-use-outside-tests';
    process.env.LOGIN_EVENT_HASH_SECRET =
      'jeasr-test-only-otp-hmac-secret-never-use-outside-tests';
    process.env.LOGIN_MIN_RESPONSE_MS = '1';
    process.env.OTP_ACCOUNT_SENDS_PER_HOUR = '100';
    process.env.OTP_IP_SENDS_PER_HOUR = '500';
    process.env.TRUSTED_DEVICE_MAX = '5';
    const { AppModule } = jest.requireActual('../../app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({ sendLoginOtpEmail })
      .compile();
    app = moduleRef.createNestApplication();
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
    await app.init();
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl! } } });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      const ids = [
        ...new Set([
          ...fixtures.map((item) => item.institutionId),
          ...fixtureInstitutionIds,
        ]),
      ];
      if (ids.length) {
        await prisma.authOtpChallenge.deleteMany({
          where: { institutionId: { in: ids } },
        });
        await prisma.trustedDevice.deleteMany({
          where: { institutionId: { in: ids } },
        });
        await prisma.loginEvent.deleteMany({
          where: { institutionId: { in: ids } },
        });
        await prisma.accountCode.updateMany({
          where: { institutionId: { in: ids } },
          data: { status: 'disabled' },
        });
        await prisma.user.updateMany({
          where: { institutionId: { in: ids } },
          data: { status: UserStatus.INACTIVE },
        });
      }
      await prisma.$disconnect();
    }
  });

  async function makeFixture(role: Role = Role.STUDENT): Promise<Fixture> {
    const suffix = randomUUID().replace(/-/g, '');
    const institution = await prisma.institution.create({
      data: {
        name: 'OTP integration fixture',
        slug: `otp-it-${suffix}`,
        code: `OTP-${suffix.slice(0, 12)}`,
      },
    });
    fixtureInstitutionIds.push(institution.id);
    const email = `${role.toLowerCase()}-${suffix}@example.test`;
    const password = 'StudentPass123!';
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(password, 4),
        name: `OTP ${role} fixture`,
        role,
        status: UserStatus.ACTIVE,
        institutionId: institution.id,
      },
    });
    const letters = Array.from(randomBytes(5), (byte) =>
      String.fromCharCode(65 + (byte % 26)),
    ).join('');
    const code = `${letters}${randomInt(10000, 100000)}`;
    if (role !== Role.ADMIN)
      await prisma.accountCode.create({
        data: {
          code,
          accountType: role === Role.STUDENT ? 'student' : 'faculty',
          accountId: user.id,
          institutionId: institution.id,
        },
      });
    const fixture = {
      institutionId: institution.id,
      slug: institution.slug,
      userId: user.id,
      email,
      code,
      password,
      role,
    };
    fixtures.push(fixture);
    return fixture;
  }

  async function login(
    fixture: Fixture,
    deviceId = device(),
    ip = '127.0.0.1',
  ) {
    const call =
      fixture.role === Role.ADMIN
        ? request(app.getHttpServer()).post('/auth/login/admin').send({
            institutionSlug: fixture.slug,
            email: fixture.email,
            password: fixture.password,
            deviceId,
          })
        : request(app.getHttpServer()).post('/auth/login').send({
            institutionSlug: fixture.slug,
            accountCode: fixture.code,
            password: fixture.password,
            deviceId,
          });
    const result = await call.set('X-Forwarded-For', ip);
    return { result, deviceId };
  }

  function verify(fixture: Fixture, pendingToken: string) {
    return request(app.getHttpServer())
      .post('/auth/login/verify-otp')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({ code: codes.get(fixture.email) });
  }

  it('requires OTP on first student login, then trusts that device', async () => {
    const fixture = await makeFixture();
    const { result, deviceId } = await login(fixture);
    expect(result.status).toBe(201);
    expect(result.body.otpRequired).toBe(true);
    const completed = await verify(fixture, result.body.accessToken);
    expect(completed.status).toBe(201);
    expect(completed.body.user.id).toBe(fixture.userId);
    expect(
      await prisma.trustedDevice.count({
        where: { accountId: fixture.userId, revokedAt: null },
      }),
    ).toBe(1);
    const next = await login(fixture, deviceId);
    expect(next.result.body.otpRequired).toBeUndefined();
    expect(next.result.body.user.id).toBe(fixture.userId);
  });

  it('skips OTP on a trusted device used within the configured period', async () => {
    const fixture = await makeFixture();
    const { result, deviceId } = await login(fixture);
    await verify(fixture, result.body.accessToken).expect(201);
    const sends = sendLoginOtpEmail.mock.calls.length;
    const trusted = await login(fixture, deviceId);
    expect(trusted.result.status).toBe(201);
    expect(trusted.result.body.otpRequired).toBeUndefined();
    expect(sendLoginOtpEmail).toHaveBeenCalledTimes(sends);
  });

  it('requires OTP again after the same device has been idle for 31 days', async () => {
    const fixture = await makeFixture();
    const { result, deviceId } = await login(fixture);
    await verify(fixture, result.body.accessToken).expect(201);
    await prisma.trustedDevice.updateMany({
      where: { accountId: fixture.userId },
      data: { lastUsedAt: new Date(Date.now() - 31 * 86400000) },
    });
    const aged = await login(fixture, deviceId);
    expect(aged.result.body.otpRequired).toBe(true);
    await verify(fixture, aged.result.body.accessToken).expect(201);
  });

  it('requires OTP on a new device and persists only the device hash', async () => {
    const fixture = await makeFixture();
    const first = await login(fixture);
    await verify(fixture, first.result.body.accessToken).expect(201);
    const second = await login(fixture);
    expect(second.result.body.otpRequired).toBe(true);
    await verify(fixture, second.result.body.accessToken).expect(201);
    const rows = await prisma.trustedDevice.findMany({
      where: { accountId: fixture.userId },
    });
    expect(rows.some((row) => row.deviceIdHash === second.deviceId)).toBe(
      false,
    );
    expect(rows.every((row) => /^[a-f0-9]{64}$/.test(row.deviceIdHash))).toBe(
      true,
    );
  });

  it('accepts a correct OTP once, rejects a wrong code, and rejects replay', async () => {
    const fixture = await makeFixture();
    const pending = await login(fixture);
    const wrong = await request(app.getHttpServer())
      .post('/auth/login/verify-otp')
      .set('Authorization', `Bearer ${pending.result.body.accessToken}`)
      .send({ code: '000000' });
    expect(wrong.status).toBe(401);
    const success = await verify(fixture, pending.result.body.accessToken);
    expect(success.status).toBe(201);
    const replay = await verify(fixture, pending.result.body.accessToken);
    expect(replay.status).toBe(401);
  });

  it('rejects an expired OTP challenge', async () => {
    const fixture = await makeFixture();
    const pending = await login(fixture);
    await prisma.authOtpChallenge.updateMany({
      where: { accountId: fixture.userId },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    expect(
      (await verify(fixture, pending.result.body.accessToken)).status,
    ).toBe(401);
  });

  it('stops checking after five incorrect OTP attempts', async () => {
    const fixture = await makeFixture();
    const pending = await login(fixture);
    for (let i = 0; i < 5; i++) {
      const response = await request(app.getHttpServer())
        .post('/auth/login/verify-otp')
        .set('Authorization', `Bearer ${pending.result.body.accessToken}`)
        .send({ code: '000000' });
      expect(response.status).toBe(401);
    }
    expect(
      (await verify(fixture, pending.result.body.accessToken)).status,
    ).toBe(401);
    expect(
      (
        await prisma.authOtpChallenge.findFirst({
          where: { accountId: fixture.userId },
          orderBy: { createdAt: 'desc' },
        })
      )?.attempts,
    ).toBe(5);
  });

  it('restricts otp_pending tokens to verification and resend only', async () => {
    const fixture = await makeFixture();
    const pending = await login(fixture);
    const authorization = `Bearer ${pending.result.body.accessToken}`;
    await request(app.getHttpServer())
      .get('/users/profile')
      .set('Authorization', authorization)
      .expect(403);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', authorization)
      .expect(403);
  });

  it('requires OTP for institution administrators on every login', async () => {
    const fixture = await makeFixture(Role.ADMIN);
    const first = await login(fixture);
    expect(first.result.body.otpRequired).toBe(true);
    await verify(fixture, first.result.body.accessToken).expect(201);
    const second = await login(fixture, first.deviceId);
    expect(second.result.body.otpRequired).toBe(true);
    await verify(fixture, second.result.body.accessToken).expect(201);
    expect(
      await prisma.trustedDevice.count({
        where: { accountId: fixture.userId },
      }),
    ).toBe(0);
  });

  it('revokes trusted devices when the account password changes', async () => {
    const fixture = await makeFixture();
    const first = await login(fixture);
    const completed = await verify(fixture, first.result.body.accessToken);
    const changed = await request(app.getHttpServer())
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${completed.body.accessToken}`)
      .send({
        currentPassword: fixture.password,
        newPassword: 'ChangedStudent123!',
      });
    expect(changed.status).toBe(201);
    expect(
      await prisma.trustedDevice.count({
        where: { accountId: fixture.userId, revokedAt: null },
      }),
    ).toBe(0);
    await request(app.getHttpServer())
      .get('/users/profile')
      .set('Authorization', `Bearer ${completed.body.accessToken}`)
      .expect(401);
  });

  it('enforces the configured active-device maximum by revoking the oldest device', async () => {
    const fixture = await makeFixture();
    process.env.TRUSTED_DEVICE_MAX = '2';
    for (let i = 0; i < 3; i++) {
      const pending = await login(fixture);
      await verify(fixture, pending.result.body.accessToken).expect(201);
    }
    expect(
      await prisma.trustedDevice.count({
        where: { accountId: fixture.userId, revokedAt: null },
      }),
    ).toBe(2);
    process.env.TRUSTED_DEVICE_MAX = '5';
  });

  it('enforces resend cooldown and maximum resend count', async () => {
    const fixture = await makeFixture();
    process.env.OTP_MAX_RESENDS = '2';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
    const pending = await login(fixture);
    const authorization = `Bearer ${pending.result.body.accessToken}`;
    await request(app.getHttpServer())
      .post('/auth/login/resend-otp')
      .set('Authorization', authorization)
      .expect(429);
    await new Promise((resolve) => setTimeout(resolve, 1050));
    await request(app.getHttpServer())
      .post('/auth/login/resend-otp')
      .set('Authorization', authorization)
      .expect(201);
    await new Promise((resolve) => setTimeout(resolve, 1050));
    await request(app.getHttpServer())
      .post('/auth/login/resend-otp')
      .set('Authorization', authorization)
      .expect(201);
    await new Promise((resolve) => setTimeout(resolve, 1050));
    await request(app.getHttpServer())
      .post('/auth/login/resend-otp')
      .set('Authorization', authorization)
      .expect(400);
    process.env.OTP_MAX_RESENDS = '3';
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '60';
  });

  it('enforces per-account and per-IP OTP send limits', async () => {
    process.env.OTP_ACCOUNT_SENDS_PER_HOUR = '1';
    process.env.OTP_IP_SENDS_PER_HOUR = '500';
    const accountLimited = await makeFixture();
    expect(
      (await login(accountLimited, device(), '198.51.100.71')).result.status,
    ).toBe(201);
    expect(
      (await login(accountLimited, device(), '198.51.100.71')).result.status,
    ).toBe(429);
    process.env.OTP_ACCOUNT_SENDS_PER_HOUR = '100';
    process.env.OTP_IP_SENDS_PER_HOUR = '1';
    const ipFirst = await makeFixture();
    const ipSecond = await makeFixture();
    expect(
      (await login(ipFirst, device(), '198.51.100.72')).result.status,
    ).toBe(201);
    expect(
      (await login(ipSecond, device(), '198.51.100.72')).result.status,
    ).toBe(429);
    process.env.OTP_ACCOUNT_SENDS_PER_HOUR = '100';
    process.env.OTP_IP_SENDS_PER_HOUR = '500';
  });

  it('isolates device listing and revocation by account and institution', async () => {
    const owner = await makeFixture();
    const other = await makeFixture();
    const ownerPending = await login(owner);
    const ownerToken = (
      await verify(owner, ownerPending.result.body.accessToken)
    ).body.accessToken;
    const devices = await request(app.getHttpServer())
      .get('/auth/trusted-devices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const otherPending = await login(other);
    const otherToken = (
      await verify(other, otherPending.result.body.accessToken)
    ).body.accessToken;
    await request(app.getHttpServer())
      .post(`/auth/trusted-devices/${devices.body[0].id}/revoke`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(400);
    await expect(
      prisma.trustedDevice.create({
        data: {
          accountId: owner.userId,
          institutionId: other.institutionId,
          deviceIdHash: randomBytes(32).toString('hex'),
        },
      }),
    ).rejects.toThrow();
  });

  it('does not issue a session when mail delivery fails', async () => {
    const fixture = await makeFixture();
    sendLoginOtpEmail.mockRejectedValueOnce(new Error('mock SMTP failure'));
    const failed = await login(fixture);
    expect(failed.result.status).toBe(503);
    expect(failed.result.body.accessToken).toBeUndefined();
    const challenge = await prisma.authOtpChallenge.findFirst({
      where: { accountId: fixture.userId },
      orderBy: { createdAt: 'desc' },
    });
    expect(challenge?.consumedAt).toBeInstanceOf(Date);
  });
});
