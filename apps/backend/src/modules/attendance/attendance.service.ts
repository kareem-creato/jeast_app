import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { MarkLectureAttendanceDto } from './dto/attendance.dto';
import { AttendanceStatus, Role } from '@prisma/client';

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Mark or Update Attendance Roster for a specific lecture (Faculty / Admin)
   */
  async markLectureAttendance(dto: MarkLectureAttendanceDto, user: any) {
    const institutionId = user.institutionId;
    if (!institutionId) {
      throw new ForbiddenException('تعذر تحديد المؤسسة من الجلسة الحالية');
    }

    const lecture = await this.prisma.lecture.findFirst({
      where: { id: dto.lectureId, institutionId },
      select: { id: true, courseId: true, startTime: true, endTime: true },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير مسجلة بمؤسستك');
    }

    await this.assertCourseAccess(lecture.courseId, user, true);

    const roster = dto.roster ?? [];
    if (!roster.length || roster.length > 500) {
      throw new BadRequestException('قائمة الحضور يجب أن تحتوي على 1 إلى 500 طالب');
    }

    const uniqueStudentIds = [...new Set(roster.map((item) => item.studentId))];
    if (uniqueStudentIds.length !== roster.length) {
      throw new BadRequestException('يوجد طالب مكرر في قائمة الحضور');
    }

    const enrollments = await this.prisma.enrollment.findMany({
      where: {
        institutionId,
        courseId: lecture.courseId,
        studentId: { in: uniqueStudentIds },
      },
      select: { studentId: true },
    });
    const enrolledIds = new Set(enrollments.map((e) => e.studentId));
    const unenrolled = uniqueStudentIds.filter((id) => !enrolledIds.has(id));
    if (unenrolled.length) {
      throw new BadRequestException(
        'بعض الطلاب غير مسجلين في مادة هذه المحاضرة أو ليسوا في مؤسستك',
      );
    }

    const durationMinutes =
      Math.round(
        (new Date(lecture.endTime).getTime() -
          new Date(lecture.startTime).getTime()) /
          60000,
      ) || 60;

    return this.prisma.$transaction(async (tx) => {
      // A roster save must not wipe QR check-ins and accumulated presence.
      // Upsert per student and mark the remaining enrolled students absent.
      await tx.attendanceRecord.updateMany({
        where: {
          lectureId: dto.lectureId,
          institutionId,
          studentId: { notIn: uniqueStudentIds },
          // A QR check-in is proof of presence. A partial roster save must not
          // silently convert it to an absence.
          status: { not: AttendanceStatus.PRESENT },
        },
        data: { status: AttendanceStatus.ABSENT },
      });

      for (const item of roster) {
        await tx.attendanceRecord.upsert({
          where: {
            lectureId_studentId: {
              lectureId: dto.lectureId,
              studentId: item.studentId,
            },
          },
          create: {
            studentId: item.studentId,
            courseId: lecture.courseId,
            lectureId: dto.lectureId,
            status: item.status,
            date: lecture.startTime,
            durationMinutes:
              item.status === AttendanceStatus.PRESENT ? durationMinutes : 0,
            institutionId,
          },
          // durationMinutes is engagement evidence from QR/heartbeat flow and
          // is never reset by a roster write.
          update: {
            status: item.status,
            date: lecture.startTime,
          },
        });
      }

      return {
        success: true,
        message: 'تم حفظ وتحديث كشف الحضور والغياب للمحاضرة بنجاح',
        lectureId: dto.lectureId,
        markedStudentsCount: roster.length,
      };
    });
  }

  /**
   * Get Roster & Attendance Records for a specific lecture
   */
  async getLectureAttendance(lectureId: string, user: any) {
    // Student attendance is personal data. Institution admins receive only
    // aggregate counts; a limited faculty roster still excludes email/avatar.
    const isAdmin = user.role === Role.ADMIN;
    if (!isAdmin && user.role !== Role.FACULTY) {
      throw new ForbiddenException('هذه البيانات متاحة للمدرسين والإدارة فقط');
    }
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id: lectureId, institutionId },
      include: { course: { select: { id: true, name: true, code: true } } },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }

    await this.assertCourseAccess(lecture.courseId, user, false);

    const attendanceRecords = await this.prisma.attendanceRecord.findMany({
      where: { lectureId, institutionId },
      select: { studentId: true, status: true },
    });

    const summary = {
      lectureId,
      lectureTitle: lecture.title,
      courseName: lecture.course?.name,
      courseCode: lecture.course?.code,
      totalRecordedCount: attendanceRecords.length,
      presentCount: attendanceRecords.filter(
        (r) => r.status === AttendanceStatus.PRESENT,
      ).length,
      absentCount: attendanceRecords.filter(
        (r) => r.status === AttendanceStatus.ABSENT,
      ).length,
      lateCount: attendanceRecords.filter(
        (r) => r.status === AttendanceStatus.LATE,
      ).length,
      excusedCount: attendanceRecords.filter(
        (r) => r.status === AttendanceStatus.EXCUSED,
      ).length,
    };

    if (isAdmin) return summary;

    const enrolledStudents = await this.prisma.enrollment.findMany({
      where: { courseId: lecture.courseId, institutionId },
      select: {
        student: {
          select: { id: true, name: true },
        },
      },
    });

    const attendanceMap = new Map(
      attendanceRecords.map((r) => [r.studentId, r.status]),
    );

    const roster = enrolledStudents.map((e) => ({
      studentId: e.student.id,
      studentName: e.student.name,
      status: attendanceMap.get(e.student.id) || AttendanceStatus.ABSENT,
    }));

    return {
      ...summary,
      totalEnrolledCount: roster.length,
      presentCount: roster.filter((r) => r.status === AttendanceStatus.PRESENT)
        .length,
      absentCount: roster.filter((r) => r.status === AttendanceStatus.ABSENT)
        .length,
      lateCount: roster.filter((r) => r.status === AttendanceStatus.LATE).length,
      excusedCount: roster.filter(
        (r) => r.status === AttendanceStatus.EXCUSED,
      ).length,
      roster,
    };
  }

  /**
   * Get Attendance breakdown for a student
   */
  async getStudentAttendanceSummary(studentId: string, user: any) {
    const institutionId = user.institutionId;
    if (user.role !== Role.STUDENT && user.role !== Role.FACULTY) {
      throw new ForbiddenException(
        'هذه البيانات الشخصية متاحة للطالب أو لعضو هيئة التدريس المكلف فقط',
      );
    }

    if (user.role === Role.STUDENT && (user.userId || user.sub) !== studentId) {
      throw new ForbiddenException('يمكنك عرض سجل حضورك فقط');
    }
    let assignedCourseIds: string[] | undefined;
    if (user.role === Role.FACULTY) {
      const assignments = await this.prisma.facultyCourse.findMany({
        where: { facultyId: user.userId || user.sub, institutionId },
        select: {
          courseId: true,
          isCourseLead: true,
          canViewStudentProgress: true,
        },
      });
      assignedCourseIds = assignments
        .filter(
          (assignment) =>
            assignment.isCourseLead || assignment.canViewStudentProgress,
        )
        .map((assignment) => assignment.courseId);
      if (!assignedCourseIds.length) {
        throw new ForbiddenException('لا تملك صلاحية عرض تقدم الطلاب');
      }
      const enrollment = await this.prisma.enrollment.findFirst({
        where: {
          studentId,
          institutionId,
          courseId: { in: assignedCourseIds },
        },
        select: { id: true },
      });
      if (!enrollment)
        throw new ForbiddenException('الطالب غير مسجل في أي مقرر مكلف به');
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where: {
        studentId,
        institutionId,
        ...(assignedCourseIds ? { courseId: { in: assignedCourseIds } } : {}),
      },
      include: {
        course: { select: { id: true, name: true, code: true } },
      },
      orderBy: { date: 'desc' },
    });

    const totalLecturesCount = records.length;
    const presentCount = records.filter((r) => r.status === 'PRESENT').length;
    const lateCount = records.filter((r) => r.status === 'LATE').length;
    const absentCount = records.filter((r) => r.status === 'ABSENT').length;
    const overallPercentage =
      totalLecturesCount > 0
        ? Math.round(
            ((presentCount + lateCount * 0.5) / totalLecturesCount) * 100,
          )
        : 100;

    return {
      studentId,
      totalLecturesCount,
      presentCount,
      lateCount,
      absentCount,
      overallPercentage,
      records,
    };
  }

  private async assertCourseAccess(
    courseId: string,
    user: any,
    allowMarking: boolean,
  ) {
    const institutionId = user.institutionId;
    if (user.role === Role.ADMIN) return;
    if (user.role === Role.FACULTY) {
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId, facultyId: user.userId || user.sub, institutionId },
      });
      if (!assignment)
        throw new ForbiddenException('غير مكلف بتدريس هذا المقرر');
      if (
        allowMarking &&
        !assignment.isCourseLead &&
        !assignment.canManageAttendance
      ) {
        throw new ForbiddenException(
          'لا تملك صلاحية تسجيل حضور الطلاب في هذا المقرر',
        );
      }
      if (
        !allowMarking &&
        !assignment.isCourseLead &&
        !assignment.canViewStudentProgress
      ) {
        throw new ForbiddenException(
          'لا تملك صلاحية عرض حضور الطلاب في هذا المقرر',
        );
      }
      return;
    }
    if (user.role === Role.STUDENT) {
      const enrollment = await this.prisma.enrollment.findFirst({
        where: {
          studentId: user.userId || user.sub,
          courseId,
          institutionId,
        },
        select: { id: true },
      });
      if (enrollment) return;
    }
    throw new ForbiddenException(
      'لا تملك صلاحية الوصول إلى سجل حضور هذا المقرر',
    );
  }
}
