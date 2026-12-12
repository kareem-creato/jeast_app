import { BadRequestException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { InstitutionAdminService } from './institution-admin.service';

describe('InstitutionAdminService faculty assignments', () => {
  const admin = {
    userId: 'admin-1',
    institutionId: 'institution-1',
    role: Role.ADMIN,
  };
  const faculty = {
    id: 'faculty-1',
    institutionId: admin.institutionId,
    role: Role.FACULTY,
  };
  const dto = {
    departmentIds: ['department-1'],
    academicLevelIds: ['level-1'],
    courseIds: ['course-1'],
  };
  const tx = {
    department: { findMany: jest.fn() },
    academicLevel: { findMany: jest.fn() },
    course: { findMany: jest.fn() },
    facultyDepartment: { deleteMany: jest.fn(), createMany: jest.fn() },
    facultyAcademicLevel: { deleteMany: jest.fn(), createMany: jest.fn() },
    facultyCourse: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };
  const prisma = { user: { findUnique: jest.fn() }, $transaction: jest.fn() };
  let service: InstitutionAdminService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUnique.mockResolvedValue(faculty);
    prisma.$transaction.mockImplementation(
      (callback: (transaction: any) => unknown) => callback(tx),
    );
    tx.department.findMany.mockResolvedValue([{ id: 'department-1' }]);
    tx.academicLevel.findMany.mockResolvedValue([
      { id: 'level-1', departmentId: 'department-1' },
    ]);
    tx.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        departmentId: 'department-1',
        academicLevelId: 'level-1',
      },
    ]);
    tx.facultyCourse.findMany.mockResolvedValue([]);
    tx.facultyCourse.findFirst
      .mockReset()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'faculty-course-1' });
    tx.facultyCourse.update.mockResolvedValue({
      id: 'faculty-course-1',
      isCourseLead: true,
    });
    for (const model of [
      tx.facultyDepartment,
      tx.facultyAcademicLevel,
      tx.facultyCourse,
    ]) {
      model.deleteMany.mockResolvedValue({ count: 0 });
      model.createMany.mockResolvedValue({ count: 1 });
    }
    service = new InstitutionAdminService(prisma as any);
  });

  it('replaces department, cohort, and course assignments atomically within the admin institution', async () => {
    const result = await service.updateFacultyAssignments(
      'faculty-1',
      dto,
      admin,
    );

    expect(result).toMatchObject({
      success: true,
      facultyId: 'faculty-1',
      assignedDepartmentsCount: 1,
      assignedLevelsCount: 1,
      assignedCoursesCount: 1,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.facultyCourse.deleteMany).toHaveBeenCalledWith({
      where: { facultyId: 'faculty-1', institutionId: admin.institutionId },
    });
    expect(tx.facultyCourse.createMany).toHaveBeenCalledWith({
      data: [
        {
          facultyId: 'faculty-1',
          courseId: 'course-1',
          institutionId: admin.institutionId,
        },
      ],
    });
    expect(tx.facultyDepartment.createMany).toHaveBeenCalledWith({
      data: [
        {
          facultyId: 'faculty-1',
          departmentId: 'department-1',
          institutionId: admin.institutionId,
        },
      ],
    });
    expect(tx.facultyAcademicLevel.createMany).toHaveBeenCalledWith({
      data: [
        {
          facultyId: 'faculty-1',
          academicLevelId: 'level-1',
          institutionId: admin.institutionId,
        },
      ],
    });
  });

  it('rejects assignments that combine a course with a cohort from another department before deleting existing links', async () => {
    tx.course.findMany.mockResolvedValueOnce([
      {
        id: 'course-1',
        departmentId: 'department-2',
        academicLevelId: 'level-1',
      },
    ]);

    await expect(
      service.updateFacultyAssignments('faculty-1', dto, admin),
    ).rejects.toThrow(BadRequestException);

    expect(tx.facultyCourse.deleteMany).not.toHaveBeenCalled();
    expect(tx.facultyCourse.createMany).not.toHaveBeenCalled();
  });

  it('rejects a faculty record from a different institution before opening a write transaction', async () => {
    prisma.user.findUnique.mockResolvedValue({
      ...faculty,
      institutionId: 'other-institution',
    });

    await expect(
      service.updateFacultyAssignments('faculty-1', dto, admin),
    ).rejects.toThrow();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
