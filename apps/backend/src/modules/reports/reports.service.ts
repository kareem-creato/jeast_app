import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { GenerateCohortReportDto } from './dto/cohort-report.dto';
import {
  callOmniRouteChatCompletion,
  getOmniRouteModel,
  OmniRouteMessage,
  parseOmniRouteJson,
} from '../../core/ai/omniroute.client';

// A single explicitly configured upstream model is used without fallback.
export { getOmniRouteModel } from '../../core/ai/omniroute.client';

export interface CohortStatusReportSnapshot {
  metadata: {
    institutionId: string;
    institutionName: string;
    departmentId: string;
    departmentName: string;
    academicLevelId: string;
    academicLevelName: string;
    generatedAt: string;
    generatedBy: string;
  };
  studentsSummary: {
    totalStudents: number;
    activeStudents: number;
    inactiveStudents: number;
  };
  academicPerformance: {
    totalCoursesCount: number;
    studentsWithGradesCount: number;
    studentsWithoutGradesCount: number;
    averageGradePercentage: number | null;
    highestGradePercentage: number | null;
    lowestGradePercentage: number | null;
    passPercentage: number | null;
    failurePercentage: number | null;
    note?: string;
  };
  courseDetails: Array<{
    courseId: string;
    courseName: string;
    courseCode: string;
    enrolledStudentsCount: number;
    studentsWithGradesCount: number;
    averageGradePercentage: number | null;
    attendanceRecordsCount: number;
    attendancePercentage: number | null;
  }>;
  // Cohort reports are aggregate governance artifacts. Student-level rows are
  // pseudonymous so the report cannot become a personal-data export.
  studentDetails: Array<{
    studentLabel: string;
    status: string;
    coursesEnrolledCount: number;
    averageGradePercentage: number | null;
    attendanceRecordsCount: number;
    attendancePercentage: number | null;
  }>;
  bestStudent: {
    studentLabel: string;
    averagePercentage: number;
  } | null;
  attendanceSummary: {
    totalAttendanceRecords: number;
    presentCount: number;
    lateCount: number;
    absentCount: number;
    excusedCount: number;
    attendancePercentage: number | null;
    statusNote: string;
  };
  facultyLoads: Array<{
    facultyId: string;
    name: string;
    email: string;
    coursesTaughtCount: number;
    scheduledTeachingHours: number | null;
    hoursStatusNote: string;
  }>;
  aiAnalysis: {
    modelUsed: string;
    isAvailable: boolean;
    executiveSummary: string;
    strengths: string[];
    weaknesses: string[];
    academicAnalysis: string;
    attendanceAnalysis: string;
    facultyLoadAnalysis: string;
    recommendations: string[];
  };
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(private prisma: PrismaService) {}

