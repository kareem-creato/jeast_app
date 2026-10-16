import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { CreateAcademicLevelDto, UpdateAcademicLevelDto } from './dto/academic-level.dto';

@Injectable()
export class AcademicLevelsService {
  constructor(private prisma: PrismaService) {}

  async getAcademicLevels(user: any, departmentId?: string) {
    const institutionId = user.institutionId;

    const whereClause: any = { institutionId };
    if (departmentId) {
      whereClause.departmentId = departmentId;
    }

    return this.prisma.academicLevel.findMany({
      where: whereClause,
      include: {
        department: { select: { id: true, name: true, code: true } },
        _count: { select: { students: true, courses: true } },
      },
      orderBy: [{ departmentId: 'asc' }, { orderIndex: 'asc' }],
    });
  }

  async getAcademicLevelById(id: string, user: any) {
    const institutionId = user.institutionId;
    const level = await this.prisma.academicLevel.findUnique({
      where: { id },
      include: {
        department: true,
        courses: true,
        _count: { select: { students: true } },
      },
    });

    if (!level || level.institutionId !== institutionId) {
      throw new NotFoundException('المستوى الأكاديمي غير موجود أو غير تابع لمؤسستك التعليمية');
    }

    return level;
  }

  async createAcademicLevel(dto: CreateAcademicLevelDto, user: any) {
    const institutionId = user.institutionId;

    // Strict Validation: Verify Department belongs to Institution
    const department = await this.prisma.department.findUnique({
      where: { id: dto.departmentId },
    });

    if (!department || department.institutionId !== institutionId) {
      throw new BadRequestException('القسم الدراسي المختار غير موجود أو غير تابع لمؤسستك التعليمية');
    }

    return this.prisma.academicLevel.create({
      data: {
        name: dto.name,
        orderIndex: dto.orderIndex ?? 1,
        departmentId: department.id,
        institutionId,
      },
    });
  }

  async updateAcademicLevel(id: string, dto: UpdateAcademicLevelDto, user: any) {
    const level = await this.getAcademicLevelById(id, user);

    return this.prisma.academicLevel.update({
      where: { id: level.id },
      data: {
        name: dto.name ?? level.name,
        orderIndex: dto.orderIndex ?? level.orderIndex,
      },
    });
  }

  async deleteAcademicLevel(id: string, user: any) {
    const level = await this.getAcademicLevelById(id, user);

    await this.prisma.academicLevel.delete({
      where: { id: level.id },
    });

    return { success: true, message: 'تم حذف المستوى الأكاديمي بنجاح' };
  }
}
