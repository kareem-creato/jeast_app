import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import {
  CreateFacultyAccountDto,
  CreateStudentAccountDto,
} from './dto/create-institution-account.dto';
import { InstitutionAccountsService } from './institution-accounts.service';

describe('InstitutionAccountsService', () => {
  const actor = {
    userId: 'admin-a',
    institutionId: 'institution-a',
    role: Role.ADMIN,
  };
  const validPassword = 'StrongPassword123!';
  const facultyDto: CreateFacultyAccountDto = {
    name: 'د. أحمد محمود',
    username: 'ahmed.mahmoud',
    email: 'ahmed@example.test',
    password: validPassword,
    academicTitle: 'أستاذ دكتور',
  };
  const studentDto: CreateStudentAccountDto = {
    name: 'خالد عبد الله',
    username: 'khaled.abdullah',
    email: 'khaled@example.test',
    password: validPassword,
    departmentId: 'department-a',
    academicLevelId: 'level-a',
  };

  const tx = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    credentialEmailJob: {
      create: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
    },
    department: { findFirst: jest.fn() },
    academicLevel: { findFirst: jest.fn() },
    accountAuditLog: { create: jest.fn() },
    trustedDevice: { updateMany: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  let nextUserId = 0;
  const prisma = {
    user: { findFirst: jest.fn() },
    institution: { findUnique: jest.fn() },
    credentialEmailJob: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const email = { sendAccountCredentialsEmail: jest.fn() };
  let service: InstitutionAccountsService;

  const withTenant = <T>(who: typeof actor, callback: () => T): T =>
    TenantContextService.runWithTenant(
      { institutionId: who.institutionId, userId: who.userId },
      callback,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = 'a'.repeat(64);
    nextUserId = 0;
    tx.user.findMany.mockResolvedValue([]);
    tx.user.findFirst.mockResolvedValue(null);
    tx.user.updateMany.mockResolvedValue({ count: 1 });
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
    tx.academicLevel.findFirst.mockResolvedValue({
      id: studentDto.academicLevelId,
    });
    tx.accountAuditLog.create.mockResolvedValue({ id: 'audit-1' });
    tx.trustedDevice.updateMany.mockResolvedValue({ count: 0 });
    tx.$queryRaw.mockImplementation(
      (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join('?');
        if (sql.includes('INSERT INTO "users"')) {
          return Promise.resolve([
            {
              id: values[0],
              name: values[1],
              email: values[2],
              role: values[4],
              status: values[5],
              institutionId: values[6],
              departmentId: values[8],
              academicLevelId: values[9],
              academicTitle: values[10],
              accountCode: null,
              mustChangePassword: true,
            },
          ]);
        }
        return Promise.resolve([{ id: 'code-row-1', code: 'A1b2C3d4E5' }]);
      },
    );
    prisma.$transaction.mockImplementation(
      (callback: (transaction: any) => unknown) => callback(tx),
    );
    prisma.institution.findUnique.mockResolvedValue({
      name: 'Test Institution',
    });
    const jobs = new Map<string, any>();
    let nextJobId = 0;
    const createJob = ({ data }: any) => {
      const job = {
        id: `mail-job-${++nextJobId}`,
        ...data,
        status: data.status ?? 'pending',
        attemptCount: 0,
      };
      jobs.set(job.id, job);
      return Promise.resolve(job);
    };
    prisma.credentialEmailJob.create.mockImplementation(createJob);
    tx.credentialEmailJob.create.mockImplementation(createJob);
    tx.credentialEmailJob.updateMany.mockResolvedValue({ count: 0 });
    prisma.credentialEmailJob.findFirst.mockImplementation(({ where }: any) => {
      const matching = [...jobs.values()].filter(
        (job) => job.accountId === where.accountId,
      );
      return Promise.resolve(matching[matching.length - 1]);
    });
    tx.credentialEmailJob.findFirst.mockImplementation(({ where }: any) =>
      prisma.credentialEmailJob.findFirst({ where }),
    );
    prisma.credentialEmailJob.findUnique.mockImplementation(({ where }: any) =>
      Promise.resolve(jobs.get(where.id)),
    );
    prisma.credentialEmailJob.update.mockImplementation(
      ({ where, data }: any) => {
        const job = jobs.get(where.id);
        for (const [key, value] of Object.entries(data))
          job[key] =
            typeof value === 'object' && value !== null && 'increment' in value
              ? job[key] + (value as any).increment
              : value;
        return Promise.resolve(job);
      },
    );
    email.sendAccountCredentialsEmail.mockResolvedValue(undefined);
    service = new InstitutionAccountsService(prisma as any, email as any);
  });

  it('creates faculty and student accounts with fixed roles, scoped institution, generated code, audit, and forced password change', async () => {
    const faculty = await withTenant(actor, () =>
      service.createFacultyAccount(facultyDto, actor),
    );
    const student = await withTenant(actor, () =>
      service.createStudentAccount(studentDto, actor),
    );

    expect(faculty).toMatchObject({
      requiresConfirmation: false,
      user: {
        name: facultyDto.name,
        username: facultyDto.username,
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
    expect(userInsertCalls[0][11]).toBe(facultyDto.academicTitle);
    expect(await bcrypt.compare(validPassword, userInsertCalls[0][4])).toBe(
      true,
    );
    expect(userInsertCalls[0][4]).not.toBe(validPassword);
    expect(userInsertCalls[1][5]).toBe(Role.STUDENT);
    expect(userInsertCalls[1][7]).toBe(actor.institutionId);
    expect(userInsertCalls[1][9]).toBe(studentDto.departmentId);
    expect(userInsertCalls[1][10]).toBe(studentDto.academicLevelId);

    const accountCodeUpdates = tx.$executeRaw.mock.calls.filter((call: any[]) =>
      call[0].join('?').includes('UPDATE "users" SET "accountCode"'),
    );
    expect(accountCodeUpdates).toHaveLength(2);
    for (const call of accountCodeUpdates) {
      expect(call[0].join('?')).toContain('"institutionId" = ?');
      expect(call.slice(1)).toContain(actor.institutionId);
    }

    expect(tx.user.create).not.toHaveBeenCalled();
    expect(tx.accountAuditLog.create).toHaveBeenCalledTimes(2);
    expect(tx.accountAuditLog.create.mock.calls[0][0].data).toMatchObject({
      institutionId: actor.institutionId,
      actorId: actor.userId,
      action: 'ACCOUNT_CREATED_FACULTY',
    });
    expect(
      JSON.stringify({
        faculty,
        student,
        audit: tx.accountAuditLog.create.mock.calls,
      }),
    ).not.toContain(validPassword);
  });

  it('retries credential email delivery, marks sent, and never returns the raw password', async () => {
    email.sendAccountCredentialsEmail
      .mockRejectedValueOnce(new Error('smtp unavailable'))
      .mockResolvedValueOnce(undefined);
    const result = await withTenant(actor, () =>
      service.createFacultyAccount(facultyDto, actor),
    );
    expect(result).toMatchObject({ emailDelivery: 'sent' });
    expect(email.sendAccountCredentialsEmail).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(result)).not.toContain(validPassword);
  });

  it('clears the encrypted credential payload after the third failed delivery attempt', async () => {
    email.sendAccountCredentialsEmail.mockRejectedValue(
      new Error('mock smtp unavailable'),
    );
    const result = await withTenant(actor, () =>
      service.createFacultyAccount(facultyDto, actor),
    );
    const job =
      await prisma.credentialEmailJob.findFirst.mock.results[0]?.value;

    expect(result.emailDelivery).toBe('failed');
    expect(email.sendAccountCredentialsEmail).toHaveBeenCalledTimes(3);
    expect(job).toMatchObject({
      status: 'failed',
      attemptCount: 3,
      encryptedSecret: '',
      iv: '',
      authTag: '',
    });
    expect(JSON.stringify(job)).not.toContain(validPassword);
  });

  it('creates the account with failed email status when encryption key is unavailable', async () => {
    const oldKey = process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
    delete process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
    try {
      const result = await withTenant(actor, () =>
        service.createFacultyAccount(facultyDto, actor),
      );
      expect(result).toMatchObject({
        requiresConfirmation: false,
        emailDelivery: 'failed',
      });
      expect(email.sendAccountCredentialsEmail).not.toHaveBeenCalled();
      expect(JSON.stringify(result)).not.toContain(validPassword);
    } finally {
      if (oldKey === undefined)
        delete process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY;
      else process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY = oldKey;
    }
  });

  it('reports malformed and oversized CSV without processing any row', async () => {
    await expect(
      withTenant(actor, () =>
        service.importAccountsCsv(
          'name,email,academicTitle,username,password\n"broken,broken@example.test,Title,user,StrongPassword123!',
          'faculty',
          false,
          actor,
        ),
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      withTenant(actor, () =>
        service.importAccountsCsv(
          'x'.repeat(1_048_577),
          'students',
          false,
          actor,
        ),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation for duplicate names during CSV import', async () => {
    const header = 'name,email,academicTitle,username,password';
    const row = (email: string, username: string) =>
      `Same Name,${email},Lecturer,${username},${validPassword}`;
    const result = await withTenant(actor, () =>
      service.importAccountsCsv(
        `${header}\n${row('one@example.test', 'same-one')}\n${row('two@example.test', 'same-two')}`,
        'faculty',
        false,
        actor,
      ),
    );
    expect(result.createdRows).toBe(1);
    expect(result.rows[1]).toMatchObject({ status: 'error', row: 3 });
    expect(JSON.stringify(result)).not.toContain(validPassword);
  });

  it('returns a row error for invalid CSV content and rejects non-admin bulk import/resend', async () => {
    const csv =
      'name,email,academicTitle,username,password\nInvalid User,not-an-email,Lecturer,invalid-user,StrongPassword123!';
    const report = await withTenant(actor, () =>
      service.importAccountsCsv(csv, 'faculty', false, actor),
    );
    expect(report).toMatchObject({
      totalRows: 1,
      createdRows: 0,
      rows: [{ row: 2, status: 'error' }],
    });
    const facultyActor = { ...actor, role: Role.FACULTY };
    await expect(
      service.importAccountsCsv(csv, 'faculty', false, facultyActor),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.resendCredentials('account-1', validPassword, facultyActor),
    ).rejects.toThrow(ForbiddenException);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('enforces the five resend limit per account', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'account-resend',
      name: 'Test User',
      username: 'test-user',
      email: 'resend@example.test',
      accountCode: 'A1b2C3d4E5',
      tokenVersion: 0,
    });
    for (let attempt = 0; attempt < 5; attempt++) {
      await withTenant(actor, () =>
        service.resendCredentials('account-resend', validPassword, actor),
      );
    }
    await expect(
      withTenant(actor, () =>
        service.resendCredentials('account-resend', validPassword, actor),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('serializes concurrent resend limit checks under the same account advisory lock', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'account-parallel',
      name: 'Test User',
      username: 'test-user',
      email: 'parallel@example.test',
      accountCode: 'A1b2C3d4E5',
      tokenVersion: 0,
    });
    jest
      .spyOn(service as any, 'hashPassword')
      .mockResolvedValue('bcrypt-test-hash');
    const contexts = new AsyncLocalStorage<Array<() => void>>();
    const lockTails = new Map<string, Promise<void>>();
    const originalQuery = tx.$queryRaw.getMockImplementation()!;
    tx.$queryRaw.mockImplementation(
      async (strings: TemplateStringsArray, ...values: any[]) => {
        if (strings.join('?').includes('pg_advisory_xact_lock')) {
          const lockKey = String(values[0]);
          const previous = lockTails.get(lockKey) ?? Promise.resolve();
          let unlock!: () => void;
          const gate = new Promise<void>((resolve) => {
            unlock = resolve;
          });
          lockTails.set(
            lockKey,
            previous.then(() => gate),
          );
          await previous;
          contexts.getStore()?.push(unlock);
          return [{ locked: true }];
        }
        return originalQuery(strings, ...values);
      },
    );
    prisma.$transaction.mockImplementation(
      (callback: (transaction: any) => Promise<unknown>) =>
        contexts.run([], async () => {
          try {
            return await callback(tx);
          } finally {
            for (const unlock of contexts.getStore()!.reverse()) unlock();
          }
        }),
    );

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        withTenant(actor, () =>
          service.resendCredentials('account-parallel', validPassword, actor),
        ),
      ),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(5);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(3);
    expect(
      tx.$queryRaw.mock.calls.filter(([strings]) =>
        strings.join('?').includes('pg_advisory_xact_lock'),
      ),
    ).toHaveLength(8);
  });

  it('returns matching names and requires explicit confirmation before creating a duplicate name', async () => {
    const duplicate = {
      id: 'existing-1',
      name: facultyDto.name,
      email: 'previous@example.test',
      role: Role.FACULTY,
    };
    tx.user.findMany.mockImplementation(({ where }: any) =>
      Promise.resolve(where.name ? [duplicate] : []),
    );

    const warning = await withTenant(actor, () =>
      service.createFacultyAccount(facultyDto, actor),
    );
    expect(warning).toEqual({
      requiresConfirmation: true,
      duplicateAccounts: [duplicate],
      duplicateEmailAccounts: [],
      requiresEmailConfirmation: false,
    });
    expect(tx.user.create).not.toHaveBeenCalled();

    const created = await withTenant(actor, () =>
      service.createFacultyAccount(
        { ...facultyDto, confirmDuplicate: true },
        actor,
      ),
    );
    expect(created.requiresConfirmation).toBe(false);
    expect(created.duplicateAccounts).toEqual([duplicate]);
    expect(
      tx.$queryRaw.mock.calls.filter((call: any[]) =>
        call[0].join('?').includes('INSERT INTO "users"'),
      ),
    ).toHaveLength(1);
  });

  it('rejects weak passwords before opening a transaction', async () => {
    await expect(
      withTenant(actor, () =>
        service.createFacultyAccount(
          { ...facultyDto, password: '123456' } as any,
          actor,
        ),
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('warns about a repeated personal email and allows creation after explicit confirmation', async () => {
    const matchingAccount = {
      id: 'existing-user',
      name: 'طالب سابق',
      email: facultyDto.email,
      role: Role.STUDENT,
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
      service.createFacultyAccount(
        { ...facultyDto, confirmDuplicateEmail: true },
        actor,
      ),
    );
    expect(created.requiresConfirmation).toBe(false);
    expect(created.user.email).toBe(facultyDto.email.toLowerCase());
  });

  it('rejects non-admin callers and a tenant context that differs from the verified actor', async () => {
    await expect(
      withTenant(actor, () =>
        service.createFacultyAccount(facultyDto, {
          ...actor,
          role: Role.FACULTY,
        }),
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      withTenant(actor, () =>
        service.createFacultyAccount(facultyDto, {
          ...actor,
          institutionId: 'institution-b',
        }),
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects department and account reads outside the current institution', async () => {
    tx.department.findFirst.mockResolvedValue(null);
    await expect(
      withTenant(actor, () => service.createStudentAccount(studentDto, actor)),
    ).rejects.toThrow(NotFoundException);
    expect(tx.user.create).not.toHaveBeenCalled();

    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      withTenant(actor, () =>
        service.getManagedAccount('account-from-b', actor),
      ),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ institutionId: actor.institutionId }),
      }),
    );
  });

  it('rejects client-supplied role, institution, or code fields at the DTO boundary', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const metadata = {
      type: 'body',
      metatype: CreateFacultyAccountDto,
      data: '',
    } as any;
    await expect(
      pipe.transform(
        {
          ...facultyDto,
          role: Role.ADMIN,
          institutionId: 'institution-b',
          code: 'client-code',
        },
        metadata,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
