import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { MarkLectureAttendanceDto } from './dto/attendance.dto';
import { Role } from '@prisma/client';

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Mark or Update Attendance Roster for a specific lecture (Faculty / Admin)
   */
  async markLectureAttendance(dto: MarkLectureAttendanceDto, user: any) {
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id: dto.lectureId, institutionId },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير مسجلة بمؤسستك');
    }

    await this.assertCourseAccess(lecture.courseId, user, true);

    return this.prisma.$transaction(async (tx) => {
      await tx.attendanceRecord.deleteMany({
        where: { lectureId: dto.lectureId, institutionId },
      });

      const records: any[] = [];

      for (const item of dto.roster) {
        const record = await tx.attendanceRecord.create({
          data: {
            studentId: item.studentId,
            courseId: lecture.courseId,
            lectureId: dto.lectureId,
            status: item.status,
            date: lecture.startTime,
            durationMinutes: Math.round((new Date(lecture.endTime).getTime() - new Date(lecture.startTime).getTime()) / 60000) || 60,
            institutionId,
          },
        });
        records.push(record);
      }

      return {
        success: true,
        message: 'تم حفظ وتحديث كشف الحضور والغياب للمحاضرة بنجاح',
        lectureId: dto.lectureId,
        markedStudentsCount: records.length,
      };
    });
  }

  /**
   * Get Roster & Attendance Records for a specific lecture
   */
  async getLectureAttendance(lectureId: string, user: any) {
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id: lectureId, institutionId },
      include: { course: { select: { id: true, name: true, code: true } } },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }

    await this.assertCourseAccess(lecture.courseId, user, false);

    const enrolledStudents = await this.prisma.enrollment.findMany({
      where: { courseId: lecture.courseId, institutionId },
      include: {
        student: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
    });

    const attendanceRecords = await this.prisma.attendanceRecord.findMany({
      where: { lectureId, institutionId },
    });

    const attendanceMap = new Map(attendanceRecords.map((r) => [r.studentId, r.status]));

    const roster = enrolledStudents.map((e) => ({
      studentId: e.student.id,
      studentName: e.student.name,
      studentEmail: e.student.email,
      avatarUrl: e.student.avatarUrl,
      status: attendanceMap.get(e.student.id) || 'ABSENT',
    }));

    return {
      lectureId,
      lectureTitle: lecture.title,
      courseName: lecture.course?.name,
      courseCode: lecture.course?.code,
      totalEnrolledCount: roster.length,
      presentCount: roster.filter((r) => r.status === 'PRESENT').length,
      absentCount: roster.filter((r) => r.status === 'ABSENT').length,
      lateCount: roster.filter((r) => r.status === 'LATE').length,
      excusedCount: roster.filter((r) => r.status === 'EXCUSED').length,
      roster,
    };
  }

  /**
   * Get Attendance breakdown for a student
   */
  async getStudentAttendanceSummary(studentId: string, user: any) {
    const institutionId = user.institutionId;

    if (user.role === Role.STUDENT && (user.userId || user.sub) !== studentId) {
      throw new ForbiddenException('يمكنك عرض سجل حضورك فقط');
    }
    let assignedCourseIds: string[] | undefined;
    if (user.role === Role.FACULTY) {
      const assignments = await this.prisma.facultyCourse.findMany({
        where: { facultyId: user.userId || user.sub, institutionId },
        select: { courseId: true, isCourseLead: true, canViewStudentProgress: true },
      });
      assignedCourseIds = assignments
        .filter((assignment) => assignment.isCourseLead || assignment.canViewStudentProgress)
        .map((assignment) => assignment.courseId);
      if (!assignedCourseIds.length) {
        throw new ForbiddenException('لا تملك صلاحية عرض تقدم الطلاب');
      }
      const enrollment = await this.prisma.enrollment.findFirst({
        where: { studentId, institutionId, courseId: { in: assignedCourseIds } },
        select: { id: true },
      });
      if (!enrollment) throw new ForbiddenException('الطالب غير مسجل في أي مقرر مكلف به');
    }

    const records = await this.prisma.attendanceRecord.findMany({
      where: { studentId, institutionId, ...(assignedCourseIds ? { courseId: { in: assignedCourseIds } } : {}) },
      include: {
        course: { select: { id: true, name: true, code: true } },
      },
      orderBy: { date: 'desc' },
    });

    const totalLecturesCount = records.length;
    const presentCount = records.filter((r) => r.status === 'PRESENT').length;
    const lateCount = records.filter((r) => r.status === 'LATE').length;
    const absentCount = records.filter((r) => r.status === 'ABSENT').length;
    const overallPercentage = totalLecturesCount > 0 ? Math.round(((presentCount + lateCount * 0.5) / totalLecturesCount) * 100) : 100;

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

  private async assertCourseAccess(courseId: string, user: any, allowMarking: boolean) {
    const institutionId = user.institutionId;
    if (user.role === Role.ADMIN) return;
    if (user.role === Role.FACULTY) {
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId, facultyId: user.userId || user.sub, institutionId },
      });
      if (!assignment) throw new ForbiddenException('غير مكلف بتدريس هذا المقرر');
      if (allowMarking && !assignment.isCourseLead && !assignment.canManageAttendance) {
        throw new ForbiddenException('لا تملك صلاحية تسجيل حضور الطلاب في هذا المقرر');
      }
      if (!allowMarking && !assignment.isCourseLead && !assignment.canViewStudentProgress) {
        throw new ForbiddenException('لا تملك صلاحية عرض حضور الطلاب في هذا المقرر');
      }
      return;
    }
    if (user.role === Role.STUDENT) {
      const enrollment = await this.prisma.enrollment.findUnique({
        where: { studentId_courseId: { studentId: user.userId || user.sub, courseId } },
        select: { id: true },
      });
      if (enrollment) return;
    }
    throw new ForbiddenException('لا تملك صلاحية الوصول إلى سجل حضور هذا المقرر');
  }
}
