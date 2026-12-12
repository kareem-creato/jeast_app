import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';

const OTP = '123456';
const INSTITUTION = {
  id: 'inst-1',
  slug: 'jeasr-demo',
  name: 'Jeasr Demo',
};

type UserState = {
  id: string;
  email: string;
  accountCode: string | null;
  passwordHash: string;
  name: string;
  role: Role;
  status: UserStatus;
  emailVerified: boolean;
  emailOtpHash: string | null;
  emailOtpExpires: Date | null;
  googleId: string | null;
  avatarUrl: string | null;
  institutionId: string;
  departmentId: string | null;
  academicLevelId: string | null;
  mustChangePassword: boolean;
  tokenVersion: number;
};

type Harness = {
  service: AuthService;
  state: UserState;
  audits: string[];
  sign: jest.Mock;
  otpLimits: any;
};

function matchesWhere(user: UserState, where: any): boolean {
  for (const [key, expected] of Object.entries(where ?? {})) {
    if (
      key === 'emailOtpExpires' &&
      expected &&
      typeof expected === 'object' &&
      'gt' in (expected as any)
    ) {
      const current = (user as any)[key];
      const cutoff = (expected as any).gt as Date;
      if (!(current instanceof Date) || current.getTime() <= cutoff.getTime()) {
        return false;
      }
      continue;
    }
    if ((user as any)[key] !== expected) return false;
  }
  return true;
}

function applyUpdate(user: UserState, data: any): void {
  for (const [key, value] of Object.entries(data ?? {})) {
    if (value && typeof value === 'object' && 'increment' in (value as any)) {
      (user as any)[key] =
        Number((user as any)[key] ?? 0) + Number((value as any).increment);
      continue;
    }
    (user as any)[key] = value;
  }
}

