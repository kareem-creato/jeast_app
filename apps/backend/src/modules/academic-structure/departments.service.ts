import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { CreateDepartmentDto, UpdateDepartmentDto } from './dto/department.dto';

@Injectable()
export class DepartmentsService {
  constructor(private prisma: PrismaService) {}

  async getDepartments(user: any) {
    const institutionId = user.institutionId;
    return this.prisma.department.findMany({
      where: { institutionId },
      include: {
        _count: {
          select: { academicLevels: true, students: true, courses: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getDepartmentById(id: string, user: any) {
    const institutionId = user.institutionId;
    const dept = await this.prisma.department.findUnique({
      where: { id },
      include: {
        academicLevels: { orderBy: { orderIndex: 'asc' } },
        courses: true,
        _count: { select: { students: true } },
      },
    });

    if (!dept || dept.institutionId !== institutionId) {
      throw new NotFoundException(
        'القسم غير موجود أو غير تابع لمؤسستك التعليمية',
      );
    }

    return dept;
  }

  async createDepartment(dto: CreateDepartmentDto, user: any) {
    const institutionId = user.institutionId;

    const existingCode = await this.prisma.department.findUnique({
      where: {
        institutionId_code: {
          institutionId,
          code: dto.code,
        },
      },
    });

    if (existingCode) {
      throw new ConflictException(
        `كود القسم (${dto.code}) موجود بالفعل داخل مؤسستك`,
      );
    }

    return this.prisma.department.create({
      data: {
        name: dto.name,
        code: dto.code,
        institutionId,
      },
    });
  }

  async updateDepartment(id: string, dto: UpdateDepartmentDto, user: any) {
    const dept = await this.getDepartmentById(id, user);

    if (dto.code && dto.code !== dept.code) {
      const existingCode = await this.prisma.department.findUnique({
        where: {
          institutionId_code: {
            institutionId: user.institutionId,
            code: dto.code,
          },
        },
      });
      if (existingCode) {
        throw new ConflictException(
          `كود القسم (${dto.code}) مستخدم بالفعل في قسم آخر`,
        );
      }
    }

    return this.prisma.department.update({
      where: { id: dept.id },
      data: {
        name: dto.name ?? dept.name,
        code: dto.code ?? dept.code,
      },
    });
  }

  async deleteDepartment(id: string, user: any) {
    const dept = await this.getDepartmentById(id, user);
    const institutionId = user.institutionId;

    const [levels, students, courses, lectures, documents, facultyAssignments] =
      await Promise.all([
        this.prisma.academicLevel.count({
          where: { departmentId: dept.id, institutionId },
        }),
        this.prisma.user.count({
          where: { departmentId: dept.id, institutionId },
        }),
        this.prisma.course.count({
          where: { departmentId: dept.id, institutionId },
        }),
        this.prisma.lecture.count({
          where: { departmentId: dept.id, institutionId },
        }),
        this.prisma.courseDocument.count({
          where: { departmentId: dept.id, institutionId },
        }),
        this.prisma.facultyDepartment.count({
          where: { departmentId: dept.id, institutionId },
        }),
      ]);

    if (
      levels > 0 ||
      students > 0 ||
      courses > 0 ||
      lectures > 0 ||
      documents > 0 ||
      facultyAssignments > 0
    ) {
      throw new ConflictException(
        'لا يمكن حذف القسم لوجود مستويات أو طلاب أو مقررات أو محاضرات أو مستندات أو تكليفات تدريس مرتبطة به',
      );
    }

    await this.prisma.department.delete({
      where: { id: dept.id },
    });

    return { success: true, message: 'تم حذف القسم وإلغاء تبعيته بنجاح' };
  }
}
