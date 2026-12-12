import { ConflictException, ForbiddenException, NotFoundException, validate, ValidationPipe } from '@nestjs/common';
import { Role } from '@prisma/client';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { InstitutionAccountsService } from './institution-accounts.service';
import { UpdateAccountEmailDto } from './dto/update-account-email.dto';

const PASSWORD = 'StrongPassword123!';
const actor = { userId: 'admin-1', institutionId: 'inst-1', role: Role.ADMIN };
const student = {
  id: 'student-1',
  name: 'Student One',
  username: 'student.one',
  accountCode: 'STU-ONE',
  email: 'old@example.test',
};

function createHarness(target: any = { ...student }) {
  const audit = jest.fn(async ({ data }: any) => ({ id: 'audit-r24', createdAt: new Date(), ...data }));
  const updateMany = jest.fn(async () => ({ count: 1 }));
  const findFirst = jest.fn(async () => target);
  const updateCredential = jest.fn(async () => ({ count: 0 }));
  const createCredential = jest.fn(async ({ data }: any) => ({ id: 'job-1', status: 'pending', ...data }));
  const tx = {
    user: { findFirst, updateMany },
    institutionAuditLog: { create: audit },
    trustedDevice: { updateMany: jest.fn(async () => ({ count: 0 })) },
    accountAuditLog: { create: jest.fn(async () => ({ id: 'legacy-audit' })) },
    credentialEmailJob: { updateMany: updateCredential, create: createCredential },
  };
  const prisma: any = {
    institution: { findUnique: jest.fn(async () => ({ name: 'Institution One' })) },
    credentialEmailJob: { findUnique: jest.fn(async () => ({ status: 'pending' })) },
    $transaction: jest.fn(async (callback: any) => callback(tx)),
  };
  const service = new InstitutionAccountsService(prisma, { sendAccountCredentialsEmail: jest.fn() } as any);
  jest.spyOn(service as any, 'deliverCredentialJob').mockResolvedValue(undefined);
  return { service, prisma, tx, audit, updateMany, findFirst, target };
}

function call(h: ReturnType<typeof createHarness>, who: any = actor, accountId = student.id, email = 'new@example.test') {
  return TenantContextService.runWithTenant(
    { institutionId: who.institutionId, userId: who.userId },
    () => h.service.updatePersonalEmailAndResend(accountId, email, PASSWORD, who),
  );
}

describe('TASK 1D-R24 student personal email change', () => {
  beforeEach(() => {
    process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = 'a'.repeat(64);
  });

  it('authorized same-institution admin atomically updates + audits STUDENT; stable id and shared email', async () => {
    const h = createHarness();
    const result: any = await call(h, actor, student.id, ' Other@Example.Test ');
    expect(result.accountId).toBe('student-1');
    expect(h.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'student-1', institutionId: 'inst-1', role: Role.STUDENT }),
    }));
    expect(h.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'student-1', institutionId: 'inst-1', role: Role.STUDENT, email: 'old@example.test' },
      data: expect.objectContaining({ email: 'other@example.test', emailVerified: false, tokenVersion: { increment: 1 }, mustChangePassword: true }),
    }));
    expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        institutionId: 'inst-1', actorId: 'admin-1', action: 'STUDENT_PERSONAL_EMAIL_CHANGED',
        previousValue: 'old@example.test', newValue: 'other@example.test', result: 'SUCCESS',
        metadata: expect.objectContaining({ targetAccountId: 'student-1' }),
      }),
    }));
    expect(h.target.id).toBe('student-1');
  });

  it.each([Role.STUDENT, Role.FACULTY])('unauthorized %s cannot change student email', async (role) => {
    const h = createHarness();
    await expect(call(h, { ...actor, role })).rejects.toBeInstanceOf(ForbiddenException);
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it('cross-institution admin denied; target remains scoped to own institution', async () => {
    const h = createHarness();
    h.findFirst.mockResolvedValueOnce(null);
    await expect(call(h, actor, 'student-1', 'new@example.test')).rejects.toBeInstanceOf(NotFoundException);
    expect(h.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ institutionId: 'inst-1' }) }));
    expect(h.updateMany).not.toHaveBeenCalled();
    expect(h.audit).not.toHaveBeenCalled();
  });

  it('shared personal email accepted for different student; no email uniqueness', async () => {
    const a = createHarness({ ...student, id: 'student-a', email: 'old-a@example.test' });
    const b = createHarness({ ...student, id: 'student-b', email: 'old-b@example.test' });
    await call(a, actor, 'student-a', 'shared@example.test');
    await call(b, actor, 'student-b', 'SHARED@example.test');
    expect(a.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ email: 'shared@example.test' }) }));
    expect(b.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ email: 'shared@example.test' }) }));
  });

  it('audit failure rolls back update in same @transaction', async () => {
    const h = createHarness();
    h.audit.mockRejectedValueOnce(new Error('audit insert failed'));
    await expect(call(h)).rejects.toThrow('audit insert failed');
    expect(h.updateMany).toHaveBeenCalled();
    expect(h.prisma.$transaction).toHaveBeenCalled();
  });

  it('stale concurrent change count=0 -> Conflict; no audit', async () => {
    const h = createHarness();
    h.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(call(h)).rejects.toBeInstanceOf(ConflictException);
    expect(h.audit).not.toHaveBeenCalled();
  });

  it('two concurrent changes: stale request conflicts; only current-email CAS succeeds', async () => {
    const h = createHarness();
    let calls = 0;
    h.updateMany.mockImplementation(async () => ({ count: ++calls === 1 ? 1 : 0 }));
    const results = await Promise.allSettled([call(h, actor, student.id, 'a@example.test'), call(h, actor, student.id, 'b@example.test')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(h.audit).toHaveBeenCalledTimes(1);
  });

  it('invalid email rejected by @IsEmail; strict whitelisting remains', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const dto = Object.assign(new UpdateAccountEmailDto(), { email: 'not-an-email', password: PASSWORD });
    await expect(pipe.transform(dto, { type: 'body', metatype: UpdateAccountEmailDto })).rejects.toBeTruthy();
    const extra = Object.assign(new UpdateAccountEmailDto(), { email: 'new@example.test', password: PASSWORD, role: Role.ADMIN });
    await expect(pipe.transform(extra, { type: 'body', metatype: UpdateAccountEmailDto })).rejects.toBeTruthy();
  });

  it('OTP resend + token invalidation preserved', async () => {
    const h = createHarness();
    await call(h);
    expect(h.updateMany.mock.calls[0][0].data).toEqual(expect.objectContaining({ emailVerified: false, tokenVersion: { increment: 1 } }));
    expect(h.tx.trustedDevice.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { revokedAt: expect.any(Date) } }));
    expect(h.tx.credentialEmailJob.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ recipient: 'new@example.test' }) }));
  });
});
