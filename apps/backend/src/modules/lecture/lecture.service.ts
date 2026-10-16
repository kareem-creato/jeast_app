import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { CheckInDto, HeartbeatDto, CreateLectureDto, UploadRecordingDto } from './dto/lecture.dto';
import {
  GenerateScheduleDto,
  BatchCreateLecturesDto,
  UpdateLectureStatusDto,
  UpdateMeetingDto,
} from './dto/schedule-generation.dto';
import { Role, LectureStatus, MeetingProvider, RecordingProvider } from '@prisma/client';
import * as crypto from 'crypto';

@Injectable()
export class LectureService {
  constructor(private prisma: PrismaService) {}

  private getTimeBucket(): number {
    return Math.floor(Date.now() / 60000);
  }

  /**
   * Get lectures filtered by User Role & Multi-Tenancy
   */
  async getLecturesFiltered(user: any, filters: { courseId?: string; status?: LectureStatus; departmentId?: string; academicLevelId?: string }) {
    const institutionId = user.institutionId;

    const whereClause: any = { institutionId };

    if (filters.status) {
      whereClause.status = filters.status;
    }
    if (filters.courseId) {
      whereClause.courseId = filters.courseId;
    }
    if (filters.departmentId) {
      whereClause.departmentId = filters.departmentId;
    }
    if (filters.academicLevelId) {
      whereClause.academicLevelId = filters.academicLevelId;
    }

    if (user.role === Role.FACULTY) {
      whereClause.facultyId = user.userId || user.sub;
    } else if (user.role === Role.STUDENT) {
      // Find courses student is enrolled in
      const enrollments = await this.prisma.enrollment.findMany({
        where: { studentId: user.userId || user.sub, institutionId },
        select: { courseId: true },
      });
      const enrolledCourseIds = enrollments.map((e) => e.courseId);
      whereClause.courseId = { in: enrolledCourseIds };
    }

    return this.prisma.lecture.findMany({
      where: whereClause,
      include: {
        course: { select: { id: true, name: true, code: true } },
        department: { select: { id: true, name: true } },
        academicLevel: { select: { id: true, name: true } },
        academicYear: { select: { id: true, name: true } },
        engagements: true,
      },
      orderBy: { startTime: 'asc' },
    });
  }

  /**
   * Get single lecture with full details
   */
  async getLectureDetails(id: string, user: any) {
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
      include: {
        course: { select: { id: true, name: true, code: true, description: true } },
        faculty: { select: { id: true, name: true, email: true, avatarUrl: true } },
        department: { select: { id: true, name: true } },
        academicLevel: { select: { id: true, name: true } },
        engagements: true,
        attendanceRecords: {
          include: { student: { select: { id: true, name: true, email: true } } },
        },
      },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }

