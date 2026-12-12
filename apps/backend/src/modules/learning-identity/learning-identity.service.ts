import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { AnalyzeLearningIdentityDto } from './dto/learning-identity.dto';
import {
  callOmniRouteChatCompletion,
  parseOmniRouteJson,
} from '../../core/ai/omniroute.client';

// A single explicitly configured upstream model is used without fallback.
export { getOmniRouteModel } from '../../core/ai/omniroute.client';
import { getOmniRouteModel } from '../../core/ai/omniroute.client';

export interface StructuredLearningIdentityResult {
  /**
   * Null when the AI gateway was unavailable and no snapshot was persisted.
   * Database-authoritative metrics are still returned in that degraded state.
   */
  snapshotId: string | null;
  studentId: string;
  studentName: string | null;
  institutionId: string;
  modelUsed: string;
  analyzedAt: string;
  /** False when the AI narrative is unavailable; metrics remain authoritative. */
  isAvailable: boolean;
  strengths: string[];
  weaknesses: string[];
  recurringPatterns: string[];
  recommendation: string;
  metricsSummary: {
    coursesCount: number;
    weightedGradeAveragePercentage: number | null;
    attendancePercentage: number | null;
    chatSessionsCount: number;
  };
}

@Injectable()
export class LearningIdentityService {
  private readonly logger = new Logger(LearningIdentityService.name);

  constructor(private prisma: PrismaService) {}

