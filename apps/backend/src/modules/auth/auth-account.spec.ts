import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { BadRequestException, GoneException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from '../../core/database/prisma.service';
import { OtpRateLimits } from './otp-rate-limits';
import { OtpSendLifecycleService } from './otp-send-lifecycle';

describe('AuthService account identities', () => {
  const previousHashSecret = process.env.LOGIN_EVENT_HASH_SECRET;
  let auth: AuthService;
  const institution = {
    id: 'institution-1',
    slug: 'jeasr-demo',
    name: 'Jeasr Demo',
    organizationEmail: null,
    organizationEmailVerified: false,
  };
  const user = {
    id: 'student-1',
    email: 'student@example.com',
    accountCode: 'A1b2C3d4E5',
    passwordHash: '',
    name: 'Test Student',
    role: Role.STUDENT,
    status: UserStatus.ACTIVE,
    emailVerified: true,
    googleId: null,
    avatarUrl: null,
    institutionId: institution.id,
    departmentId: null,
    academicLevelId: null,
    mustChangePassword: false,
    tokenVersion: 0,
  };
  const prisma = {
    institution: {
      findUnique: jest.fn().mockResolvedValue(institution),
      findFirst: jest.fn(),
      update: jest.fn(),
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          ...institution,
          ...data,
          id: 'institution-created',
        }),
      ),
    },
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ ...user, ...data, id: 'admin-created' }),
        ),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(async (callback: (tx: any) => unknown) =>
      callback({
        institution: prisma.institution,
        user: prisma.user,
        loginEvent: prisma.loginEvent,
      }),
    ),
    accountCode: { findFirst: jest.fn() },
    loginEvent: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'event-1' }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const emailService = {
    sendOtpEmail: jest.fn().mockResolvedValue('ACCEPTED'),
  };
  const otpLimits = {
    assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
    clearVerification: jest.fn().mockResolvedValue(undefined),
    reserveSend: jest.fn().mockResolvedValue(undefined),
  };
  const lifecycle = {
    begin: jest.fn(async (input: any) => {
      await prisma.$transaction(async (tx: any) => {
        await input.persist?.(tx);
      });
      return {
        attemptId: 'attempt-1',
        ownerId: 'owner-1',
        generation: 2,
        state: 'SENDING',
        purpose: input.purpose,
        subject: input.subject,
        recipient: input.recipient,
        aggregateKey: `otp-send:${input.subject}`,
        messageId: 'message-1@otp.jeasr.local',
      };
    }),
    finalize: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    process.env.LOGIN_EVENT_HASH_SECRET =
      'test-only-hash-secret-long-enough-for-hmac';
    prisma.institution.findUnique.mockResolvedValue(institution);
    prisma.user.findFirst.mockResolvedValue(null);
    prisma.accountCode.findFirst.mockResolvedValue({
      accountType: 'student',
      account: user,
    });
    prisma.loginEvent.count.mockResolvedValue(0);
    prisma.loginEvent.create.mockResolvedValue({ id: 'event-1' });
    prisma.institution.findFirst.mockResolvedValue(null);
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    user.passwordHash = await bcrypt.hash('correct-password', 4);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: JwtService,
          useValue: { sign: jest.fn().mockReturnValue('test-token') },
        },
        { provide: EmailService, useValue: emailService },
        { provide: OtpRateLimits, useValue: otpLimits },
        { provide: OtpSendLifecycleService, useValue: lifecycle },
      ],
    }).compile();
    auth = module.get(AuthService);
  });

  afterAll(() => {
    if (previousHashSecret === undefined)
      delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = previousHashSecret;
  });

  it('allows code login case-insensitively and records a password-free login event', async () => {
    const result = await auth.login({
      institutionSlug: institution.slug,
      accountCode: user.accountCode.toLowerCase(),
      password: 'correct-password',
    });

    expect(prisma.accountCode.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          institutionId: institution.id,
          status: 'active',
        }),
        select: expect.objectContaining({
          account: expect.objectContaining({
            select: expect.objectContaining({ emailVerified: true }),
          }),
        }),
      }),
    );
    expect(result.user.accountCode).toBe(user.accountCode);
    expect(result.user.emailVerified).toBe(true);
    expect(prisma.loginEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'event-1' },
        data: expect.objectContaining({ success: true, failureReason: null }),
      }),
    );
    expect(prisma.loginEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountCode: user.accountCode.toUpperCase(),
          loginType: 'code',
        }),
      }),
    );
    expect(JSON.stringify(prisma.loginEvent.create.mock.calls)).not.toContain(
      'correct-password',
    );
  });

  it('does not allow student email login or administrator code login', async () => {
    await expect(
      auth.login({
        institutionSlug: institution.slug,
        accountCode: user.email,
        password: 'correct-password',
      } as any),
    ).rejects.toThrow('بيانات الدخول غير صحيحة');
    expect(prisma.user.findFirst).not.toHaveBeenCalled();

    await expect(
      auth.loginInstitutionAdmin({
        institutionSlug: institution.slug,
        email: user.accountCode,
        password: 'correct-password',
      } as any),
    ).rejects.toThrow('بيانات الدخول غير صحيحة');
    expect(prisma.accountCode.findFirst).not.toHaveBeenCalled();
  });

  it('allows institution administrator login by personal email only', async () => {
    const admin = {
      ...user,
      id: 'admin-1',
      email: 'admin@example.com',
      role: Role.ADMIN,
    };
    prisma.user.findFirst.mockResolvedValue(admin);
    const result = await auth.loginInstitutionAdmin({
      institutionSlug: institution.slug,
      email: 'AdMiN@Example.com',
      password: 'correct-password',
    });
    expect(result.user.role).toBe(Role.ADMIN);
    expect(result.user.emailVerified).toBe(true);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          institutionId: institution.id,
          email: { equals: admin.email, mode: 'insensitive' },
          role: Role.ADMIN,
        },
        select: expect.objectContaining({ emailVerified: true }),
      }),
    );
  });

  it('normalizes an institution administrator email to lowercase on account creation', async () => {
    const previousFlag = process.env.SELF_REGISTRATION_ENABLED;
    process.env.SELF_REGISTRATION_ENABLED = 'true';
    prisma.institution.findUnique.mockResolvedValue(null);
    prisma.user.findFirst.mockResolvedValue(null);

    await auth.registerInstitution({
      institutionName: 'New Institution',
      institutionSlug: 'new-institution',
      institutionCode: 'NEW-1',
      adminName: 'Admin User',
      adminEmail: '  Admin.Mixed@Example.COM  ',
      adminPassword: 'StrongPassword123!',
    });

    expect(prisma.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'admin.mixed@example.com',
        role: Role.ADMIN,
      }),
    });
    if (previousFlag === undefined) delete process.env.SELF_REGISTRATION_ENABLED;
    else process.env.SELF_REGISTRATION_ENABLED = previousFlag;
  });

  it('retires the legacy registration route without creating accounts or tokens', async () => {
    const previousFlag = process.env.SELF_REGISTRATION_ENABLED;
    process.env.SELF_REGISTRATION_ENABLED = 'true';
    try {
      await expect(
        auth.register({
          institutionSlug: institution.slug,
          name: 'Unexpected Admin',
          email: 'admin@example.com',
          password: 'correct-password',
          role: Role.ADMIN,
        }),
      ).rejects.toThrow(GoneException);
      await expect(
        auth.register({
          institutionSlug: institution.slug,
          name: 'Unexpected Faculty',
          email: 'faculty@example.com',
          password: 'correct-password',
          role: Role.FACULTY,
        }),
      ).rejects.toThrow(GoneException);
      expect(prisma.institution.findUnique).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    } finally {
      if (previousFlag === undefined)
        delete process.env.SELF_REGISTRATION_ENABLED;
      else process.env.SELF_REGISTRATION_ENABLED = previousFlag;
    }
  });

  it('no longer exposes the role-prefixed legacy account-code allocator', () => {
    expect((auth as any).createAccountCode).toBeUndefined();
  });

  it('sends a separate verification code before linking a campus email', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...user, institution });
    prisma.user.update.mockResolvedValue({});
    const result = await auth.sendInstitutionalEmailOtp('student-1', {
      email: 'Student@university.edu',
    });

    expect(result.success).toBe(true);
    expect(prisma.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: user.id }),
        data: expect.objectContaining({
          institutionalEmailPending: 'student@university.edu',
          institutionalEmailOtpHash: expect.any(String),
          institutionalEmailOtpExpires: expect.any(Date),
        }),
      }),
    );
    expect(emailService.sendOtpEmail).toHaveBeenCalledWith(
      'student@university.edu',
      expect.any(String),
      user.name,
      expect.objectContaining({
        attemptId: expect.any(String),
        ownerId: expect.any(String),
        generation: 2,
        state: 'SENDING',
        purpose: 'institutional-email',
        recipient: 'student@university.edu',
      }),
    );
  });
});
