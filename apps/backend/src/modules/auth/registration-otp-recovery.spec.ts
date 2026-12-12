import { Role, UserStatus } from '@prisma/client';
import { AuthService } from './auth.service';

const NORMALIZED_EMAIL = 'shared@example.test';
const PASSWORD = 'StrongPass123!';
const INSTITUTION = { id: 'inst-1', slug: 'jeasr-demo', name: 'Jeasr' };

function matchesWhere(user: any, where: any): boolean {
  return Object.entries(where ?? {}).every(([key, expected]) => {
    if (expected === undefined) return true;
    if (
      key === 'email' &&
      expected &&
      typeof expected === 'object' &&
      'equals' in expected
    ) {
      return (
        String(user.email).toLowerCase() === String(expected.equals).toLowerCase()
      );
    }
    if (
      key === 'emailOtpExpires' &&
      expected &&
      typeof expected === 'object' &&
      'gt' in expected
    ) {
      return (
        user.emailOtpExpires instanceof Date &&
        user.emailOtpExpires.getTime() > (expected.gt as Date).getTime()
      );
    }
    return user[key] === expected;
  });
}

function applyUpdate(user: any, data: any): void {
  for (const [key, value] of Object.entries(data ?? {})) {
    if (value && typeof value === 'object' && 'increment' in value) {
      user[key] = Number(user[key] ?? 0) + Number((value as any).increment);
    } else {
      user[key] = value;
    }
  }
}

function createHarness() {
  const users: any[] = [];
  const audits: any[] = [];
  let userSequence = 0;
  let reservationSequence = 0;
  let transactionSequence = 0;

  const jwt = { sign: jest.fn().mockReturnValue('test-token') };
  const email = {
    sendOtpEmail: jest.fn(async () => 'ACCEPTED' as const),
  };
  const otpLimits = {
    assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
    clearVerification: jest.fn().mockResolvedValue(undefined),
    reserveSend: jest.fn().mockResolvedValue(undefined),
    reserveOwnedSend: jest.fn(async (purpose: string, subject: string) => ({
      purpose,
      subject,
      aggregateKey: `otp-send:${purpose}:${subject}`,
      reservationKey: `otp-send-reservation:${purpose}:${subject}:${++reservationSequence}`,
      windowStart: new Date(),
      cooldownEpoch: new Date(),
    })),
    markSendDelivered: jest.fn().mockResolvedValue(undefined),
    releaseSend: jest.fn().mockResolvedValue(undefined),
  };

  const userCreate = jest.fn(async ({ data }: any) => {
    userSequence += 1;
    const user = {
      id: `user-${userSequence}`,
      accountCode: null,
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: Role.STUDENT,
      status: UserStatus.ACTIVE,
      emailVerified: false,
      emailOtpHash: data.emailOtpHash,
      emailOtpExpires: data.emailOtpExpires,
      emailOtpAttempts: 0,
      googleId: null,
      avatarUrl: null,
      institutionId: data.institutionId,
      departmentId: data.departmentId,
      academicLevelId: data.academicLevelId,
      mustChangePassword: false,
      tokenVersion: 0,
    };
    users.push(user);
    return user;
  });

  const userUpdateMany = jest.fn(async ({ where, data }: any) => {
    const matches = users.filter((user) => matchesWhere(user, where));
    for (const user of matches) applyUpdate(user, data);
    return { count: matches.length };
  });

  const findUniqueOrThrow = jest.fn(async ({ where }: any) => {
    const user = users.find((candidate) => candidate.id === where.id);
    if (!user) throw new Error('not found');
    return user;
  });

  const prisma: any = {
    institution: {
      findUnique: jest.fn(async ({ where }: any) =>
        where.slug === INSTITUTION.slug ? INSTITUTION : null,
      ),
    },
    department: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'dept-1',
        name: 'CS',
        institutionId: INSTITUTION.id,
      }),
    },
    academicLevel: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'level-1',
        name: 'L1',
        departmentId: 'dept-1',
        institutionId: INSTITUTION.id,
      }),
    },
    user: {
      create: userCreate,
      findUnique: jest.fn(async ({ where, include }: any) => {
        const user = users.find((candidate) => candidate.id === where.id);
        if (!user) return null;
        return include?.institution
          ? { ...user, institution: { ...INSTITUTION } }
          : user;
      }),
      findMany: jest.fn(async ({ where, take }: any) => {
        const matches = users.filter((user) => matchesWhere(user, where));
        return matches.slice(0, take ?? matches.length);
      }),
      updateMany: userUpdateMany,
      findUniqueOrThrow,
    },
    accountAuditLog: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(async ({ data }: any) => {
        audits.push(data);
        return { id: `audit-${audits.length}`, ...data };
      }),
    },
  };

  const lifecycle = {
    begin: jest.fn(async (input: any) => {
      let handle: any;
      await prisma.$transaction(async (tx: any) => {
        await input.persist?.(tx);
        reservationSequence += 1;
        handle = {
          attemptId: `attempt-${reservationSequence}`,
          ownerId: `owner-${reservationSequence}`,
          generation: 2,
          state: 'SENDING' as const,
          purpose: input.purpose,
          subject: input.subject,
          recipient: input.recipient,
          aggregateKey: `otp-send:${input.purpose}:${input.subject}`,
          messageId: `message-${reservationSequence}@otp.jeasr.local`,
        };
      });
      return handle;
    }),
    finalize: jest.fn().mockResolvedValue(undefined),
  };

  prisma.$transaction = jest.fn(async (callback: any) => {
    const txId = ++transactionSequence;
    const tx = {
      $queryRaw: jest.fn(async (strings: any) => {
        const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
        if (sql.includes('INSERT INTO "account_codes"')) {
          return [{ id: `code-${txId}`, code: `A${txId}BcDeFg` }];
        }
        return [];
      }),
      user: {
        create: userCreate,
        update: jest.fn(async ({ where, data }: any) => {
          const user = users.find((candidate) => candidate.id === where.id);
          if (user) applyUpdate(user, data);
          return user;
        }),
        updateMany: userUpdateMany,
        findUniqueOrThrow,
      },
      accountAuditLog: prisma.accountAuditLog,
    };
    return callback(tx);
  });

  const service = new AuthService(
    prisma,
    jwt as any,
    email as any,
    undefined,
    otpLimits as any,
    lifecycle as any,
  );

  return { service, users, prisma, userCreate, email, jwt, otpLimits, lifecycle, audits };
}

