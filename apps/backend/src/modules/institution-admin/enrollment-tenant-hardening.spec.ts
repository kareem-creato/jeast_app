import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { InstitutionAdminService } from './institution-admin.service';
import { EnrollStudentCoursesDto } from './dto/institution-admin.dto';

describe('institution admin enrollment hardening', () => {
  const institutionId = 'institution-1';
  const admin = { institutionId, role: Role.ADMIN };

  function createPrismaMock(courseIds: string[] = ['course-1']) {
    const tx = {
      course: {
        findMany: jest
          .fn()
          .mockResolvedValue(courseIds.map((id) => ({ id }))),
      },
      enrollment: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'student-1' }) },
      enrollment: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(async (callback: (tx: any) => any) => callback(tx)),
    };
    return { prisma, tx };
  }

  it('rejects course ids that do not belong to the authenticated institution', async () => {
    const { prisma, tx } = createPrismaMock([]);
    const service = new InstitutionAdminService(prisma as any);

    await expect(
      service.enrollStudentInCourses(
        'student-1',
        { courseIds: ['foreign-course'] },
        admin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.course.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['foreign-course'] }, institutionId },
      select: { id: true },
    });
    expect(tx.enrollment.deleteMany).not.toHaveBeenCalled();
    expect(tx.enrollment.create).not.toHaveBeenCalled();
  });

  it('deduplicates verified course ids before replacing enrollments', async () => {
    const { prisma, tx } = createPrismaMock(['course-1', 'course-2']);
    const service = new InstitutionAdminService(prisma as any);

    const result = await service.enrollStudentInCourses(
      'student-1',
      { courseIds: ['course-1', 'course-2', 'course-1'] },
      admin,
    );

    expect(tx.enrollment.deleteMany).toHaveBeenCalledWith({
      where: { studentId: 'student-1', institutionId },
    });
    expect(tx.enrollment.create).toHaveBeenCalledTimes(2);
    expect(result.enrolledCount).toBe(2);
  });

  it('rejects enrollment reads for a student outside the institution', async () => {
    const { prisma } = createPrismaMock();
    prisma.user.findFirst.mockResolvedValue(null);
    const service = new InstitutionAdminService(prisma as any);

    await expect(
      service.getStudentEnrollments('foreign-student', admin),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.enrollment.findMany).not.toHaveBeenCalled();
  });

  it('validates that courseIds is a non-empty array of non-empty strings', () => {
    const empty = plainToInstance(EnrollStudentCoursesDto, { courseIds: [] });
    const invalidItem = plainToInstance(EnrollStudentCoursesDto, {
      courseIds: [''],
    });

    expect(validateSync(empty)).not.toHaveLength(0);
    expect(validateSync(invalidItem)).not.toHaveLength(0);
  });
});
