import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import {
  StudentStatusResponseDto,
  CourseAttendance,
  CourseGrade,
  PendingAssessmentDto,
} from './dto/student-status.dto';

@Injectable()
export class StudentService {
  constructor(private prisma: PrismaService) {}

  async getStudentStatus(
    studentId?: string,
    userProfile?: any,
  ): Promise<StudentStatusResponseDto> {
    const activeStudentId = studentId || userProfile?.userId || userProfile?.sub;
    const institutionId = userProfile?.institutionId;
    if (!activeStudentId || !institutionId) {
      throw new ForbiddenException('تعذر تحديد هوية الطالب من الجلسة الحالية');
    }

    const student = await this.prisma.user.findFirst({
      where: { id: activeStudentId, institutionId },
      select: { id: true, name: true, email: true },
    });
    if (!student) {
      throw new NotFoundException('الطالب غير موجود في هذه المؤسسة');
    }

    const enrollments = await this.prisma.enrollment.findMany({
      where: { studentId: activeStudentId, institutionId },
      select: { courseId: true },
    });
    const courseIds = enrollments.map((enrollment) => enrollment.courseId);

    const courses = courseIds.length
      ? await this.prisma.course.findMany({
          where: { id: { in: courseIds }, institutionId },
          select: { id: true, name: true, code: true },
        })
      : [];

    // Students without enrollments have no course-scoped records to read; skip
    // those queries entirely instead of issuing `in: []` round trips.
    const emptyRows: Array<Array<Record<string, any>>> = [[], [], [], []];
    const [attendanceRecords, gradesRecords, assessmentsRecords, submissions] =
      courseIds.length
        ? await Promise.all([
            this.prisma.attendanceRecord.findMany({
              where: {
                studentId: activeStudentId,
                institutionId,
                courseId: { in: courseIds },
              },
              select: { courseId: true, status: true },
            }),
            this.prisma.grade.findMany({
              where: {
                studentId: activeStudentId,
                institutionId,
                courseId: { in: courseIds },
              },
              select: {
                courseId: true,
                title: true,
                score: true,
                maxScore: true,
              },
            }),
            this.prisma.assessment.findMany({
              where: {
                institutionId,
                courseId: { in: courseIds },
                OR: [{ studentId: activeStudentId }, { studentId: null }],
              },
              select: {
                id: true,
                courseId: true,
                title: true,
                dueDate: true,
              },
            }),
            this.prisma.submission.findMany({
              where: { studentId: activeStudentId, institutionId },
              select: { assessmentId: true },
            }),
          ])
        : emptyRows;

    const attendances: CourseAttendance[] = courses.map((course) => {
      const records = attendanceRecords.filter((r) => r.courseId === course.id);
      const totalSessions = records.length;
      const presentCount = records.filter((r) => r.status === 'PRESENT').length;
      const absentCount = records.filter((r) => r.status === 'ABSENT').length;
      const lateCount = records.filter((r) => r.status === 'LATE').length;
      const attendancePercentage = totalSessions
        ? Math.round(((presentCount + 0.5 * lateCount) / totalSessions) * 100)
        : 0;
      return {
        courseId: course.id,
        courseName: course.name,
        courseCode: course.code,
        totalSessions,
        presentCount,
        absentCount,
        lateCount,
        attendancePercentage,
      };
    });

    const grades: CourseGrade[] = courses.map((course) => {
      const items = gradesRecords
        .filter((grade) => grade.courseId === course.id)
        .map((grade) => ({
          title: grade.title,
          score: grade.score,
          maxScore: grade.maxScore,
          percentage: grade.maxScore
            ? Math.round((grade.score / grade.maxScore) * 100)
            : 0,
        }));
      const averageScore = items.length
        ? Math.round(items.reduce((sum, item) => sum + item.percentage, 0) / items.length)
        : 0;
      return {
        courseId: course.id,
        courseName: course.name,
        courseCode: course.code,
        averageScore,
        letterGrade: this.calculateLetterGrade(averageScore),
        gradeItems: items,
      };
    });

    const submittedIds = new Set(submissions.map((s) => s.assessmentId));
    const courseNames = new Map(courses.map((c) => [c.id, c.name]));
    const pendingAssessments: PendingAssessmentDto[] = assessmentsRecords
      .filter((assessment) => !submittedIds.has(assessment.id))
      .map((assessment) => ({
        id: assessment.id,
        courseName: courseNames.get(assessment.courseId) ?? 'مادة دراسية',
        title: assessment.title,
        dueDate: new Date(assessment.dueDate).toISOString().split('T')[0],
        daysRemaining: Math.max(
          0,
          Math.ceil(
            (new Date(assessment.dueDate).getTime() - Date.now()) /
              (1000 * 3600 * 24),
          ),
        ),
        isSubmitted: false,
      }));

    const overallGpa = grades.length
      ? Math.min(
          4,
          Math.round(
            (grades.reduce((sum, grade) => sum + grade.averageScore, 0) /
              grades.length /
              25) *
              100,
          ) / 100,
        )
      : 0;

    return {
      studentName: student.name,
      studentEmail: student.email,
      totalAttendancePercentage: attendances.length
        ? Math.round(
            attendances.reduce((sum, a) => sum + a.attendancePercentage, 0) /
              attendances.length,
          )
        : 0,
      totalCoursesCount: courses.length,
      overallGpa,
      attendances,
      grades,
      pendingAssessments,
    };
  }

  private calculateLetterGrade(score: number): string {
    if (score >= 95) return 'A+';
    if (score >= 90) return 'A';
    if (score >= 85) return 'B+';
    if (score >= 80) return 'B';
    if (score >= 75) return 'C+';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'F';
  }
}
