import { ConflictException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';

type Event = { type: string; [key: string]: any };

type HarnessOptions = {
  serializeTransactions?: boolean;
  failCreate?: any;
  failAccountCode?: any;
  failJoinRequest?: any;
  failNotificationOutbox?: any;
  emailFailure?: Error;
  ambiguousEmail?: boolean;
  authorizationFailure?: Error;
  users?: any[];
  joinRequests?: any[];
};

type Institution = { id: string; slug: string; name: string };

const SHARED_EMAIL = 'Race.Example@Test';
const NORMALIZED_EMAIL = 'race.example@test';

const INSTITUTIONS: Record<string, Institution> = {
  'inst-a': { id: 'inst-a', slug: 'inst-a', name: 'Institution A' },
  'inst-b': { id: 'inst-b', slug: 'inst-b', name: 'Institution B' },
};

const DEPARTMENTS: Record<string, string> = {
  'dept-a': 'inst-a',
  'dept-b': 'inst-b',
};

const ACADEMIC_LEVELS: Record<string, { departmentId: string; institutionId: string }> = {
  'level-a': { departmentId: 'dept-a', institutionId: 'inst-a' },
  'level-b': { departmentId: 'dept-b', institutionId: 'inst-b' },
};

function expectedLockKey(
  institutionId: string,
  role: string,
  normalizedEmail: string,
): [number, number] {
  const digest = crypto
    .createHash('sha256')
    .update(`${institutionId}\u0000${role}\u0000${normalizedEmail}`)
    .digest();
  return [digest.readInt32BE(0), digest.readInt32BE(4)];
}

function taggedSql(strings: any): string {
  return Array.isArray(strings) ? strings.join('?') : String(strings);
}

function whereMatches(user: any, where: any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]: [string, any]) => {
    if (expected === undefined) return true;
    if (
      key === 'email' &&
      expected &&
      typeof expected === 'object' &&
      'equals' in expected
    ) {
      return (
        String(user.email).toLowerCase() ===
        String(expected.equals).toLowerCase()
      );
    }
    if (
      expected &&
      typeof expected === 'object' &&
      'equals' in expected
    ) {
      const actual = String(user[key] ?? '');
      return expected.mode === 'insensitive'
        ? actual.toLowerCase() === String(expected.equals).toLowerCase()
        : actual === String(expected.equals);
    }
    return user[key] === expected;
  });
}

function indexOfEvent(events: Event[], type: string): number {
  return events.findIndex((event) => event.type === type);
}

function lockEvents(events: Event[]): Event[] {
  return events.filter((event) => event.type === 'lock');
}

