import { BadRequestException, ForbiddenException, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { CreateFacultyAccountDto, CreateStudentAccountDto } from './dto/create-institution-account.dto';
import { InstitutionAccountsService } from './institution-accounts.service';

describe('InstitutionAccountsService', () => {
  const actor = { userId: 'admin-a', institutionId: 'institution-a', role: Role.ADMIN };
  const validPassword = 'StrongPassword123!';
  const facultyDto: CreateFacultyAccountDto = {
    name: 'د. أحمد محمود',
    email: 'ahmed@example.test',
    password: validPassword,
    academicTitle: 'أستاذ دكتور',
  };
  const studentDto: CreateStudentAccountDto = {
    name: 'خالد عبد الله',
    email: 'khaled@example.test',
    password: validPassword,
    departmentId: 'department-a',
    academicLevelId: 'level-a',
  };

  const tx = {
    user: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    department: { findFirst: jest.fn() },
    academicLevel: { findFirst: jest.fn() },
    accountAuditLog: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  let nextUserId = 0;
  const prisma = {
    user: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: InstitutionAccountsService;

  const withTenant = <T>(who: typeof actor, callback: () => T): T =>
    TenantContextService.runWithTenant(
      { institutionId: who.institutionId, userId: who.userId },
      callback,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    nextUserId = 0;
    tx.user.findMany.mockResolvedValue([]);
    tx.user.findFirst.mockResolvedValue(null);
    tx.user.create.mockImplementation(({ data, select }: any) => ({
      id: `account-${++nextUserId}`,
      name: data.name,
      email: data.email,
      role: data.role,
      status: data.status,
      institutionId: data.institutionId,
      departmentId: data.departmentId,
      academicLevelId: data.academicLevelId,
      academicTitle: data.academicTitle,
      accountCode: null,
      mustChangePassword: data.mustChangePassword,
      select,
    }));
    tx.user.update.mockImplementation(({ where, data }: any) => {
      const createCall = tx.user.create.mock.calls.find(
        (_call: any[], index: number) => `account-${index + 1}` === where.id,
      );
      const created = createCall?.[0].data;
      return {
        id: where.id,
        ...created,
        status: UserStatus.ACTIVE,
        accountCode: data.accountCode,
      };
    });
    tx.department.findFirst.mockResolvedValue({ id: studentDto.departmentId });
    tx.academicLevel.findFirst.mockResolvedValue({ id: studentDto.academicLevelId });
    tx.accountAuditLog.create.mockResolvedValue({ id: 'audit-1' });
    tx.$queryRaw.mockImplementation((strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join('?');
      if (sql.includes('INSERT INTO "users"')) {
        return Promise.resolve([{
          id: values[0], name: values[1], email: values[2], role: values[4], status: values[5],
          institutionId: values[6], departmentId: values[7], academicLevelId: values[8],
          academicTitle: values[9], accountCode: null, mustChangePassword: true,
        }]);
      }
      return Promise.resolve([{ id: 'code-row-1', code: 'A1b2C3d4E5' }]);
    });
    prisma.$transaction.mockImplementation((callback: (transaction: any) => unknown) => callback(tx));
    service = new InstitutionAccountsService(prisma as any);
  });

  it('creates faculty and student accounts with fixed roles, scoped institution, generated code, audit, and forced password change', async () => {
    const faculty = await withTenant(actor, () => service.createFacultyAccount(facultyDto, actor));
    const student = await withTenant(actor, () => service.createStudentAccount(studentDto, actor));

    expect(faculty).toMatchObject({
      requiresConfirmation: false,
      user: {
        name: facultyDto.name,
        username: facultyDto.name,
        role: Role.FACULTY,
        academicTitle: 'أستاذ دكتور',
        publicId: 'A1b2C3d4E5',
        mustChangePassword: true,
      },
    });
    expect(student).toMatchObject({
      requiresConfirmation: false,
      user: { role: Role.STUDENT },
    });
    const userInsertCalls = tx.$queryRaw.mock.calls.filter((call: any[]) =>
      call[0].join('?').includes('INSERT INTO "users"'),
    );
    expect(userInsertCalls).toHaveLength(2);
    expect(userInsertCalls[0][5]).toBe(Role.FACULTY);
    expect(userInsertCalls[0][7]).toBe(actor.institutionId);
    expect(userInsertCalls[0][10]).toBe(facultyDto.academicTitle);
    expect(await bcrypt.compare(validPassword, userInsertCalls[0][4])).toBe(true);
    expect(userInsertCalls[0][4]).not.toBe(validPassword);
    expect(userInsertCalls[1][5]).toBe(Role.STUDENT);
    expect(userInsertCalls[1][7]).toBe(actor.institutionId);
    expect(userInsertCalls[1][8]).toBe(studentDto.departmentId);
    expect(userInsertCalls[1][9]).toBe(studentDto.academicLevelId);
    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.accountAuditLog.create).toHaveBeenCalledTimes(2);
    expect(tx.accountAuditLog.create.mock.calls[0][0].data).toMatchObject({
      institutionId: actor.institutionId,
      actorId: actor.userId,
      action: 'ACCOUNT_CREATED_FACULTY',
    });
    expect(JSON.stringify({ faculty, student, audit: tx.accountAuditLog.create.mock.calls })).not.toContain(validPassword);
  });

  it('returns matching names and requires explicit confirmation before creating a duplicate name', async () => {
    const duplicate = { id: 'existing-1', name: facultyDto.name, email: 'previous@example.test', role: Role.FACULTY };
    tx.user.findMany.mockImplementation(({ where }: any) =>
      Promise.resolve(where.name ? [duplicate] : []),
    );

    const warning = await withTenant(actor, () => service.createFacultyAccount(facultyDto, actor));
    expect(warning).toEqual({
      requiresConfirmation: true,
      duplicateAccounts: [duplicate],
      duplicateEmailAccounts: [],
      requiresEmailConfirmation: false,
    });
    expect(tx.user.create).not.toHaveBeenCalled();

    const created = await withTenant(actor, () =>
      service.createFacultyAccount({ ...facultyDto, confirmDuplicate: true }, actor),
    );
    expect(created.requiresConfirmation).toBe(false);
    expect(created.duplicateAccounts).toEqual([duplicate]);
    expect(
      tx.$queryRaw.mock.calls.filter((call: any[]) => call[0].join('?').includes('INSERT INTO "users"')),
    ).toHaveLength(1);
  });

  it('rejects weak passwords before opening a transaction', async () => {
    await expect(
      withTenant(actor, () => service.createFacultyAccount({ ...facultyDto, password: '123456' } as any, actor)),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('warns about a repeated personal email and allows creation after explicit confirmation', async () => {
    const matchingAccount = {
      id: 'existing-user', name: 'طالب سابق', email: facultyDto.email, role: Role.STUDENT,
    };
    tx.user.findMany.mockImplementation(({ where }: any) =>
      Promise.resolve(where.email ? [matchingAccount] : []),
    );
    const warning = await withTenant(actor, () =>
      service.createFacultyAccount(facultyDto, actor),
    );
    expect(warning).toMatchObject({
      requiresConfirmation: true,
      requiresEmailConfirmation: true,
      duplicateEmailAccounts: [matchingAccount],
    });
    expect(tx.$queryRaw).not.toHaveBeenCalled();

    const created = await withTenant(actor, () =>
      service.createFacultyAccount({ ...facultyDto, confirmDuplicateEmail: true }, actor),
    );
    expect(created.requiresConfirmation).toBe(false);
    expect(created.user.email).toBe(facultyDto.email.toLowerCase());
  });

  it('rejects non-admin callers and a tenant context that differs from the verified actor', async () => {
    await expect(
      withTenant(actor, () => service.createFacultyAccount(facultyDto, { ...actor, role: Role.FACULTY })),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      withTenant(actor, () =>
        service.createFacultyAccount(facultyDto, { ...actor, institutionId: 'institution-b' }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects department and account reads outside the current institution', async () => {
    tx.department.findFirst.mockResolvedValue(null);
    await expect(withTenant(actor, () => service.createStudentAccount(studentDto, actor))).rejects.toThrow(
      NotFoundException,
    );
    expect(tx.user.create).not.toHaveBeenCalled();

    prisma.user.findFirst.mockResolvedValue(null);
    await expect(withTenant(actor, () => service.getManagedAccount('account-from-b', actor))).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ institutionId: actor.institutionId }) }),
    );
  });

  it('rejects client-supplied role, institution, or code fields at the DTO boundary', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata = { type: 'body', metatype: CreateFacultyAccountDto, data: '' } as any;
    await expect(
      pipe.transform(
        { ...facultyDto, role: Role.ADMIN, institutionId: 'institution-b', code: 'client-code' },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
