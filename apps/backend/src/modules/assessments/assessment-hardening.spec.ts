import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AssessmentsService } from './assessments.service';
import {
  CreateAssessmentDto,
  GradeSubmissionDto,
  SubmitAssessmentDto,
} from './dto/assessments.dto';

describe('assessment hardening', () => {
  const institutionId = 'institution-1';

  function createPrismaMock() {
    return {
      facultyCourse: { findFirst: jest.fn().mockResolvedValue({ id: 'fc-1' }) },
      enrollment: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({ id: 'enrollment-1' }),
      },
      assessment: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      submission: {
        findFirst: jest.fn(),
        upsert: jest.fn().mockResolvedValue({ id: 'submission-1' }),
        update: jest.fn().mockResolvedValue({ id: 'submission-1' }),
      },
    };
  }

  it('blocks students from reading assessments for courses they are not enrolled in', async () => {
    const prisma = createPrismaMock();
    const service = new AssessmentsService(prisma as any);
    const student = {
      institutionId,
      userId: 'student-1',
      role: Role.STUDENT,
    };

    await expect(
      service.getCourseAssessments('course-1', student),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.enrollment.findFirst).toHaveBeenCalledWith({
      where: {
        studentId: 'student-1',
        courseId: 'course-1',
        institutionId,
      },
      select: { id: true },
    });
    expect(prisma.assessment.findMany).not.toHaveBeenCalled();
  });

  it('rejects empty assessment submissions before touching the database', async () => {
    const prisma = createPrismaMock();
    const service = new AssessmentsService(prisma as any);
    const dto = plainToInstance(SubmitAssessmentDto, {});

    await expect(
      service.submitAssessment('assessment-1', dto, {
        institutionId,
        userId: 'student-1',
        role: Role.STUDENT,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.assessment.findFirst).not.toHaveBeenCalled();
  });

  it('rejects negative grades without persisting them', async () => {
    const prisma = createPrismaMock();
    prisma.submission.findFirst.mockResolvedValue({
      id: 'submission-1',
      assessment: { courseId: 'course-1', maxScore: 100 },
    });
    const service = new AssessmentsService(prisma as any);

    await expect(
      service.gradeSubmission(
        'submission-1',
        { score: -1 },
        { institutionId, role: Role.ADMIN },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.submission.update).not.toHaveBeenCalled();
  });

  it('enforces score and maxScore bounds in DTO validation', () => {
    const grade = plainToInstance(GradeSubmissionDto, { score: -5 });
    const assessment = plainToInstance(CreateAssessmentDto, {
      title: 'Test',
      courseId: 'course-1',
      dueDate: '2026-12-31T00:00:00.000Z',
      maxScore: 20000,
    });

    expect(validateSync(grade)).not.toHaveLength(0);
    expect(validateSync(assessment)).not.toHaveLength(0);
  });
});
