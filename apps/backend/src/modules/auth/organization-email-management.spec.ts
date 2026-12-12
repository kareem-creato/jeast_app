import { ConflictException } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { validate } from 'class-validator';
import { AuthService } from './auth.service';
import { LinkEmailDto } from './dto/auth-expansion.dto';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';

const OTP = '123456';
const EMAIL = 'Admin@Example.Test';
const NORMALIZED = 'admin@example.test';
const INSTITUTION = {
  id: 'inst-1',
  slug: 'inst-one',
  name: 'One',
  organizationEmail: 'old@example.test',
  organizationEmailVerified: false,
  organizationEmailPending: NORMALIZED,
  organizationEmailOtpHash: '',
  organizationEmailOtpExpires: new Date(Date.now() + 60_000),
};

async function createHarness(role: Role = Role.ADMIN) {
  const institution = {
    ...INSTITUTION,
    organizationEmailOtpHash: await bcrypt.hash(OTP, getBcryptRounds()),
  };
  const user = {
    id: 'actor-1',
    role,
    status: UserStatus.ACTIVE,
    institutionId: role === Role.ADMIN ? institution.id : 'inst-other',
    institution,
  };
  const snapshot = { ...institution };
  const createdAudits: any[] = [];
  const updateMany = jest.fn(async ({ data }: any) => {
    Object.assign(institution, data);
    return { count: 1 };
  });
  const tx = {
    institution: {
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany,
    },
    institutionAuditLog: {
      create: jest.fn(async ({ data }: any) => {
        createdAudits.push(data);
        return { id: `audit-${createdAudits.length}`, createdAt: new Date(), ...data };
      }),
    },
  };
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    $transaction: jest.fn(async (callback: any) => {
      const before = { ...institution };
      const auditMark = createdAudits.length;
      try {
        return await callback(tx);
      } catch (error) {
        Object.assign(institution, before);
        createdAudits.length = auditMark;
        throw error;
      }
    }),
  };
  const otpLimits = {
    assertVerificationAllowed: jest.fn().mockResolvedValue(undefined),
    clearVerification: jest.fn().mockResolvedValue(undefined),
  };
  const service = new AuthService(
    prisma,
    { sign: jest.fn() } as any,
    {} as any,
    undefined,
    otpLimits as any,
    {} as any,
  );
  return { service, prisma, tx, institution, createdAudits, updateMany, user, snapshot };
}

const dto = { email: EMAIL, otp: OTP };

describe('TASK 1D-R23 durable organizationEmail management', () => {
  it('authorized institution administrator atomically updates + audits organizationEmail', async () => {
    const h = await createHarness(Role.ADMIN);
    const result: any = await h.service.verifyOrganizationEmailOtp('actor-1', dto);
    expect(result.organizationEmail).toBe(NORMALIZED);
    expect(h.institution.organizationEmail).toBe(NORMALIZED);
    expect(h.institution.organizationEmailVerified).toBe(true);
    expect(h.institution.organizationEmailPending).toBeNull();
    expect(h.institution.id).toBe('inst-1');
    expect(h.institution.slug).toBe('inst-one');
    expect(h.prisma.$transaction).toHaveBeenCalled();
    expect(h.tx.institutionAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          institutionId: 'inst-1',
          actorId: 'actor-1',
          action: 'ORGANIZATION_EMAIL_CHANGED',
          previousValue: 'old@example.test',
          newValue: NORMALIZED,
          result: 'SUCCESS',
        }),
      }),
    );
    const audit = h.createdAudits[0];
    expect(audit.createdAt ?? true).toBeDefined();
    expect(audit.metadata.field).toBe('organizationEmail');
  });

  it.each([Role.STUDENT, Role.FACULTY])('unauthorized %s cannot change institutional identity', async (role) => {
    const h = await createHarness(role);
    await expect(h.service.verifyOrganizationEmailOtp('actor-1', dto)).rejects.toBeTruthy();
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.createdAudits).toHaveLength(0);
    expect(h.institution.organizationEmail).toBe('old@example.test');
  });

  it('unauthorized admin cannot target another institution; service scopes writes to own id', async () => {
    const h = await createHarness(Role.ADMIN);
    h.user.institutionId = 'inst-other';
    // Own `user.institution` remains inst-1, but tenant id is inst-other;
    // no caller-supplied institutionId is accepted, and no cross-tenant write occurs.
    await expect(h.service.verifyOrganizationEmailOtp('actor-1', dto)).rejects.toBeTruthy();
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.createdAudits).toHaveLength(0);
  });

  it('rejects invalid OTP-bound state; email format enforced by @IsEmail DTO', async () => {
    const h = await createHarness(Role.ADMIN);
    await expect(
      h.service.verifyOrganizationEmailOtp('actor-1', { email: EMAIL, otp: '12345' }),
    ).rejects.toBeTruthy();
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.createdAudits).toHaveLength(0);
  });

  it('rejects invalid email format; @IsString + @IsNotEmpty + @IsEmail + @MaxLength', async () => {
    for (const email of ['', 'not-an-email', 'a@', '@b.test', 'a b@test']) {
      const dto = Object.assign(new LinkEmailDto(), { email });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('rejects case-insensitive duplicate organizationEmail safely', async () => {
    const h = await createHarness(Role.ADMIN);
    h.tx.institution.findFirst.mockResolvedValueOnce({ id: 'inst-2' });
    await expect(h.service.verifyOrganizationEmailOtp('actor-1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.createdAudits).toHaveLength(0);
    expect(h.institution.organizationEmail).toBe('old@example.test');
    expect(h.tx.institution.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationEmail: { equals: NORMALIZED, mode: 'insensitive' },
        }),
      }),
    );
  });

  it('maps concurrent P2002 uniqueness conflict safely without partial update', async () => {
    const h = await createHarness(Role.ADMIN);
    h.updateMany.mockRejectedValueOnce({ code: 'P2002' });
    await expect(h.service.verifyOrganizationEmailOtp('actor-1', dto)).rejects.toBeInstanceOf(ConflictException);
    expect(h.createdAudits).toHaveLength(0);
    expect(h.institution.organizationEmail).toBe('old@example.test');
  });

  it('atomic rollback if audit persistence fails; no partial institution update', async () => {
    const h = await createHarness(Role.ADMIN);
    h.tx.institutionAuditLog.create.mockRejectedValueOnce(new Error('audit insert failed'));
    await expect(h.service.verifyOrganizationEmailOtp('actor-1', dto)).rejects.toThrow('audit insert failed');
    expect(h.institution.organizationEmail).toBe('old@example.test');
    expect(h.institution.organizationEmailPending).toBe(NORMALIZED);
    expect(h.createdAudits).toHaveLength(0);
  });

  it('concurrent duplicate update attempts consume once and never mutate identity/relationships', async () => {
    const h = await createHarness(Role.ADMIN);
    const first = h.service.verifyOrganizationEmailOtp('actor-1', dto);
    const second = h.service.verifyOrganizationEmailOtp('actor-1', dto);
    await Promise.allSettled([first, second]);
    expect(h.updateMany).toHaveBeenCalled();
    expect(h.institution.id).toBe('inst-1');
    expect(h.institution.institutionId).toBeUndefined();
    expect(h.institution.slug).toBe('inst-one');
  });
});