  async generateCohortStatusReport(
    dto: GenerateCohortReportDto,
    user: any,
  ): Promise<CohortStatusReportSnapshot> {
    const authenticatedInstitutionId = user?.institutionId;
    if (!authenticatedInstitutionId) {
      throw new NotFoundException(
        'المؤسسة التعليمية غير محددة في الهوية المستخرجة',
      );
    }

    // 1. Strict Tenant Isolation Verification
    const department = await this.prisma.department.findFirst({
      where: {
        id: dto.departmentId,
        institutionId: authenticatedInstitutionId,
      },
    });

    if (!department) {
      throw new NotFoundException(
        'القسم غير موجود أو لا ينتمي إلى هذه المؤسسة التعليمية',
      );
    }

    const academicLevel = await this.prisma.academicLevel.findFirst({
      where: {
        id: dto.academicLevelId,
        departmentId: dto.departmentId,
        institutionId: authenticatedInstitutionId,
      },
    });

    if (!academicLevel) {
      throw new NotFoundException(
        'المستوى الأكاديمي غير موجود أو لا ينتمي لهذا القسم أو لهذه المؤسسة',
      );
    }

    const institution = await this.prisma.institution.findUnique({
      where: { id: authenticatedInstitutionId },
    });

    // 2. Fetch Cohort Students
    const students = await this.prisma.user.findMany({
      where: {
        role: 'STUDENT',
        institutionId: authenticatedInstitutionId,
        departmentId: dto.departmentId,
        academicLevelId: dto.academicLevelId,
      },
    });

    const totalStudents = students.length;
    const activeStudents = students.filter((s) => s.status === 'ACTIVE').length;
    const inactiveStudents = totalStudents - activeStudents;
    const studentIds = students.map((s) => s.id);

    // 3. Fetch Cohort Courses
    const courses = await this.prisma.course.findMany({
      where: {
        institutionId: authenticatedInstitutionId,
        departmentId: dto.departmentId,
        academicLevelId: dto.academicLevelId,
      },
    });
    const courseIds = courses.map((c) => c.id);

    // All report metrics are restricted to this tenant, cohort, and its courses.
    const [enrollments, grades, attendanceRecords] =
      studentIds.length > 0 && courseIds.length > 0
        ? await Promise.all([
            this.prisma.enrollment.findMany({
              where: {
                institutionId: authenticatedInstitutionId,
                studentId: { in: studentIds },
                courseId: { in: courseIds },
              },
            }),
            this.prisma.grade.findMany({
              where: {
                institutionId: authenticatedInstitutionId,
                studentId: { in: studentIds },
                courseId: { in: courseIds },
              },
            }),
            this.prisma.attendanceRecord.findMany({
              where: {
                institutionId: authenticatedInstitutionId,
                studentId: { in: studentIds },
                courseId: { in: courseIds },
              },
            }),
          ])
        : [[], [], []];

    // 4. Calculate Academic Performance (weighted by the grade weights in the database).
    let averageGradePercentage: number | null = null;
    let highestGradePercentage: number | null = null;
    let lowestGradePercentage: number | null = null;
    let bestStudent: {
      studentLabel: string;
      averagePercentage: number;
    } | null = null;
    const studentsWithGradesSet = new Set<string>();

    if (studentIds.length > 0) {
      const studentAverages: Array<{
        studentId: string;
        name: string;
        avg: number;
      }> = [];

      for (const student of students) {
        const studentGrades = grades.filter(
          (g) => g.studentId === student.id && g.maxScore > 0 && g.weight > 0,
        );
        if (studentGrades.length > 0) {
          studentsWithGradesSet.add(student.id);

          let totalWeightedPercent = 0;
          let totalWeight = 0;

          for (const g of studentGrades) {
            const normalized = Math.max(
              0,
              Math.min(100, (g.score / g.maxScore) * 100),
            );
            totalWeightedPercent += normalized * g.weight;
            totalWeight += g.weight;
          }

          if (totalWeight > 0) {
            const avg = parseFloat(
              (totalWeightedPercent / totalWeight).toFixed(2),
            );
            studentAverages.push({
              studentId: student.id,
              name: student.name,
              avg,
            });
          }
        }
      }

      if (studentAverages.length > 0) {
        // Deterministic sorting by avg descending, then studentId ascending
        studentAverages.sort((a, b) =>
          b.avg !== a.avg
            ? b.avg - a.avg
            : a.studentId.localeCompare(b.studentId),
        );

        bestStudent = {
          studentLabel: 'الطالب الأعلى تحصيلاً',
          averagePercentage: studentAverages[0].avg,
        };

        highestGradePercentage = studentAverages[0].avg;
        lowestGradePercentage = studentAverages[studentAverages.length - 1].avg;
        const totalAvgSum = studentAverages.reduce(
          (acc, curr) => acc + curr.avg,
          0,
        );
        averageGradePercentage = parseFloat(
          (totalAvgSum / studentAverages.length).toFixed(2),
        );
      }
    }

    const studentsWithGradesCount = studentsWithGradesSet.size;
    const studentsWithoutGradesCount = totalStudents - studentsWithGradesCount;

    // 5. Calculate Attendance Records
    let totalAttendanceRecords = 0;
    let presentCount = 0;
    let lateCount = 0;
    let absentCount = 0;
    let excusedCount = 0;
    let attendancePercentage: number | null = null;
    let attendanceStatusNote =
      'تم حساب نسبة الحضور الإجمالية بناءً على سجلات النظام';

    if (studentIds.length > 0) {
      totalAttendanceRecords = attendanceRecords.length;
      if (totalAttendanceRecords > 0) {
        presentCount = attendanceRecords.filter(
          (a) => a.status === 'PRESENT',
        ).length;
        lateCount = attendanceRecords.filter((a) => a.status === 'LATE').length;
        absentCount = attendanceRecords.filter(
          (a) => a.status === 'ABSENT',
        ).length;
        excusedCount = attendanceRecords.filter(
          (a) => a.status === 'EXCUSED',
        ).length;
        const attendedCount = presentCount + lateCount;
        const countedRecords = totalAttendanceRecords - excusedCount;
        attendancePercentage =
          countedRecords > 0
            ? parseFloat(((attendedCount / countedRecords) * 100).toFixed(2))
            : null;
      } else {
        attendanceStatusNote =
          'لا توجد بيانات حضور مجدولة لهذه الدفعة الأكاديمية';
      }
    }

    // 6. Calculate Faculty Loads & Teaching Hours (Batched Queries to prevent N+1)
    const facultyLinks = await this.prisma.facultyAcademicLevel.findMany({
      where: {
        institutionId: authenticatedInstitutionId,
        academicLevelId: dto.academicLevelId,
      },
      include: {
        faculty: true,
      },
    });

    const facultyMembersMap = new Map<string, any>();
    for (const link of facultyLinks) {
      if (link.faculty && link.faculty.role === 'FACULTY') {
        facultyMembersMap.set(link.faculty.id, link.faculty);
      }
    }

    const facultyIds = Array.from(facultyMembersMap.keys());

    const allFacultyCourses =
      facultyIds.length > 0 && courseIds.length > 0
        ? await this.prisma.facultyCourse.findMany({
            where: {
              facultyId: { in: facultyIds },
              institutionId: authenticatedInstitutionId,
              courseId: { in: courseIds },
            },
          })
        : [];

    const allCohortLectures =
      facultyIds.length > 0 && courseIds.length > 0
        ? await this.prisma.lecture.findMany({
            where: {
              facultyId: { in: facultyIds },
              institutionId: authenticatedInstitutionId,
              courseId: { in: courseIds },
              status: { not: 'CANCELLED' },
            },
          })
        : [];

    const facultyLoads: Array<{
      facultyId: string;
      name: string;
      email: string;
      coursesTaughtCount: number;
      scheduledTeachingHours: number | null;
      hoursStatusNote: string;
    }> = [];

    for (const [facultyId, faculty] of facultyMembersMap.entries()) {
      const facultyCourses = allFacultyCourses.filter(
        (fc) => fc.facultyId === facultyId,
      );
      const lectures = allCohortLectures.filter(
        (l) => l.facultyId === facultyId,
      );

      let scheduledTeachingHours: number | null = null;
      let hoursStatusNote = 'تم حساب الساعات من المحاضرات الفعالة المجدولة';

      if (lectures.length > 0) {
        let totalMinutes = 0;
        for (const lec of lectures) {
          const duration =
            (lec.endTime.getTime() - lec.startTime.getTime()) / (1000 * 60);
          if (duration > 0) {
            totalMinutes += duration;
          }
        }
        scheduledTeachingHours = parseFloat((totalMinutes / 60).toFixed(1));
      } else {
        scheduledTeachingHours = null;
        hoursStatusNote = 'لا توجد بيانات ساعات تدريس مجدولة';
      }

      facultyLoads.push({
        facultyId: faculty.id,
        name: faculty.name,
        email: faculty.email,
        coursesTaughtCount: facultyCourses.length,
        scheduledTeachingHours,
        hoursStatusNote,
      });
    }

    const courseDetails = courses.map((course) => {
      const courseGrades = grades.filter(
        (grade) =>
          grade.courseId === course.id &&
          grade.maxScore > 0 &&
          grade.weight > 0,
      );
      const studentCourseAverages = students
        .map((student) => {
          const items = courseGrades.filter(
            (grade) => grade.studentId === student.id,
          );
          const weight = items.reduce((sum, grade) => sum + grade.weight, 0);
          return weight > 0
            ? items.reduce(
                (sum, grade) =>
                  sum +
                  Math.max(
                    0,
                    Math.min(100, (grade.score / grade.maxScore) * 100),
                  ) *
                    grade.weight,
                0,
              ) / weight
            : null;
        })
        .filter((value): value is number => value !== null);
      const courseAttendance = attendanceRecords.filter(
        (record) => record.courseId === course.id,
      );
      const nonExcused = courseAttendance.filter(
        (record) => record.status !== 'EXCUSED',
      );
      const attended = nonExcused.filter(
        (record) => record.status === 'PRESENT' || record.status === 'LATE',
      ).length;
      return {
        courseId: course.id,
        courseName: course.name,
        courseCode: course.code,
        enrolledStudentsCount: enrollments.filter(
          (enrollment) => enrollment.courseId === course.id,
        ).length,
        studentsWithGradesCount: studentCourseAverages.length,
        averageGradePercentage: studentCourseAverages.length
          ? parseFloat(
              (
                studentCourseAverages.reduce((sum, value) => sum + value, 0) /
                studentCourseAverages.length
              ).toFixed(2),
            )
          : null,
        attendanceRecordsCount: courseAttendance.length,
        attendancePercentage: nonExcused.length
          ? parseFloat(((attended / nonExcused.length) * 100).toFixed(2))
          : null,
      };
    });

    const studentDetails = students
      .map((student) => {
        const studentGrades = grades.filter(
          (grade) =>
            grade.studentId === student.id &&
            grade.maxScore > 0 &&
            grade.weight > 0,
        );
        const totalWeight = studentGrades.reduce(
          (sum, grade) => sum + grade.weight,
          0,
        );
        const studentAttendance = attendanceRecords.filter(
          (record) => record.studentId === student.id,
        );
        const nonExcused = studentAttendance.filter(
          (record) => record.status !== 'EXCUSED',
        );
        const attended = nonExcused.filter(
          (record) => record.status === 'PRESENT' || record.status === 'LATE',
        ).length;
        return {
          studentLabel: 'طالب',
          status: student.status,
          coursesEnrolledCount: enrollments.filter(
            (enrollment) => enrollment.studentId === student.id,
          ).length,
          averageGradePercentage: totalWeight
            ? parseFloat(
                (
                  studentGrades.reduce(
                    (sum, grade) =>
                      sum +
                      Math.max(
                        0,
                        Math.min(100, (grade.score / grade.maxScore) * 100),
                      ) *
                        grade.weight,
                    0,
                  ) / totalWeight
                ).toFixed(2),
              )
            : null,
          attendanceRecordsCount: studentAttendance.length,
          attendancePercentage: nonExcused.length
            ? parseFloat(((attended / nonExcused.length) * 100).toFixed(2))
            : null,
        };
      })
      .sort((a, b) => {
        if (a.averageGradePercentage === null) return 1;
        if (b.averageGradePercentage === null) return -1;
        return a.averageGradePercentage - b.averageGradePercentage;
      });

    // 7. Assemble Authoritative Snapshot Data (Database = Source of Truth)
    const snapshotWithoutAi = {
      metadata: {
        institutionId: authenticatedInstitutionId,
        institutionName: institution?.name || 'المؤسسة التعليمية',
        departmentId: department.id,
        departmentName: department.name,
        academicLevelId: academicLevel.id,
        academicLevelName: academicLevel.name,
        generatedAt: new Date().toISOString(),
        generatedBy: user?.email || 'Admin',
      },
      studentsSummary: {
        totalStudents,
        activeStudents,
        inactiveStudents,
      },
      academicPerformance: {
        totalCoursesCount: courses.length,
        studentsWithGradesCount,
        studentsWithoutGradesCount,
        averageGradePercentage,
        highestGradePercentage,
        lowestGradePercentage,
        passPercentage: null,
        failurePercentage: null,
        note: 'يُعرض المتوسط الفعلي للدرجات المسجلة فقط. لم تُحتسب نسب النجاح والرسوب لأن حد النجاح غير معرف في بيانات المؤسسة.',
      },
      courseDetails,
      studentDetails,
      bestStudent,
      attendanceSummary: {
        totalAttendanceRecords,
        presentCount,
        lateCount,
        absentCount,
        excusedCount,
        attendancePercentage,
        statusNote: attendanceStatusNote,
      },
      facultyLoads,
    };

    // 8. Single Upstream Model Execution via OmniRoute (NO FALLBACK)
    // Keep identifiable student and faculty data inside JEASR. The optional AI
    // summary receives only aggregate metrics and course-level statistics.
    const aiAnalysis = await this.callOmniRouteGemini({
      cohort: {
        departmentName: snapshotWithoutAi.metadata.departmentName,
        academicLevelName: snapshotWithoutAi.metadata.academicLevelName,
      },
      studentsSummary: snapshotWithoutAi.studentsSummary,
      academicPerformance: snapshotWithoutAi.academicPerformance,
      courseDetails: snapshotWithoutAi.courseDetails,
      attendanceSummary: snapshotWithoutAi.attendanceSummary,
      facultyLoads: snapshotWithoutAi.facultyLoads.map(
        ({ coursesTaughtCount, scheduledTeachingHours }) => ({
          coursesTaughtCount,
          scheduledTeachingHours,
        }),
      ),
    });

    return {
      ...snapshotWithoutAi,
      aiAnalysis,
    };
  }

