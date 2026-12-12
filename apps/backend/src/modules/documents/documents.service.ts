import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { CreateCourseDocumentDto } from './dto/documents.dto';
import { Role } from '@prisma/client';

@Injectable()
export class DocumentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Get Course Documents for a specific course (validates enrollment or faculty/admin access)
   */
  async getCourseDocuments(courseId: string, user: any) {
    const institutionId = user.institutionId;

    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
    });

    if (!course) {
      throw new NotFoundException('المادة غير موجودة أو غير مسجلة بمؤسستك');
    }

    if (user.role === Role.STUDENT) {
      const enrollment = await this.prisma.enrollment.findUnique({
        where: {
          studentId_courseId: {
            studentId: user.userId || user.sub,
            courseId,
          },
        },
      });
      if (!enrollment) {
        throw new ForbiddenException('أنت غير مسجل في هذه المادة الدراسية');
      }
    }

    return this.prisma.courseDocument.findMany({
      where: { courseId, institutionId },
      include: {
        faculty: { select: { name: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Create/Upload Course Document Metadata
   */
  async createCourseDocument(dto: CreateCourseDocumentDto, user: any) {
    const institutionId = user.institutionId;
    const facultyId = user.userId || user.sub;

    const course = await this.prisma.course.findFirst({
      where: { id: dto.courseId, institutionId },
    });

    if (!course) {
      throw new NotFoundException('المادة غير موجودة في مؤسستك');
    }

    if (user.role === Role.FACULTY) {
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId: dto.courseId, facultyId, institutionId },
        select: { id: true },
      });
      if (!assignment) {
        throw new ForbiddenException(
          'غير مصرح لك برفع مستندات لمقرر لست مكلفاً بتدريسه',
        );
      }
    }

    return this.prisma.courseDocument.create({
      data: {
        title: dto.title,
        description: dto.description,
        fileUrl: dto.fileUrl,
        storageKey: dto.storageKey || `docs/${Date.now()}_${dto.title}`,
        fileType: dto.fileType || 'PDF',
        fileSize: dto.fileSize || 0,
        uploadedBy: user.name || 'عضو هيئة تدريس',
        courseId: dto.courseId,
        facultyId,
        departmentId: dto.departmentId || course.departmentId,
        academicLevelId: dto.academicLevelId || course.academicLevelId,
        academicYearId: dto.academicYearId || course.academicYearId,
        institutionId,
      },
    });
  }

  /**
   * Delete Course Document
   */
  async deleteCourseDocument(id: string, user: any) {
    const institutionId = user.institutionId;

    const doc = await this.prisma.courseDocument.findFirst({
      where: { id, institutionId },
    });

    if (!doc) {
      throw new NotFoundException('المستند المستهدف غير موجود');
    }

    if (
      user.role === Role.FACULTY &&
      doc.facultyId !== (user.userId || user.sub)
    ) {
      throw new ForbiddenException('ليس لديك صلاحية حذف مستند رفعه دكتور آخر');
    }

    await this.prisma.courseDocument.delete({
      where: { id },
    });

    return {
      success: true,
      message: 'تم حذف المستند والمقرر الدراسي بنجاح',
    };
  }
}