async function createHarness(kind: 'institution' | 'student'): Promise<Harness> {
  const otpHash = await bcrypt.hash(OTP, getBcryptRounds());
  const state: UserState = {
    id: kind === 'institution' ? 'admin-1' : 'student-1',
    email:
      kind === 'institution'
        ? 'admin@example.test'
        : 'student@example.test',
    accountCode: kind === 'institution' ? 'ADM-000001' : 'STU-000001',
    passwordHash: 'not-used',
    name: kind === 'institution' ? 'Admin User' : 'Student User',
    role: kind === 'institution' ? Role.ADMIN : Role.STUDENT,
    status:
      kind === 'institution' ? UserStatus.PENDING_APPROVAL : UserStatus.ACTIVE,
    emailVerified: false,
    emailOtpHash: otpHash,
    emailOtpExpires: new Date(Date.now() + 10 * 60 * 1000),
    googleId: null,
    avatarUrl: null,
    institutionId: INSTITUTION.id,
    departmentId: null,
    academicLevelId: null,
    mustChangePassword: false,
    tokenVersion: 0,
  };
  const audits: string[] = [];
  const sign = jest.fn(
    (payload: any) => `token-v${payload.tokenVersion ?? 'missing'}`,
  );
  const control: {
    beforeCas?: () => Promise<void> | void;
    concurrent?: boolean;
    casEntrants: number;
    secondEntered?: Promise<void>;
    resolveSecond?: () => void;
    firstDone?: Promise<void>;
    resolveFirstDone?: () => void;
    failAudit?: boolean;
    ambiguous?: boolean;
    unknownSlug?: boolean;
    mutationTxIds: Set<number>;
  } = { casEntrants: 0, mutationTxIds: new Set() };
  let txSequence = 0;

  const commitCasMutation = (where: any, data: any, txId: number): number => {
    const count = matchesWhere(state, where) ? 1 : 0;
    if (count === 1) {
      applyUpdate(state, data);
      control.mutationTxIds.add(txId);
    }
    return count;
  };

  const applyCas = async (
    where: any,
    data: any,
    txId: number,
  ): Promise<{ count: number }> => {
    if (control.beforeCas) {
      const hook = control.beforeCas;
      control.beforeCas = undefined;
      await hook();
    }
    if (control.concurrent) {
      control.casEntrants += 1;
      if (control.casEntrants === 1) {
        await control.secondEntered;
        const count = commitCasMutation(where, data, txId);
        control.resolveFirstDone?.();
        return { count };
      }
      control.resolveSecond?.();
      await control.firstDone;
    }
    return { count: commitCasMutation(where, data, txId) };
  };

  const accountAuditLog = {
    count: jest.fn().mockResolvedValue(0),
    create: jest.fn(async ({ data }: any) => {
      audits.push(data.action);
      return { id: `audit-${audits.length}` };
    }),
  };

  const prisma: any = {
    institution: {
      findUnique: jest.fn(async ({ where }: any) =>
        control.unknownSlug || where.slug !== INSTITUTION.slug
          ? null
          : { ...INSTITUTION },
      ),
    },
    user: {
      findFirst: jest.fn(async () =>
        state.role === Role.ADMIN &&
        state.status === UserStatus.PENDING_APPROVAL
          ? { ...state, institution: { ...INSTITUTION } }
          : null,
      ),
      findMany: jest.fn(async () => {
        if (state.role !== Role.STUDENT || state.emailVerified !== false) {
          return [];
        }
        const row = { ...state, institution: { ...INSTITUTION } };
        return control.ambiguous ? [row, { ...row, id: 'student-2' }] : [row];
      }),
      updateMany: jest.fn(async (_args: any) => ({ count: 0 })),
      findUniqueOrThrow: jest.fn(async () => ({ ...state })),
    },
    accountAuditLog,
    $transaction: jest.fn(async (callback: (tx: any) => Promise<any>) => {
      const txId = ++txSequence;
      const snapshot: UserState = { ...state };
      const auditMark = audits.length;
      const tx = {
        user: {
          updateMany: jest.fn(async (args: any) =>
            applyCas(args.where, args.data, txId),
          ),
          findUniqueOrThrow: prisma.user.findUniqueOrThrow,
        },
        accountAuditLog: {
          create: jest.fn(async ({ data }: any) => {
            if (control.failAudit) {
              throw new Error('simulated transaction failure');
            }
            audits.push(data.action);
            return { id: `audit-${audits.length}` };
          }),
        },
      };
      try {
        return await callback(tx);
      } catch (error) {
        // Only roll back this transaction's own mutation. A losing CAS request
        // must not undo the winning request's already committed state.
        if (control.mutationTxIds.has(txId)) {
          Object.assign(state, snapshot);
          audits.length = auditMark;
        }
        throw error;
      }
    }),
  };

  const otpLimits = {
    assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
    clearVerification: jest.fn().mockResolvedValue(undefined),
  };
  const emailService = { sendOtpEmail: jest.fn() };
  const lifecycle = { begin: jest.fn(), finalize: jest.fn() };
  const service = new AuthService(
    prisma,
    { sign } as any,
    emailService as any,
    undefined,
    otpLimits as any,
    lifecycle as any,
  );

  return {
    service,
    state,
    audits,
    sign,
    otpLimits,
    ...({ control } as any),
  } as Harness & { control: typeof control };
}

function armConcurrentBarrier(harness: Harness): void {
  const control = (harness as any).control;
  control.concurrent = true;
  control.casEntrants = 0;
  control.secondEntered = new Promise<void>((resolve) => {
    control.resolveSecond = resolve;
  });
  control.firstDone = new Promise<void>((resolve) => {
    control.resolveFirstDone = resolve;
  });
}

