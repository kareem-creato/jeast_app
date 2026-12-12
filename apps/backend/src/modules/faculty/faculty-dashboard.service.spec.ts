import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { FacultyDashboardService } from './faculty-dashboard.service';

describe('FacultyDashboardService course operations', () => {
  const user = {
    userId: 'faculty-1',
    institutionId: 'institution-1',
    role: Role.FACULTY,
  };

  it('returns per-student attendance and assignment completion from course records', async () => {
    const future = new Date(Date.now() + 86_400_000);
    const overdue = new Date(Date.now() - 86_400_000);
    const course: any = {
      id: 'course-1',
      name: 'مقرر تجريبي',
      code: 'CS-1',
      description: null,
      department: null,
      academicLevel: null,
      academicYear: null,
      facultyCourses: [
        {
          faculty: {
            id: 'faculty-1',
            name: 'مسؤول المقرر',
            email: 'lead@example.test',
          },
          createdAt: future,
          isCourseLead: true,
          canViewStudentProgress: true,
          canManageAttendance: true,
          canCreateAssessments: true,
          canGradeSubmissions: true,
        },
      ],
      enrollments: [
        {
          student: {
            id: 'student-1',
            name: 'طالب تجريبي',
            email: 'student@example.test',
            status: 'ACTIVE',
            avatarUrl: null,
          },
        },
      ],
      lectures: [],
      courseDocuments: [],
      assessments: [
        {
          id: 'assessment-1',
          title: 'الواجب الأول',
          maxScore: 20,
          dueDate: future,
          _count: { submissions: 1 },
        },
        {
          id: 'assessment-2',
          title: 'الواجب المتأخر',
          maxScore: 10,
          dueDate: overdue,
          _count: { submissions: 0 },
        },
      ],
    };
    const prisma: any = {
      facultyCourse: {
        findFirst: jest.fn().mockResolvedValue({
          isCourseLead: true,
          canViewStudentProgress: true,
        }),
      },
      course: { findFirst: jest.fn().mockResolvedValue(course) },
      lecture: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'lecture-1' }, { id: 'lecture-2' }]),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([
          { studentId: 'student-1', lectureId: 'lecture-1', status: 'PRESENT' },
          { studentId: 'student-1', lectureId: 'lecture-2', status: 'LATE' },
        ]),
      },
      submission: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'submission-1',
            studentId: 'student-1',
            assessmentId: 'assessment-1',
            status: 'GRADED',
            score: 18,
            submittedAt: future,
          },
        ]),
      },
    };
    const result = await new FacultyDashboardService(prisma).getCourseDetails(
      'course-1',
      user,
    );

    expect(result.students[0].attendance).toMatchObject({
      rate: 75,
      attended: 2,
      completedLecturesCount: 2,
    });
    expect(result.students[0].assignments).toEqual([
      expect.objectContaining({
        id: 'assessment-1',
        status: 'GRADED',
        score: 18,
      }),
      expect.objectContaining({ id: 'assessment-2', status: 'MISSING' }),
    ]);
  });

  it('allows only the course lead to update an assistant permission set', async () => {
    const prisma: any = {
      facultyCourse: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({ isCourseLead: true })
          .mockResolvedValueOnce({
            id: 'assignment-2',
            facultyId: 'faculty-2',
            isCourseLead: false,
          }),
        update: jest.fn().mockResolvedValue({
          facultyId: 'faculty-2',
          canViewStudentProgress: false,
          canManageAttendance: true,
          canCreateAssessments: false,
          canGradeSubmissions: false,
        }),
      },
    };
    const service = new FacultyDashboardService(prisma);
    const result = await service.updateCourseFacultyPermissions(
      'course-1',
      'faculty-2',
      {
        canViewStudentProgress: false,
        canCreateAssessments: false,
        canGradeSubmissions: false,
      },
      user,
    );

    expect(result).toMatchObject({
      success: true,
      facultyId: 'faculty-2',
      permissions: {
        canViewStudentProgress: false,
        canCreateAssessments: false,
      },
    });

    prisma.facultyCourse.findFirst.mockReset().mockResolvedValueOnce(null);
    await expect(
      service.updateCourseFacultyPermissions(
        'course-1',
        'faculty-2',
        { canViewStudentProgress: true },
        user,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
