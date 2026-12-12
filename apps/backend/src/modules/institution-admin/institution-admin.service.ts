import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import {
  ApproveFacultyDto,
  RejectFacultyDto,
  UpdateFacultyAssignmentsDto,
  TransferStudentDto,
  UpdateStudentStatusDto,
  EnrollStudentCoursesDto,
  CreateCourseDto,
  UpdateCourseDto,
} from './dto/institution-admin.dto';
import {
  FacultyNotificationEvent,
  Prisma,
  Role,
  UserStatus,
  JoinRequestStatus,
} from '@prisma/client';

@Injectable()
export class InstitutionAdminService {
  constructor(private prisma: PrismaService) {}

  private requireInstitutionAdmin(adminUser: any): {
    institutionId: string;
    actorId: string;
  } {
    const actorId = adminUser?.userId || adminUser?.sub;
    if (
      adminUser?.role !== Role.ADMIN ||
      typeof adminUser?.institutionId !== 'string' ||
      !adminUser.institutionId ||
      typeof actorId !== 'string' ||
      !actorId
    ) {
      throw new ForbiddenException('يلزم مسؤول مؤسسة موثق لتنفيذ العملية');
    }
    return { institutionId: adminUser.institutionId, actorId };
  }

  async getInstitutionIdentity(adminUser: any) {
    const { institutionId, actorId } =
      this.requireInstitutionAdmin(adminUser);
    const membership = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: {
        role: true,
        institutionId: true,
        institution: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    const institution = membership?.institution;
    if (
      !membership ||
      membership.role !== Role.ADMIN ||
      membership.institutionId !== institutionId ||
      !institution ||
      institution.id !== institutionId
    ) {
      throw new ForbiddenException('لا يوجد انتساب مسؤول صالح لهذه المؤسسة');
    }

    return {
      id: institution.id,
      name: institution.name,
      slug: institution.slug,
    };
  }

  /**
   * List Faculty Join Requests for current Institution
   */
  async getFacultyRequests(user: any, statusFilter?: JoinRequestStatus) {
    const { institutionId } = this.requireInstitutionAdmin(user);

    const whereClause: any = { institutionId };
    if (statusFilter) {
      whereClause.status = statusFilter;
    }

    return this.prisma.facultyJoinRequest.findMany({
      where: whereClause,
      include: {
        faculty: {
          select: {
            id: true,
            name: true,
            email: true,
            status: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get all Faculty members belonging to Institution with their assignments
   */
  async getFacultyMembers(adminUser: any) {
    const institutionId = adminUser.institutionId;

    return this.prisma.user.findMany({
      where: {
        institutionId,
        role: Role.FACULTY,
      },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        avatarUrl: true,
        createdAt: true,
        facultyDepartments: {
          include: {
            department: { select: { id: true, name: true, code: true } },
          },
        },
        facultyAcademicLevels: {
          include: { academicLevel: { select: { id: true, name: true } } },
        },
        facultyCourses: {
          include: { course: { select: { id: true, name: true, code: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get specific Faculty member details with assignments
   */
  async getFacultyDetails(facultyId: string, adminUser: any) {
    const institutionId = adminUser.institutionId;

    const faculty = await this.prisma.user.findFirst({
      where: {
        id: facultyId,
        institutionId,
        role: Role.FACULTY,
      },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        avatarUrl: true,
        createdAt: true,
        facultyDepartments: {
          include: {
            department: { select: { id: true, name: true, code: true } },
          },
        },
        facultyAcademicLevels: {
          include: { academicLevel: { select: { id: true, name: true } } },
        },
        facultyCourses: {
          include: { course: { select: { id: true, name: true, code: true } } },
        },
      },
    });

    if (!faculty) {
      throw new NotFoundException(
        'عضو هيئة التدريس غير موجود أو غير تابع لمؤسستك',
      );
    }

    return faculty;
  }

  /**
   * Approve Faculty Join Request (Atomic Prisma Transaction)
   */
  async approveFaculty(
    facultyId: string,
    dto: ApproveFacultyDto,
    adminUser: any,
  ) {
    const { institutionId, actorId } =
      this.requireInstitutionAdmin(adminUser);
    return this.prisma.$transaction(async (tx) => {
      const faculty = await tx.user.findFirst({
        where: { id: facultyId, institutionId, role: Role.FACULTY },
      });
      if (!faculty) {
        throw new NotFoundException(
          'حساب عضو هيئة التدريس غير موجود أو غير تابع لمؤسستك',
        );
      }
      const joinRequest = await tx.facultyJoinRequest.findFirst({
        where: {
          facultyId,
          institutionId,
          status: JoinRequestStatus.PENDING,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!joinRequest || faculty.status !== UserStatus.PENDING_APPROVAL) {
        throw new ConflictException(
          'لا يوجد طلب انضمام معلق صالح للمراجعة',
        );
      }
      const deptIds =
        dto.approvedDepartmentIds ?? joinRequest.requestedDepartmentIds ?? [];
      const levelIds =
        dto.approvedAcademicLevelIds ??
        joinRequest.requestedAcademicLevelIds ??
        [];
      const courseIds =
        dto.approvedCourseIds ?? joinRequest.requestedCourseIds ?? [];

      await this.validateFacultyAssignments(
        tx,
        institutionId,
        deptIds,
        levelIds,
        courseIds,
      );

      const requestChanged = await tx.facultyJoinRequest.updateMany({
        where: {
          id: joinRequest.id,
          facultyId,
          institutionId,
          status: JoinRequestStatus.PENDING,
        },
        data: { status: JoinRequestStatus.APPROVED, reviewedBy: actorId },
      });
      const userChanged = await tx.user.updateMany({
        where: {
          id: facultyId,
          institutionId,
          role: Role.FACULTY,
          status: UserStatus.PENDING_APPROVAL,
        },
        data: {
          status: UserStatus.ACTIVE,
          tokenVersion: { increment: 1 },
        },
      });
      if (requestChanged.count !== 1 || userChanged.count !== 1) {
        throw new ConflictException(
          'تمت مراجعة الطلب أو تغيرت حالته؛ أعد تحميل قائمة الطلبات',
        );
      }
      const updatedUser = await tx.user.findFirstOrThrow({
        where: { id: facultyId, institutionId, role: Role.FACULTY },
      });

      const previousCourses = await tx.facultyCourse.findMany({
        where: { facultyId, institutionId },
        select: { courseId: true },
      });
      await tx.facultyDepartment.deleteMany({
        where: { facultyId, institutionId },
      });
      await tx.facultyAcademicLevel.deleteMany({
        where: { facultyId, institutionId },
      });
      await tx.facultyCourse.deleteMany({
        where: { facultyId, institutionId },
      });

      await this.persistFacultyAssignments(
        tx,
        facultyId,
        institutionId,
        deptIds,
        levelIds,
        courseIds,
      );
      await this.ensureCourseLeads(tx, institutionId, [
        ...previousCourses.map((assignment) => assignment.courseId),
        ...courseIds,
      ]);

      await tx.institutionAuditLog.create({
        data: {
          institutionId,
          actorId,
          action: 'FACULTY_APPROVED',
          previousValue: 'PENDING_APPROVAL',
          newValue: 'ACTIVE',
          result: 'SUCCESS',
          metadata: {
            targetFacultyId: facultyId,
            joinRequestId: joinRequest.id,
            decision: 'APPROVED',
          },
        },
      });
      const institution = await tx.institution.findUniqueOrThrow({
        where: { id: institutionId },
        select: { name: true },
      });
      await tx.notificationOutbox.create({
        data: {
          institutionId,
          targetAccountId: facultyId,
          eventType: FacultyNotificationEvent.APPROVAL,
          destination: faculty.email,
          payload: {
            facultyName: faculty.name,
            institutionName: institution.name,
          },
          idempotencyKey: `faculty:${joinRequest.id}:APPROVAL`,
        },
      });

      return {
        success: true,
        message:
          'تمت الموافقة على طلب عضو هيئة التدريس وتفعيل حسابه وتكليفاته بنجاح',
        faculty: {
          id: updatedUser.id,
          name: updatedUser.name,
          email: updatedUser.email,
          status: updatedUser.status,
        },
      };
    });
  }

  /**
   * Reject Faculty Join Request
   */
  async rejectFaculty(
    facultyId: string,
    dto: RejectFacultyDto,
    adminUser: any,
  ) {
    const { institutionId, actorId } =
      this.requireInstitutionAdmin(adminUser);
    const reason = dto.reason?.trim();
    if (!reason) throw new BadRequestException('سبب الرفض مطلوب');

    return this.prisma.$transaction(async (tx) => {
      const faculty = await tx.user.findFirst({
        where: { id: facultyId, institutionId, role: Role.FACULTY },
      });
      if (!faculty) {
        throw new NotFoundException(
          'حساب عضو هيئة التدريس غير موجود أو غير تابع لمؤسستك',
        );
      }
      const joinRequest = await tx.facultyJoinRequest.findFirst({
        where: {
          facultyId,
          institutionId,
          status: JoinRequestStatus.PENDING,
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!joinRequest || faculty.status !== UserStatus.PENDING_APPROVAL) {
        throw new ConflictException(
          'لا يوجد طلب انضمام معلق صالح للمراجعة',
        );
      }

      const requestChanged = await tx.facultyJoinRequest.updateMany({
        where: {
          id: joinRequest.id,
          facultyId,
          institutionId,
          status: JoinRequestStatus.PENDING,
        },
        data: { status: JoinRequestStatus.REJECTED, reviewedBy: actorId },
      });
      const userChanged = await tx.user.updateMany({
        where: {
          id: facultyId,
          institutionId,
          role: Role.FACULTY,
          status: UserStatus.PENDING_APPROVAL,
        },
        data: {
          status: UserStatus.INACTIVE,
          tokenVersion: { increment: 1 },
        },
      });
      if (requestChanged.count !== 1 || userChanged.count !== 1) {
        throw new ConflictException(
          'تمت مراجعة الطلب أو تغيرت حالته؛ أعد تحميل قائمة الطلبات',
        );
      }

      await tx.institutionAuditLog.create({
        data: {
          institutionId,
          actorId,
          action: 'FACULTY_REJECTED',
          previousValue: 'PENDING_APPROVAL',
          newValue: 'INACTIVE',
          result: 'SUCCESS',
          metadata: {
            targetFacultyId: facultyId,
            joinRequestId: joinRequest.id,
            decision: 'REJECTED',
            reason,
          },
        },
      });
      const institution = await tx.institution.findUniqueOrThrow({
        where: { id: institutionId },
        select: { name: true },
      });
      await tx.notificationOutbox.create({
        data: {
          institutionId,
          targetAccountId: facultyId,
          eventType: FacultyNotificationEvent.REJECTION,
          destination: faculty.email,
          payload: {
            facultyName: faculty.name,
            institutionName: institution.name,
            reason,
          },
          idempotencyKey: `faculty:${joinRequest.id}:REJECTION`,
        },
      });

      return {
        success: true,
        message: 'تم رفض طلب الانضمام وتعديل حالة الحساب إلى غير نشط',
        reason,
        facultyId,
      };
    });
  }

  /**
   * Update Faculty Assignments (Atomic Prisma Transaction)
   */
  async updateFacultyAssignments(
    facultyId: string,
    dto: UpdateFacultyAssignmentsDto,
    adminUser: any,
  ) {
    const institutionId = adminUser.institutionId;

    const faculty = await this.prisma.user.findUnique({
      where: { id: facultyId },
    });

    if (
      !faculty ||
      faculty.institutionId !== institutionId ||
      faculty.role !== Role.FACULTY
    ) {
      throw new NotFoundException(
        'عضو هيئة التدريس غير موجود أو غير تابع لمؤسستك',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await this.validateFacultyAssignments(
        tx,
        institutionId,
        dto.departmentIds,
        dto.academicLevelIds,
        dto.courseIds,
        false,
      );

      const previousCourses = await tx.facultyCourse.findMany({
        where: { facultyId, institutionId },
        select: { courseId: true },
      });
      await tx.facultyDepartment.deleteMany({
        where: { facultyId, institutionId },
      });
      await tx.facultyAcademicLevel.deleteMany({
        where: { facultyId, institutionId },
      });
      await tx.facultyCourse.deleteMany({
        where: { facultyId, institutionId },
      });

      await this.persistFacultyAssignments(
        tx,
        facultyId,
        institutionId,
        dto.departmentIds,
        dto.academicLevelIds,
        dto.courseIds,
      );
      await this.ensureCourseLeads(tx, institutionId, [
        ...previousCourses.map((assignment) => assignment.courseId),
        ...dto.courseIds,
      ]);

      return {
        success: true,
        message:
          'تم تحديث تكليفات الأقسام والسنوات والمواد لعضو هيئة التدريس بنجاح',
        facultyId,
        assignedDepartmentsCount: dto.departmentIds.length,
        assignedLevelsCount: dto.academicLevelIds.length,
        assignedCoursesCount: dto.courseIds.length,
      };
    });
  }

  private async validateFacultyAssignments(
    tx: Prisma.TransactionClient,
    institutionId: string,
    departmentIds: string[],
    academicLevelIds: string[],
    courseIds: string[],
    requireTeachingAssignment = true,
  ) {
    const uniqueDepartmentIds = [...new Set(departmentIds)];
    const uniqueLevelIds = [...new Set(academicLevelIds)];
    const uniqueCourseIds = [...new Set(courseIds)];

    if (
      requireTeachingAssignment &&
      (uniqueLevelIds.length === 0 || uniqueCourseIds.length === 0)
    ) {
      throw new BadRequestException(
        'يجب تكليف عضو هيئة التدريس بدفعة واحدة ومقرر دراسي واحد على الأقل قبل الاعتماد',
      );
    }

    const [departments, levels, courses] = await Promise.all([
      tx.department.findMany({
        where: { id: { in: uniqueDepartmentIds }, institutionId },
        select: { id: true },
      }),
      tx.academicLevel.findMany({
        where: { id: { in: uniqueLevelIds }, institutionId },
        select: { id: true, departmentId: true },
      }),
      tx.course.findMany({
        where: { id: { in: uniqueCourseIds }, institutionId },
        select: { id: true, departmentId: true, academicLevelId: true },
      }),
    ]);

    if (departments.length !== uniqueDepartmentIds.length) {
      throw new BadRequestException('يوجد قسم غير صالح أو لا يتبع هذه المؤسسة');
    }
    if (levels.length !== uniqueLevelIds.length) {
      throw new BadRequestException(
        'توجد دفعة أو مستوى أكاديمي غير صالح أو لا يتبع هذه المؤسسة',
      );
    }
    if (courses.length !== uniqueCourseIds.length) {
      throw new BadRequestException(
        'يوجد مقرر غير صالح أو لا يتبع هذه المؤسسة',
      );
    }

    const departmentSet = new Set(uniqueDepartmentIds);
    const levelMap = new Map(levels.map((level) => [level.id, level]));
    for (const level of levels) {
      if (departmentSet.size > 0 && !departmentSet.has(level.departmentId)) {
        throw new BadRequestException(
          'كل دفعة مختارة يجب أن تتبع أحد الأقسام المكلف بها عضو هيئة التدريس',
        );
      }
    }

    for (const course of courses) {
      if (
        course.departmentId &&
        departmentSet.size > 0 &&
        !departmentSet.has(course.departmentId)
      ) {
        throw new BadRequestException(
          'يوجد مقرر يتبع قسمًا غير محدد ضمن التكليف',
        );
      }
      if (course.academicLevelId) {
        const assignedLevel = levelMap.get(course.academicLevelId);
        if (!assignedLevel) {
          throw new BadRequestException(
            'يوجد مقرر يتبع دفعة غير محددة ضمن التكليف',
          );
        }
        if (
          course.departmentId &&
          course.departmentId !== assignedLevel.departmentId
        ) {
          throw new BadRequestException(
            'القسم المحدد للمقرر لا يطابق القسم التابع له المستوى الأكاديمي',
          );
        }
      }
    }
  }

  private async persistFacultyAssignments(
    tx: Prisma.TransactionClient,
    facultyId: string,
    institutionId: string,
    departmentIds: string[],
    academicLevelIds: string[],
    courseIds: string[],
  ) {
    const uniqueDepartmentIds = [...new Set(departmentIds)];
    const uniqueLevelIds = [...new Set(academicLevelIds)];
    const uniqueCourseIds = [...new Set(courseIds)];

    if (uniqueDepartmentIds.length > 0) {
      await tx.facultyDepartment.createMany({
        data: uniqueDepartmentIds.map((departmentId) => ({
          facultyId,
          departmentId,
          institutionId,
        })),
      });
    }
    if (uniqueLevelIds.length > 0) {
      await tx.facultyAcademicLevel.createMany({
        data: uniqueLevelIds.map((academicLevelId) => ({
          facultyId,
          academicLevelId,
          institutionId,
        })),
      });
    }
    if (uniqueCourseIds.length > 0) {
      await tx.facultyCourse.createMany({
        data: uniqueCourseIds.map((courseId) => ({
          facultyId,
          courseId,
          institutionId,
        })),
      });
    }
  }

  private async ensureCourseLeads(
    tx: Prisma.TransactionClient,
    institutionId: string,
    courseIds: string[],
  ) {
    for (const courseId of [...new Set(courseIds)]) {
      const currentLead = await tx.facultyCourse.findFirst({
        where: { courseId, institutionId, isCourseLead: true },
        select: { id: true },
      });
      if (currentLead) continue;
      const oldestAssignment = await tx.facultyCourse.findFirst({
        where: { courseId, institutionId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (oldestAssignment) {
        await tx.facultyCourse.update({
          where: { id: oldestAssignment.id },
          data: { isCourseLead: true },
        });
      }
    }
  }

  /**
   * Get Students for current Institution with Filtering & Search
   */
  async getStudents(
    adminUser: any,
    filters: {
      search?: string;
      departmentId?: string;
      academicLevelId?: string;
      status?: UserStatus;
    },
  ) {
    const institutionId = adminUser.institutionId;

    const whereClause: any = {
      institutionId,
      role: Role.STUDENT,
    };

    if (filters.status) {
      whereClause.status = filters.status;
    }

    if (filters.departmentId) {
      whereClause.departmentId = filters.departmentId;
    }

    if (filters.academicLevelId) {
      whereClause.academicLevelId = filters.academicLevelId;
    }

    if (filters.search && filters.search.trim().length > 0) {
      const q = filters.search.trim();
      whereClause.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        createdAt: true,
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true, orderIndex: true } },
        enrollments: {
          include: { course: { select: { id: true, name: true, code: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Transfer Student to new Department / AcademicLevel
   */
  async transferStudent(
    studentId: string,
    dto: TransferStudentDto,
    adminUser: any,
  ) {
    const institutionId = adminUser.institutionId;

    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
    });

    if (
      !student ||
      student.institutionId !== institutionId ||
      student.role !== Role.STUDENT
    ) {
      throw new NotFoundException(
        'حساب الطالب غير موجود أو غير تابع لمؤسستك التعليمية',
      );
    }

    const newDepartment = await this.prisma.department.findUnique({
      where: { id: dto.newDepartmentId },
    });

    if (!newDepartment || newDepartment.institutionId !== institutionId) {
      throw new BadRequestException(
        'القسم الجديد المختار غير تابع لمؤسستك التعليمية',
      );
    }

    const newAcademicLevel = await this.prisma.academicLevel.findUnique({
      where: { id: dto.newAcademicLevelId },
    });

    if (
      !newAcademicLevel ||
      newAcademicLevel.departmentId !== newDepartment.id ||
      newAcademicLevel.institutionId !== institutionId
    ) {
      throw new BadRequestException(
        'السنة الدراسية / المستوى الجديد غير تابع للقسم الجديد المحدّد',
      );
    }

    const updatedStudent = await this.prisma.user.update({
      where: { id: student.id },
      data: {
        departmentId: newDepartment.id,
        academicLevelId: newAcademicLevel.id,
      },
      include: {
        department: { select: { name: true } },
        academicLevel: { select: { name: true } },
      },
    });

    return {
      success: true,
      message: 'تم نقل الطالب وتعديل تسكينه الأكاديمي بنجاح',
      student: {
        id: updatedStudent.id,
        name: updatedStudent.name,
        email: updatedStudent.email,
        newDepartment: updatedStudent.department?.name,
        newAcademicLevel: updatedStudent.academicLevel?.name,
      },
    };
  }

  /**
   * Enroll Student in courses
   */
  async enrollStudentInCourses(
    studentId: string,
    dto: EnrollStudentCoursesDto,
    adminUser: any,
  ) {
    const institutionId = adminUser.institutionId;

    const student = await this.prisma.user.findFirst({
      where: { id: studentId, institutionId, role: Role.STUDENT },
    });

    if (!student) {
      throw new NotFoundException('الطالب غير موجود أو غير تابع للمؤسسة');
    }

    const uniqueCourseIds = [...new Set(dto.courseIds)];
    if (uniqueCourseIds.length === 0) {
      throw new BadRequestException('يرجى تحديد مقرر دراسي واحد على الأقل');
    }

    return this.prisma.$transaction(async (tx) => {
      const courses = await tx.course.findMany({
        where: { id: { in: uniqueCourseIds }, institutionId },
        select: { id: true },
      });
      if (courses.length !== uniqueCourseIds.length) {
        throw new BadRequestException(
          'أحد المقررات المختارة غير موجود أو لا يتبع هذه المؤسسة',
        );
      }

      await tx.enrollment.deleteMany({
        where: { studentId, institutionId },
      });

      for (const courseId of uniqueCourseIds) {
        await tx.enrollment.create({
          data: {
            studentId,
            courseId,
            institutionId,
          },
        });
      }

      return {
        success: true,
        message: 'تم تحديث المواد الدراسية المسجل بها الطالب بنجاح',
        studentId,
        enrolledCount: uniqueCourseIds.length,
      };
    });
  }

  /**
   * Get Student Enrollments
   */
  async getStudentEnrollments(studentId: string, adminUser: any) {
    const institutionId = adminUser.institutionId;
    const student = await this.prisma.user.findFirst({
      where: { id: studentId, institutionId, role: Role.STUDENT },
      select: { id: true },
    });
    if (!student) {
      throw new NotFoundException('الطالب غير موجود أو غير تابع للمؤسسة');
    }

    return this.prisma.enrollment.findMany({
      where: { studentId, institutionId },
      include: {
        course: {
          select: { id: true, name: true, code: true, description: true },
        },
      },
    });
  }

  /**
   * Update Student Administrative Status
   */
  async updateStudentStatus(
    studentId: string,
    dto: UpdateStudentStatusDto,
    adminUser: any,
  ) {
    const institutionId = adminUser.institutionId;

    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
    });

    if (
      !student ||
      student.institutionId !== institutionId ||
      student.role !== Role.STUDENT
    ) {
      throw new NotFoundException('طالب غير موجود أو غير تابع لمؤسستك');
    }

    const updated = await this.prisma.user.update({
      where: { id: student.id },
      data: { status: dto.status },
    });

    return {
      success: true,
      message: 'تم تحديث حالة حساب الطالب بنجاح',
      studentId: updated.id,
      status: updated.status,
    };
  }

  /**
   * Get all Courses belonging to current Institution with department, academic level, and academic year relations
   */
  async getCourses(
    adminUser: any,
    query?: { departmentId?: string; academicLevelId?: string },
  ) {
    const institutionId = adminUser.institutionId;

    const whereClause: any = { institutionId };
    if (query?.departmentId) {
      whereClause.departmentId = query.departmentId;
    }
    if (query?.academicLevelId) {
      whereClause.academicLevelId = query.academicLevelId;
    }

    return this.prisma.course.findMany({
      where: whereClause,
      include: {
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Create a new Course for current Institution
   */
  async createCourse(dto: CreateCourseDto, adminUser: any) {
    const institutionId = adminUser.institutionId;

    if (dto.departmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: dto.departmentId },
      });
      if (!dept || dept.institutionId !== institutionId) {
        throw new BadRequestException(
          'القسم المختار غير موجود أو غير تابع لمؤسستك',
        );
      }
    }

    if (dto.academicLevelId) {
      const level = await this.prisma.academicLevel.findUnique({
        where: { id: dto.academicLevelId },
      });
      if (!level || level.institutionId !== institutionId) {
        throw new BadRequestException(
          'المستوى الأكاديمي المختار غير موجود أو غير تابع لمؤسستك',
        );
      }
    }

    if (dto.academicYearId) {
      const year = await this.prisma.academicYear.findUnique({
        where: { id: dto.academicYearId },
      });
      if (!year || year.institutionId !== institutionId) {
        throw new BadRequestException(
          'العام الأكاديمي المختار غير موجود أو غير تابع لمؤسستك',
        );
      }
    }

    const existingCode = await this.prisma.course.findFirst({
      where: { institutionId, code: dto.code },
    });
    if (existingCode) {
      throw new BadRequestException(
        `رمز المادة الدراسية (${dto.code}) مستخدم بالفعل في هذه المؤسسة`,
      );
    }

    return this.prisma.course.create({
      data: {
        name: dto.name,
        code: dto.code,
        description: dto.description,
        institutionId,
        departmentId: dto.departmentId || null,
        academicLevelId: dto.academicLevelId || null,
        academicYearId: dto.academicYearId || null,
      },
      include: {
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Get Course details by ID for current Institution
   */
  async getCourseDetails(courseId: string, adminUser: any) {
    const institutionId = adminUser.institutionId;

    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
      include: {
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
        _count: {
          select: {
            facultyCourses: true,
            enrollments: true,
            lectures: true,
            assessments: true,
            courseDocuments: true,
          },
        },
      },
    });

    if (!course) {
      throw new NotFoundException(
        'المادة الدراسية غير موجودة أو غير تابعة لمؤسستك',
      );
    }

    return course;
  }

  /**
   * Update Course for current Institution
   */
  async updateCourse(courseId: string, dto: UpdateCourseDto, adminUser: any) {
    const institutionId = adminUser.institutionId;

    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
    });

    if (!course) {
      throw new NotFoundException(
        'المادة الدراسية غير موجودة أو غير تابعة لمؤسستك',
      );
    }

    if (dto.departmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: dto.departmentId },
      });
      if (!dept || dept.institutionId !== institutionId) {
        throw new BadRequestException(
          'القسم المختار غير موجود أو غير تابع لمؤسستك',
        );
      }
    }

    if (dto.academicLevelId) {
      const level = await this.prisma.academicLevel.findUnique({
        where: { id: dto.academicLevelId },
      });
      if (!level || level.institutionId !== institutionId) {
        throw new BadRequestException(
          'المستوى الأكاديمي المختار غير موجود أو غير تابع لمؤسستك',
        );
      }
    }

    if (dto.academicYearId) {
      const year = await this.prisma.academicYear.findUnique({
        where: { id: dto.academicYearId },
      });
      if (!year || year.institutionId !== institutionId) {
        throw new BadRequestException(
          'العام الأكاديمي المختار غير موجود أو غير تابع لمؤسستك',
        );
      }
    }

    if (dto.code && dto.code !== course.code) {
      const existingCode = await this.prisma.course.findFirst({
        where: { institutionId, code: dto.code },
      });
      if (existingCode) {
        throw new BadRequestException(
          `رمز المادة الدراسية (${dto.code}) مستخدم بالفعل في هذه المؤسسة`,
        );
      }
    }

    return this.prisma.course.update({
      where: { id: course.id },
      data: {
        name: dto.name ?? course.name,
        code: dto.code ?? course.code,
        description: dto.description ?? course.description,
        departmentId:
          dto.departmentId !== undefined
            ? dto.departmentId
            : course.departmentId,
        academicLevelId:
          dto.academicLevelId !== undefined
            ? dto.academicLevelId
            : course.academicLevelId,
        academicYearId:
          dto.academicYearId !== undefined
            ? dto.academicYearId
            : course.academicYearId,
      },
      include: {
        department: { select: { id: true, name: true, code: true } },
        academicLevel: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
      },
    });
  }

  /**
   * Delete Course for current Institution (safe check for dependent records)
   */
  async deleteCourse(courseId: string, adminUser: any) {
    const institutionId = adminUser.institutionId;

    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
      include: {
        _count: {
          select: {
            facultyCourses: true,
            enrollments: true,
            lectures: true,
            assessments: true,
            courseDocuments: true,
          },
        },
      },
    });

    if (!course) {
      throw new NotFoundException(
        'المادة الدراسية غير موجودة أو غير تابعة لمؤسستك',
      );
    }

    const { enrollments, lectures, assessments, facultyCourses } =
      course._count;
    if (
      enrollments > 0 ||
      lectures > 0 ||
      assessments > 0 ||
      facultyCourses > 0
    ) {
      throw new BadRequestException(
        'لا يمكن حذف المادة الدراسية لوجود تسجيلات طلاب أو محاضرات أو تقييمات أو تكليفات تدريس مرتبطة بها',
      );
    }

    await this.prisma.course.delete({
      where: { id: course.id },
    });

    return {
      success: true,
      message: 'تم حذف المادة الدراسية بنجاح',
      courseId: course.id,
    };
  }
}
