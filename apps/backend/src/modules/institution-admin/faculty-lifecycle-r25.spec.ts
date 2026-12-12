import { ConflictException, ForbiddenException } from '@nestjs/common';
import { JoinRequestStatus, Role, UserStatus } from '@prisma/client';
import { InstitutionAdminService } from './institution-admin.service';

describe('R25 faculty lifecycle decisions', () => {
  const admin = {
    userId: 'admin-1',
    role: Role.ADMIN,
    institutionId: 'institution-1',
  };
  const faculty = {
    id: 'faculty-1',
    name: 'Faculty Example',
    email: 'shared@example.test',
    role: Role.FACULTY,
    status: UserStatus.PENDING_APPROVAL,
    institutionId: admin.institutionId,
  };
  const pendingRequest = {
    id: 'request-1',
    facultyId: faculty.id,
    institutionId: admin.institutionId,
    status: JoinRequestStatus.PENDING,
    requestedDepartmentIds: ['department-1'],
    requestedAcademicLevelIds: ['level-1'],
    requestedCourseIds: ['course-1'],
  };

  function createHarness(overrides: Record<string, any> = {}) {
    const tx: any = {
      user: {
        findFirst: jest.fn().mockResolvedValue(faculty),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          ...faculty,
          status: UserStatus.ACTIVE,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      facultyJoinRequest: {
        findFirst: jest.fn().mockResolvedValue(pendingRequest),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      department: {
        findMany: jest.fn().mockResolvedValue([{ id: 'department-1' }]),
      },
      academicLevel: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'level-1', departmentId: 'department-1' }]),
      },
      course: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'course-1',
            departmentId: 'department-1',
            academicLevelId: 'level-1',
          },
        ]),
      },
      facultyCourse: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      facultyDepartment: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      facultyAcademicLevel: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      institutionAuditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      institution: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({ name: 'Institution' }),
      },
      notificationOutbox: {
        create: jest.fn().mockResolvedValue({ id: 'notice-1' }),
      },
    };
    for (const [model, methods] of Object.entries(overrides.tx ?? {})) {
      tx[model] = { ...tx[model], ...methods };
    }
    const prisma: any = {
      $transaction: jest.fn((callback: (tx: any) => unknown) => callback(tx)),
    };
    return { tx, service: new InstitutionAdminService(prisma) };
  }

  it('requires an authenticated institution admin at the service boundary', async () => {
    const { service } = createHarness();
    await expect(
      service.rejectFaculty(faculty.id, { reason: 'Incomplete documents' }, {
        ...admin,
        role: Role.FACULTY,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects when no pending request exists and performs no decision writes', async () => {
    const { tx, service } = createHarness({
      tx: { facultyJoinRequest: { findFirst: jest.fn().mockResolvedValue(null) } },
    });
    await expect(
      service.rejectFaculty(faculty.id, { reason: 'Incomplete documents' }, admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.facultyJoinRequest.updateMany).not.toHaveBeenCalled();
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.institutionAuditLog.create).not.toHaveBeenCalled();
    expect(tx.notificationOutbox.create).not.toHaveBeenCalled();
  });

  it('rejects cross-institution targets before changing requests or accounts', async () => {
    const { tx, service } = createHarness({
      tx: {
        user: { findFirst: jest.fn().mockResolvedValue(null) },
      },
    });
    await expect(
      service.rejectFaculty('foreign-faculty', { reason: 'Incomplete documents' }, admin),
    ).rejects.toThrow();
    expect(tx.user.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'foreign-faculty',
        institutionId: admin.institutionId,
        role: Role.FACULTY,
      },
    });
    expect(tx.facultyJoinRequest.updateMany).not.toHaveBeenCalled();
    expect(tx.user.updateMany).not.toHaveBeenCalled();
  });

  it('atomically records rejection, token invalidation, audit, and safe outbox data', async () => {
    const { tx, service } = createHarness();
    const result = await service.rejectFaculty(
      faculty.id,
      { reason: 'Missing academic documents' },
      admin,
    );

    expect(result).toMatchObject({ success: true, facultyId: faculty.id });
    expect(tx.facultyJoinRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: pendingRequest.id,
          institutionId: admin.institutionId,
          status: JoinRequestStatus.PENDING,
        }),
        data: expect.objectContaining({ status: JoinRequestStatus.REJECTED }),
      }),
    );
    expect(tx.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: faculty.id,
          institutionId: admin.institutionId,
          status: UserStatus.PENDING_APPROVAL,
        }),
        data: {
          status: UserStatus.INACTIVE,
          tokenVersion: { increment: 1 },
        },
      }),
    );
    expect(tx.institutionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        institutionId: admin.institutionId,
        actorId: admin.userId,
        action: 'FACULTY_REJECTED',
        metadata: expect.objectContaining({
          targetFacultyId: faculty.id,
          decision: 'REJECTED',
          reason: 'Missing academic documents',
        }),
      }),
    });
    expect(tx.notificationOutbox.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'REJECTION',
        destination: faculty.email,
        payload: expect.objectContaining({
          facultyName: faculty.name,
          reason: 'Missing academic documents',
        }),
      }),
    });
    const serialized = JSON.stringify(tx.notificationOutbox.create.mock.calls[0][0]);
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('otp');
  });

  it('rejects a stale compare-and-swap decision without audit or notification', async () => {
    const { tx, service } = createHarness({
      tx: { facultyJoinRequest: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) } },
    });
    await expect(
      service.rejectFaculty(faculty.id, { reason: 'Incomplete documents' }, admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.institutionAuditLog.create).not.toHaveBeenCalled();
    expect(tx.notificationOutbox.create).not.toHaveBeenCalled();
  });

  it('does not queue a rejection notice when the audit insert fails', async () => {
    const { tx, service } = createHarness({
      tx: {
        institutionAuditLog: {
          create: jest.fn().mockRejectedValue(new Error('audit insert failed')),
        },
      },
    });
    await expect(
      service.rejectFaculty(faculty.id, { reason: 'Incomplete documents' }, admin),
    ).rejects.toThrow('audit insert failed');
    expect(tx.notificationOutbox.create).not.toHaveBeenCalled();
  });

  it('requires a pending request before approval', async () => {
    const { tx, service } = createHarness({
      tx: { facultyJoinRequest: { findFirst: jest.fn().mockResolvedValue(null) } },
    });
    await expect(service.approveFaculty(faculty.id, {}, admin)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(tx.institutionAuditLog.create).not.toHaveBeenCalled();
  });

  it('approves only the pending account/request and persists tenant-scoped assignments and audit', async () => {
    const { tx, service } = createHarness();

    const result = await service.approveFaculty(faculty.id, {}, admin);

    expect(result.faculty).toMatchObject({
      id: faculty.id,
      status: UserStatus.ACTIVE,
    });
    expect(tx.facultyJoinRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: pendingRequest.id,
          institutionId: admin.institutionId,
          status: JoinRequestStatus.PENDING,
        }),
        data: expect.objectContaining({ status: JoinRequestStatus.APPROVED }),
      }),
    );
    expect(tx.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: faculty.id,
          institutionId: admin.institutionId,
          role: Role.FACULTY,
          status: UserStatus.PENDING_APPROVAL,
        }),
        data: expect.objectContaining({
          status: UserStatus.ACTIVE,
          tokenVersion: { increment: 1 },
        }),
      }),
    );
    expect(tx.institutionAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        institutionId: admin.institutionId,
        actorId: admin.userId,
        action: 'FACULTY_APPROVED',
        metadata: expect.objectContaining({
          targetFacultyId: faculty.id,
          decision: 'APPROVED',
        }),
      }),
    });
    expect(tx.notificationOutbox.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'APPROVAL',
        targetAccountId: faculty.id,
        destination: faculty.email,
      }),
    });
  });
});