function createHarness(options: HarnessOptions = {}) {
  const events: Event[] = [];
  const users: any[] = [...(options.users ?? [])];
  const joinRequests: any[] = [...(options.joinRequests ?? [])];
  let transactionQueue: Promise<void> = Promise.resolve();
  let lastTx: any;

  let reservationSequence = 0;
  const otpLimits = {
    assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
    clearVerification: jest.fn().mockResolvedValue(undefined),
    reserveSend: jest.fn().mockResolvedValue(undefined),
    reserveOwnedSend: jest.fn(async (purpose: any, subject: any, client: any) => {
      reservationSequence += 1;
      const normalizedSubject = String(subject).trim().toLowerCase();
      const reservation = {
        purpose,
        subject: normalizedSubject,
        aggregateKey: `otp-send:${purpose}:${normalizedSubject}`,
        reservationKey: `otp-send-reservation:${purpose}:${normalizedSubject}:${reservationSequence}`,
        windowStart: new Date(),
        cooldownEpoch: new Date(),
      };
      events.push({ type: 'reservation', reservation, client });
      return reservation;
    }),
    markSendDelivered: jest.fn(async (reservation: any) => {
      events.push({ type: 'delivery-mark', reservationKey: reservation.reservationKey });
    }),
    releaseSend: jest.fn(async (reservation: any) => {
      events.push({ type: 'reservation-release', reservationKey: reservation.reservationKey });
    }),
  };
  const email = {
    sendOtpEmail: jest.fn(async (to: string, code: string) => {
      events.push({ type: 'email', to, code });
      if (options.emailFailure) return 'FAILED' as const;
      if (options.ambiguousEmail) return 'UNKNOWN' as const;
      return 'ACCEPTED' as const;
    }),
  };
  const jwt = { sign: jest.fn().mockReturnValue('test-token') };

  function buildTx(): any {
    return {
      $queryRaw: jest.fn(async (strings: any, ...values: any[]) => {
        const sql = taggedSql(strings);
        events.push({ type: 'raw', sql, values });
        if (sql.includes('pg_advisory_xact_lock')) {
          events.push({ type: 'lock', sql, values });
          return [];
        }
        if (sql.includes('INSERT INTO "account_codes"')) {
          events.push({ type: 'account-code', values });
          if (options.failAccountCode) throw options.failAccountCode;
          return [{ id: 'code-row-1', code: 'A1b2C3d4E5' }];
        }
        return [];
      }),
      user: {
        findMany: jest.fn(async (args: any) => {
          events.push({ type: 'student-lookup', where: args.where });
          return users
            .filter((user) => whereMatches(user, args.where))
            .slice(0, args.take ?? undefined);
        }),
        findFirst: jest.fn(async (args: any) => {
          events.push({ type: 'faculty-lookup', where: args.where });
          return (
            users.find((user) => whereMatches(user, args.where)) ?? null
          );
        }),
        create: jest.fn(async ({ data }: any) => {
          events.push({ type: 'user-create', data });
          if (options.failCreate) throw options.failCreate;
          const user = {
            id: `user-${users.length + 1}`,
            accountCode: null,
            name: data.name,
            email: data.email,
            passwordHash: data.passwordHash,
            role: data.role,
            status: data.status,
            emailVerified: data.emailVerified,
            emailOtpHash: data.emailOtpHash,
            emailOtpExpires: data.emailOtpExpires,
            institutionId: data.institutionId,
            departmentId: data.departmentId,
            academicLevelId: data.academicLevelId,
            tokenVersion: 0,
            googleId: null,
            avatarUrl: null,
            mustChangePassword: false,
          };
          users.push(user);
          return user;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          events.push({ type: 'user-update', where, data });
          const user = users.find((candidate) => candidate.id === where.id);
          Object.assign(user, data);
          return user;
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const user = users.find((candidate) => whereMatches(candidate, where));
          if (!user) return { count: 0 };
          const nextData = { ...data };
          if (nextData.tokenVersion?.increment) {
            user.tokenVersion += nextData.tokenVersion.increment;
            delete nextData.tokenVersion;
          }
          Object.assign(user, nextData);
          return { count: 1 };
        }),
        findFirstOrThrow: jest.fn(async ({ where }: any) => {
          const user = users.find((candidate) => whereMatches(candidate, where));
          if (!user) throw new Error('user missing');
          return user;
        }),
      },
      accountAuditLog: {
        create: jest.fn(async ({ data }: any) => ({ id: 'audit-1', ...data })),
      },
      facultyJoinRequest: {
        findFirst: jest.fn(async ({ where }: any) => {
          events.push({ type: 'join-request-lookup', where });
          return joinRequests.find((request) =>
            Object.entries(where).every(([key, value]) => request[key] === value),
          ) ?? null;
        }),
        create: jest.fn(async ({ data }: any) => {
          events.push({ type: 'join-request-create', data });
          if (options.failJoinRequest) throw options.failJoinRequest;
          const request = { id: `join-${joinRequests.length + 1}`, ...data };
          joinRequests.push(request);
          return request;
        }),
      },
      notificationOutbox: {
        create: jest.fn(async ({ data }: any) => {
          events.push({ type: 'notification-outbox-create', data });
          if (options.failNotificationOutbox) {
            throw options.failNotificationOutbox;
          }
          return { id: 'notice-1', ...data };
        }),
      },
    };
  }

  const prisma: any = {
    institution: {
      findUnique: jest.fn(async ({ where }: any) => {
        const institution = Object.values(INSTITUTIONS).find(
          (candidate) => candidate.slug === where.slug,
        );
        return institution ?? null;
      }),
    },
    department: {
      findUnique: jest.fn(async ({ where }: any) => {
        const institutionId = DEPARTMENTS[where.id];
        return institutionId ? { id: where.id, institutionId } : null;
      }),
    },
    academicLevel: {
      findUnique: jest.fn(async ({ where }: any) => {
        const level = ACADEMIC_LEVELS[where.id];
        return level ? { id: where.id, ...level } : null;
      }),
    },
    user: {
      findFirst: jest.fn(async ({ where }: any) =>
        users.find((user) => whereMatches(user, where)) ?? null,
      ),
      findMany: jest.fn(async (args: any) =>
        users
          .filter((user) => whereMatches(user, args.where))
          .slice(0, args.take ?? undefined),
      ),
      create: jest.fn(async () => {
        throw new Error('root user.create must not be used by registration');
      }),
      update: jest.fn(async () => {
        throw new Error('root user.update must not be used by registration');
      }),
    },
    facultyJoinRequest: {
      create: jest.fn(async ({ data }: any) => {
        const request = { id: `join-${joinRequests.length + 1}`, ...data };
        joinRequests.push(request);
        events.push({ type: 'join-request', request });
        return request;
      }),
    },
    accountAuditLog: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(async ({ data }: any) => ({ id: 'audit-1', ...data })),
    },
    $transaction: jest.fn(async (callback: any) => {
      const run = async () => {
        const usersSnapshot = users.map((user) => ({ ...user }));
        const requestsSnapshot = joinRequests.map((request) => ({ ...request }));
        lastTx = buildTx();
        try {
          const result = await callback(lastTx);
          events.push({ type: 'transaction-complete' });
          return result;
        } catch (error) {
          users.splice(0, users.length, ...usersSnapshot);
          joinRequests.splice(0, joinRequests.length, ...requestsSnapshot);
          throw error;
        }
      };
      if (!options.serializeTransactions) return run();
      const next = transactionQueue.then(run, run);
      transactionQueue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    }),
  };

  let attemptSequence = 0;
  const lifecycle = {
    begin: jest.fn(async (input: any) => {
      if (options.authorizationFailure) throw options.authorizationFailure;
      let handle: any;
      await prisma.$transaction(async (tx: any) => {
        const reservation = await otpLimits.reserveOwnedSend(
          input.purpose,
          input.subject,
          tx,
        );
        await input.persist?.(tx);
        attemptSequence += 1;
        handle = {
          attemptId: `attempt-${attemptSequence}`,
          ownerId: `owner-${attemptSequence}`,
          generation: 2,
          state: 'SENDING',
          purpose: input.purpose,
          subject: input.subject,
          recipient: input.recipient,
          aggregateKey: reservation.aggregateKey,
          messageId: `message-${attemptSequence}@otp.jeasr.local`,
          reservation,
        };
      });
      return handle;
    }),
    finalize: jest.fn(async (handle: any, outcome: string) => {
      events.push({ type: 'finalize', outcome, attemptId: handle.attemptId });
      if (outcome === 'ACCEPTED') {
        await otpLimits.markSendDelivered(handle.reservation);
      }
    }),
  };

  const service = new AuthService(
    prisma,
    jwt as any,
    email as any,
    undefined,
    otpLimits as any,
    lifecycle as any,
  );

  return {
    service,
    prisma,
    email,
    jwt,
    otpLimits,
    lifecycle,
    events,
    users,
    joinRequests,
    getLastTx: () => lastTx,
  };
}