  /**
   * Accept only a non-empty, bounded string for a required narrative field.
   * Anything else invalidates the whole AI response so the caller falls back
   * to the explicit isAvailable:false path instead of rendering raw output.
   */
  private requiredAiText(value: unknown, maxLength: number): string {
    if (typeof value !== 'string') {
      throw new Error('OmniRoute report text field was not a string');
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLength) {
      throw new Error('OmniRoute report text field was empty or oversized');
    }
    return trimmed;
  }

  /** Keep only bounded non-empty strings from a model-supplied array. */
  private aiTextList(value: unknown): string[] {
    if (!Array.isArray(value)) {
      throw new Error('OmniRoute report list field was not an array');
    }
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter((item) => item.length > 0 && item.length <= 1_000)
      .slice(0, 25);
  }

  /**
   * Execute OmniRoute with the configured model ID
   * NO FALLBACK POLICY: If AI fails, return basic report with AI unavailable note.
   */
  private async callOmniRouteGemini(snapshotData: any) {
    const model = getOmniRouteModel('reports');
    try {
      const messages: OmniRouteMessage[] = [
        {
          role: 'system',
          content: `You are the academic report analysis engine for JEASR.
The supplied report snapshot is authoritative.
Do not modify, recalculate, infer, invent, or contradict numeric values.
Do not invent students, faculty members, courses, grades, attendance records, or teaching hours.
Analyze only the supplied snapshot.
If a metric is null or unavailable, explicitly state that the data is unavailable.
Return only the requested structured JSON object with keys:
executiveSummary (string), strengths (array of strings), weaknesses (array of strings), academicAnalysis (string), attendanceAnalysis (string), facultyLoadAnalysis (string), recommendations (array of strings).`,
        },
        {
          role: 'user',
          content: JSON.stringify(snapshotData),
        },
      ];

      this.logger.log(`Invoking OmniRoute with configured model: ${model}`);
      const content = await callOmniRouteChatCompletion(
        messages,
        model,
        'reports',
      );
      const analysis = parseOmniRouteJson(content);
      // Rebuild an allowlisted, bounded object. Unvalidated model output must
      // never reach the API response or the PDF renderer as-is.
      const executiveSummary = this.requiredAiText(
        analysis.executiveSummary,
        4_000,
      );
      const academicAnalysis = this.requiredAiText(
        analysis.academicAnalysis,
        4_000,
      );
      const attendanceAnalysis = this.requiredAiText(
        analysis.attendanceAnalysis,
        4_000,
      );
      const facultyLoadAnalysis = this.requiredAiText(
        analysis.facultyLoadAnalysis,
        4_000,
      );
      return {
        modelUsed: model,
        isAvailable: true,
        executiveSummary,
        strengths: this.aiTextList(analysis.strengths),
        weaknesses: this.aiTextList(analysis.weaknesses),
        academicAnalysis,
        attendanceAnalysis,
        facultyLoadAnalysis,
        recommendations: this.aiTextList(analysis.recommendations),
      };
    } catch (error) {
      this.logger.error(
        `OmniRoute call failed for model ${model}: ${error.message}`,
      );
      // ABSOLUTE NO FALLBACK MODEL POLICY: Return clear error status without switching models
      return {
        modelUsed: model,
        isAvailable: false,
        executiveSummary:
          'تعذر إجراء التحليل الذكي التلقائي للتقرير حالياً عبر بوابة OmniRoute.',
        strengths: [
          'بيانات الإحصائيات الأكاديمية متاحة ودقيقة من قاعدة البيانات المباشرة',
        ],
        weaknesses: ['خدمة التحليل الذكي غير متاحة حالياً'],
        academicAnalysis:
          'التحليل النصي غير متاح حالياً، ولكن الأرقام والإحصائيات في التقرير دقيقة 100%.',
        attendanceAnalysis: 'التحليل النصي غير متاح حالياً.',
        facultyLoadAnalysis: 'التحليل النصي غير متاح حالياً.',
        recommendations: [
          'مراجعة الإحصائيات والأرقام المباشرة الصادرة من قاعدة البيانات.',
        ],
      };
    }
  }
}
