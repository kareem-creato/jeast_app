import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from '../../core/database/prisma.service';
import { JwtStrategy } from './jwt.strategy';

describe('Authentication stage 3B', () => {
  const institution = { id: 'inst-a', slug: 'inst-a', name: 'Institution A' };
  const baseAccount = {
    id: 'user-a', email: 'personal@example.test', accountCode: 'A1b2C3d4E5',
    passwordHash: '', name: 'Account A', role: Role.STUDENT, status: UserStatus.ACTIVE,
    googleId: null, avatarUrl: null, institutionId: institution.id, departmentId: null,
    academicLevelId: null, mustChangePassword: false, tokenVersion: 0,
  };
  const prisma: any = {
    institution: { findUnique: jest.fn() },
    user: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    accountCode: { findFirst: jest.fn() },
    loginEvent: { count: jest.fn(), create: jest.fn() },
  };
  const jwt = { sign: jest.fn().mockReturnValue('short-lived-token') };
  const email = { sendOtpEmail: jest.fn().mockResolvedValue(true) };
  let auth: AuthService;
  const previousHashSecret = process.env.LOGIN_EVENT_HASH_SECRET;

  beforeEach(async () => {
    jest.clearAllMocks();
    process.env.LOGIN_EVENT_HASH_SECRET = 'test-only-login-event-hash-key';
    prisma.institution.findUnique.mockResolvedValue(institution);
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.update.mockResolvedValue({});
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.accountCode.findFirst.mockResolvedValue(null);
    prisma.loginEvent.count.mockResolvedValue(0);
    prisma.loginEvent.create.mockResolvedValue({ id: 'event-a' });
    baseAccount.passwordHash = await bcrypt.hash('CorrectStrong123!', 12);
    auth = new AuthService(prisma as PrismaService, jwt as unknown as JwtService, email as unknown as EmailService);
  });

  afterAll(() => {
    if (previousHashSecret === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = previousHashSecret;
  });

  it('uses a dummy hash and identical public errors for unknown codes and wrong passwords', async () => {
    prisma.accountCode.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      accountType: 'student', account: { ...baseAccount },
    });
    const unknown = await auth.login({
      institutionSlug: institution.slug, accountCode: 'Z9y8X7w6V5', password: 'CorrectStrong123!',
    }).catch((error) => error);
    const wrongPassword = await auth.login({
      institutionSlug: institution.slug, accountCode: baseAccount.accountCode, password: 'WrongStrong123!',
    }).catch((error) => error);

    expect(unknown).toBeInstanceOf(UnauthorizedException);
    expect(wrongPassword).toBeInstanceOf(UnauthorizedException);
    expect(unknown.message).toBe(wrongPassword.message);
    expect(prisma.loginEvent.create).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(prisma.loginEvent.create.mock.calls)).not.toContain('WrongStrong123!');
    expect(JSON.stringify(prisma.loginEvent.create.mock.calls)).not.toContain('CorrectStrong123!');
  });

  it('blocks accounts after five recent failures per identity or twenty per IP and records the lockout', async () => {
    prisma.loginEvent.count.mockImplementation(({ where }: any) =>
      Promise.resolve(where.identifierHash ? 5 : 0),
    );
    await expect(auth.login(
      { institutionSlug: institution.slug, accountCode: baseAccount.accountCode, password: 'CorrectStrong123!' },
      { ip: '192.0.2.25', userAgent: 'test-agent' },
    )).rejects.toThrow(UnauthorizedException);

    expect(prisma.accountCode.findFirst).not.toHaveBeenCalled();
    expect(prisma.loginEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ success: false, failureReason: 'rate_limited', ip: '192.0.2.25' }),
    }));
  });

  it('issues a password-change-only challenge and increments tokenVersion on password change', async () => {
    const account = { ...baseAccount, mustChangePassword: true };
    prisma.accountCode.findFirst.mockResolvedValue({ accountType: 'student', account });
    const loginResult = await auth.login({
      institutionSlug: institution.slug, accountCode: account.accountCode.toLowerCase(), password: 'CorrectStrong123!',
    });
    expect(loginResult.mustChangePassword).toBe(true);
    expect(jwt.sign).toHaveBeenCalledWith(expect.objectContaining({ mustChangePassword: true, tokenVersion: 0 }));

    prisma.user.findUnique.mockResolvedValue({
      id: account.id, passwordHash: account.passwordHash, tokenVersion: 0,
    });
    const result = await auth.changePassword(account.id, {
      currentPassword: 'CorrectStrong123!', newPassword: 'DifferentStrong456!',
    });
    expect(result.requiresLogin).toBe(true);
    const update = prisma.user.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: account.id, tokenVersion: 0 });
    expect(update.data).toMatchObject({ mustChangePassword: false, tokenVersion: { increment: 1 } });
    expect(await bcrypt.compare('DifferentStrong456!', update.data.passwordHash)).toBe(true);
    expect(JSON.stringify(result)).not.toContain('DifferentStrong456!');
  });

  it('rejects password reuse and weak changes', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: baseAccount.id, passwordHash: baseAccount.passwordHash, tokenVersion: 0,
    });
    await expect(auth.changePassword(baseAccount.id, {
      currentPassword: 'CorrectStrong123!', newPassword: 'CorrectStrong123!',
    })).rejects.toThrow(BadRequestException);
    await expect(auth.changePassword(baseAccount.id, {
      currentPassword: 'CorrectStrong123!', newPassword: '123456',
    } as any)).rejects.toThrow(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('does not create a new account through Google login', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    (auth as any).verifyGoogleIdToken = jest.fn().mockResolvedValue({
      googleId: 'google-new', email: 'new@example.test', name: 'New Person',
    });
    await expect(auth.googleAuth({ idToken: 'test-token', institutionSlug: institution.slug })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).toBeUndefined();
  });

  it('rejects an ambiguous Google email when it matches multiple pre-created accounts', async () => {
    prisma.user.findMany.mockResolvedValue([
      { ...baseAccount, id: 'user-1' },
      { ...baseAccount, id: 'user-2' },
    ]);
    (auth as any).verifyGoogleIdToken = jest.fn().mockResolvedValue({
      googleId: 'google-existing', email: baseAccount.email, name: 'Account A',
    });
    await expect(auth.googleAuth({ idToken: 'test-token', institutionSlug: institution.slug })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('rejects previously issued JWTs after tokenVersion changes', async () => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-jwt-secret-that-is-long-enough-for-unit-tests';
    try {
      const strategy = new JwtStrategy({
        user: { findUnique: jest.fn().mockResolvedValue({ tokenVersion: 1, mustChangePassword: false }) },
      } as any);
      await expect(strategy.validate({
        sub: 'user-a', email: baseAccount.email, role: Role.STUDENT,
        institutionId: institution.id, institutionSlug: institution.slug, tokenVersion: 0,
      })).rejects.toThrow(UnauthorizedException);
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previousSecret;
    }
  });
});