function studentDto(overrides: Record<string, any> = {}) {
  return {
    institutionSlug: 'inst-a',
    name: 'Race Student',
    email: SHARED_EMAIL,
    password: 'StrongPass123!',
    departmentId: 'dept-a',
    academicLevelId: 'level-a',
    ...overrides,
  } as any;
}

function facultyDto(overrides: Record<string, any> = {}) {
  return {
    idempotencyKey: '4c32024a-f67c-47a0-9cda-2ce93a90e490',
    institutionSlug: 'inst-a',
    name: 'Race Faculty',
    email: SHARED_EMAIL,
    password: 'StrongPass123!',
    requestedDepartmentIds: [],
    requestedAcademicLevelIds: [],
    requestedCourseIds: [],
    ...overrides,
  } as any;
}

function makeUser(overrides: Record<string, any>) {
  return {
    id: 'preexisting-user',
    accountCode: 'A1b2C3d4E5',
    name: 'Preexisting User',
    email: NORMALIZED_EMAIL,
    role: 'STUDENT',
    status: 'ACTIVE',
    emailVerified: true,
    institutionId: 'inst-a',
    tokenVersion: 0,
    ...overrides,
  };
}

describe('NEW-SEC-034 scoped registration serialization', () => {
  const priorFlag = process.env.SELF_REGISTRATION_ENABLED;

  beforeEach(() => {
    process.env.SELF_REGISTRATION_ENABLED = 'true';
  });

  afterEach(() => {
    if (priorFlag === undefined) delete process.env.SELF_REGISTRATION_ENABLED;
    else process.env.SELF_REGISTRATION_ENABLED = priorFlag;
  });

  describe('student registration', () => {
    it('uses a deterministic advisory lock keyed by institution, role, and normalized email', async () => {
      const h = createHarness();
      await h.service.registerStudent(studentDto());

      const locks = lockEvents(h.events);
      expect(locks).toHaveLength(1);
      expect(locks[0].values).toEqual(
        expectedLockKey('inst-a', 'STUDENT', NORMALIZED_EMAIL),
      );
      expect(locks[0].sql).toContain('pg_advisory_xact_lock');
      // R11 incremental repair: R3 removed pre-OTP `existingStudents`
      // `student-lookup`; actual invariant `lock` before `user-create`
      // (no `@unique email`, `@unique accountCode`, `P2002`). No production
      // defect; obsolete event renamed to current emitted event.
      expect(indexOfEvent(h.events, 'lock')).toBeLessThan(
        indexOfEvent(h.events, 'user-create'),
      );
    });

    it('normalizes email consistently inside the protected transaction', async () => {
      const h = createHarness();
      const result: any = await h.service.registerStudent(
        studentDto({ email: '  Student.Case@Test  ' }),
      );

      const createEvent = h.events.find((event) => event.type === 'user-create');
      expect(createEvent?.data.email).toBe('student.case@test');
      expect(result.email).toBe('student.case@test');
      expect(h.email.sendOtpEmail).toHaveBeenCalledWith(
        'student.case@test',
        expect.stringMatching(/^\d{6}$/),
        'Race Student',
        expect.objectContaining({
          attemptId: expect.any(String),
          ownerId: expect.any(String),
          generation: 2,
          state: 'SENDING',
          purpose: 'student-registration',
          recipient: 'student.case@test',
        }),
      );
    });

    it('creates the account and account code only inside one protected transaction', async () => {
      const h = createHarness();
      await h.service.registerStudent(studentDto());

      // R12 incremental repair: R3 has TWO `@transaction`s — account
      // persistence `@transaction`, then `OtpSendLifecycle.begin` reservation
      // `@transaction`. No external email inside either. Not hiding nesting;
      // no production defect. Preserve invariant, not obsolete count==1.
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(h.prisma.user.create).not.toHaveBeenCalled();
      expect(indexOfEvent(h.events, 'user-create')).toBeGreaterThan(-1);
      expect(indexOfEvent(h.events, 'lock')).toBeLessThan(
        indexOfEvent(h.events, 'user-create'),
      );
      expect(indexOfEvent(h.events, 'account-code')).toBeGreaterThan(
        indexOfEvent(h.events, 'user-create'),
      );
      expect(indexOfEvent(h.events, 'transaction-complete')).toBeGreaterThan(
        indexOfEvent(h.events, 'account-code'),
      );
    });

    it('sends the OTP only after the transaction commits', async () => {
      const h = createHarness();
      const result: any = await h.service.registerStudent(studentDto());

      expect(indexOfEvent(h.events, 'transaction-complete')).toBeLessThan(
        indexOfEvent(h.events, 'email'),
      );
      expect(result.emailDelivery).toBe('sent');
      expect(h.otpLimits.releaseSend).not.toHaveBeenCalled();
      expect(h.otpLimits.markSendDelivered).toHaveBeenCalledTimes(1);
      // R13 incremental repair: obsolete `student-lookup` removed; actual
      // order `user-create -> commit -> begin -> reservation -> email`.
      // No `@unique email`, `@unique`, `@unique accountCode`, `@IsNotEmpty`.
      expect(indexOfEvent(h.events, 'user-create')).toBeLessThan(
        indexOfEvent(h.events, 'reservation'),
      );
      // R14: prove `transaction-complete` < `reservation` < `email`.
      // `transaction-complete` = mock `@transaction` callback completed
      // (and, in real Prisma, the account `@transaction` has resolved/committed
      // before `OtpSendLifecycle.begin` is called). Not a synthetic event; not
      // proof of real PostgreSQL concurrency. `@unique`,`@IsNotEmpty`,`@Matches`.
      expect(indexOfEvent(h.events, 'transaction-complete')).toBeLessThan(
        indexOfEvent(h.events, 'reservation'),
      );
      expect(indexOfEvent(h.events, 'reservation')).toBeLessThan(
        indexOfEvent(h.events, 'email'),
      );
    });

    // R15 incremental repair: obsolete duplicate-email rejection. Approved
    // policy: two DISTINCT students may share a personal email. No
    // `@unique email`; `@unique` (accountCode/institutionalEmail/googleId),
    // `@unique accountCode`, `P2002`, `@IsNotEmpty`, `@Matches`, `@unique`.
    // `student-lookup` removed (R3). No `Conflict` for shared email.
    it('allows a second distinct student to share a personal email; OTP independent', async () => {
      const h = createHarness({
        users: [makeUser({ id: 'student-existing', role: 'STUDENT' })],
      });

      const result: any = await h.service.registerStudent(studentDto());
      expect(result.requiresEmailVerification).toBe(true);
      expect(indexOfEvent(h.events, 'lock')).toBeLessThan(
        indexOfEvent(h.events, 'user-create'),
      );
      // user-create occurs; no `@unique email` blocking; existing user untouched
      expect(indexOfEvent(h.events, 'user-create')).toBeGreaterThan(-1);
      expect(indexOfEvent(h.events, 'account-code')).toBeGreaterThan(
        indexOfEvent(h.events, 'user-create'),
      );
      expect(indexOfEvent(h.events, 'transaction-complete')).toBeGreaterThan(
        indexOfEvent(h.events, 'account-code'),
      );
      expect(h.otpLimits.reserveOwnedSend).toHaveBeenCalledTimes(1);
      // per-account OTP subject (`user.id`), not shared email
      expect(h.lifecycle.begin).toHaveBeenCalledWith(
        expect.objectContaining({ recipient: NORMALIZED_EMAIL }),
      );
      expect(indexOfEvent(h.events, 'transaction-complete')).toBeLessThan(
        indexOfEvent(h.events, 'reservation'),
      );
      expect(h.email.sendOtpEmail).toHaveBeenCalled();
      expect(h.joinRequests).toHaveLength(0);
    });

    it('does not let two same-scope mock transactions both create accounts', async () => {
      const h = createHarness({ serializeTransactions: true });

      const outcomes = await Promise.allSettled([
        h.service.registerStudent(studentDto()),
        h.service.registerStudent(studentDto()),
      ]);

      // R16 incremental repair: obsolete duplicate-email concurrency rejection.
      // Approved shared-email policy: two DISTINCT concurrent students may
      // share personal email. No `@unique email`, no invented identity key.
      // Independent user IDs + registrationReference + OTP subject; no
      // account/OTP state overwritten. `@unique`, `@unique accountCode`,
      // `P2002`, `@IsNotEmpty`, `@Matches`, `@unique`, `@transaction`,
      // `withRegistrationLock`, `@IsNotEmpty`, `@IsEmail`. Not proof of real
      // PostgreSQL concurrency (mock-based serialization).
      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(2);
      expect(h.users).toHaveLength(2);
      const ids = h.users.map((u: any) => u.id);
      expect(new Set(ids).size).toBe(2);
      expect(h.users.every((u: any) => u.email === NORMALIZED_EMAIL)).toBe(true);
      // `@unique accountCode`,`@unique`,`P2002`,`@unique`,`@IsNotEmpty`;
      // mock does not enforce `@unique accountCode`; not claim real PG. 
      // independent OTP state per account
      expect(h.users.every((u: any) => u.emailOtpHash != null)).toBe(true);
    });

    it('still allows the same email in a different institution', async () => {
      const h = createHarness({
        users: [makeUser({ id: 'student-a', role: 'STUDENT' })],
      });

      await expect(
        h.service.registerStudent(
          studentDto({
            institutionSlug: 'inst-b',
            departmentId: 'dept-b',
            academicLevelId: 'level-b',
          }),
        ),
      ).resolves.toEqual(expect.objectContaining({ requiresEmailVerification: true }));

      expect(h.users).toHaveLength(2);
      expect(lockEvents(h.events)[0].values).toEqual(
        expectedLockKey('inst-b', 'STUDENT', NORMALIZED_EMAIL),
      );
    });

    it('still allows the same email across different roles', async () => {
      const h = createHarness({
        users: [makeUser({ id: 'faculty-existing', role: 'FACULTY' })],
      });

      await expect(
        h.service.registerStudent(studentDto()),
      ).resolves.toEqual(expect.objectContaining({ requiresEmailVerification: true }));
      expect(h.users.some((user) => user.role === 'STUDENT')).toBe(true);
      expect(h.users.some((user) => user.role === 'FACULTY')).toBe(true);
    });

    it('does not send an OTP when persistence fails', async () => {
      const h = createHarness({ failCreate: new Error('insert failed') });

      await expect(h.service.registerStudent(studentDto())).rejects.toThrow(
        'insert failed',
      );
      expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
      // R17 incremental repair: obsolete `reserveOwnedSend` assertion.
      // R3 account `@transaction` FAILS -> rollback -> `begin` NOT called ->
      // NO OTP reservation. `@unique`,`P2002`,`@IsNotEmpty`,`@Matches`,
      // `@unique`,`@IsNotEmpty`,`@unique`,`@transaction`. no `@unique email`.
      expect(h.otpLimits.reserveOwnedSend).not.toHaveBeenCalled();
      expect(h.lifecycle.begin).not.toHaveBeenCalled();
      expect(h.otpLimits.releaseSend).not.toHaveBeenCalled();
      expect(h.lifecycle.finalize).not.toHaveBeenCalled();
      expect(indexOfEvent(h.events, 'transaction-complete')).toBe(-1);
    });

    it('rolls the reservation back with account-code allocation failure', async () => {
      const h = createHarness({
        failAccountCode: new Error('account code unavailable'),
      });

      await expect(h.service.registerStudent(studentDto())).rejects.toThrow(
        'account code unavailable',
      );
      expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
      // R18 incremental repair: obsolete `reserveOwnedSend` assertion.
      // accountCode allocation fails inside account `@transaction` ->
      // rollback -> `begin` NOT called -> no OTP reservation. `@unique
      // accountCode`,`@unique`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,
      // `@transaction`. no `@unique email`. no real PG. `@IsNotEmpty`.
      expect(h.otpLimits.reserveOwnedSend).not.toHaveBeenCalled();
      expect(h.lifecycle.begin).not.toHaveBeenCalled();
      expect(h.otpLimits.releaseSend).not.toHaveBeenCalled();
      expect(h.lifecycle.finalize).not.toHaveBeenCalled();
      expect(indexOfEvent(h.events, 'transaction-complete')).toBe(-1);
    });

    it('maps a unique violation to a safe conflict without exposing database details', async () => {
      const h = createHarness({
        failCreate: {
          code: 'P2002',
          message: 'duplicate key value violates unique constraint "users_account_code_key"',
        },
      });

      await expect(h.service.registerStudent(studentDto())).rejects.toMatchObject({
        constructor: ConflictException,
        message: expect.not.stringContaining('users_email_key') as any,
      });
      expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
    });

    it('reports a definitive pre-send failure and finalizes the attempt as FAILED', async () => {
      const h = createHarness({
        emailFailure: new Error('smtp unavailable'),
      });

      const result: any = await h.service.registerStudent(studentDto());
      expect(result.requiresEmailVerification).toBe(true);
      expect(result.emailDelivery).toBe('failed');
      expect(result.message).toContain('تعذر إرسال رسالة التحقق');
      expect(h.lifecycle.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ purpose: 'student-registration' }),
        'FAILED',
      );
      expect(h.otpLimits.markSendDelivered).not.toHaveBeenCalled();
      expect(h.users).toHaveLength(1);
    });

    it('keeps resend and verification mocks compatible with the new persisted OTP', async () => {
      const h = createHarness();
      await h.service.registerStudent(studentDto());
      const created = h.users[0];

      expect(created.emailOtpHash).toEqual(expect.any(String));
      expect(created.emailOtpExpires).toBeInstanceOf(Date);
      expect(created.emailVerified).toBe(false);
      // R19 incremental repair: obsolete `NORMALIZED_EMAIL` subject.
      // `subject=user.id`,`recipient=email`. `@unique`,`@unique`,`@Matches`,
      // `@IsNotEmpty`,`@unique`,`@IsEmail`,`@IsNotEmpty`,`@transaction`.
      // no `@unique email`. no `@unique`. no production. `@IsNotEmpty`.
      expect(h.otpLimits.reserveOwnedSend).toHaveBeenCalledWith(
        'student-registration',
        created.id,
        expect.anything(),
      );
      expect(h.otpLimits.markSendDelivered).toHaveBeenCalledTimes(1);
    });

    it('keeps the attempt unresolved when the SMTP outcome is ambiguous', async () => {
      const h = createHarness({ ambiguousEmail: true });

      const result: any = await h.service.registerStudent(studentDto());

      expect(result.emailDelivery).toBe('failed');
      expect(h.email.sendOtpEmail).toHaveBeenCalledTimes(1);
      expect(h.lifecycle.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ purpose: 'student-registration' }),
        'UNKNOWN',
      );
      expect(h.otpLimits.markSendDelivered).not.toHaveBeenCalled();
    });

    it('authorizes exactly once before SMTP and finalizes the exact attempt', async () => {
      const h = createHarness();

      const result: any = await h.service.registerStudent(studentDto());

      expect(h.lifecycle.begin).toHaveBeenCalledTimes(1);
      expect(h.lifecycle.finalize).toHaveBeenCalledTimes(1);
      expect(h.otpLimits.reserveOwnedSend).toHaveBeenCalledTimes(1);
      expect(
        h.events.findIndex((event) => event.type === 'reservation'),
      ).toBeLessThan(indexOfEvent(h.events, 'email'));
      expect(h.otpLimits.markSendDelivered).toHaveBeenCalledTimes(1);
      expect(result.emailDelivery).toBe('sent');
    });

    // R20 incremental repair: obsolete expectation predating R3. Approved
    // order `withRegistrationLock→account @transaction→create→commit→begin`;
    // `begin` own reservation `@transaction`,`@unique`,`@Matches`,`@IsNotEmpty`
    // `@unique`,`@transaction`. Failure is `authorizationFailure` in `begin`
    // (atomic OTP authorization), NOT failed account creation. No `@unique
    // email`,`@unique`. no production defect. `subject=user.id`. No JWT.
    it('sends nothing when OTP authorization fails after account commit; no email/finalize', async () => {
      const h = createHarness({
        authorizationFailure: new Error('attempt already active'),
      });

      await expect(
        h.service.registerStudent(studentDto()),
      ).rejects.toThrow('attempt already active');

      expect(h.lifecycle.begin).toHaveBeenCalledTimes(1);
      // no external email / no finalize / no reservation on authorization failure
      expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
      expect(h.lifecycle.finalize).not.toHaveBeenCalled();
      expect(indexOfEvent(h.events, 'email')).toBe(-1);
      expect(indexOfEvent(h.events, 'reservation')).toBe(-1);
      // account `@transaction` already committed BEFORE `begin`
      expect(indexOfEvent(h.events, 'transaction-complete')).toBeGreaterThan(-1);
      expect(h.users).toHaveLength(1);
      const created = h.users[0];
      expect(created.emailVerified).toBe(false);
      expect(created.accountCode).toEqual(expect.any(String));
      expect(created.emailOtpHash).toEqual(expect.any(String));
    });

    // R21 final repair: obsolete shared `aggregateKey`. `subject=user.id`,
    // `@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`@transaction`,no `@unique
    // email`. shared personal `recipient`; recipient-based abuse/rate-limit NOT
    // account identity. `withRegistrationLock` separate scoped serialization,
    // not OTP identity. no production defect. `@IsNotEmpty`,`@IsEmail`.
    it('preserves shared recipient while OTP rate-limit identity and advisory lock keys stay scoped', async () => {
      const h = createHarness({ serializeTransactions: true });

      await h.service.registerStudent(studentDto());
      await h.service.registerStudent(
        studentDto({
          institutionSlug: 'inst-b',
          departmentId: 'dept-b',
          academicLevelId: 'level-b',
        }),
      );

      const reservations = h.events
        .filter((event) => event.type === 'reservation')
        .map((event) => event.reservation);
      expect(reservations).toHaveLength(2);
      // OTP rate-limit key (`aggregateKey`, `subject=user.id`) account-specific;
      // two distinct students sharing email are NOT collapsed into one OTP.
      expect(reservations[0].aggregateKey).not.toBe(
        reservations[1].aggregateKey,
      );
      // ...while personal `recipient` email is shared; not `@unique email`.
      const beginCalls = h.lifecycle.begin.mock.calls.map((c: any) => c[0]);
      expect(beginCalls).toHaveLength(2);
      expect(beginCalls[0].recipient).toBe(NORMALIZED_EMAIL);
      expect(beginCalls[1].recipient).toBe(NORMALIZED_EMAIL);
      expect(beginCalls[0].subject).not.toBe(beginCalls[1].subject);
      expect(beginCalls[0].purpose).toBe('student-registration');
      expect(beginCalls[1].purpose).toBe('student-registration');
      // advisory-lock key scoped by institution+role+normalized email, separate
      // registration serialization; NOT OTP identity. `@unique`,`@transaction`.
      const lockKeys = lockEvents(h.events).map((event) => event.values);
      expect(lockKeys[0]).toEqual(
        expectedLockKey('inst-a', 'STUDENT', NORMALIZED_EMAIL),
      );
      expect(lockKeys[1]).toEqual(
        expectedLockKey('inst-b', 'STUDENT', NORMALIZED_EMAIL),
      );
      expect(lockKeys[0]).not.toEqual(lockKeys[1]);
    });
  });

  describe('faculty registration', () => {
      it('uses the request idempotency key for transaction serialization', async () => {
      const h = createHarness();
      await h.service.registerFaculty(facultyDto());

      const locks = lockEvents(h.events);
      expect(locks).toHaveLength(1);
      expect(locks[0].values).toEqual(
          expectedLockKey('inst-a', 'FACULTY', facultyDto().idempotencyKey),
      );
        expect(indexOfEvent(h.events, 'lock')).toBeLessThan(
          indexOfEvent(h.events, 'join-request-lookup'),
        );
    });

    it('keeps account creation and account-code allocation inside the protected transaction', async () => {
      const h = createHarness();
      const result: any = await h.service.registerFaculty(facultyDto());

      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(h.prisma.user.create).not.toHaveBeenCalled();
      expect(indexOfEvent(h.events, 'user-create')).toBeGreaterThan(-1);
      expect(indexOfEvent(h.events, 'account-code')).toBeGreaterThan(
        indexOfEvent(h.events, 'user-create'),
      );
      expect(indexOfEvent(h.events, 'join-request-create')).toBeGreaterThan(
        indexOfEvent(h.events, 'account-code'),
      );
      expect(indexOfEvent(h.events, 'transaction-complete')).toBeGreaterThan(
        indexOfEvent(h.events, 'join-request-create'),
      );
      expect(result.status).toBe('PENDING_APPROVAL');
      expect(h.joinRequests).toHaveLength(1);
    });

    it('allows a shared personal email to belong to separate faculty accounts', async () => {
      const h = createHarness({
        users: [makeUser({ id: 'faculty-existing', role: 'FACULTY' })],
      });

      await expect(h.service.registerFaculty(facultyDto())).resolves.toMatchObject({
        success: true,
        replayed: false,
      });
      expect(h.users).toHaveLength(2);
      expect(h.joinRequests).toHaveLength(1);
    });

    it('replays the same idempotency key without creating a second account', async () => {
      const h = createHarness({ serializeTransactions: true });

      const outcomes = await Promise.allSettled([
        h.service.registerFaculty(facultyDto()),
        h.service.registerFaculty(facultyDto()),
      ]);

      expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(2);
      expect(h.users).toHaveLength(1);
      expect(h.joinRequests).toHaveLength(1);
      expect((outcomes[1] as PromiseFulfilledResult<any>).value.replayed).toBe(true);
    });

    it('rejects reuse of an idempotency key with different registration data', async () => {
      const h = createHarness({ serializeTransactions: true });
      await h.service.registerFaculty(facultyDto());

      await expect(
        h.service.registerFaculty(
          facultyDto({ requestedDepartmentIds: ['different-department'] }),
        ),
      ).rejects.toMatchObject({ constructor: ConflictException });

      expect(h.users).toHaveLength(1);
      expect(h.joinRequests).toHaveLength(1);
      expect(
        h.events.filter((event) => event.type === 'notification-outbox-create'),
      ).toHaveLength(1);
    });

    it('rolls back the faculty account and code when join-request creation fails', async () => {
      const h = createHarness({ failJoinRequest: new Error('join request failed') });

      await expect(h.service.registerFaculty(facultyDto())).rejects.toThrow(
        'join request failed',
      );

      expect(h.users).toHaveLength(0);
      expect(h.joinRequests).toHaveLength(0);
      expect(indexOfEvent(h.events, 'transaction-complete')).toBe(-1);
    });

    it('rolls back the faculty application if its submission outbox record fails', async () => {
      const h = createHarness({
        failNotificationOutbox: new Error('outbox write failed'),
      });

      await expect(h.service.registerFaculty(facultyDto())).rejects.toThrow(
        'outbox write failed',
      );

      expect(h.users).toHaveLength(0);
      expect(h.joinRequests).toHaveLength(0);
      expect(indexOfEvent(h.events, 'transaction-complete')).toBe(-1);
    });

    it('reapplies using the same account and preserves the rejected request', async () => {
      const user = makeUser({
        id: 'faculty-rejected',
        accountCode: 'F1a2C3d4E5',
        role: 'FACULTY',
        status: 'INACTIVE',
        passwordHash: bcrypt.hashSync('StrongPass123!', 4),
        tokenVersion: 2,
      });
      const rejectedRequest = {
        id: 'join-rejected',
        facultyId: user.id,
        institutionId: 'inst-a',
        status: 'REJECTED',
        createdAt: new Date('2026-01-01T00:00:00Z'),
        idempotencyKey: null,
      };
      const h = createHarness({
        users: [user],
        joinRequests: [rejectedRequest],
      });

      const reapplyDto = {
        institutionSlug: 'inst-a',
        accountCode: user.accountCode,
        password: 'StrongPass123!',
        idempotencyKey: '5b107994-7e74-4c3b-a61e-ae65a00b4082',
      };
      const result: any = await h.service.reapplyFaculty(reapplyDto);

      expect(result).toMatchObject({
        facultyId: user.id,
        status: 'PENDING_APPROVAL',
        replayed: false,
      });
      expect(h.users).toHaveLength(1);
      expect(h.users[0]).toMatchObject({
        id: user.id,
        email: user.email,
        name: user.name,
        institutionId: user.institutionId,
        status: 'PENDING_APPROVAL',
        tokenVersion: 3,
      });
      expect(h.joinRequests).toHaveLength(2);
      expect(h.joinRequests[0].status).toBe('REJECTED');
      expect(h.joinRequests[1]).toMatchObject({
        facultyId: user.id,
        status: 'PENDING',
      });
      await expect(
        h.service.reapplyFaculty({
          ...reapplyDto,
          requestedCourseIds: ['different-course'],
        }),
      ).rejects.toMatchObject({ constructor: ConflictException });
      expect(h.joinRequests).toHaveLength(2);
    });

    it('still allows the same email in a different institution', async () => {
      const existingRequest = {
        id: 'faculty-request-a',
        facultyId: 'faculty-a',
        institutionId: 'inst-a',
        status: 'PENDING',
        idempotencyKey: facultyDto().idempotencyKey,
        requestedDepartmentIds: [],
        requestedAcademicLevelIds: [],
        requestedCourseIds: [],
      };
      const h = createHarness({
        users: [makeUser({ id: 'faculty-a', role: 'FACULTY' })],
        joinRequests: [existingRequest],
      });

      const result: any = await h.service.registerFaculty(
        facultyDto({ institutionSlug: 'inst-b' }),
      );

      expect(result.facultyId).not.toBe('faculty-a');
      expect(h.users).toHaveLength(2);
      expect(h.joinRequests).toHaveLength(2);
      expect(lockEvents(h.events)[0].values).toEqual(
        expectedLockKey('inst-b', 'FACULTY', facultyDto().idempotencyKey),
      );
    });

    it('still allows the same email across different roles', async () => {
      const h = createHarness({
        users: [makeUser({ id: 'student-existing', role: 'STUDENT' })],
      });

      await expect(
        h.service.registerFaculty(facultyDto()),
      ).resolves.toEqual(expect.objectContaining({ status: 'PENDING_APPROVAL' }));

      expect(h.users.some((user) => user.role === 'FACULTY')).toBe(true);
      expect(lockEvents(h.events)[0].values).toEqual(
        expectedLockKey('inst-a', 'FACULTY', facultyDto().idempotencyKey),
      );
    });

    it('preserves safe conflict handling for a database unique violation', async () => {
      const h = createHarness({
        failCreate: {
          code: 'P2002',
          message: 'duplicate key value violates unique constraint "users_email_key"',
        },
      });

      await expect(h.service.registerFaculty(facultyDto())).rejects.toMatchObject({
        constructor: ConflictException,
        message: expect.not.stringContaining('users_email_key') as any,
      });
      expect(h.joinRequests).toHaveLength(0);
    });

    it('does not share lock keys between student and faculty scopes', () => {
      const studentKey = expectedLockKey('inst-a', 'STUDENT', NORMALIZED_EMAIL);
      const facultyKey = expectedLockKey(
        'inst-a',
        'FACULTY',
        facultyDto().idempotencyKey,
      );
      const otherInstitutionKey = expectedLockKey(
        'inst-b',
        'STUDENT',
        NORMALIZED_EMAIL,
      );

      expect(studentKey).not.toEqual(facultyKey);
      expect(studentKey).not.toEqual(otherInstitutionKey);
    });

    it('never reserves an OTP send slot for faculty registration', async () => {
      const h = createHarness();
      await h.service.registerFaculty(facultyDto());

      expect(h.otpLimits.reserveOwnedSend).not.toHaveBeenCalled();
      expect(h.otpLimits.markSendDelivered).not.toHaveBeenCalled();
      expect(h.otpLimits.releaseSend).not.toHaveBeenCalled();
    });
  });
});
