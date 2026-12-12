import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';
import { AuthService } from './auth.service';
import { OtpRateLimits } from './otp-rate-limits';

describe('Student self-registration email verification', () => {
  const priorFlag = process.env.SELF_REGISTRATION_ENABLED;
  const institution = { id: 'inst-1', slug: 'jeasr-demo', name: 'Jeasr' };
  const dto = {
    institutionSlug: 'jeasr-demo',
    name: 'Real Student',
    email: 'Student@Example.test',
    password: 'StrongPass123!',
    departmentId: 'dept-1',
    academicLevelId: 'level-1',
  };
  let prisma: any;
  let email: any;
  let jwt: any;
  let service: AuthService;
  let otp: string;
  let otpLimits: any;
  let lifecycle: any;
  let reservationCount: number;

  function matchesCasWhere(user: any, where: any): boolean {
    for (const [key, expected] of Object.entries(where ?? {})) {
      if (
        key === 'emailOtpExpires' &&
        expected &&
        typeof expected === 'object' &&
        'gt' in (expected as any)
      ) {
        const current = user?.[key];
        const cutoff = (expected as any).gt as Date;
        if (!(current instanceof Date) || current.getTime() <= cutoff.getTime()) {
          return false;
        }
        continue;
      }
      if (user?.[key] !== expected) return false;
    }
    return true;
  }

  function applyCasUpdate(user: any, data: any): void {
    for (const [key, value] of Object.entries(data ?? {})) {
      if (value && typeof value === 'object' && 'increment' in (value as any)) {
        user[key] = Number(user[key] ?? 0) + Number((value as any).increment);
        continue;
      }
      user[key] = value;
    }
  }

  async function lastFoundUser(): Promise<any | null> {
    const results = prisma.user.findMany.mock.results;
    for (let index = results.length - 1; index >= 0; index -= 1) {
      const value = await results[index].value;
      if (Array.isArray(value) && value.length > 0) return value[0];
    }
    return null;
  }

  beforeEach(() => {
    process.env.SELF_REGISTRATION_ENABLED = 'true';
    otp = '';
    reservationCount = 0;
    email = { sendOtpEmail: jest.fn(async (_to: string, code: string) => {
      otp = code;
      return 'ACCEPTED' as const;
    }) };
    jwt = { sign: jest.fn().mockReturnValue('full-session-token') };
    otpLimits = {
      assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
      clearVerification: jest.fn().mockResolvedValue(undefined),
      reserveSend: jest.fn().mockResolvedValue(undefined),
      isSendReservationValid: jest.fn().mockResolvedValue(true),
      reserveOwnedSend: jest.fn(async (purpose: any, subject: any) => {
        reservationCount += 1;
        return {
          purpose,
          subject: String(subject).trim().toLowerCase(),
          aggregateKey: `otp-send:${purpose}:${subject}`,
          reservationKey: `otp-send-reservation:${purpose}:${subject}:${reservationCount}`,
          windowStart: new Date(),
          cooldownEpoch: new Date(),
        };
      }),
      markSendDelivered: jest.fn().mockResolvedValue(undefined),
      releaseSend: jest.fn().mockResolvedValue(undefined),
    };
    prisma = {
      institution: { findUnique: jest.fn().mockResolvedValue(institution) },
      department: {
        findUnique: jest.fn().mockResolvedValue({ id: 'dept-1', institutionId: 'inst-1' }),
      },
      academicLevel: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'level-1',
          institutionId: 'inst-1',
          departmentId: 'dept-1',
        }),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(async ({ data }: any) => ({
          id: 'student-1',
          accountCode: 'STU-ABCDEF',
          name: data.name,
          email: data.email,
          role: data.role,
          status: data.status,
          emailVerified: data.emailVerified,
          institutionId: data.institutionId,
          departmentId: data.departmentId,
          academicLevelId: data.academicLevelId,
          emailOtpHash: data.emailOtpHash,
          emailOtpExpires: data.emailOtpExpires,
        })),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      accountAuditLog: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      $transaction: jest.fn(async (cb: any) =>
        cb({
          $queryRaw: jest
            .fn()
            .mockResolvedValue([{ id: 'code-1', code: 'A1b2C3d4E5' }]),
          user: {
            findMany: jest.fn().mockResolvedValue([]),
            create: jest.fn(async ({ data }: any) => ({
              id: 'student-1',
              accountCode: null,
              role: data.role,
              status: data.status,
              emailVerified: data.emailVerified,
              institutionId: data.institutionId,
              emailOtpHash: data.emailOtpHash,
              emailOtpExpires: data.emailOtpExpires,
            })),
            update: jest.fn().mockResolvedValue({
              id: 'student-1',
              email: 'student@example.test',
              role: 'STUDENT',
              status: 'ACTIVE',
              emailVerified: true,
              institutionId: 'inst-1',
              tokenVersion: 0,
              mustChangePassword: false,
            }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({
              id: 'student-1',
              email: 'student@example.test',
              role: 'STUDENT',
              status: 'ACTIVE',
              emailVerified: true,
              institutionId: 'inst-1',
              tokenVersion: 1,
              mustChangePassword: false,
            }),
            updateMany: jest.fn(async ({ where, data }: any) => {
              const user = await lastFoundUser();
              if (!user || !matchesCasWhere(user, where)) return { count: 0 };
              applyCasUpdate(user, data);
              return { count: 1 };
            }),
          },
          accountAuditLog: { create: jest.fn().mockResolvedValue({}) },
        }),
      ),
    };
    lifecycle = {
      begin: jest.fn(async (input: any) => {
        let handle: any;
        await prisma.$transaction(async (tx: any) => {
          await input.persist?.(tx);
          reservationCount += 1;
          handle = {
            attemptId: `attempt-${reservationCount}`,
            ownerId: `owner-${reservationCount}`,
            generation: 2,
            state: 'SENDING',
            purpose: input.purpose,
            subject: input.subject,
            recipient: input.recipient,
            aggregateKey: `otp-send:${input.subject}`,
            messageId: `message-${reservationCount}@otp.jeasr.local`,
          };
        });
        return handle;
      }),
      finalize: jest.fn().mockResolvedValue(undefined),
    };
    service = new AuthService(
      prisma,
      jwt,
      email,
      undefined,
      otpLimits as any,
      lifecycle as any,
    );
  });

  afterEach(() => {
    if (priorFlag === undefined) delete process.env.SELF_REGISTRATION_ENABLED;
    else process.env.SELF_REGISTRATION_ENABLED = priorFlag;
  });

  it('does not issue an access token before email verification', async () => {
    const result: any = await service.registerStudent(dto);
    expect(result.accessToken).toBeUndefined();
    expect(result.requiresEmailVerification).toBe(true);
    expect(result.user.emailVerified).toBe(false);
    expect(email.sendOtpEmail).toHaveBeenCalledWith(
      'student@example.test',
      expect.stringMatching(/^\d{6}$/),
      'Real Student',
      expect.objectContaining({
        attemptId: expect.any(String),
        ownerId: expect.any(String),
        generation: 2,
        state: 'SENDING',
        purpose: 'student-registration',
        recipient: 'student@example.test',
      }),
    );
    expect(jwt.sign).not.toHaveBeenCalled();
  });

  it('rejects an invalid verification code and does not issue a token', async () => {
    await service.registerStudent(dto);
    const hash = await bcrypt.hash(otp, getBcryptRounds());
    prisma.user.findMany.mockResolvedValue([{
      id: 'student-1',
      email: 'student@example.test',
      role: 'STUDENT',
      emailVerified: false,
      emailOtpHash: hash,
      emailOtpExpires: new Date(Date.now() + 60000),
      institutionId: 'inst-1',
      institution,
      tokenVersion: 0,
      mustChangePassword: false,
    }]);

    await expect(
      service.verifyStudentRegistration({
        email: 'student@example.test',
        code: otp === '999999' ? '000000' : '999999',
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(prisma.accountAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'STUDENT_REGISTRATION_OTP_FAILED',
        }),
      }),
    );
  });

  it('issues the full token only after a correct verification code', async () => {
    await service.registerStudent(dto);
    const hash = await bcrypt.hash(otp, getBcryptRounds());
    prisma.user.findMany.mockResolvedValue([{
      id: 'student-1',
      email: 'student@example.test',
      role: 'STUDENT',
      emailVerified: false,
      emailOtpHash: hash,
      emailOtpExpires: new Date(Date.now() + 60000),
      institutionId: 'inst-1',
      institution,
      tokenVersion: 0,
      mustChangePassword: false,
    }]);

    const result: any = await service.verifyStudentRegistration({
      email: 'student@example.test',
      code: otp,
    });
    expect(result.accessToken).toBe('full-session-token');
    expect(result.emailVerified).toBe(true);
    expect(jwt.sign).toHaveBeenCalledWith(
      expect.objectContaining({ institutionId: 'inst-1', role: 'STUDENT' }),
    );
  });

  it('finalizes FAILED and clears OTP only for a definitive pre-send failure', async () => {
    prisma.user.findMany.mockResolvedValue([{
      id: 'student-1',
      name: 'Real Student',
      email: 'student@example.test',
      role: 'STUDENT',
      emailVerified: false,
      emailOtpHash: 'previous-hash',
      institutionId: 'inst-1',
    }]);
    email.sendOtpEmail.mockResolvedValueOnce('FAILED');

    await expect(
      service.resendStudentRegistrationOtp({
        email: 'student@example.test',
        institutionSlug: 'jeasr-demo',
      } as any),
    ).rejects.toThrow('تعذر إرسال رمز التحقق');

    expect(lifecycle.begin).toHaveBeenCalledTimes(1);
    expect(lifecycle.finalize).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'student-registration' }),
      'FAILED',
    );
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'student-1', emailOtpHash: expect.any(String) },
      data: { emailOtpHash: null, emailOtpExpires: null },
    });
  });

  it('authorizes resend once through the lifecycle without read-before-send revalidation', async () => {
    prisma.user.findMany.mockResolvedValue([{
      id: 'student-1',
      name: 'Real Student',
      email: 'student@example.test',
      role: 'STUDENT',
      emailVerified: false,
      emailOtpHash: 'previous-hash',
      institutionId: 'inst-1',
    }]);

    const result: any = await service.resendStudentRegistrationOtp({
      email: 'student@example.test',
      institutionSlug: 'jeasr-demo',
    } as any);

    expect(result.success).toBe(true);
    expect(lifecycle.begin).toHaveBeenCalledTimes(1);
    expect(lifecycle.finalize).toHaveBeenCalledWith(
      expect.anything(),
      'ACCEPTED',
    );
    expect(otpLimits.isSendReservationValid).not.toHaveBeenCalled();
    expect(otpLimits.reserveOwnedSend).not.toHaveBeenCalled();
    expect(email.sendOtpEmail).toHaveBeenCalledTimes(1);
  });

  it('keeps OTP state intact when the SMTP outcome is UNKNOWN', async () => {
    prisma.user.findMany.mockResolvedValue([{
      id: 'student-1',
      name: 'Real Student',
      email: 'student@example.test',
      role: 'STUDENT',
      emailVerified: false,
      emailOtpHash: 'previous-hash',
      institutionId: 'inst-1',
    }]);
    email.sendOtpEmail.mockResolvedValueOnce('UNKNOWN');

    await expect(
      service.resendStudentRegistrationOtp({
        email: 'student@example.test',
        institutionSlug: 'jeasr-demo',
      } as any),
    ).rejects.toThrow('تعذر إرسال رمز التحقق');

    expect(email.sendOtpEmail).toHaveBeenCalledTimes(1);
    expect(lifecycle.finalize).toHaveBeenCalledWith(
      expect.anything(),
      'UNKNOWN',
    );
    expect(prisma.user.updateMany).not.toHaveBeenCalledWith({
      where: { id: 'student-1', emailOtpHash: expect.any(String) },
      data: { emailOtpHash: null, emailOtpExpires: null },
    });
  });
});
