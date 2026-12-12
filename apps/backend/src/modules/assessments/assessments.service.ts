import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import {
  CreateAssessmentDto,
  SubmitAssessmentDto,
  GradeSubmissionDto,
} from './dto/assessments.dto';
import { Role, SubmissionStatus } from '@prisma/client';

@Injectable()
export class AssessmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create Assessment for Course (Faculty / Admin)
   */
  async createAssessment(dto: CreateAssessmentDto, user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    const course = await this.prisma.course.findFirst({
      where: { id: dto.courseId, institutionId },
    });

    if (!course) {
      throw new NotFoundException('المادة غير موجودة بمؤسستك');
    }

    if (user.role === Role.FACULTY) {
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId: dto.courseId, facultyId, institutionId },
      });
      if (!assignment) {
        throw new ForbiddenException(
          'غير مصرح لك بإنشاء تكليف لمقرر دراسي لست مكلفاً بتدريسه',
        );
      }
      if (!assignment.isCourseLead && !assignment.canCreateAssessments) {
        throw new ForbiddenException(
          'صلاحيتك لا تسمح بإنشاء تكليفات لهذا المقرر',
        );
      }
    }

    return this.prisma.assessment.create({
      data: {
        title: dto.title,
        description: dto.description,
        maxScore: dto.maxScore ?? 100,
        dueDate: new Date(dto.dueDate),
        courseId: dto.courseId,
        facultyId,
        academicYearId: course.academicYearId,
        institutionId,
      },
    });
  }

  /**
   * Get Faculty Assignments across assigned courses (with optional courseId filter)
   */
  async getFacultyAssessments(user: any, filterCourseId?: string) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    // Find all courses assigned to this faculty
    const assignedCourses = await this.prisma.facultyCourse.findMany({
      where: { facultyId, institutionId },
      select: { courseId: true },
    });
    const assignedCourseIds = assignedCourses.map((ac) => ac.courseId);

    if (assignedCourseIds.length === 0) {
      return [];
    }

    if (filterCourseId) {
      if (!assignedCourseIds.includes(filterCourseId)) {
        throw new ForbiddenException(
          'غير مصرح لك بالوصول لتكليفات هذا المقرر لعدم تكليفك بتدريسه',
        );
      }
    }

    const assessments = await this.prisma.assessment.findMany({
      where: {
        institutionId,
        courseId: filterCourseId ? filterCourseId : { in: assignedCourseIds },
      },
      include: {
        course: { select: { id: true, name: true, code: true } },
        academicYear: { select: { id: true, name: true } },
        _count: { select: { submissions: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    return assessments.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      maxScore: a.maxScore,
      dueDate: a.dueDate,
      courseId: a.courseId,
      courseName: a.course.name,
      courseCode: a.course.code,
      academicYearName: a.academicYear?.name || 'غير محدد',
      submissionsCount: a._count.submissions,
      createdAt: a.createdAt,
    }));
  }

  /**
   * Get single Assessment details with security checks
   */
  async getAssessmentDetails(id: string, user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    const assessment = await this.prisma.assessment.findFirst({
      where: { id, institutionId },
      include: {
        course: {
          select: { id: true, name: true, code: true, description: true },
        },
        faculty: { select: { id: true, name: true, email: true } },
        academicYear: { select: { id: true, name: true } },
        _count: { select: { submissions: true } },
      },
    });

    if (!assessment) {
      throw new NotFoundException('التكليف غير موجود أو غير متاح لمؤسستك');
    }

    if (user.role === Role.FACULTY) {
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId: assessment.courseId, facultyId, institutionId },
      });
      if (!assignment) {
        throw new ForbiddenException(
          'غير مصرح لك بالوصول لبيانات هذا التكليف لعدم تكليفك بتدريس المقرر',
        );
      }
    } else if (user.role === Role.STUDENT) {
      const enrollment = await this.prisma.enrollment.findUnique({
        where: {
          studentId_courseId: {
            studentId: facultyId,
            courseId: assessment.courseId,
          },
        },
      });
      if (!enrollment) {
        throw new ForbiddenException(
          'أنت غير مسجل في هذا المقرر لاستعراض تفاصيل التكليف',
        );
      }
    }

    return {
      id: assessment.id,
      title: assessment.title,
      description: assessment.description,
      maxScore: assessment.maxScore,
      dueDate: assessment.dueDate,
      courseId: assessment.courseId,
      courseName: assessment.course.name,
      courseCode: assessment.course.code,
      courseDescription: assessment.course.description,
      facultyName: assessment.faculty?.name || 'غير محدد',
      academicYearName: assessment.academicYear?.name || 'غير محدد',
      submissionsCount: assessment._count.submissions,
      createdAt: assessment.createdAt,
      updatedAt: assessment.updatedAt,
    };
  }

  /**
   * Get Assessments for Course
   */
  async getCourseAssessments(courseId: string, user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;
    const studentId = user.role === Role.STUDENT ? facultyId : null;

    if (user.role === Role.FACULTY) {
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId, facultyId, institutionId },
      });
      if (!assignment) {
        throw new ForbiddenException(
          'غير مصرح لك باستعراض تكليفات مقرر دراسي لست مكلفاً بتدريسه',
        );
      }
    }

    if (user.role === Role.STUDENT) {
      const enrollment = await this.prisma.enrollment.findFirst({
        where: { studentId, courseId, institutionId },
        select: { id: true },
      });
      if (!enrollment) {
        throw new ForbiddenException(
          'أنت غير مسجل في هذا المقرر لاستعراض تكليفاته',
        );
      }
    }

    const assessments = await this.prisma.assessment.findMany({
      where: { courseId, institutionId },
      include: {
        faculty: { select: { name: true } },
        submissions: studentId
          ? { where: { studentId } }
          : {
              select: { id: true, studentId: true, score: true, status: true },
            },
      },
      orderBy: { dueDate: 'asc' },
    });

    return assessments.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      maxScore: a.maxScore,
      dueDate: a.dueDate,
      facultyName: a.faculty?.name,
      submissionsCount: a.submissions.length,
      mySubmission: studentId ? a.submissions[0] || null : null,
    }));
  }

  /**
   * Submit Work for Assessment (Student)
   */
  async submitAssessment(
    assessmentId: string,
    dto: SubmitAssessmentDto,
    user: any,
  ) {
    const institutionId = user.institutionId;
    const studentId = user.userId || user.sub;

    if (!dto.fileUrl?.trim() && !dto.submissionText?.trim()) {
      throw new BadRequestException(
        'يرجى إرفاق ملف أو كتابة نص التسليم قبل الإرسال',
      );
    }

    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, institutionId },
    });

    if (!assessment) {
      throw new NotFoundException('التقييم المستهدف غير موجود');
    }

    const enrollment = await this.prisma.enrollment.findUnique({
      where: {
        studentId_courseId: {
          studentId,
          courseId: assessment.courseId,
        },
      },
    });

    if (!enrollment) {
      throw new ForbiddenException(
        'أنت غير مسجل في هذه المادة الدراسية لتقديم هذا التكليف',
      );
    }

    const isLate = new Date() > new Date(assessment.dueDate);

    return this.prisma.submission.upsert({
      where: {
        assessmentId_studentId: {
          assessmentId,
          studentId,
        },
      },
      create: {
        assessmentId,
        studentId,
        fileUrl: dto.fileUrl,
        submissionText: dto.submissionText,
        status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
        institutionId,
      },
      update: {
        fileUrl: dto.fileUrl,
        submissionText: dto.submissionText,
        submittedAt: new Date(),
        status: isLate ? SubmissionStatus.LATE : SubmissionStatus.SUBMITTED,
      },
    });
  }

  /**
   * Get Submissions list for Assessment (Faculty / Admin)
   */
  async getSubmissions(assessmentId: string, user: any) {
    const institutionId = user.institutionId;

    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, institutionId },
      include: { course: { select: { name: true } } },
    });

    if (!assessment) {
      throw new NotFoundException('التقييم غير موجود');
    }

    await this.assertFacultyCoursePermission(
      user,
      assessment.courseId,
      'canViewStudentProgress',
    );

    return this.prisma.submission.findMany({
      where: { assessmentId, institutionId },
      include: {
        student: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });
  }

  /**
   * Grade Student Submission (Faculty / Admin)
   */
  async gradeSubmission(
    submissionId: string,
    dto: GradeSubmissionDto,
    user: any,
  ) {
    const institutionId = user.institutionId;

    const submission = await this.prisma.submission.findFirst({
      where: { id: submissionId, institutionId },
      include: { assessment: true },
    });

    if (!submission) {
      throw new NotFoundException('تسليم الطالب غير موجود');
    }

    await this.assertFacultyCoursePermission(
      user,
      submission.assessment.courseId,
      'canGradeSubmissions',
    );

    if (!Number.isFinite(dto.score) || dto.score < 0) {
      throw new BadRequestException('الدرجة يجب أن تكون رقماً غير سالب');
    }
    if (dto.score > submission.assessment.maxScore) {
      throw new BadRequestException(
        `الدرجة لا يمكن أن تتجاوز النهاية العظمى (${submission.assessment.maxScore})`,
      );
    }

    const updated = await this.prisma.submission.update({
      where: { id: submissionId },
      data: {
        score: dto.score,
        feedback: dto.feedback,
        status: SubmissionStatus.GRADED,
      },
    });

    return {
      success: true,
      message: 'تم رصد ورصد درجة وتسليم الطالب بنجاح',
      submission: updated,
    };
  }

  private async assertFacultyCoursePermission(
    user: any,
    courseId: string,
    permission:
      'canViewStudentProgress' | 'canCreateAssessments' | 'canGradeSubmissions',
  ) {
    if (user.role !== Role.FACULTY) return;
    const assignment = await this.prisma.facultyCourse.findFirst({
      where: {
        courseId,
        facultyId: user.userId || user.sub,
        institutionId: user.institutionId,
      },
    });
    if (!assignment) {
      throw new ForbiddenException('غير مصرح لك بالوصول لهذا المقرر');
    }
    if (!assignment.isCourseLead && !assignment[permission]) {
      throw new ForbiddenException(
        'صلاحيتك لا تسمح بتنفيذ هذا الإجراء في المقرر',
      );
    }
  }
}