async function expectOldTokenRejected(
  role: Role,
  newTokenVersion: number,
): Promise<void> {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-only-jwt-secret-long-enough-for-jwt-strategy';
  try {
    const strategy = new JwtStrategy({
      user: {
        findUnique: jest.fn().mockResolvedValue({
          tokenVersion: newTokenVersion,
          mustChangePassword: false,
          status: UserStatus.ACTIVE,
          role,
          institutionId: INSTITUTION.id,
          emailVerified: true,
          emailOtpHash: null,
          emailOtpExpires: null,
          institution: { slug: INSTITUTION.slug },
        }),
      },
    } as any);
    await expect(
      strategy.validate({
        sub: 'account-1',
        email: 'account@example.test',
        role,
        institutionId: INSTITUTION.id,
        institutionSlug: INSTITUTION.slug,
        tokenVersion: newTokenVersion - 1,
      } as any),
    ).rejects.toThrow(UnauthorizedException);
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
}

describe('F-02 registration OTP compare-and-swap verification', () => {
  const previousSelfRegistration = process.env.SELF_REGISTRATION_ENABLED;

  beforeAll(() => {
    process.env.SELF_REGISTRATION_ENABLED = 'true';
  });

  afterAll(() => {
    if (previousSelfRegistration === undefined) {
      delete process.env.SELF_REGISTRATION_ENABLED;
    } else {
      process.env.SELF_REGISTRATION_ENABLED = previousSelfRegistration;
    }
  });

  describe('institution administrator registration', () => {
    it('accepts the correct OTP and increments tokenVersion exactly once', async () => {
      const h = await createHarness('institution');
      const result: any = await h.service.verifyInstitutionRegistration({
        email: h.state.email,
        code: OTP,
      });

      expect(result.accessToken).toBe('token-v1');
      expect(h.state.status).toBe(UserStatus.ACTIVE);
      expect(h.state.emailVerified).toBe(true);
      expect(h.state.emailOtpHash).toBeNull();
      expect(h.state.emailOtpExpires).toBeNull();
      expect(h.state.tokenVersion).toBe(1);
      expect(h.sign).toHaveBeenCalledTimes(1);
      expect(h.sign.mock.calls[0][0]).toEqual(
        expect.objectContaining({ tokenVersion: 1, role: Role.ADMIN }),
      );
      expect(h.audits).toEqual(['INSTITUTION_REGISTRATION_VERIFIED']);
    });

    it('rejects sequential replay after successful consumption', async () => {
      const h = await createHarness('institution');
      await h.service.verifyInstitutionRegistration({
        email: h.state.email,
        code: OTP,
      });
      await expect(
        h.service.verifyInstitutionRegistration({
          email: h.state.email,
          code: OTP,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(h.sign).toHaveBeenCalledTimes(1);
    });

    it('permits exactly one success for two concurrent valid requests', async () => {
      const h = await createHarness('institution');
      armConcurrentBarrier(h);
      const dto = { email: h.state.email, code: OTP };
      const results = await Promise.allSettled([
        h.service.verifyInstitutionRegistration(dto),
        h.service.verifyInstitutionRegistration(dto),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(h.sign).toHaveBeenCalledTimes(1);
      expect(h.audits).toEqual(['INSTITUTION_REGISTRATION_VERIFIED']);
      expect(h.state.tokenVersion).toBe(1);
    });

    it('does not consume the valid hash on a wrong OTP', async () => {
      const h = await createHarness('institution');
      await expect(
        h.service.verifyInstitutionRegistration({
          email: h.state.email,
          code: '000000',
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).not.toBeNull();
      expect(h.state.tokenVersion).toBe(0);
      expect(h.sign).not.toHaveBeenCalled();
      expect(h.audits).toEqual(['INSTITUTION_REGISTRATION_OTP_FAILED']);
    });

    it('rejects an already expired OTP before transaction', async () => {
      const h = await createHarness('institution');
      h.state.emailOtpExpires = new Date(Date.now() - 1000);
      await expect(
        h.service.verifyInstitutionRegistration({
          email: h.state.email,
          code: OTP,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('rejects an OTP that expires before the conditional update', async () => {
      const h = await createHarness('institution');
      (h as any).control.beforeCas = () => {
        h.state.emailOtpExpires = new Date(Date.now() - 1000);
      };
      await expect(
        h.service.verifyInstitutionRegistration({
          email: h.state.email,
          code: OTP,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).not.toBeNull();
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('creates no success audit or token when the CAS fails', async () => {
      const h = await createHarness('institution');
      (h as any).control.beforeCas = () => {
        h.state.emailOtpHash = 'replacement-hash';
      };
      await expect(
        h.service.verifyInstitutionRegistration({
          email: h.state.email,
          code: OTP,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).toBe('replacement-hash');
      expect(h.audits).toEqual([]);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('leaves OTP and account state unchanged when the transaction fails', async () => {
      const h = await createHarness('institution');
      (h as any).control.failAudit = true;
      const before = { ...h.state };
      await expect(
        h.service.verifyInstitutionRegistration({
          email: h.state.email,
          code: OTP,
        }),
      ).rejects.toThrow('simulated transaction failure');
      expect(h.state).toEqual(before);
      expect(h.sign).not.toHaveBeenCalled();
      expect(h.audits).toEqual([]);
    });

    it('causes previously issued tokenVersion values to fail JwtStrategy validation', async () => {
      const h = await createHarness('institution');
      await h.service.verifyInstitutionRegistration({
        email: h.state.email,
        code: OTP,
      });
      expect(h.state.tokenVersion).toBe(1);
      await expectOldTokenRejected(Role.ADMIN, h.state.tokenVersion);
    });

    it('does not turn a counter cleanup failure into a failed verification', async () => {
      const h = await createHarness('institution');
      h.otpLimits.clearVerification.mockRejectedValueOnce(
        new Error('simulated counter cleanup failure'),
      );
      const result: any = await h.service.verifyInstitutionRegistration({
        email: h.state.email,
        code: OTP,
      });
      expect(result.accessToken).toBe('token-v1');
      expect(h.state.emailOtpHash).toBeNull();
    });
  });

  describe('student registration', () => {
    it('accepts the correct OTP and increments tokenVersion exactly once', async () => {
      const h = await createHarness('student');
      const result: any = await h.service.verifyStudentRegistration({
        email: h.state.email,
        code: OTP,
        institutionSlug: INSTITUTION.slug,
      });
      expect(result.accessToken).toBe('token-v1');
      expect(h.state.emailVerified).toBe(true);
      expect(h.state.emailOtpHash).toBeNull();
      expect(h.state.emailOtpExpires).toBeNull();
      expect(h.state.tokenVersion).toBe(1);
      expect(h.sign.mock.calls[0][0]).toEqual(
        expect.objectContaining({
          tokenVersion: 1,
          role: Role.STUDENT,
          institutionId: INSTITUTION.id,
        }),
      );
      expect(h.audits).toEqual(['STUDENT_REGISTRATION_VERIFIED']);
    });

    it('rejects sequential replay after successful consumption', async () => {
      const h = await createHarness('student');
      const dto = {
        email: h.state.email,
        code: OTP,
        institutionSlug: INSTITUTION.slug,
      };
      await h.service.verifyStudentRegistration(dto);
      await expect(h.service.verifyStudentRegistration(dto)).rejects.toThrow(
        BadRequestException,
      );
      expect(h.sign).toHaveBeenCalledTimes(1);
    });

    it('permits exactly one success for two concurrent valid requests', async () => {
      const h = await createHarness('student');
      armConcurrentBarrier(h);
      const dto = {
        email: h.state.email,
        code: OTP,
        institutionSlug: INSTITUTION.slug,
      };
      const results = await Promise.allSettled([
        h.service.verifyStudentRegistration(dto),
        h.service.verifyStudentRegistration(dto),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(h.sign).toHaveBeenCalledTimes(1);
      expect(h.audits).toEqual(['STUDENT_REGISTRATION_VERIFIED']);
      expect(h.state.tokenVersion).toBe(1);
    });

    it('does not consume the valid hash on a wrong OTP', async () => {
      const h = await createHarness('student');
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: '000000',
          institutionSlug: INSTITUTION.slug,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).not.toBeNull();
      expect(h.state.tokenVersion).toBe(0);
      expect(h.sign).not.toHaveBeenCalled();
      expect(h.audits).toEqual(['STUDENT_REGISTRATION_OTP_FAILED']);
    });

    it('rejects an already expired OTP before transaction', async () => {
      const h = await createHarness('student');
      h.state.emailOtpExpires = new Date(Date.now() - 1000);
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
          institutionSlug: INSTITUTION.slug,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('rejects an OTP that expires before the conditional update', async () => {
      const h = await createHarness('student');
      (h as any).control.beforeCas = () => {
        h.state.emailOtpExpires = new Date(Date.now() - 1000);
      };
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
          institutionSlug: INSTITUTION.slug,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).not.toBeNull();
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('creates no success audit or token when the CAS fails', async () => {
      const h = await createHarness('student');
      (h as any).control.beforeCas = () => {
        h.state.emailOtpHash = 'replacement-hash';
      };
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
          institutionSlug: INSTITUTION.slug,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).toBe('replacement-hash');
      expect(h.audits).toEqual([]);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('leaves OTP and account state unchanged when the transaction fails', async () => {
      const h = await createHarness('student');
      (h as any).control.failAudit = true;
      const before = { ...h.state };
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
          institutionSlug: INSTITUTION.slug,
        }),
      ).rejects.toThrow('simulated transaction failure');
      expect(h.state).toEqual(before);
      expect(h.sign).not.toHaveBeenCalled();
      expect(h.audits).toEqual([]);
    });

    it('causes previously issued tokenVersion values to fail JwtStrategy validation', async () => {
      const h = await createHarness('student');
      await h.service.verifyStudentRegistration({
        email: h.state.email,
        code: OTP,
        institutionSlug: INSTITUTION.slug,
      });
      expect(h.state.tokenVersion).toBe(1);
      await expectOldTokenRejected(Role.STUDENT, h.state.tokenVersion);
    });

    it('rejects an institutionSlug mismatch', async () => {
      const h = await createHarness('student');
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
          institutionSlug: 'other-institution',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('rejects ambiguous email matches when institutionSlug is omitted', async () => {
      const h = await createHarness('student');
      (h as any).control.ambiguous = true;
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('invalidates an older in-flight verification when resend replaces the hash', async () => {
      const h = await createHarness('student');
      (h as any).control.beforeCas = () => {
        h.state.emailOtpHash = 'new-resend-hash';
      };
      await expect(
        h.service.verifyStudentRegistration({
          email: h.state.email,
          code: OTP,
          institutionSlug: INSTITUTION.slug,
        }),
      ).rejects.toThrow(UnauthorizedException);
      expect(h.state.emailOtpHash).toBe('new-resend-hash');
      expect(h.state.emailVerified).toBe(false);
      expect(h.sign).not.toHaveBeenCalled();
    });

    it('does not allow a later resend to overwrite a consumed OTP state', async () => {
      const h = await createHarness('student');
      const observedHash = h.state.emailOtpHash;
      await h.service.verifyStudentRegistration({
        email: h.state.email,
        code: OTP,
        institutionSlug: INSTITUTION.slug,
      });
      const staleResend = matchesWhere(h.state, {
        id: h.state.id,
        institutionId: h.state.institutionId,
        emailVerified: false,
        emailOtpHash: observedHash,
      });
      expect(staleResend).toBe(false);
      expect(h.state.emailOtpHash).toBeNull();
      expect(h.state.tokenVersion).toBe(1);
    });

    it('does not turn a counter cleanup failure into a failed verification', async () => {
      const h = await createHarness('student');
      h.otpLimits.clearVerification.mockRejectedValueOnce(
        new Error('simulated counter cleanup failure'),
      );
      const result: any = await h.service.verifyStudentRegistration({
        email: h.state.email,
        code: OTP,
        institutionSlug: INSTITUTION.slug,
      });
      expect(result.accessToken).toBe('token-v1');
      expect(h.state.emailOtpHash).toBeNull();
    });
  });
});
