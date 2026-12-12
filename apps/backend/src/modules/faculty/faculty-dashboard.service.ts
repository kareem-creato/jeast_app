import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';
import { FacultyApplicationStatusDto } from './dto/faculty-application-status.dto';

const DUMMY_APPLICATION_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(32).toString('hex'),
  12,
);

@Injectable()
export class FacultyDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOwnApplicationHistory(dto: FacultyApplicationStatusDto) {
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug.trim() },
      select: { id: true },
    });
    const accountCode = dto.accountCode.trim().toUpperCase();
    const faculty = institution
      ? await this.prisma.user.findFirst({
          where: {
            accountCode: { equals: accountCode, mode: 'insensitive' },
            institutionId: institution.id,
            role: Role.FACULTY,
          },
          select: {
            id: true,
            passwordHash: true,
            status: true,
            institutionId: true,
          },
        })
      : null;
    const passwordMatches = await bcrypt.compare(
      dto.password,
      faculty?.passwordHash ??
        DUMMY_APPLICATION_PASSWORD_HASH,
    );
    if (!faculty || !passwordMatches) {
      throw new UnauthorizedException('بيانات الحساب غير صحيحة');
    }

    const requests = await this.prisma.facultyJoinRequest.findMany({
      where: { facultyId: faculty.id, institutionId: faculty.institutionId },
      select: { id: true, status: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: 'desc' },
    });
    const decisions = await this.prisma.institutionAuditLog.findMany({
      where: {
        institutionId: faculty.institutionId,
        action: { in: ['FACULTY_APPROVED', 'FACULTY_REJECTED'] },
        metadata: { path: ['targetFacultyId'], equals: faculty.id },
      },
      select: { action: true, createdAt: true, metadata: true },
      orderBy: { createdAt: 'desc' },
    });
    const decisionByRequest = new Map<string, { at: Date; reason: string | null }>();
    for (const decision of decisions) {
      const metadata = decision.metadata as Record<string, unknown> | null;
      const requestId = metadata?.joinRequestId;
      if (typeof requestId !== 'string' || decisionByRequest.has(requestId)) continue;
      decisionByRequest.set(requestId, {
        at: decision.createdAt,
        reason:
          decision.action === 'FACULTY_REJECTED' &&
          typeof metadata?.reason === 'string'
            ? metadata.reason
            : null,
      });
    }

    const latest = requests[0];
    return {
      currentStatus: faculty.status,
      canReapply:
        faculty.status === 'INACTIVE' && latest?.status === 'REJECTED',
      applications: requests.map((request) => {
        const decision = decisionByRequest.get(request.id);
        return {
          id: request.id,
          status: request.status,
          submittedAt: request.createdAt,
          decidedAt:
            decision?.at ??
            (request.status === 'PENDING' ? null : request.updatedAt),
          rejectionReason: decision?.reason ?? null,
        };
      }),
    };
  }

  async updateCourseFacultyPermissions(
    courseId: string,
    targetFacultyId: string,
    dto: any,
    user: any,
  ) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;
    const leader = await this.prisma.facultyCourse.findFirst({
      where: { courseId, facultyId, institutionId, isCourseLead: true },
    });
    if (!leader) {
      throw new ForbiddenException(
        'إدارة صلاحيات فريق المقرر متاحة للدكتور المسؤول عن المادة فقط',
      );
    }
    const target = await this.prisma.facultyCourse.findFirst({
      where: { courseId, facultyId: targetFacultyId, institutionId },
    });
    if (!target) {
      throw new NotFoundException('عضو هيئة التدريس غير مكلف بهذا المقرر');
    }
    if (target.isCourseLead || targetFacultyId === facultyId) {
      throw new ForbiddenException(
        'لا يمكن تغيير صلاحيات الدكتور المسؤول عن المقرر',
      );
    }
    const update: Record<string, boolean> = {};
    for (const key of [
      'canViewStudentProgress',
      'canManageAttendance',
      'canCreateAssessments',
      'canGradeSubmissions',
    ]) {
      if (typeof dto[key] === 'boolean') update[key] = dto[key];
    }
    if (!Object.keys(update).length) {
      throw new ForbiddenException('لم يتم تحديد أي صلاحية لتحديثها');
    }
    const updated = await this.prisma.facultyCourse.update({
      where: { id: target.id },
      data: update,
    });
    return {
      success: true,
      facultyId: updated.facultyId,
      permissions: {
        canViewStudentProgress: updated.canViewStudentProgress,
        canCreateAssessments: updated.canCreateAssessments,
        canGradeSubmissions: updated.canGradeSubmissions,
      },
    };
  }

  /**
   * Get Faculty Dashboard Overview metrics
   */
  async getDashboardSummary(user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    const faculty = await this.prisma.user.findFirst({
      where: { id: facultyId, institutionId, role: Role.FACULTY },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        department: { select: { name: true } },
      },
    });

    if (!faculty) {
      throw new NotFoundException('حساب عضو هيئة التدريس غير موجود');
    }

    const assignedCourses = await this.prisma.facultyCourse.findMany({
      where: { facultyId, institutionId },
      include: {
        course: {
          select: {
            id: true,
            name: true,
            code: true,
            department: { select: { name: true } },
            academicLevel: { select: { name: true } },
            _count: {
              select: {
                enrollments: true,
                lectures: true,
                courseDocuments: true,
              },
            },
          },
        },
      },
    });

    const assignedDepartments = await this.prisma.facultyDepartment.findMany({
      where: { facultyId, institutionId },
      include: { department: { select: { id: true, name: true, code: true } } },
    });

    const assignedLevels = await this.prisma.facultyAcademicLevel.findMany({
      where: { facultyId, institutionId },
      include: {
        academicLevel: {
          select: {
            id: true,
            name: true,
            department: { select: { id: true, name: true } },
          },
        },
      },
    });

    const totalLecturesCount = await this.prisma.lecture.count({
      where: { facultyId, institutionId },
    });

    const upcomingLectures = await this.prisma.lecture.findMany({
      where: {
        facultyId,
        institutionId,
        startTime: { gte: new Date() },
      },
      include: { course: { select: { name: true, code: true } } },
      orderBy: { startTime: 'asc' },
      take: 5,
    });

    const pastLectures = await this.prisma.lecture.findMany({
      where: {
        facultyId,
        institutionId,
        startTime: { lt: new Date() },
      },
      include: { course: { select: { name: true, code: true } } },
      orderBy: { startTime: 'desc' },
      take: 5,
    });

    return {
      faculty: {
        id: faculty.id,
        name: faculty.name,
        email: faculty.email,
        avatarUrl: faculty.avatarUrl,
        departmentName: faculty.department?.name || 'غير محدد',
      },
      metrics: {
        assignedCoursesCount: assignedCourses.length,
        assignedDepartmentsCount: assignedDepartments.length,
        assignedLevelsCount: assignedLevels.length,
        totalLecturesCount,
      },
      assignedDepartments: assignedDepartments.map((d) => d.department),
      assignedLevels: assignedLevels.map((l) => l.academicLevel),
      courses: assignedCourses.map((c) => ({
        id: c.course.id,
        name: c.course.name,
        code: c.course.code,
        departmentName: c.course.department?.name,
        academicLevelName: c.course.academicLevel?.name,
        studentsCount: c.course._count.enrollments,
        lecturesCount: c.course._count.lectures,
        documentsCount: c.course._count.courseDocuments,
      })),
      upcomingLectures,
      pastLectures,
    };
  }

  /**
   * Get courses taught by Faculty
   */
  async getMyCourses(user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    const facultyCourses = await this.prisma.facultyCourse.findMany({
      where: { facultyId, institutionId },
      include: {
        course: {
          include: {
            department: { select: { id: true, name: true, code: true } },
            academicLevel: { select: { id: true, name: true } },
            academicYear: { select: { id: true, name: true } },
            _count: {
              select: {
                enrollments: true,
                lectures: true,
                courseDocuments: true,
                assessments: true,
              },
            },
          },
        },
      },
    });

    return facultyCourses.map((fc) => ({
      id: fc.course.id,
      name: fc.course.name,
      code: fc.course.code,
      description: fc.course.description,
      departmentName: fc.course.department?.name || 'عام',
      academicLevelName: fc.course.academicLevel?.name || 'عام',
      academicYearName: fc.course.academicYear?.name || 'غير محدد',
      enrolledStudentsCount: fc.course._count.enrollments,
      lecturesCount: fc.course._count.lectures,
      documentsCount: fc.course._count.courseDocuments,
      assessmentsCount: fc.course._count.assessments,
      assignedAt: fc.createdAt,
      isCourseLead: fc.isCourseLead,
      canCreateAssessments: fc.isCourseLead || fc.canCreateAssessments,
      canGradeSubmissions: fc.isCourseLead || fc.canGradeSubmissions,
      canViewStudentProgress: fc.isCourseLead || fc.canViewStudentProgress,
      canManageAttendance: fc.isCourseLead || fc.canManageAttendance,
    }));
  }

  /**
   * Get detailed Course View for Faculty
   */
  async getCourseDetails(courseId: string, user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    let facultyAssignment: any = null;
    if (user.role === Role.FACULTY) {
      facultyAssignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId, facultyId, institutionId },
      });
      if (!facultyAssignment) {
        throw new ForbiddenException(
          'غير مصرح لك بالوصول لبيانات هذا المقرر لعدم تكليفك بتدريسه',
        );
      }
    }

    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
      include: {
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
        facultyCourses: {
          include: {
            faculty: {
              select: { id: true, name: true, email: true },
            },
          },
        },
        enrollments: {
          include: {
            student: {
              select: {
                id: true,
                name: true,
                email: true,
                status: true,
                avatarUrl: true,
              },
            },
          },
        },
        lectures: {
          orderBy: { startTime: 'desc' },
          take: 10,
        },
        courseDocuments: {
          orderBy: { createdAt: 'desc' },
        },
        assessments: {
          include: {
            _count: { select: { submissions: true } },
          },
          orderBy: { dueDate: 'asc' },
        },
      },
    });

    if (!course) {
      throw new NotFoundException('المادة غير موجودة أو غير مسجلة بمؤسستك');
    }

    const completedLectures = await this.prisma.lecture.findMany({
      where: {
        courseId,
        institutionId,
        endTime: { lt: new Date() },
        status: { not: 'CANCELLED' },
      },
      select: { id: true },
    });
    const completedLectureIds = completedLectures.map((lecture) => lecture.id);
    const studentIds = course.enrollments.map(
      (enrollment) => enrollment.student.id,
    );
    const [attendanceRecords, submissions] = await Promise.all([
      completedLectureIds.length && studentIds.length
        ? this.prisma.attendanceRecord.findMany({
            where: {
              courseId,
              institutionId,
              lectureId: { in: completedLectureIds },
              studentId: { in: studentIds },
            },
            select: { studentId: true, lectureId: true, status: true },
          })
        : Promise.resolve([]),
      course.assessments.length && studentIds.length
        ? this.prisma.submission.findMany({
            where: {
              institutionId,
              assessmentId: {
                in: course.assessments.map((assessment) => assessment.id),
              },
              studentId: { in: studentIds },
            },
            select: {
              id: true,
              assessmentId: true,
              studentId: true,
              status: true,
              score: true,
              submittedAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const attendanceByStudent = new Map<string, Map<string, string>>();
    for (const record of attendanceRecords) {
      if (!record.lectureId) continue;
      const studentAttendance =
        attendanceByStudent.get(record.studentId) ?? new Map<string, string>();
      studentAttendance.set(record.lectureId, record.status);
      attendanceByStudent.set(record.studentId, studentAttendance);
    }
    const submissionByStudentAndAssessment = new Map<string, any>(
      submissions.map(
        (submission) =>
          [
            `${submission.studentId}:${submission.assessmentId}`,
            submission,
          ] as const,
      ),
    );
    const now = new Date();
    const students = course.enrollments.map((enrollment) => {
      const student = enrollment.student;
      const studentAttendance =
        attendanceByStudent.get(student.id) ?? new Map<string, string>();
      const presentCount = completedLectureIds.filter(
        (id) => studentAttendance.get(id) === 'PRESENT',
      ).length;
      const lateCount = completedLectureIds.filter(
        (id) => studentAttendance.get(id) === 'LATE',
      ).length;
      const attendanceRate = completedLectureIds.length
        ? Math.round(
            ((presentCount + lateCount * 0.5) / completedLectureIds.length) *
              100,
          )
        : null;
      const studentAssignments = course.assessments.map((assessment) => {
        const submission: any = submissionByStudentAndAssessment.get(
          `${student.id}:${assessment.id}`,
        );
        const overdue = new Date(assessment.dueDate) < now;
        return {
          id: assessment.id,
          title: assessment.title,
          dueDate: assessment.dueDate,
          status: submission?.status ?? (overdue ? 'MISSING' : 'PENDING'),
          submittedAt: submission?.submittedAt ?? null,
          score: submission?.score ?? null,
          maxScore: assessment.maxScore,
        };
      });
      return {
        ...student,
        attendance: {
          rate: attendanceRate,
          attended: presentCount + lateCount,
          completedLecturesCount: completedLectureIds.length,
        },
        assignments: studentAssignments,
        assignmentsSubmittedCount: studentAssignments.filter((assignment) =>
          ['SUBMITTED', 'LATE', 'GRADED'].includes(assignment.status),
        ).length,
        assignmentsMissingCount: studentAssignments.filter(
          (assignment) => assignment.status === 'MISSING',
        ).length,
      };
    });

    const assignedDoctors = course.facultyCourses
      .map((fc) => fc.faculty.name)
      .join('، ');

    return {
      id: course.id,
      name: course.name,
      code: course.code,
      description: course.description,
      departmentName: course.department?.name || 'عام',
      academicLevelName: course.academicLevel?.name || 'عام',
      academicYearName: course.academicYear?.name || 'غير محدد',
      assignedDoctors:
        assignedDoctors.length > 0 ? assignedDoctors : 'عضو هيئة تدريس',
      assignedFaculty: course.facultyCourses.map((fc) => ({
        id: fc.faculty.id,
        name: fc.faculty.name,
        email: fc.faculty.email,
        assignedAt: fc.createdAt,
        isCourseLead: fc.isCourseLead,
        permissions: {
          canViewStudentProgress: fc.isCourseLead || fc.canViewStudentProgress,
          canManageAttendance: fc.isCourseLead || fc.canManageAttendance,
          canCreateAssessments: fc.isCourseLead || fc.canCreateAssessments,
          canGradeSubmissions: fc.isCourseLead || fc.canGradeSubmissions,
        },
      })),
      myCourseRole:
        user.role === Role.FACULTY
          ? {
              isCourseLead: facultyAssignment.isCourseLead,
              permissions: {
                canViewStudentProgress:
                  facultyAssignment.isCourseLead ||
                  facultyAssignment.canViewStudentProgress,
                canManageAttendance:
                  facultyAssignment.isCourseLead ||
                  facultyAssignment.canManageAttendance,
                canCreateAssessments:
                  facultyAssignment.isCourseLead ||
                  facultyAssignment.canCreateAssessments,
                canGradeSubmissions:
                  facultyAssignment.isCourseLead ||
                  facultyAssignment.canGradeSubmissions,
              },
            }
          : null,
      studentsCount: course.enrollments.length,
      students:
        user.role === Role.ADMIN ||
        facultyAssignment?.isCourseLead ||
        facultyAssignment?.canViewStudentProgress
          ? students
          : [],
      studentsProgressRestricted:
        user.role === Role.FACULTY &&
        !facultyAssignment?.isCourseLead &&
        !facultyAssignment?.canViewStudentProgress,
      lectures: course.lectures.map((lec) => ({
        id: lec.id,
        title: lec.title,
        startTime: lec.startTime,
        endTime: lec.endTime,
        locationName: lec.locationName,
        type: lec.type,
        status: lec.status,
      })),
      documents: course.courseDocuments.map((doc) => ({
        id: doc.id,
        title: doc.title,
        fileUrl: doc.fileUrl,
        fileType: doc.fileType,
        createdAt: doc.createdAt,
      })),
      assessments: course.assessments.map((ass) => ({
        id: ass.id,
        title: ass.title,
        maxScore: ass.maxScore,
        dueDate: ass.dueDate,
        submissionsCount: ass._count.submissions,
      })),
      stats: {
        studentsCount: course.enrollments.length,
        lecturesCount: course.lectures.length,
        documentsCount: course.courseDocuments.length,
        assessmentsCount: course.assessments.length,
      },
    };
  }
}
