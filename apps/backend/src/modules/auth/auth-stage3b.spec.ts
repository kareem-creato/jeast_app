import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from '../../core/database/prisma.service';
import { JwtStrategy } from './jwt.strategy';
import {
  ALLOW_PASSWORD_CHANGE_KEY,
  IS_PUBLIC_KEY,
  JwtAuthGuard,
  Public,
} from './jwt-auth.guard';
import { Reflector } from '@nestjs/core';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';

describe('Authentication stage 3B', () => {
  const institution = { id: 'inst-a', slug: 'inst-a', name: 'Institution A' };
  const baseAccount = {
    id: 'user-a',
    email: 'personal@example.test',
    accountCode: 'A1b2C3d4E5',
    passwordHash: '',
    name: 'Account A',
    role: Role.STUDENT,
    status: UserStatus.ACTIVE,
    googleId: null,
    avatarUrl: null,
    institutionId: institution.id,
    departmentId: null,
    academicLevelId: null,
    mustChangePassword: false,
    tokenVersion: 0,
  };
  const prisma: any = {
    institution: { findUnique: jest.fn() },
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    accountCode: { findFirst: jest.fn() },
    loginEvent: { count: jest.fn(), create: jest.fn(), update: jest.fn() },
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
    prisma.loginEvent.update.mockResolvedValue({});
    baseAccount.passwordHash = await bcrypt.hash(
      'CorrectStrong123!',
      getBcryptRounds(),
    );
    auth = new AuthService(
      prisma as PrismaService,
      jwt as unknown as JwtService,
      email as unknown as EmailService,
    );
  });

  afterAll(() => {
    if (previousHashSecret === undefined)
      delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = previousHashSecret;
  });

  it('uses a dummy hash and identical public errors for unknown codes and wrong passwords', async () => {
    prisma.accountCode.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        accountType: 'student',
        account: { ...baseAccount },
      });
    const unknown = await auth
      .login({
        institutionSlug: institution.slug,
        accountCode: 'Z9y8X7w6V5',
        password: 'CorrectStrong123!',
      })
      .catch((error) => error);
    const wrongPassword = await auth
      .login({
        institutionSlug: institution.slug,
        accountCode: baseAccount.accountCode,
        password: 'WrongStrong123!',
      })
      .catch((error) => error);

    expect(unknown).toBeInstanceOf(UnauthorizedException);
    expect(wrongPassword).toBeInstanceOf(UnauthorizedException);
    expect(unknown.message).toBe(wrongPassword.message);
    expect(prisma.loginEvent.create).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(prisma.loginEvent.create.mock.calls)).not.toContain(
      'WrongStrong123!',
    );
    expect(JSON.stringify(prisma.loginEvent.create.mock.calls)).not.toContain(
      'CorrectStrong123!',
    );
  });

  it('requires a separate LOGIN_EVENT_HASH_SECRET instead of falling back to JWT_SECRET', async () => {
    const prior = process.env.LOGIN_EVENT_HASH_SECRET;
    delete process.env.LOGIN_EVENT_HASH_SECRET;
    try {
      await expect(
        auth.login({
          institutionSlug: institution.slug,
          accountCode: baseAccount.accountCode,
          password: 'CorrectStrong123!',
        }),
      ).rejects.toThrow('LOGIN_EVENT_HASH_SECRET must be configured.');
    } finally {
      if (prior === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
      else process.env.LOGIN_EVENT_HASH_SECRET = prior;
    }
  });

  it('blocks accounts after five recent failures per identity or twenty per IP and records the lockout', async () => {
    prisma.loginEvent.count.mockImplementation(({ where }: any) =>
      Promise.resolve(where.identifierHash ? 5 : 0),
    );
    await expect(
      auth.login(
        {
          institutionSlug: institution.slug,
          accountCode: baseAccount.accountCode,
          password: 'CorrectStrong123!',
        },
        { ip: '192.0.2.25', userAgent: 'test-agent' },
      ),
    ).rejects.toThrow(UnauthorizedException);

    expect(prisma.accountCode.findFirst).not.toHaveBeenCalled();
    expect(prisma.loginEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          success: false,
          failureReason: 'rate_limited',
          ip: '192.0.2.25',
        }),
      }),
    );
  });

  it('does not let rate_limited audit rows extend the lockout window', async () => {
    await expect(
      auth.login({
        institutionSlug: institution.slug,
        accountCode: baseAccount.accountCode,
        password: 'WrongStrong123!',
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.loginEvent.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          failureReason: { not: 'rate_limited' },
        }),
      }),
    );
  });

  it('issues a password-change-only challenge and increments tokenVersion on password change', async () => {
    const account = { ...baseAccount, mustChangePassword: true };
    prisma.accountCode.findFirst.mockResolvedValue({
      accountType: 'student',
      account,
    });
    const loginResult = await auth.login({
      institutionSlug: institution.slug,
      accountCode: account.accountCode.toLowerCase(),
      password: 'CorrectStrong123!',
    });
    expect(loginResult.mustChangePassword).toBe(true);
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({ mustChangePassword: true, tokenVersion: 0 }),
    );

    prisma.user.findUnique.mockResolvedValue({
      id: account.id,
      passwordHash: account.passwordHash,
      tokenVersion: 0,
    });
    const result = await auth.changePassword(account.id, {
      currentPassword: 'CorrectStrong123!',
      newPassword: 'DifferentStrong456!',
    });
    expect(result.requiresLogin).toBe(true);
    const update = prisma.user.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: account.id, tokenVersion: 0 });
    expect(update.data).toMatchObject({
      mustChangePassword: false,
      tokenVersion: { increment: 1 },
    });
    expect(
      await bcrypt.compare('DifferentStrong456!', update.data.passwordHash),
    ).toBe(true);
    expect(JSON.stringify(result)).not.toContain('DifferentStrong456!');
  });

  it('rejects password reuse and weak changes', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: baseAccount.id,
      passwordHash: baseAccount.passwordHash,
      tokenVersion: 0,
    });
    await expect(
      auth.changePassword(baseAccount.id, {
        currentPassword: 'CorrectStrong123!',
        newPassword: 'CorrectStrong123!',
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      auth.changePassword(baseAccount.id, {
        currentPassword: 'CorrectStrong123!',
        newPassword: '123456',
      } as any),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('rate limits repeated current-password checks and audits them', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: baseAccount.id,
      passwordHash: baseAccount.passwordHash,
      tokenVersion: 0,
    });
    prisma.loginEvent.count.mockResolvedValue(5);
    await expect(
      auth.changePassword(
        baseAccount.id,
        {
          currentPassword: 'CorrectStrong123!',
          newPassword: 'DifferentStrong456!',
        },
        { ip: '192.0.2.80' },
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.loginEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          loginType: 'password_change',
          failureReason: 'rate_limited',
        }),
      }),
    );
    expect(prisma.loginEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { failureReason: 'rate_limited' },
      }),
    );
  });

  it('does not create or auto-link an unlinked account through Google login', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    (auth as any).verifyGoogleIdToken = jest.fn().mockResolvedValue({
      googleId: 'google-new',
      email: 'new@example.test',
      name: 'New Person',
    });
    await expect(
      auth.googleAuth({
        idToken: 'test-token',
        institutionSlug: institution.slug,
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.create).toBeUndefined();
    expect(prisma.loginEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ loginType: 'google', success: false }),
      }),
    );
  });

  it('rejects email matches when the account is not already linked to that Google subject', async () => {
    prisma.user.findMany.mockResolvedValue([
      { ...baseAccount, id: 'email-only-account', googleId: null },
    ]);
    (auth as any).verifyGoogleIdToken = jest.fn().mockResolvedValue({
      googleId: 'google-existing',
      email: baseAccount.email,
      name: 'Account A',
    });
    await expect(
      auth.googleAuth({
        idToken: 'test-token',
        institutionSlug: institution.slug,
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('applies the login lockout to Google sign-in and records the blocked attempt', async () => {
    prisma.loginEvent.count.mockResolvedValue(5);
    (auth as any).verifyGoogleIdToken = jest.fn().mockResolvedValue({
      googleId: 'google-locked',
      email: baseAccount.email,
      name: baseAccount.name,
    });
    await expect(
      auth.googleAuth(
        { idToken: 'google-token', institutionSlug: institution.slug },
        { ip: '192.0.2.55' },
      ),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(prisma.loginEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          loginType: 'google',
          failureReason: 'rate_limited',
          ip: '192.0.2.55',
        }),
      }),
    );
  });

  it('rejects Google tokens when GOOGLE_CLIENT_ID is missing (no tokeninfo fallback)', async () => {
    const priorClientId = process.env.GOOGLE_CLIENT_ID;
    const priorFetch = global.fetch;
    delete process.env.GOOGLE_CLIENT_ID;
    global.fetch = jest.fn();
    try {
      await expect(
        (auth as any).verifyGoogleIdToken('untrusted-token'),
      ).rejects.toThrow(UnauthorizedException);
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      if (priorClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = priorClientId;
      global.fetch = priorFetch;
    }
  });

  it('rejects an ambiguous Google email when it matches multiple pre-created accounts', async () => {
    prisma.user.findMany.mockResolvedValue([
      { ...baseAccount, id: 'user-1' },
      { ...baseAccount, id: 'user-2' },
    ]);
    (auth as any).verifyGoogleIdToken = jest.fn().mockResolvedValue({
      googleId: 'google-existing',
      email: baseAccount.email,
      name: 'Account A',
    });
    await expect(
      auth.googleAuth({
        idToken: 'test-token',
        institutionSlug: institution.slug,
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('rejects previously issued JWTs after tokenVersion changes', async () => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET =
      'test-jwt-secret-that-is-long-enough-for-unit-tests';
    try {
      const strategy = new JwtStrategy({
        user: {
          findUnique: jest.fn().mockResolvedValue({
            tokenVersion: 1,
            mustChangePassword: false,
            status: UserStatus.ACTIVE,
          }),
        },
      } as any);
      await expect(
        strategy.validate({
          sub: 'user-a',
          email: baseAccount.email,
          role: Role.STUDENT,
          institutionId: institution.id,
          institutionSlug: institution.slug,
          tokenVersion: 0,
        }),
      ).rejects.toThrow(UnauthorizedException);
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previousSecret;
    }
  });

  it('rejects tokens whose account is not ACTIVE', async () => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET =
      'test-jwt-secret-that-is-long-enough-for-unit-tests';
    try {
      const strategy = new JwtStrategy({
        user: {
          findUnique: jest.fn().mockResolvedValue({
            tokenVersion: 0,
            mustChangePassword: false,
            status: UserStatus.SUSPENDED,
          }),
        },
      } as any);
      await expect(
        strategy.validate({
          sub: 'user-a',
          email: baseAccount.email,
          role: Role.STUDENT,
          institutionId: institution.id,
          institutionSlug: institution.slug,
          tokenVersion: 0,
        }),
      ).rejects.toThrow(UnauthorizedException);
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previousSecret;
    }
  });

  it('allows a matching-version token only after confirming ACTIVE status from the database', async () => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET =
      'test-jwt-secret-that-is-long-enough-for-unit-tests';
    const findUnique = jest.fn().mockResolvedValue({
      tokenVersion: 3,
      mustChangePassword: true,
      status: UserStatus.ACTIVE,
      role: Role.STUDENT,
      institutionId: institution.id,
      emailVerified: true,
      emailOtpHash: null,
      emailOtpExpires: null,
      institution: { slug: institution.slug },
    });
    try {
      const strategy = new JwtStrategy({ user: { findUnique } } as any);
      const user = await strategy.validate({
        sub: 'user-a',
        email: baseAccount.email,
        role: Role.STUDENT,
        institutionId: institution.id,
        institutionSlug: institution.slug,
        tokenVersion: 3,
      });
      expect(findUnique).toHaveBeenCalledWith({
        where: { id: 'user-a' },
        select: {
          tokenVersion: true,
          mustChangePassword: true,
          status: true,
          role: true,
          institutionId: true,
          emailVerified: true,
          emailOtpHash: true,
          emailOtpExpires: true,
          institution: { select: { slug: true } },
        },
      });
      expect(user.mustChangePassword).toBe(true);
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previousSecret;
    }
  });

  it('allows a must-change challenge only on the explicitly marked password endpoint', async () => {
    const changeHandler = () => undefined;
    const otherHandler = () => undefined;
    const reflector: any = {
      getAllAndOverride: jest.fn(
        (key: string, [handler]: Function[]) =>
          key === ALLOW_PASSWORD_CHANGE_KEY && handler === changeHandler,
      ),
    };
    const guard = new JwtAuthGuard(reflector);
    const parentGuard = Object.getPrototypeOf(JwtAuthGuard.prototype);
    const activateSpy = jest
      .spyOn(parentGuard, 'canActivate')
      .mockResolvedValue(true);
    const makeContext = (handler: Function) =>
      ({
        getHandler: () => handler,
        getClass: () => class {},
        switchToHttp: () => ({
          getRequest: () => ({
            user: {
              userId: 'user-a',
              institutionId: institution.id,
              mustChangePassword: true,
            },
          }),
        }),
      }) as any;
    try {
      await TenantContextService.runWithTenant(
        { institutionId: institution.id, userId: 'user-a' },
        async () => {
          await expect(
            guard.canActivate(makeContext(changeHandler)),
          ).resolves.toBe(true);
          await expect(
            guard.canActivate(makeContext(otherHandler)),
          ).rejects.toThrow(ForbiddenException);
        },
      );
    } finally {
      activateSpy.mockRestore();
    }
  });

  it('rejects a valid token whose role or institution no longer matches the database', async () => {
    const previousSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET =
      'test-jwt-secret-that-is-long-enough-for-unit-tests';
    try {
      const findUnique = jest.fn().mockResolvedValue({
        tokenVersion: 0,
        mustChangePassword: false,
        status: UserStatus.ACTIVE,
        role: Role.STUDENT,
        institutionId: 'other-institution',
        institution: { slug: 'other' },
      });
      const strategy = new JwtStrategy({ user: { findUnique } } as any);
      await expect(
        strategy.validate({
          sub: 'user-a',
          email: baseAccount.email,
          role: Role.STUDENT,
          institutionId: institution.id,
          institutionSlug: institution.slug,
          tokenVersion: 0,
        }),
      ).rejects.toThrow(UnauthorizedException);

      findUnique.mockResolvedValue({
        tokenVersion: 0,
        mustChangePassword: false,
        status: UserStatus.ACTIVE,
        role: Role.ADMIN,
        institutionId: institution.id,
        institution: { slug: institution.slug },
      });
      await expect(
        strategy.validate({
          sub: 'user-a',
          email: baseAccount.email,
          role: Role.STUDENT,
          institutionId: institution.id,
          institutionSlug: institution.slug,
          tokenVersion: 0,
        }),
      ).rejects.toThrow(UnauthorizedException);
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = previousSecret;
    }
  });

  it('marks @Public routes so the global guard can bypass authentication', () => {
    class TestController {
      @Public()
      publicRoute() {
        return true;
      }

      protectedRoute() {
        return true;
      }
    }
    const reflector = new Reflector();
    expect(
      reflector.get(IS_PUBLIC_KEY, TestController.prototype.publicRoute),
    ).toBe(true);
    expect(
      reflector.get(IS_PUBLIC_KEY, TestController.prototype.protectedRoute),
    ).toBeUndefined();
  });
});
