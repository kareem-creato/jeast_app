import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { CreateAcademicYearDto, UpdateAcademicYearDto } from './dto/academic-year.dto';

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
        startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
        endDate: dto.endDate ? new Date(dto.endDate) : new Date(),
        isCurrent: dto.isCurrent ?? true,
      },
    });
  }

  async update(institutionId: string, id: string, dto: UpdateAcademicYearDto) {
    await this.findOne(institutionId, id);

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
    await this.findOne(institutionId, id);
    return this.prisma.academicYear.delete({
      where: { id },
    });
  }
}