    return lecture;
  }

  /**
   * Create Single Lecture
   */
  async createLecture(dto: CreateLectureDto, user: any) {
    const institutionId = user?.institutionId;
    const facultyId = user?.userId || user?.sub;
    const facultyName = user?.name || 'د. عضو هيئة تدريس';

    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);

    if (end <= start) {
      throw new BadRequestException('وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية');
    }

    if (dto.type === 'IN_PERSON' && dto.locationName) {
      const existingLectures = await this.prisma.lecture.findMany({
        where: {
          institutionId,
          locationName: dto.locationName,
          type: 'IN_PERSON',
        },
      });

      const hasConflict = existingLectures.some((l) => {
        const lStart = new Date(l.startTime);
        const lEnd = new Date(l.endTime);
        return start < lEnd && end > lStart;
      });

      if (hasConflict) {
        throw new BadRequestException(
          `تعارض أمن الجدولة: القاعة (${dto.locationName}) محجوزة بالفعل لمحاضرة أخرى في نفس الفترة الزمنية المحدد.`,
        );
      }
    }

    const newLecture = await this.prisma.lecture.create({
      data: {
        title: dto.title,
        courseId: dto.courseId,
        facultyId,
        facultyName,
        type: dto.type,
        startTime: start,
        endTime: end,
        locationName: dto.locationName,
        meetingUrl: dto.meetingUrl,
        institutionId,
      },
    });

    await this.prisma.lectureEngagement.create({
      data: {
        lectureId: newLecture.id,
        totalAttendees: 0,
        averageStayMinutes: 0.0,
        engagementScore: 0.0,
        institutionId,
      },
    });

    return newLecture;
  }

  /**
   * Automated Central Schedule Solver & Conflict Detector
   */
  async generateSchedule(dto: GenerateScheduleDto, user: any) {
    const institutionId = user.institutionId;

    const courses = await this.prisma.course.findMany({
      where: {
        id: { in: dto.courseIds },
        institutionId,
      },
      include: {
        facultyCourses: {
          include: { faculty: { select: { id: true, name: true } } },
        },
      },
    });

    if (!courses || courses.length === 0) {
      throw new BadRequestException('لم يتم العثور على المواد المحددة في مؤسستك');
    }

    const proposedSlots: any[] = [];
    const conflicts: string[] = [];
    let slotIndex = 0;

    for (const course of courses) {
      const assignedFaculty = course.facultyCourses[0]?.faculty;
      const facultyId = assignedFaculty?.id || user.userId;
      const facultyName = assignedFaculty?.name || user.name || 'عضو هيئة تدريس';

      const slot = dto.timeSlots[slotIndex % dto.timeSlots.length];
      const location = dto.locationNames && dto.locationNames.length > 0
        ? dto.locationNames[slotIndex % dto.locationNames.length]
        : 'قاعة المحاضرات الرئيسية';

      const isFacultyBusy = proposedSlots.some(
        (s) => s.facultyId === facultyId && s.dayOfWeek === slot.dayOfWeek && s.startTime === slot.startTime,
      );

      if (isFacultyBusy) {
        conflicts.push(`تعارض: المحاضر ${facultyName} محجوز في وقت آخر (${slot.dayOfWeek} الساعة ${slot.startTime})`);
      }

      proposedSlots.push({
        id: `gen_lect_${slotIndex + 1}`,
        title: `محاضرة ${course.name}`,
        courseId: course.id,
        courseName: course.name,
        courseCode: course.code,
        facultyId,
        facultyName,
        type: 'IN_PERSON',
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        locationName: location,
        departmentId: dto.departmentId || course.departmentId,
        academicLevelId: dto.academicLevelId || course.academicLevelId,
        academicYearId: dto.academicYearId || course.academicYearId,
      });

      slotIndex++;
    }

    return {
      success: true,
      generatedSlotsCount: proposedSlots.length,
      conflictsCount: conflicts.length,
      conflicts,
      schedule: proposedSlots,
    };
  }

  /**
   * Batch Create & Save Persistent Schedule
   */
  async batchCreateLectures(dto: BatchCreateLecturesDto, user: any) {
    const institutionId = user.institutionId;

    return this.prisma.$transaction(async (tx) => {
      const createdLectures: any[] = [];

      for (const item of dto.lectures) {
        const lecture = await tx.lecture.create({
          data: {
            title: item.title,
            courseId: item.courseId,
            facultyId: item.facultyId,
            facultyName: item.facultyName,
            type: item.type || 'IN_PERSON',
            startTime: new Date(item.startTime),
            endTime: new Date(item.endTime),
            locationName: item.locationName,
            meetingUrl: item.meetingUrl,
            departmentId: item.departmentId,
            academicLevelId: item.academicLevelId,
            academicYearId: item.academicYearId,
            institutionId,
          },
        });

        await tx.lectureEngagement.create({
          data: {
            lectureId: lecture.id,
            totalAttendees: 0,
            averageStayMinutes: 0.0,
            engagementScore: 0.0,
            institutionId,
          },
        });

        createdLectures.push(lecture);
      }

      return {
        success: true,
        message: 'تم حفظ الجدول الدراسي بنجاح في قاعدة البيانات',
        savedCount: createdLectures.length,
        lectures: createdLectures,
      };
    });
  }

  /**
   * Update Lecture Lifecycle Status
   */
  async updateLectureStatus(id: string, dto: UpdateLectureStatusDto, user: any) {
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }

    const updated = await this.prisma.lecture.update({
      where: { id },
      data: { status: dto.status as LectureStatus },
    });

    return {
      success: true,
      message: `تم تغيير حالة المحاضرة إلى ${dto.status}`,
      lecture: updated,
    };
  }

  /**
   * Update Meeting URL & Provider
   */
  async updateMeetingDetails(id: string, dto: UpdateMeetingDto, user: any) {
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }

    const updated = await this.prisma.lecture.update({
      where: { id },
      data: {
        meetingUrl: dto.meetingUrl,
        meetingProvider: (dto.meetingProvider as MeetingProvider) || MeetingProvider.CUSTOM,
      },
    });

    return {
      success: true,
      message: 'تم تحديث رابط الاجتماع ومزود البث التفاعلي للمحاضرة بنجاح',
      meetingUrl: updated.meetingUrl,
      meetingProvider: updated.meetingProvider,
    };
  }

  /**
   * Delete Lecture
   */
  async deleteLecture(id: string) {
    const lecture = await this.prisma.lecture.findUnique({ where: { id } });
    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }

    await this.prisma.lecture.delete({ where: { id } });
    return { success: true, message: 'تم حذف المحاضرة وإلغاء جدولتها بنجاح' };
  }

  /**
   * Upload / Link Lecture Recording
   */
  async uploadRecording(id: string, dto: UploadRecordingDto, user: any) {
    const institutionId = user?.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }

    await this.prisma.lecture.update({
      where: { id },
      data: {
        recordingUrl: dto.recordingUrl,
        recordingProvider: RecordingProvider.LOCAL_STORAGE,
      },
    });

    let engagement = await this.prisma.lectureEngagement.findFirst({
      where: { lectureId: id },
    });

    if (!engagement) {
      engagement = await this.prisma.lectureEngagement.create({
        data: {
          lectureId: id,
          recordingUrl: dto.recordingUrl,
          institutionId,
        },
      });
    } else {
      engagement = await this.prisma.lectureEngagement.update({
        where: { id: engagement.id },
        data: { recordingUrl: dto.recordingUrl },
      });
    }

    return {
      success: true,
      message: 'تم رفع وتأكيد رابط تسجيل المحاضرة بنجاح',
      recordingUrl: dto.recordingUrl,
      engagementId: engagement.id,
    };
  }

  async getLectureQrCode(lectureId: string) {
    const timeBucket = this.getTimeBucket();
    const secret = `jeasr_secret_${lectureId}`;

    const hash = crypto
      .createHmac('sha256', secret)
      .update(`${lectureId}:${timeBucket}`)
      .digest('hex')
      .substring(0, 10);

    const token = `QR_LECTURE:${lectureId}:${timeBucket}:${hash}`;
    const secondsRemaining = 60 - (Math.floor(Date.now() / 1000) % 60);

    return {
      lectureId,
      timeBucket,
      secondsRemaining,
      qrToken: token,
      expiresAt: new Date(Date.now() + secondsRemaining * 1000).toISOString(),
    };
  }

  async getLecturePasscode(lectureId: string) {
    const timeBucket = this.getTimeBucket();
    const secret = `passcode_${lectureId}`;

    const hashHex = crypto
      .createHmac('sha256', secret)
      .update(`${lectureId}:${timeBucket}`)
      .digest('hex');

    const passcodeInt = parseInt(hashHex.substring(0, 8), 16) % 1000000;
    const passcode = passcodeInt.toString().padStart(6, '0');
    const secondsRemaining = 60 - (Math.floor(Date.now() / 1000) % 60);

    return {
      lectureId,
      passcode,
      secondsRemaining,
      expiresAt: new Date(Date.now() + secondsRemaining * 1000).toISOString(),
    };
  }

  async checkIn(lectureId: string, dto: CheckInDto, user: any) {
    const timeBucket = this.getTimeBucket();
    const studentId = user?.userId || user?.sub;

    if (dto.qrToken) {
      const parts = dto.qrToken.split(':');
      if (parts.length < 4 || parts[0] !== 'QR_LECTURE' || parts[1] !== lectureId) {
        throw new BadRequestException('رمز QR المسحوح غير صحيح أو منتهي الصلاحية');
      }
      const tokenBucket = parseInt(parts[2], 10);
      if (Math.abs(timeBucket - tokenBucket) > 1) {
        throw new BadRequestException('انتهت صلاحية رمز الـ QR المصور (يتغير كل 60 ثانية)');
      }
    } else if (dto.passcode) {
      const expectedPasscode = (await this.getLecturePasscode(lectureId)).passcode;
      if (dto.passcode.trim() !== expectedPasscode) {
        throw new BadRequestException('كود الدخول المكون من 6 أرقام غير صحيح أو انتهت صلاحيته');
      }
    } else {
      throw new BadRequestException('يرجى تقديم رمز QR المسحوح أو كود الدخول المكون من 6 أرقام');
    }

    let courseId = 'c1';
    const lecture = await this.prisma.lecture.findUnique({ where: { id: lectureId } });
    if (lecture) {
      courseId = lecture.courseId;
    }

    const attendanceRecord = await this.prisma.attendanceRecord.create({
      data: {
        studentId,
        courseId,
        lectureId,
        status: 'PRESENT',
        date: new Date(),
        institutionId: user?.institutionId,
      },
    });

    return {
      success: true,
      message: 'تم تسجيل الحضور بنجاح في المحاضرة',
      attendanceId: attendanceRecord.id,
      timestamp: new Date().toISOString(),
      networkVerified: !!dto.wifiSsid,
      wifiSsid: dto.wifiSsid || 'غير محدد (ويب/شبكة عامة)',
    };
  }

  async recordHeartbeat(lectureId: string, dto: HeartbeatDto, user: any) {
    const studentId = user?.userId || user?.sub;

    return {
      success: true,
      lectureId,
      studentId,
      trackedSeconds: dto.durationSeconds,
      timestamp: new Date().toISOString(),
      status: 'ACTIVE_ONLINE_SESSION',
    };
  }
}