  async analyzeStudentLearningIdentity(
    dto: AnalyzeLearningIdentityDto,
    authenticatedUser: any,
  ): Promise<StructuredLearningIdentityResult> {
    const authenticatedInstitutionId = authenticatedUser?.institutionId;
    if (!authenticatedInstitutionId) {
      throw new NotFoundException(
        'المؤسسة التعليمية غير محددة في الهوية المستخرجة',
      );
    }

    // 1. Role Authorization & Student Identity Isolation
    let targetStudentId: string;

    if (authenticatedUser.role === 'STUDENT') {
      targetStudentId = authenticatedUser.userId || authenticatedUser.id;
    } else if (authenticatedUser.role === 'ADMIN') {
      if (!dto.targetStudentId) {
        throw new NotFoundException(
          'يرجى تحديد معرف الطالب المراد تحليله من قبل المسؤول',
        );
      }
      targetStudentId = dto.targetStudentId;
    } else {
      throw new ForbiddenException(
        'غير مصرح لعضو هيئة التدريس بالوصول للهوية التعليمية الخاصة بالطالب',
      );
    }

    // 2. Tenant & Student Verification
    const student = await this.prisma.user.findFirst({
      where: {
        id: targetStudentId,
        institutionId: authenticatedInstitutionId,
        role: 'STUDENT',
      },
      include: {
        department: true,
        academicLevel: true,
      },
    });

    if (!student) {
      throw new NotFoundException(
        'الطالب غير موجود أو لا ينتمي إلى هذه المؤسسة التعليمية',
      );
    }

    // 3. Collect Educational Data from Database (Source of Truth - Batched)
    const [enrollments, grades, attendanceRecords, chatSessions] =
      await Promise.all([
        this.prisma.enrollment.findMany({
          where: {
            studentId: student.id,
            institutionId: authenticatedInstitutionId,
          },
          include: { course: true },
        }),
        this.prisma.grade.findMany({
          where: {
            studentId: student.id,
            institutionId: authenticatedInstitutionId,
          },
          include: { course: true },
        }),
        this.prisma.attendanceRecord.findMany({
          where: {
            studentId: student.id,
            institutionId: authenticatedInstitutionId,
          },
          include: { course: true },
        }),
        this.prisma.chatSession.findMany({
          where: {
            userId: student.id,
            institutionId: authenticatedInstitutionId,
          },
          include: { _count: { select: { messages: true } } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
      ]);

    // 4. Calculate Authoritative Academic Metrics
    let weightedGradeAveragePercentage: number | null = null;
    const validGrades = grades.filter((g) => g.maxScore > 0);

    if (validGrades.length > 0) {
      let totalWeightedPercent = 0;
      let totalWeight = 0;
      for (const g of validGrades) {
        const norm = (g.score / g.maxScore) * 100;
        totalWeightedPercent += norm * g.weight;
        totalWeight += g.weight;
      }
      if (totalWeight > 0) {
        weightedGradeAveragePercentage = parseFloat(
          (totalWeightedPercent / totalWeight).toFixed(2),
        );
      }
    }

    let attendancePercentage: number | null = null;
    if (attendanceRecords.length > 0) {
      const attended = attendanceRecords.filter(
        (a) => a.status === 'PRESENT' || a.status === 'LATE',
      ).length;
      attendancePercentage = parseFloat(
        ((attended / attendanceRecords.length) * 100).toFixed(2),
      );
    }

    // 5. Construct Sanitized AI Payload (No Passwords, Secrets, or Unnecessary PII)
    const sanitizedPayload = {
      studentIdentity: {
        studentId: student.id,
        department: student.department?.name || 'غير محدد',
        academicLevel: student.academicLevel?.name || 'غير محدد',
      },
      academicPerformance: {
        coursesEnrolled: enrollments.map((e) => ({
          code: e.course.code,
          name: e.course.name,
        })),
        weightedGradeAveragePercentage,
        gradesBreakdown: validGrades.map((g) => ({
          course: g.course.name,
          title: g.title,
          type: g.type,
          normalizedPercentage: parseFloat(
            ((g.score / g.maxScore) * 100).toFixed(1),
          ),
        })),
      },
      attendance: {
        totalRecords: attendanceRecords.length,
        attendancePercentage,
        presentCount: attendanceRecords.filter((a) => a.status === 'PRESENT')
          .length,
        lateCount: attendanceRecords.filter((a) => a.status === 'LATE').length,
        absentCount: attendanceRecords.filter((a) => a.status === 'ABSENT')
          .length,
      },
      learningInteractions: {
        // Aggregate only. Private conversation titles are student-authored
        // content and must never be sent to an AI gateway or an administrator.
        totalChatSessions: chatSessions.length,
      },
    };

    // Administrator-triggered analyses are recorded so privacy-sensitive
    // access is attributable even though the academic payload is tenant-scoped.
    if (authenticatedUser.role === 'ADMIN') {
      await this.prisma.accountAuditLog.create({
        data: {
          institutionId: authenticatedInstitutionId,
          actorId: authenticatedUser.userId || authenticatedUser.id,
          targetAccountId: student.id,
          action: 'LEARNING_IDENTITY_ANALYZED',
        },
      });
    }

    const metricsSummary = {
      coursesCount: enrollments.length,
      weightedGradeAveragePercentage,
      attendancePercentage,
      chatSessionsCount: chatSessions.length,
    };
    const studentName =
      authenticatedUser.role === 'ADMIN' ? null : student.name;

    // 6. Execute OmniRoute with the configured model ID - NO SHARED CACHE.
    // The AI narrative is optional: gateway failure degrades to the
    // documented HTTP 200 / isAvailable:false contract with authoritative
    // database metrics and no fabricated snapshot. No fallback model is used.
    const model = getOmniRouteModel('learning_identity');
    let aiResult: {
      strengths: string[];
      weaknesses: string[];
      recurringPatterns: string[];
      recommendation: string;
    } | null = null;
    try {
      aiResult = await this.callOmniRouteGemini(sanitizedPayload, model);
    } catch (error) {
      this.logger.warn(
        `Learning identity AI unavailable; returning database metrics only: ${error?.message ?? error}`,
      );
    }

    if (!aiResult) {
      return {
        snapshotId: null,
        studentId: student.id,
        studentName,
        institutionId: authenticatedInstitutionId,
        modelUsed: model,
        analyzedAt: new Date().toISOString(),
        isAvailable: false,
        strengths: [],
        weaknesses: [],
        recurringPatterns: [],
        recommendation: '',
        metricsSummary,
      };
    }

    // 7. Persist Snapshot to Database only when a real AI narrative exists.
    const snapshot = await this.prisma.learningIdentitySnapshot.create({
      data: {
        studentId: student.id,
        institutionId: authenticatedInstitutionId,
        modelUsed: model,
        strengths: aiResult.strengths,
        weaknesses: aiResult.weaknesses,
        recurringPatterns: aiResult.recurringPatterns,
        recommendation: aiResult.recommendation,
        rawAnalysisJson: JSON.parse(JSON.stringify(aiResult)),
      },
    });

    return {
      snapshotId: snapshot.id,
      studentId: student.id,
      studentName,
      institutionId: authenticatedInstitutionId,
      modelUsed: model,
      analyzedAt: snapshot.createdAt.toISOString(),
      isAvailable: true,
      strengths: snapshot.strengths,
      weaknesses: snapshot.weaknesses,
      recurringPatterns: snapshot.recurringPatterns,
      recommendation: snapshot.recommendation,
      metricsSummary,
    };
  }

  async getStudentSnapshotHistory(
    targetStudentIdOptional: string | undefined,
    authenticatedUser: any,
  ) {
    const authenticatedInstitutionId = authenticatedUser?.institutionId;
    if (!authenticatedInstitutionId) {
      throw new NotFoundException(
        'المؤسسة التعليمية غير محددة في الهوية المستخرجة',
      );
    }

    let studentId: string;
    if (authenticatedUser.role === 'STUDENT') {
      studentId = authenticatedUser.userId || authenticatedUser.id;
    } else if (authenticatedUser.role === 'ADMIN') {
      if (!targetStudentIdOptional) {
        throw new NotFoundException(
          'يرجى تحديد الطالب لاسترجاع السجل الأكاديمي للتحليلات',
        );
      }
      studentId = targetStudentIdOptional;
    } else {
      throw new ForbiddenException(
        'غير مصرح لعضو هيئة التدريس بالوصول للهوية التعليمية الخاصة بالطالب',
      );
    }

    const snapshots = await this.prisma.learningIdentitySnapshot.findMany({
      where: {
        studentId,
        institutionId: authenticatedInstitutionId,
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return snapshots;
  }

  /**
   * OmniRoute single upstream model call (configured model ID)
   * ABSOLUTE NO FALLBACK MODEL POLICY
   */
  private async callOmniRouteGemini(payload: any, model: string) {
    try {
      this.logger.log(
        `Invoking OmniRoute for Individual Learning Identity with model: ${model}`,
      );
      const content = await callOmniRouteChatCompletion(
        [
          {
            role: 'system',
            content:
              'حلل بيانات الهوية التعليمية المرفقة فقط. لا تخترع معلومات أو أرقاماً ولا تعِد حساب المؤشرات. أعد JSON صالحاً فقط بالمفاتيح: strengths (مصفوفة نصوص)، weaknesses (مصفوفة نصوص)، recurringPatterns (مصفوفة نصوص)، recommendation (نص).',
          },
          { role: 'user', content: JSON.stringify(payload) },
        ],
        model,
        'learning_identity',
      );
      const result = parseOmniRouteJson(content);
      const stringList = (value: unknown, field: string): string[] => {
        if (!Array.isArray(value)) {
          throw new Error(
            `OmniRoute learning identity field '${field}' must be an array`,
          );
        }
        return value
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
          .slice(0, 50);
      };
      if (typeof result?.recommendation !== 'string') {
        throw new Error(
          'OmniRoute learning identity response did not match the required structure',
        );
      }
      // Rebuild an allowlisted object. Extra model keys, nested objects and
      // non-string entries must never reach persistence or the API response.
      return {
        strengths: stringList(result.strengths, 'strengths'),
        weaknesses: stringList(result.weaknesses, 'weaknesses'),
        recurringPatterns: stringList(
          result.recurringPatterns,
          'recurringPatterns',
        ),
        recommendation: result.recommendation.trim(),
      };
    } catch (error) {
      this.logger.error(
        `OmniRoute learning identity call failed: ${error.message}`,
      );
      throw new ServiceUnavailableException(
        'تعذر الحصول على تحليل الهوية التعليمية من بوابة OmniRoute حالياً',
      );
    }
  }
}
