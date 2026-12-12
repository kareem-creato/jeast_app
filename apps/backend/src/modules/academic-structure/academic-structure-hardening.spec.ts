import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AcademicLevelsService } from './academic-levels.service';
import { AcademicYearsService } from './academic-years.service';
import { DepartmentsService } from './departments.service';
import { CreateAcademicLevelDto } from './dto/academic-level.dto';
import { UpdateDepartmentDto } from './dto/department.dto';

describe('academic structure hardening', () => {
  const institutionId = 'institution-1';
  const user = { institutionId };

  function createPrismaMock() {
    return {
      department: { findFirst: jest.fn(), findUnique: jest.fn() },
      academicLevel: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        delete: jest.fn(),
      },
      academicYear: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        delete: jest.fn(),
      },
      user: { count: jest.fn() },
      course: { count: jest.fn() },
      lecture: { count: jest.fn() },
      courseDocument: { count: jest.fn() },
      facultyAcademicLevel: { count: jest.fn() },
      assessment: { count: jest.fn() },
      facultyJoinRequest: { count: jest.fn() },
    };
  }

  it('rejects a department filter that does not belong to the authenticated institution', async () => {
    const prisma = createPrismaMock();
    prisma.department.findFirst.mockResolvedValue(null);
    const service = new AcademicLevelsService(prisma as any);

    await expect(
      service.getAcademicLevels(user, 'foreign-department'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.department.findFirst).toHaveBeenCalledWith({
      where: { id: 'foreign-department', institutionId },
      select: { id: true },
    });
    expect(prisma.academicLevel.findMany).not.toHaveBeenCalled();
  });

  it('uses the verified department id in the tenant-scoped level query', async () => {
    const prisma = createPrismaMock();
    prisma.department.findFirst.mockResolvedValue({ id: 'department-1' });
    prisma.academicLevel.findMany.mockResolvedValue([]);
    const service = new AcademicLevelsService(prisma as any);

    await service.getAcademicLevels(user, 'department-1');

    expect(prisma.academicLevel.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { institutionId, departmentId: 'department-1' },
      }),
    );
  });

  it('blocks deleting a level with dependent records and keeps counts tenant scoped', async () => {
    const prisma = createPrismaMock();
    prisma.academicLevel.findUnique.mockResolvedValue({
      id: 'level-1',
      institutionId,
      name: 'Level 1',
    });
    prisma.user.count.mockResolvedValue(0);
    prisma.course.count.mockResolvedValue(1);
    prisma.lecture.count.mockResolvedValue(0);
    prisma.courseDocument.count.mockResolvedValue(0);
    prisma.facultyAcademicLevel.count.mockResolvedValue(0);
    const service = new AcademicLevelsService(prisma as any);

    await expect(service.deleteAcademicLevel('level-1', user)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.course.count).toHaveBeenCalledWith({
      where: { academicLevelId: 'level-1', institutionId },
    });
    expect(prisma.academicLevel.delete).not.toHaveBeenCalled();
  });

  it('rejects academic years whose end precedes the start', async () => {
    const prisma = createPrismaMock();
    prisma.academicYear.findFirst.mockResolvedValue(null);
    const service = new AcademicYearsService(prisma as any);

    await expect(
      service.create(institutionId, {
        name: '2026',
        startDate: '2026-09-01T00:00:00.000Z',
        endDate: '2026-08-01T00:00:00.000Z',
        isCurrent: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.academicYear.create).not.toHaveBeenCalled();
  });

  it('rejects an academic year update that would invert the date range', async () => {
    const prisma = createPrismaMock();
    prisma.academicYear.findFirst.mockResolvedValue({
      id: 'year-1',
      institutionId,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-12-01T00:00:00.000Z'),
    });
    const service = new AcademicYearsService(prisma as any);

    await expect(
      service.update(institutionId, 'year-1', {
        startDate: '2027-01-01T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.academicYear.update).not.toHaveBeenCalled();
  });

  it('blocks deleting an academic year with dependent courses', async () => {
    const prisma = createPrismaMock();
    prisma.academicYear.findFirst.mockResolvedValue({
      id: 'year-1',
      institutionId,
    });
    prisma.course.count.mockResolvedValue(1);
    prisma.lecture.count.mockResolvedValue(0);
    prisma.assessment.count.mockResolvedValue(0);
    prisma.courseDocument.count.mockResolvedValue(0);
    prisma.facultyJoinRequest.count.mockResolvedValue(0);
    const service = new AcademicYearsService(prisma as any);

    await expect(service.remove(institutionId, 'year-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.academicYear.delete).not.toHaveBeenCalled();
  });

  it('validates orderIndex and non-empty names in academic structure DTOs', () => {
    const level = plainToInstance(CreateAcademicLevelDto, {
      departmentId: 'department-1',
      name: 'Level 1',
      orderIndex: 0,
    });
    const department = plainToInstance(UpdateDepartmentDto, { name: '' });

    expect(validateSync(level)).not.toHaveLength(0);
    expect(validateSync(department)).not.toHaveLength(0);
  });
});
