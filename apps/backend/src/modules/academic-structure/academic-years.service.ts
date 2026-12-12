import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import {
  CreateAcademicYearDto,
  UpdateAcademicYearDto,
} from './dto/academic-year.dto';

@Injectable()
export class AcademicYearsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(institutionId: string) {
    return this.prisma.academicYear.findMany({
      where: { institutionId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(institutionId: string, id: string) {
    const year = await this.prisma.academicYear.findFirst({
      where: { id, institutionId },
    });
    if (!year) {
      throw new NotFoundException('السنة الدراسية غير موجودة');
    }
    return year;
  }

  async create(institutionId: string, dto: CreateAcademicYearDto) {
    const existing = await this.prisma.academicYear.findFirst({
      where: { institutionId, name: dto.name },
    });
    if (existing) {
      throw new ConflictException('السنة الدراسية بهذا الاسم موجودة بالفعل');
    }

    const startDate = dto.startDate ? new Date(dto.startDate) : new Date();
    const endDate = dto.endDate ? new Date(dto.endDate) : new Date();
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      startDate.getTime() > endDate.getTime()
    ) {
      throw new BadRequestException('تاريخ نهاية السنة الدراسية يجب أن يكون بعد تاريخ البداية');
    }

    if (dto.isCurrent) {
      await this.prisma.academicYear.updateMany({
        where: { institutionId, isCurrent: true },
        data: { isCurrent: false },
      });
    }

    return this.prisma.academicYear.create({
      data: {
        institutionId,
        name: dto.name,
        startDate,
        endDate,
        isCurrent: dto.isCurrent ?? true,
      },
    });
  }

  async update(institutionId: string, id: string, dto: UpdateAcademicYearDto) {
    const year = await this.findOne(institutionId, id);

    const startDate = dto.startDate ? new Date(dto.startDate) : year.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : year.endDate;
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      startDate.getTime() > endDate.getTime()
    ) {
      throw new BadRequestException('تاريخ نهاية السنة الدراسية يجب أن يكون بعد تاريخ البداية');
    }

    if (dto.isCurrent) {
      await this.prisma.academicYear.updateMany({
        where: { institutionId, isCurrent: true },
        data: { isCurrent: false },
      });
    }

    return this.prisma.academicYear.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.startDate && { startDate: new Date(dto.startDate) }),
        ...(dto.endDate && { endDate: new Date(dto.endDate) }),
        ...(dto.isCurrent !== undefined && { isCurrent: dto.isCurrent }),
      },
    });
  }

  async remove(institutionId: string, id: string) {
    const year = await this.findOne(institutionId, id);
    const [courses, lectures, assessments, documents, joinRequests] =
      await Promise.all([
        this.prisma.course.count({
          where: { academicYearId: year.id, institutionId },
        }),
        this.prisma.lecture.count({
          where: { academicYearId: year.id, institutionId },
        }),
        this.prisma.assessment.count({
          where: { academicYearId: year.id, institutionId },
        }),
        this.prisma.courseDocument.count({
          where: { academicYearId: year.id, institutionId },
        }),
        this.prisma.facultyJoinRequest.count({
          where: { academicYearId: year.id, institutionId },
        }),
      ]);

    if (
      courses > 0 ||
      lectures > 0 ||
      assessments > 0 ||
      documents > 0 ||
      joinRequests > 0
    ) {
      throw new ConflictException(
        'لا يمكن حذف السنة الدراسية لوجود مقررات أو محاضرات أو تقييمات أو مستندات أو طلبات انضمام مرتبطة بها',
      );
    }

    return this.prisma.academicYear.delete({
      where: { id: year.id },
    });
  }
}
