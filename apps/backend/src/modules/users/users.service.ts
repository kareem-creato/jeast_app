import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  /** Validate the actual bytes, never just the client-declared MIME type. */
  private assertImageSignature(buffer: Buffer, extension: string): void {
    const has = (offset: number, bytes: number[]) =>
      bytes.every((byte, index) => buffer[offset + index] === byte);
    const isJpeg = has(0, [0xff, 0xd8, 0xff]);
    const isPng = has(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // RIFF....WEBP
    const isWebp =
      has(0, [0x52, 0x49, 0x46, 0x46]) && has(8, [0x57, 0x45, 0x42, 0x50]);
    const valid =
      (['.jpg', '.jpeg'].includes(extension) && isJpeg) ||
      (extension === '.png' && isPng) ||
      (extension === '.webp' && isWebp);
    if (!valid) {
      throw new BadRequestException('محتوى الصورة غير مطابق لامتدادها');
    }
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        institution: {
          select: {
            id: true,
            name: true,
            slug: true,
            organizationEmail: true,
            organizationEmailVerified: true,
          },
        },
        department: {
          select: { id: true, name: true, code: true },
        },
        academicLevel: {
          select: { id: true, name: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    return {
      id: user.id,
      accountCode: user.accountCode,
      name: user.name,
      email: user.email,
      institutionalEmail: user.institutionalEmail,
      institutionalEmailVerified: user.institutionalEmailVerified,
      role: user.role,
      status: user.status,
      emailVerified: user.emailVerified,
      googleId: user.googleId,
      isGoogleLinked: !!user.googleId,
      avatarUrl: user.avatarUrl,
      institutionId: user.institutionId,
      institutionSlug: user.institution.slug,
      institutionName: user.institution.name,
      organizationEmail: user.institution.organizationEmail,
      organizationEmailVerified: user.institution.organizationEmailVerified,
      departmentId: user.departmentId,
      departmentName: user.department?.name,
      academicLevelId: user.academicLevelId,
      academicLevelName: user.academicLevel?.name,
    };
  }

  /**
   * Get Student Academic Status Summary
   */
  async getStudentStatus(user: any) {
    const institutionId = user.institutionId;
    const studentId = user.userId || user.sub;

    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
      include: {
        institution: { select: { name: true, slug: true } },
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true, orderIndex: true } },
        enrollments: {
          include: {
            course: {
              include: {
                facultyCourses: {
                  include: { faculty: { select: { name: true, email: true } } },
                },
                _count: {
                  select: {
                    lectures: true,
                    courseDocuments: true,
                    assessments: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!student) {
      throw new NotFoundException('حساب الطالب غير موجود');
    }

    const attendanceRecords = await this.prisma.attendanceRecord.findMany({
      where: { studentId, institutionId },
    });

    const enrolledCourses = student.enrollments.map((e) => {
      const courseId = e.course.id;
      const courseAttendance = attendanceRecords.filter(
        (r) => r.courseId === courseId,
      );
      const presentCount = courseAttendance.filter(
        (r) => r.status === 'PRESENT',
      ).length;
      const totalLectures = courseAttendance.length;
      const attendancePercentage =
        totalLectures > 0
          ? Math.round((presentCount / totalLectures) * 100)
          : 100;
      const facultyName =
        e.course.facultyCourses[0]?.faculty?.name || 'د. غير محدد';

      return {
        courseId: e.course.id,
        courseName: e.course.name,
        courseCode: e.course.code,
        facultyName,
        attendancePercentage,
        totalLectures: e.course._count.lectures,
        documentsCount: e.course._count.courseDocuments,
        assessmentsCount: e.course._count.assessments,
      };
    });

    return {
      studentId: student.id,
      studentName: student.name,
      studentEmail: student.email,
      institutionName: student.institution.name,
      departmentName: student.department?.name || 'غير محدد',
      academicLevelName: student.academicLevel?.name || 'غير محدد',
      enrolledCoursesCount: enrolledCourses.length,
      enrolledCourses,
    };
  }

  async updateProfile(userId: string, updateProfileDto: { name?: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    const dataToUpdate: any = {};
    if (updateProfileDto.name !== undefined && updateProfileDto.name !== null) {
      const trimmedName = updateProfileDto.name.trim();
      if (trimmedName.length < 2) {
        throw new BadRequestException('الاسم يجب أن يتكون من حرفين على الأقل');
      }
      dataToUpdate.name = trimmedName;
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return this.getProfile(userId);
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: dataToUpdate,
    });

    return this.getProfile(userId);
  }

  async updateAvatar(userId: string, file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('لم يتم تزويد صورة رفع صالحة');
    }

    const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'نوع الملف غير مسموح به. يُسمح فقط بصور (JPG, PNG, WEBP)',
      );
    }

    const maxSizeBytes = 5 * 1024 * 1024;
    if (file.size > maxSizeBytes) {
      throw new BadRequestException(
        'حجم الصورة كبير جداً. الحد الأقصى المسموح به هو 5 ميجابايت',
      );
    }

    const fileExt = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    if (!allowedExts.includes(fileExt)) {
      throw new BadRequestException('امتداد الملف غير مسموح به');
    }
    this.assertImageSignature(file.buffer, fileExt);

    const uploadDir = path.join(process.cwd(), 'uploads', 'avatars');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const sanitizedFileName = `avatar-${userId}-${Date.now()}${fileExt}`;
    const filePath = path.join(uploadDir, sanitizedFileName);

    fs.writeFileSync(filePath, file.buffer);

    const relativeAvatarUrl = `/uploads/avatars/${sanitizedFileName}`;

    const existingUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    });

    if (
      existingUser?.avatarUrl &&
      existingUser.avatarUrl.startsWith('/uploads/avatars/')
    ) {
      const oldFileName = path.basename(existingUser.avatarUrl);
      const oldFilePath = path.join(uploadDir, oldFileName);
      if (fs.existsSync(oldFilePath)) {
        try {
          fs.unlinkSync(oldFilePath);
        } catch (_) {}
      }
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: relativeAvatarUrl },
    });

    return {
      success: true,
      message: 'تم تحديث صورة الملف الشخصي بنجاح',
      avatarUrl: relativeAvatarUrl,
    };
  }

  async deleteAvatar(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    if (user.avatarUrl && user.avatarUrl.startsWith('/uploads/avatars/')) {
      const uploadDir = path.join(process.cwd(), 'uploads', 'avatars');
      const fileName = path.basename(user.avatarUrl);
      const filePath = path.join(uploadDir, fileName);
      if (fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch (_) {}
      }
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: null },
    });

    return {
      success: true,
      message: 'تم حذف صورة الملف الشخصي والعودة للصورة الافتراضية',
      avatarUrl: null,
    };
  }
}
