import { ForbiddenException } from '@nestjs/common';
import { StudentService } from './student.service';

describe('StudentService real data only', () => {
  const user = {
    userId: 'student-1',
    institutionId: 'tenant-a',
  };

  it('requires an authenticated student identity and tenant', async () => {
    const service = new StudentService({} as any);
    await expect(service.getStudentStatus(undefined, {})).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('returns empty real collections instead of demo data and scopes every query', async () => {
    const prisma: any = {
      user: { findFirst: jest.fn().mockResolvedValue({
        id: 'student-1', name: 'Real Student', email: 'real@example.test',
      }) },
      enrollment: { findMany: jest.fn().mockResolvedValue([]) },
      course: { findMany: jest.fn() },
      attendanceRecord: { findMany: jest.fn() },
      grade: { findMany: jest.fn() },
      assessment: { findMany: jest.fn() },
      submission: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new StudentService(prisma);
    const result = await service.getStudentStatus(undefined, user);

    expect(result).toMatchObject({
      studentName: 'Real Student',
      totalCoursesCount: 0,
      totalAttendancePercentage: 0,
      overallGpa: 0,
      attendances: [],
      grades: [],
      pendingAssessments: [],
    });
    expect(prisma.course.findMany).not.toHaveBeenCalled();
    expect(prisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    expect(prisma.submission.findMany).not.toHaveBeenCalled();
  });
});