function studentDto(overrides: Record<string, any> = {}) {
  return {
    institutionSlug: INSTITUTION.slug,
    name: 'Shared Student',
    email: NORMALIZED_EMAIL,
    password: PASSWORD,
    departmentId: 'dept-1',
    academicLevelId: 'level-1',
    ...overrides,
  } as any;
}

async function register(h: ReturnType<typeof createHarness>, name = 'Shared Student') {
  return h.service.registerStudent(studentDto({ name })) as Promise<any>;
}

async function createCommittedStudent(h: ReturnType<typeof createHarness>, name = 'Shared Student') {
  return register(h, name);
}

describe('TASK 1D-R22 post-commit OTP reservation recovery', () => {
  const priorFlag = process.env.SELF_REGISTRATION_ENABLED;

  beforeEach(() => {
    process.env.SELF_REGISTRATION_ENABLED = 'true';
  });

  afterEach(() => {
    if (priorFlag === undefined) delete process.env.SELF_REGISTRATION_ENABLED;
    else process.env.SELF_REGISTRATION_ENABLED = priorFlag;
  });

  it('account commit + reservation authorization failure returns exact recovery reference; no email/finalize/JWT', async () => {
    const h = createHarness();
    h.lifecycle.begin.mockRejectedValueOnce(new Error('attempt already active'));

    const error: any = await register(h).catch((e) => e);
    expect(error.message).toBe('attempt already active');
    expect(h.users).toHaveLength(1);
    expect(h.users[0].emailVerified).toBe(false);
    expect(error.registrationReference).toBe(h.users[0].id);
    expect(error.otpReservationFailed).toBe(true);
    expect(error.emailDelivery).toBe('failed');
    expect(error.recovery).toBe('resend');
    expect(error.accessToken).toBeUndefined();
    expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
    expect(h.lifecycle.finalize).not.toHaveBeenCalled();
    expect(h.jwt.sign).not.toHaveBeenCalled();
    expect(h.userCreate).toHaveBeenCalledTimes(1);
  });

  it('account commit + reservation persistence failure leaves no reservation/email; account intact', async () => {
    const h = createHarness();
    h.lifecycle.begin.mockRejectedValueOnce(new Error('reservation insert failed'));

    const error: any = await register(h).catch((e) => e);
    expect(error.registrationReference).toBe(h.users[0].id);
    expect(error.otpReservationFailed).toBe(true);
    expect(error.emailDelivery).toBe('failed');
    expect(error.recovery).toBe('resend');
    expect(h.users).toHaveLength(1);
    expect(h.users[0].emailVerified).toBe(false);
    expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
    expect(h.lifecycle.finalize).not.toHaveBeenCalled();
    expect(h.jwt.sign).not.toHaveBeenCalled();
  });

  it('recovery uses exact registrationReference; no duplicate account; subject=user.id', async () => {
    const h = createHarness();
    h.lifecycle.begin.mockRejectedValueOnce(new Error('temporary reservation failure'));
    const error: any = await register(h).catch((e) => e);
    const reference = error.registrationReference;
    const accountCreates = h.userCreate.mock.calls.length;

    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      institutionSlug: INSTITUTION.slug,
      registrationReference: reference,
    } as any);

    expect(h.userCreate).toHaveBeenCalledTimes(accountCreates);
    expect(h.users).toHaveLength(1);
    const recovered = h.lifecycle.begin.mock.calls[h.lifecycle.begin.mock.calls.length - 1][0];
    expect(recovered.subject).toBe(reference);
    expect(recovered.subject).toBe(h.users[0].id);
    expect(recovered.recipient).toBe(NORMALIZED_EMAIL);
    expect(h.jwt.sign).not.toHaveBeenCalled();
  });

  it('two students sharing one email recover independently', async () => {
    const h = createHarness();
    const first: any = await createCommittedStudent(h, 'First');
    const second: any = await createCommittedStudent(h, 'Second');
    expect(first.registrationReference).not.toBe(second.registrationReference);
    expect(h.users[0].email).toBe(h.users[1].email);
    expect(h.users[0].emailOtpHash).not.toBe(h.users[1].emailOtpHash);

    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: first.registrationReference,
    } as any);
    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: second.registrationReference,
    } as any);

    const subjects = h.lifecycle.begin.mock.calls
      .slice(-2)
      .map((call: any[]) => call[0].subject);
    expect(subjects).toEqual([first.registrationReference, second.registrationReference]);
    expect(new Set(subjects).size).toBe(2);
    expect(h.users).toHaveLength(2);
    expect(h.userCreate).toHaveBeenCalledTimes(2);
  });

  it('repeated recovery cannot bypass rate-limit/cooldown or duplicate sending/accounts', async () => {
    const h = createHarness();
    const created: any = await createCommittedStudent(h);
    const reference = created.registrationReference;
    const emailCalls = h.email.sendOtpEmail.mock.calls.length;

    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: reference,
    } as any);
    const afterFirst = h.email.sendOtpEmail.mock.calls.length;
    expect(afterFirst).toBe(emailCalls + 1);

    h.lifecycle.begin.mockRejectedValueOnce(new Error('cooldown'));
    await expect(
      h.service.resendStudentRegistrationOtp({
        email: NORMALIZED_EMAIL,
        registrationReference: reference,
      } as any),
    ).rejects.toThrow('cooldown');

    expect(h.email.sendOtpEmail).toHaveBeenCalledTimes(afterFirst);
    expect(h.users).toHaveLength(1);
    expect(h.userCreate).toHaveBeenCalledTimes(1);
  });

  it('recovery after FAILED delivery uses resend; no duplicate; no JWT', async () => {
    const h = createHarness();
    h.email.sendOtpEmail.mockResolvedValueOnce('FAILED' as const);
    const created: any = await createCommittedStudent(h);

    expect(created.emailDelivery).toBe('failed');
    expect(created.accessToken).toBeUndefined();
    expect(h.lifecycle.finalize).toHaveBeenCalledWith(expect.anything(), 'FAILED');
    const calls = h.email.sendOtpEmail.mock.calls.length;

    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: created.registrationReference,
    } as any);

    expect(h.email.sendOtpEmail).toHaveBeenCalledTimes(calls + 1);
    expect(h.users).toHaveLength(1);
    expect(h.jwt.sign).not.toHaveBeenCalled();
  });

  it('recovery after UNKNOWN preserves UNKNOWN and does not auto-retry/duplicate', async () => {
    const h = createHarness();
    h.email.sendOtpEmail.mockResolvedValueOnce('UNKNOWN' as const);
    const created: any = await createCommittedStudent(h);

    expect(created.emailDelivery).toBe('failed');
    expect(created.accessToken).toBeUndefined();
    expect(h.lifecycle.finalize).toHaveBeenCalledWith(expect.anything(), 'UNKNOWN');
    expect(h.email.sendOtpEmail).toHaveBeenCalledTimes(1);
    expect(h.users).toHaveLength(1);
    expect(h.userCreate).toHaveBeenCalledTimes(1);
    expect(h.jwt.sign).not.toHaveBeenCalled();
    // No automatic second provider call; recovery is explicit + reservation-limited.
  });

  it('successful verification after recovery issues JWT only after emailVerified + atomic consume', async () => {
    const h = createHarness();
    h.lifecycle.begin.mockRejectedValueOnce(new Error('reservation failed'));
    const error: any = await register(h).catch((e) => e);
    const reference = error.registrationReference;
    expect(h.jwt.sign).not.toHaveBeenCalled();

    let recoveryCode = '';
    h.email.sendOtpEmail.mockImplementationOnce(async (_to: string, code: string) => {
      recoveryCode = code;
      return 'ACCEPTED' as const;
    });
    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: reference,
    } as any);
    expect(h.jwt.sign).not.toHaveBeenCalled();
    expect(recoveryCode).toMatch(/^\d{6}$/);

    const result: any = await h.service.verifyStudentRegistration({
      email: NORMALIZED_EMAIL,
      institutionSlug: INSTITUTION.slug,
      registrationReference: reference,
      code: recoveryCode,
    } as any);

    expect(recoveryCode).toMatch(/^\d{6}$/);
    expect(result.emailVerified).toBe(true);
    expect(result.user.emailVerified).toBe(true);
    expect(result.accessToken).toBe('test-token');
    expect(h.jwt.sign).toHaveBeenCalledTimes(1);
    expect(h.users[0].emailVerified).toBe(true);
    expect(h.users[0].emailOtpHash).toBeNull();
    expect(h.users[0].emailOtpExpires).toBeNull();
    expect(h.audits.some((audit) => audit.action === 'STUDENT_REGISTRATION_VERIFIED')).toBe(true);
  });

  it('no JWT before email verification across registration/recovery', async () => {
    const h = createHarness();
    h.lifecycle.begin.mockRejectedValueOnce(new Error('reservation failed'));
    const error: any = await register(h).catch((e) => e);
    expect(error.accessToken).toBeUndefined();
    expect(h.jwt.sign).not.toHaveBeenCalled();
    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: error.registrationReference,
    } as any);
    expect(h.jwt.sign).not.toHaveBeenCalled();
    expect(h.users[0].emailVerified).toBe(false);
  });

  it('retry recovery does not create duplicate student accounts', async () => {
    const h = createHarness();
    h.lifecycle.begin.mockRejectedValueOnce(new Error('reservation failed'));
    const error: any = await register(h).catch((e) => e);
    const reference = error.registrationReference;
    const count = h.userCreate.mock.calls.length;

    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: reference,
    } as any);
    await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: reference,
    } as any).catch(() => undefined);

    expect(h.userCreate).toHaveBeenCalledTimes(count);
    expect(h.users.filter((u) => u.id === reference)).toHaveLength(1);
  });

  it('no information disclosure about other accounts on unknown/verified reference', async () => {
    const h = createHarness();
    const created: any = await createCommittedStudent(h, 'Other Person');
    const generic = {
      success: true,
      message: 'إذا كان الحساب بانتظار التحقق، تم إرسال رمز جديد.',
    };

    const unknown = await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: 'not-a-real-account',
    } as any);
    expect(unknown).toEqual(generic);
    expect(JSON.stringify(unknown)).not.toContain(created.registrationReference);

    h.users[0].emailVerified = true;
    const verified = await h.service.resendStudentRegistrationOtp({
      email: NORMALIZED_EMAIL,
      registrationReference: created.registrationReference,
    } as any);
    expect(verified).toEqual(generic);
    expect(JSON.stringify(verified)).not.toContain('Other Person');
  });
});
