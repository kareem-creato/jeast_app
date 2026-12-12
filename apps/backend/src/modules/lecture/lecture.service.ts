import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import {
  CheckInDto,
  HeartbeatDto,
  CreateLectureDto,
  UploadRecordingDto,
} from './dto/lecture.dto';
import {
  GenerateScheduleDto,
  BatchCreateLecturesDto,
  UpdateLectureStatusDto,
  UpdateMeetingDto,
  RescheduleLectureDto,
} from './dto/schedule-generation.dto';
import {
  Role,
  LectureStatus,
  LectureType,
  MeetingProvider,
  RecordingProvider,
} from '@prisma/client';
import * as crypto from 'crypto';

interface ScheduleConflictCandidate {
  id: string;
  label: string;
  facultyId: string;
  facultyName: string;
  type: LectureType;
  startTime: Date;
  endTime: Date;
  locationName?: string;
}

const SCHEDULE_DAY_INDEX: Record<string, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

// Fixed Sunday anchor used only to compare recurring weekly slots. No wall-clock
// data is derived from it; persisted lectures are projected onto the same week.
const SCHEDULE_REFERENCE_SUNDAY = '2026-01-04T00:00:00.000Z';

@Injectable()
export class LectureService {
  constructor(private prisma: PrismaService) {}

  private getTimeBucket(): number {
    return Math.floor(Date.now() / 60000);
  }

  private async assertCourseAccess(courseId: string, user: any): Promise<void> {
    const institutionId = user?.institutionId;
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
      select: { id: true },
    });
    if (!course) {
      throw new BadRequestException('المادة الدراسية غير تابعة لمؤسستك');
    }
    if (user?.role === Role.FACULTY) {
      const facultyId = user.userId || user.sub;
      const assignment = await this.prisma.facultyCourse.findFirst({
        where: { courseId, facultyId, institutionId },
        select: { id: true },
      });
      if (!assignment) {
        throw new ForbiddenException('غير مكلف بتدريس هذه المادة');
      }
    }
  }

  private qrHash(lectureId: string, secret: string, bucket: number): string {
    return crypto
      .createHmac('sha256', secret)
      .update(`${lectureId}:${bucket}`)
      .digest('hex')
      .substring(0, 10);
  }

  private passcodeFor(lectureId: string, secret: string, bucket: number) {
    const hash = crypto
      .createHmac('sha256', secret)
      .update(`${lectureId}:${bucket}:passcode`)
      .digest('hex');
    return (parseInt(hash.substring(0, 8), 16) % 1000000)
      .toString()
      .padStart(6, '0');
  }

  // Column is kept non-null for legacy compatibility but is never trusted for
  // check-in; the live passcode is always derived from qrSecret per time bucket.
  private randomStoredPasscode(): string {
    return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
  }

  private safeHexEqual(left: string, right: string): boolean {
    const a = Buffer.from(left, 'utf8');
    const b = Buffer.from(right, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  private assertLectureOwnership(lecture: any, user: any): void {
    if (!user?.institutionId || !user?.role) {
      throw new ForbiddenException('هوية المستخدم غير مكتملة لإدارة المحاضرة');
    }
    if (user.role === Role.FACULTY && lecture.facultyId !== (user.userId || user.sub)) {
      throw new ForbiddenException('غير مسموح بإدارة محاضرة لم تكلّف بها');
    }
  }

  /** Ownership alone is stale; the faculty-course assignment must still be live. */
  private async assertStaffLectureAccess(lecture: any, user: any): Promise<void> {
    this.assertLectureOwnership(lecture, user);
    if (user.role === Role.FACULTY) {
      await this.assertFacultyCourseAssignment(lecture.courseId, user);
    }
  }

  /** Lecture secrets must never leave a staff-only token endpoint. */
  private withoutSecrets<T extends Record<string, any>>(lecture: T) {
    const { qrSecret: _qrSecret, currentPasscode: _passcode, ...safe } = lecture;
    return safe;
  }

  private async assertCourseTenant(
    courseId: string,
    institutionId: string,
  ): Promise<void> {
    if (!courseId || !institutionId) {
      throw new ForbiddenException('هوية المادة أو المؤسسة غير مكتملة');
    }
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, institutionId },
      select: { id: true },
    });
    if (!course) {
      throw new BadRequestException('المادة الدراسية غير تابعة لمؤسستك');
    }
  }

  private async assertFacultyCourseAssignment(
    courseId: string,
    user: any,
    requireProgressPermission = false,
  ) {
    const institutionId = user?.institutionId;
    const facultyId = user?.userId || user?.sub;
    await this.assertCourseTenant(courseId, institutionId);
    const assignment = await this.prisma.facultyCourse.findFirst({
      where: { courseId, facultyId, institutionId },
      select: {
        id: true,
        isCourseLead: true,
        canViewStudentProgress: true,
      },
    });
    if (!assignment) {
      throw new ForbiddenException('غير مكلف بتدريس هذه المادة');
    }
    if (
      requireProgressPermission &&
      !assignment.isCourseLead &&
      !assignment.canViewStudentProgress
    ) {
      throw new ForbiddenException('لا تملك صلاحية عرض بيانات هذه المادة');
    }
    return assignment;
  }

  private async assertEnrolledStudent(
    courseId: string,
    user: any,
    institutionId = user?.institutionId,
  ) {
    const studentId = user?.userId || user?.sub;
    if (!studentId || !institutionId) {
      throw new ForbiddenException('هوية الطالب أو المؤسسة غير مكتملة');
    }
    await this.assertCourseTenant(courseId, institutionId);
    const enrollment = await this.prisma.enrollment.findFirst({
      where: { studentId, courseId, institutionId },
      select: { id: true },
    });
    if (!enrollment) {
      throw new ForbiddenException('غير مسجل في مادة هذه المحاضرة');
    }
    return enrollment;
  }

  private rangesOverlap(
    start: Date,
    end: Date,
    candidateStart: Date,
    candidateEnd: Date,
  ): boolean {
    return (
      start.getTime() < candidateEnd.getTime() &&
      end.getTime() > candidateStart.getTime()
    );
  }

  private scheduleCandidateFromDate(
    lecture: any,
    id?: string,
  ): ScheduleConflictCandidate {
    return {
      id: id ?? lecture.id ?? 'pending',
      label: lecture.title ?? 'محاضرة',
      facultyId: lecture.facultyId,
      facultyName: lecture.facultyName ?? 'عضو هيئة التدريس',
      type: (lecture.type ?? LectureType.IN_PERSON) as LectureType,
      startTime: new Date(lecture.startTime),
      endTime: new Date(lecture.endTime),
      locationName: lecture.locationName ?? undefined,
    };
  }

  private slotToReferenceDate(dayOfWeek: string, time: string): Date {
    const dayIndex = SCHEDULE_DAY_INDEX[String(dayOfWeek).toUpperCase()];
    const [hours, minutes] = String(time).split(':').map(Number);
    if (
      dayIndex === undefined ||
      !Number.isInteger(hours) ||
      !Number.isInteger(minutes) ||
      hours < 0 ||
      hours > 23 ||
      minutes < 0 ||
      minutes > 59
    ) {
      throw new BadRequestException('يوم أو وقت المحاضرة المقترحة غير صالح');
    }
    const date = new Date(SCHEDULE_REFERENCE_SUNDAY);
    date.setUTCDate(date.getUTCDate() + dayIndex);
    date.setUTCHours(hours, minutes, 0, 0);
    return date;
  }

  private persistedCandidateInReferenceWeek(
    candidate: ScheduleConflictCandidate,
  ): ScheduleConflictCandidate {
    const start = candidate.startTime;
    const end = candidate.endTime;
    const projectedStart = new Date(SCHEDULE_REFERENCE_SUNDAY);
    projectedStart.setUTCDate(projectedStart.getUTCDate() + start.getUTCDay());
    projectedStart.setUTCHours(
      start.getUTCHours(),
      start.getUTCMinutes(),
      0,
      0,
    );
    const projectedEnd = new Date(SCHEDULE_REFERENCE_SUNDAY);
    projectedEnd.setUTCDate(projectedEnd.getUTCDate() + end.getUTCDay());
    projectedEnd.setUTCHours(end.getUTCHours(), end.getUTCMinutes(), 0, 0);
    if (projectedEnd <= projectedStart) {
      projectedEnd.setUTCDate(projectedEnd.getUTCDate() + 1);
    }
    return { ...candidate, startTime: projectedStart, endTime: projectedEnd };
  }

  private async loadPersistedConflictCandidates(
    institutionId: string,
    facultyIds: string[],
    locationNames: string[],
    client?: any,
    excludeLectureId?: string,
  ): Promise<ScheduleConflictCandidate[]> {
    const db = client ?? this.prisma;
    const where: any = {
      institutionId,
      ...(excludeLectureId ? { id: { not: excludeLectureId } } : {}),
      OR: [{ facultyId: { in: facultyIds } }],
    };
    if (locationNames.length) {
      where.OR.push({
        AND: [
          { type: LectureType.IN_PERSON },
          { locationName: { in: locationNames } },
        ],
      });
    }
    const lectures =
      (await db.lecture.findMany({
        where,
        select: {
          id: true,
          title: true,
          facultyId: true,
          facultyName: true,
          startTime: true,
          endTime: true,
          type: true,
          locationName: true,
        },
      })) ?? [];
    return lectures.map((lecture: any) =>
      this.scheduleCandidateFromDate(lecture),
    );
  }

  /**
   * Single server-authoritative scheduling conflict validator. It compares
   * overlapping ranges (not exact equality), checks the assigned faculty and
   * the room when relevant, and only ever reads tenant-scoped persisted rows.
   * Callers may pass already-accepted batch/proposal candidates for mutual
   * validation, optionally through a transaction client.
   */
  private async assertNoScheduleConflicts(
    candidate: ScheduleConflictCandidate,
    options: {
      institutionId: string;
      client?: any;
      excludeLectureId?: string;
      persistedLectures?: ScheduleConflictCandidate[];
    },
  ): Promise<void> {
    if (
      Number.isNaN(candidate.startTime.getTime()) ||
      Number.isNaN(candidate.endTime.getTime())
    ) {
      throw new BadRequestException('صيغة موعد المحاضرة غير صحيحة');
    }
    if (candidate.endTime <= candidate.startTime) {
      throw new BadRequestException(
        'وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية',
      );
    }

    const existing =
      options.persistedLectures ??
      (await this.loadPersistedConflictCandidates(
        options.institutionId,
        [candidate.facultyId],
        candidate.locationName ? [candidate.locationName] : [],
        options.client,
        options.excludeLectureId,
      ));

    for (const item of existing) {
      const reason = this.scheduleConflictReason(candidate, item);
      if (reason) {
        throw new BadRequestException(reason);
      }
    }
  }

  /**
   * Returns a human-readable conflict reason for an overlapping faculty or
   * room assignment, or null when the two candidates can coexist. Shared by
   * the create/reschedule guards and the schedule generator so no code path
   * can apply a weaker (exact-time-only) comparison.
   */
  private scheduleConflictReason(
    candidate: ScheduleConflictCandidate,
    item: ScheduleConflictCandidate,
  ): string | null {
    if (item.id === candidate.id) return null;
    if (
      !this.rangesOverlap(
        candidate.startTime,
        candidate.endTime,
        item.startTime,
        item.endTime,
      )
    ) {
      return null;
    }
    if (item.facultyId === candidate.facultyId) {
      return `تعارض أمن الجدولة: المحاضر (${
        candidate.facultyName || item.facultyName || 'عضو هيئة التدريس'
      }) لديه محاضرة متداخلة (${item.label}) في الفترة المحددة.`;
    }
    if (
      candidate.type === LectureType.IN_PERSON &&
      candidate.locationName &&
      item.type === LectureType.IN_PERSON &&
      item.locationName === candidate.locationName
    ) {
      return `تعارض أمن الجدولة: القاعة (${candidate.locationName}) محجوزة بالمحاضرة (${item.label}) في نفس الفترة.`;
    }
    return null;
  }

  private staffLectureView<T extends Record<string, any>>(lecture: T) {
    const { _count: _attendanceCount, ...safe } = this.withoutSecrets(
      lecture,
    ) as any;
    return {
      ...safe,
      attendanceCount: _attendanceCount?.attendanceRecords ?? 0,
    };
  }

  private studentLectureView<T extends Record<string, any>>(lecture: T) {
    const view: any = this.staffLectureView(lecture);
    delete view.engagements;
    delete view._count;
    delete view.attendanceCount;
    if (view.faculty) {
      const { email: _facultyEmail, ...faculty } = view.faculty;
      view.faculty = faculty;
    }
    return view;
  }

  private async assertLectureViewer(lecture: any, user: any) {
    if (
      !user?.institutionId ||
      !user?.role ||
      lecture.institutionId !== user.institutionId
    ) {
      throw new ForbiddenException('المحاضرة غير متاحة لمؤسستك');
    }
    await this.assertCourseTenant(lecture.courseId, user.institutionId);
    if (user.role === Role.ADMIN) return 'STAFF' as const;
    if (user.role === Role.FACULTY) {
      await this.assertFacultyCourseAssignment(lecture.courseId, user);
      return 'STAFF' as const;
    }
    if (user.role === Role.STUDENT) {
      await this.assertEnrolledStudent(lecture.courseId, user);
      return 'STUDENT' as const;
    }
    throw new ForbiddenException('دور المستخدم غير مصرح بعرض المحاضرات');
  }

  private challengeHash(
    lectureId: string,
    studentId: string,
    institutionId: string,
    secret: string,
    bucket: number,
  ): string {
    // Nonce-like context is derived from the rotating bucket and a versioned
    // purpose string; no server-side challenge table or DB write is required.
    return crypto
      .createHmac('sha256', secret)
      .update(
        `CHECKIN_CHALLENGE:v1:${institutionId}:${lectureId}:${studentId}:${bucket}`,
      )
      .digest('hex')
      .substring(0, 20);
  }

  private verificationChallenge(
    lectureId: string,
    studentId: string,
    institutionId: string,
    secret: string,
    bucket: number,
  ): string {
    return `CHK_LECTURE:${lectureId}:${bucket}:${this.challengeHash(
      lectureId,
      studentId,
      institutionId,
      secret,
      bucket,
    )}`;
  }

  private verifyCheckInChallenge(
    challenge: string | undefined,
    lecture: any,
    studentId: string,
    institutionId: string,
  ): void {
    if (!challenge) {
      throw new BadRequestException('مطلوب تحدي حضور صالح لهذه المحاضرة');
    }
    const parts = challenge.split(':');
    if (parts.length !== 4 || parts[0] !== 'CHK_LECTURE') {
      throw new BadRequestException('تحدي الحضور غير صحيح');
    }
    const [, challengeLectureId, bucketPart, hash] = parts;
    if (challengeLectureId !== lecture.id) {
      throw new BadRequestException('تحدي الحضور لمحاضرة أخرى');
    }
    const challengeBucket = Number(bucketPart);
    if (
      !Number.isInteger(challengeBucket) ||
      Math.abs(this.getTimeBucket() - challengeBucket) > 1
    ) {
      throw new BadRequestException('انتهت صلاحية تحدي الحضور');
    }
    const expected = this.challengeHash(
      lecture.id,
      studentId,
      institutionId,
      lecture.qrSecret,
      challengeBucket,
    );
    if (!this.safeHexEqual(hash, expected)) {
      throw new BadRequestException('تحدي الحضور غير صالح لهذا الطالب');
    }
  }

  /**
   * Step one of check-in. The stateless challenge is bound to the verified
   * student, lecture, institution and current time bucket; no secret is exposed.
   */
  async createCheckInChallenge(lectureId: string, user: any) {
    const { lecture, studentId, institutionId } =
      await this.assertStudentCheckInEligibility(lectureId, user);
    const bucket = this.getTimeBucket();
    return {
      challenge: this.verificationChallenge(
        lecture.id,
        studentId,
        institutionId,
        lecture.qrSecret,
        bucket,
      ),
      bucket,
      // verifyCheckInChallenge accepts the current and previous bucket only.
      expiresAt: new Date((bucket + 2) * 60 * 1000).toISOString(),
    };
  }

  private async assertStudentCheckInEligibility(lectureId: string, user: any) {
    if (user?.role !== Role.STUDENT) {
      throw new ForbiddenException('تسجيل الحضور متاح للطلاب فقط');
    }
    const institutionId = user.institutionId;
    const studentId = user.userId || user.sub;
    if (!institutionId || !studentId) {
      throw new ForbiddenException('هوية الطالب أو المؤسسة غير مكتملة');
    }
    const lecture = await this.prisma.lecture.findFirst({
      where: { id: lectureId, institutionId },
      select: {
        id: true,
        institutionId: true,
        courseId: true,
        qrSecret: true,
        status: true,
      },
    });
    if (!lecture || lecture.institutionId !== institutionId) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }
    if (lecture.status !== LectureStatus.IN_PROGRESS) {
      throw new BadRequestException('المحاضرة ليست جارية حالياً');
    }
    await this.assertEnrolledStudent(lecture.courseId, user, institutionId);
    return { lecture, studentId, institutionId };
  }

  /**
   * Get lectures filtered by User Role & Multi-Tenancy
   */
  async getLecturesFiltered(
    user: any,
    filters: {
      courseId?: string;
      status?: LectureStatus;
      departmentId?: string;
      academicLevelId?: string;
    },
  ) {
    const institutionId = user.institutionId;
    if (!institutionId || !user?.role) {
      throw new ForbiddenException('هوية المستخدم أو المؤسسة غير مكتملة');
    }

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
      // A faculty member may see own lectures and lectures for courses they are
      // assigned to. Both sides of this OR remain tenant-scoped.
      const assignments =
        (await this.prisma.facultyCourse.findMany({
          where: {
            facultyId: user.userId || user.sub,
            institutionId,
          },
          select: { courseId: true },
        })) ?? [];
      const assignedCourseIds = assignments.map((a: any) => a.courseId);
      whereClause.AND = [
        {
          OR: [
            { facultyId: user.userId || user.sub },
            { courseId: { in: assignedCourseIds } },
          ],
        },
      ];
    } else if (user.role === Role.STUDENT) {
      // Find courses student is enrolled in
      const enrollments =
        (await this.prisma.enrollment.findMany({
          where: { studentId: user.userId || user.sub, institutionId },
          select: { courseId: true },
        })) ?? [];
      const enrolledCourseIds = enrollments.map((e) => e.courseId);
      whereClause.courseId = { in: enrolledCourseIds };
    } else if (user.role !== Role.ADMIN) {
      throw new ForbiddenException('دور المستخدم غير مصرح بعرض المحاضرات');
    }

    const lectures = await this.prisma.lecture.findMany({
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
    return lectures.map((lecture) =>
      user.role === Role.STUDENT
        ? this.studentLectureView(lecture)
        : this.staffLectureView(lecture),
    );
  }

  /**
   * Get single lecture with full details
   */
  async getLectureDetails(id: string, user: any) {
    const institutionId = user?.institutionId;
    if (!institutionId || !user?.role) {
      throw new ForbiddenException('هوية المستخدم أو المؤسسة غير مكتملة');
    }

    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
      include: {
        course: {
          select: { id: true, name: true, code: true, description: true },
        },
        faculty: {
          select: { id: true, name: true, email: true, avatarUrl: true },
        },
        department: { select: { id: true, name: true } },
        academicLevel: { select: { id: true, name: true } },
        engagements: true,
        _count: {
          select: { attendanceRecords: true },
        },
      },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }

    const viewerScope = await this.assertLectureViewer(lecture, user);
    return viewerScope === 'STAFF'
      ? this.staffLectureView(lecture)
      : this.studentLectureView(lecture);
  }

  /**
   * Create Single Lecture
   */
  async createLecture(dto: CreateLectureDto, user: any) {
    const institutionId = user?.institutionId;
    // TASK-1B: `facultyId=user` assumed creator (incl. ADMIN) is the lecturer.
    // Resolve actual assigned faculty; default to creating user. ADMIN not
    // implicitly the lecturer.
    const facultyId = dto.facultyId ?? user?.userId ?? user?.sub;
    let facultyName = user?.name || 'د. عضو هيئة تدريس';

    await this.assertCourseAccess(dto.courseId, user);

    // TASK-1B: assigned lecturer must have `FacultyCourse` for course +
    // institution; cannot assign a faculty member not assigned to this course.
    const assigned = await this.prisma.facultyCourse.findFirst({
      where: { facultyId, courseId: dto.courseId, institutionId },
      select: { id: true, faculty: { select: { name: true } } },
    });
    if (!assigned) {
      throw new BadRequestException(
        'المحاضر المعيّن غير مكلّف بهذا المقرر في هذه المؤسسة',
      );
    }
    // Record the assigned lecturer's name (not the creator's).
    facultyName = assigned.faculty?.name ?? facultyName;

    // REPAIR-003: optional `AcademicYear.id`, tenant-validated; not a label.
    // Omitted/null stays compatible (Lecture.academicYearId is optional).
    if (dto.academicYearId) {
      const academicYear = await this.prisma.academicYear.findFirst({
        where: { id: dto.academicYearId, institutionId },
        select: { id: true },
      });
      if (!academicYear) {
        throw new BadRequestException(
          'معرف السنة الدراسية غير صالح أو غير تابع لمؤسستك',
        );
      }
    }

    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);

    if (end <= start) {
      throw new BadRequestException(
        'وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية',
      );
    }

    await this.assertNoScheduleConflicts(
      {
        id: 'create-pending',
        label: dto.title,
        facultyId,
        facultyName,
        type: dto.type,
        startTime: start,
        endTime: end,
        locationName: dto.locationName,
      },
      { institutionId },
    );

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
        currentPasscode: this.randomStoredPasscode(),
        institutionId,
        ...(dto.academicYearId ? { academicYearId: dto.academicYearId } : {}),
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

    return this.withoutSecrets(newLecture);
  }

  /**
   * Automated Central Schedule Solver & Conflict Detector
   */
  /**
   * Server-authoritative calendar reschedule. The tenant and lecture ownership
   * are checked before any write; time/location conflicts are re-evaluated so
   * drag-and-drop cannot bypass the central scheduling rules.
   */
  async rescheduleLecture(id: string, dto: RescheduleLectureDto, user: any) {
    const institutionId = user?.institutionId;
    if (!institutionId) {
      throw new ForbiddenException('هوية المؤسسة غير مكتملة');
    }
    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
      select: {
        id: true,
        institutionId: true,
        facultyId: true,
        facultyName: true,
        title: true,
        courseId: true,
        type: true,
        startTime: true,
        endTime: true,
        locationName: true,
      },
    });
    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }
    await this.assertStaffLectureAccess(lecture, user);

    if (!dto.startTime && !dto.endTime && dto.locationName === undefined) {
      throw new BadRequestException('لا توجد تغييرات لإعادة الجدولة');
    }
    const start = dto.startTime ? new Date(dto.startTime) : new Date(lecture.startTime);
    const end = dto.endTime ? new Date(dto.endTime) : new Date(lecture.endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('صيغة موعد المحاضرة غير صحيحة');
    }
    if (end <= start) {
      throw new BadRequestException('وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية');
    }
    const locationName = dto.locationName ?? lecture.locationName ?? undefined;
    await this.assertCourseAccess(lecture.courseId, user);

    await this.assertNoScheduleConflicts(
      {
        id: lecture.id,
        label: lecture.title ?? 'المحاضرة المجدولة',
        facultyId: lecture.facultyId,
        facultyName: lecture.facultyName ?? '',
        type: lecture.type,
        startTime: start,
        endTime: end,
        locationName,
      },
      { institutionId, excludeLectureId: id },
    );

    const updated = await this.prisma.lecture.update({
      where: { id },
      data: { startTime: start, endTime: end, locationName },
    });
    return this.withoutSecrets(updated);
  }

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
      throw new BadRequestException(
        'لم يتم العثور على المواد المحددة في مؤسستك',
      );
    }

    const proposedSlots: any[] = [];
    const proposedCandidates: ScheduleConflictCandidate[] = [];
    const conflicts: string[] = [];
    let slotIndex = 0;

    // Existing tenant lectures are projected onto the same reference week so
    // generated proposals are compared against real bookings, not only against
    // each other.
    const persistedLectures = (
      await this.prisma.lecture.findMany({
        where: { institutionId },
        select: {
          id: true,
          title: true,
          facultyId: true,
          facultyName: true,
          startTime: true,
          endTime: true,
          type: true,
          locationName: true,
        },
      })
    ).map((lecture) =>
      this.persistedCandidateInReferenceWeek(
        this.scheduleCandidateFromDate(lecture),
      ),
    );

    for (const course of courses) {
      const assignedFaculty = course.facultyCourses[0]?.faculty;
      const facultyId = assignedFaculty?.id || user.userId;
      const facultyName =
        assignedFaculty?.name || user.name || 'عضو هيئة تدريس';

      const slot = dto.timeSlots[slotIndex % dto.timeSlots.length];
      const location =
        dto.locationNames && dto.locationNames.length > 0
          ? dto.locationNames[slotIndex % dto.locationNames.length]
          : 'قاعة المحاضرات الرئيسية';

      const startTime = this.slotToReferenceDate(
        slot.dayOfWeek,
        slot.startTime,
      );
      let endTime = this.slotToReferenceDate(slot.dayOfWeek, slot.endTime);
      if (endTime <= startTime) {
        // A slot may legitimately cross midnight; compare it as such instead
        // of treating the end as before the start.
        endTime = new Date(endTime.getTime() + 24 * 60 * 60 * 1000);
      }

      const candidate: ScheduleConflictCandidate = {
        id: `gen_lect_${slotIndex + 1}`,
        label: `محاضرة ${course.name}`,
        facultyId,
        facultyName,
        type: LectureType.IN_PERSON,
        startTime,
        endTime,
        locationName: location,
      };

      for (const item of [...persistedLectures, ...proposedCandidates]) {
        const reason = this.scheduleConflictReason(candidate, item);
        if (reason) {
          conflicts.push(`${course.name}: ${reason}`);
          break;
        }
      }
      proposedCandidates.push(candidate);

      proposedSlots.push({
        id: candidate.id,
        title: candidate.label,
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
    const courseIds = [...new Set(dto.lectures.map((item) => item.courseId))];
    const courses = await this.prisma.course.findMany({
      where: { id: { in: courseIds }, institutionId },
      select: { id: true },
    });
    if (courses.length !== courseIds.length) {
      throw new BadRequestException('أحد معرفات المواد غير تابع لمؤسستك');
    }
    const facultyIds = [...new Set(dto.lectures.map((item) => item.facultyId))];
    const faculty = await this.prisma.user.findMany({
      where: {
        id: { in: facultyIds },
        institutionId,
        role: Role.FACULTY,
      },
      select: { id: true },
    });
    if (faculty.length !== facultyIds.length) {
      throw new BadRequestException('أحد معرفات أعضاء هيئة التدريس غير صالح');
    }
    // Referential IDs supplied by a client must belong to the same tenant;
    // a syntactically valid foreign ID is not sufficient.
    const referenceChecks: Array<[string | undefined, 'department' | 'academicLevel' | 'academicYear']> = [
      ...new Set(
        dto.lectures.flatMap((item) => [
          [item.departmentId, 'department'],
          [item.academicLevelId, 'academicLevel'],
          [item.academicYearId, 'academicYear'],
        ] as Array<[string | undefined, 'department' | 'academicLevel' | 'academicYear']>),
      ),
    ].filter(([id]) => !!id);
    for (const [id, relation] of referenceChecks) {
      const found = await (relation === 'department'
        ? this.prisma.department.findFirst({ where: { id, institutionId }, select: { id: true } })
        : relation === 'academicLevel'
          ? this.prisma.academicLevel.findFirst({ where: { id, institutionId }, select: { id: true } })
          : this.prisma.academicYear.findFirst({ where: { id, institutionId }, select: { id: true } }));
      if (!found) {
        throw new BadRequestException('أحد معرفات التقسيم الأكاديمي غير تابع لمؤسستك');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const createdLectures: any[] = [];

      for (const [index, item] of dto.lectures.entries()) {
        const start = new Date(item.startTime);
        const end = new Date(item.endTime);
        // Batch save previously wrote rows without re-running the central
        // conflict validator, so a generated schedule could double-book a
        // lecturer or room. Every row (including earlier rows in this same
        // transaction) is now checked before insert.
        await this.assertNoScheduleConflicts(
          {
            id: `batch-pending-${index}`,
            label: item.title,
            facultyId: item.facultyId,
            facultyName: item.facultyName,
            type: item.type || LectureType.IN_PERSON,
            startTime: start,
            endTime: end,
            locationName: item.locationName,
          },
          { institutionId, client: tx },
        );

        const lecture = await tx.lecture.create({
          data: {
            title: item.title,
            courseId: item.courseId,
            facultyId: item.facultyId,
            facultyName: item.facultyName,
            type: item.type || 'IN_PERSON',
            startTime: start,
            endTime: end,
            locationName: item.locationName,
            meetingUrl: item.meetingUrl,
            departmentId: item.departmentId,
            academicLevelId: item.academicLevelId,
            academicYearId: item.academicYearId,
            currentPasscode: this.randomStoredPasscode(),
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
        lectures: createdLectures.map((lecture) =>
          this.withoutSecrets(lecture),
        ),
      };
    });
  }

  /**
   * Update Lecture Lifecycle Status
   */
  async updateLectureStatus(
    id: string,
    dto: UpdateLectureStatusDto,
    user: any,
  ) {
    const institutionId = user.institutionId;

    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
    });

    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }
    await this.assertStaffLectureAccess(lecture, user);

    const updated = await this.prisma.lecture.update({
      where: { id },
      data: { status: dto.status },
    });

    return {
      success: true,
      message: `تم تغيير حالة المحاضرة إلى ${dto.status}`,
      lecture: this.withoutSecrets(updated),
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
    await this.assertStaffLectureAccess(lecture, user);

    const updated = await this.prisma.lecture.update({
      where: { id },
      data: {
        meetingUrl: dto.meetingUrl,
        meetingProvider:
          (dto.meetingProvider as MeetingProvider) || MeetingProvider.CUSTOM,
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
  async deleteLecture(id: string, user: any) {
    const institutionId = user?.institutionId;
    const lecture = await this.prisma.lecture.findFirst({
      where: { id, institutionId },
    });
    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة');
    }
    await this.assertStaffLectureAccess(lecture, user);

    const deleted = await this.prisma.lecture.deleteMany({
      where: { id, institutionId },
    });
    if (deleted.count !== 1) {
      throw new ForbiddenException('تعذر حذف المحاضرة ضمن نطاق مؤسستك');
    }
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
    await this.assertStaffLectureAccess(lecture, user);

    await this.prisma.lecture.update({
      where: { id },
      data: {
        recordingUrl: dto.recordingUrl,
        recordingProvider: dto.recordingProvider ?? RecordingProvider.CUSTOM,
      },
    });

    let engagement = await this.prisma.lectureEngagement.findFirst({
      where: { lectureId: id, institutionId },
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

  private async activeStaffLecture(lectureId: string, user: any) {
    if (
      !user?.institutionId ||
      (user.role !== Role.FACULTY && user.role !== Role.ADMIN)
    ) {
      throw new ForbiddenException('توليد رموز الحضور متاح للمدرسين والإدارة فقط');
    }
    const lecture = await this.prisma.lecture.findFirst({
      where: { id: lectureId, institutionId: user?.institutionId },
      select: {
        id: true,
        courseId: true,
        facultyId: true,
        qrSecret: true,
        status: true,
      },
    });
    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }
    await this.assertStaffLectureAccess(lecture, user);
    if (lecture.status !== LectureStatus.IN_PROGRESS) {
      throw new BadRequestException('المحاضرة ليست جارية حالياً');
    }
    return lecture;
  }

  async getLectureQrCode(lectureId: string, user: any) {
    const lecture = await this.activeStaffLecture(lectureId, user);
    const timeBucket = this.getTimeBucket();
    const hash = this.qrHash(lecture.id, lecture.qrSecret, timeBucket);
    const secondsRemaining = 60 - (Math.floor(Date.now() / 1000) % 60);

    return {
      lectureId,
      timeBucket,
      secondsRemaining,
      qrToken: `QR_LECTURE:${lecture.id}:${timeBucket}:${hash}`,
      expiresAt: new Date(Date.now() + secondsRemaining * 1000).toISOString(),
    };
  }

  async getLecturePasscode(lectureId: string, user: any) {
    const lecture = await this.activeStaffLecture(lectureId, user);
    const timeBucket = this.getTimeBucket();
    const secondsRemaining = 60 - (Math.floor(Date.now() / 1000) % 60);

    return {
      lectureId,
      passcode: this.passcodeFor(lecture.id, lecture.qrSecret, timeBucket),
      secondsRemaining,
      expiresAt: new Date(Date.now() + secondsRemaining * 1000).toISOString(),
    };
  }

  async checkIn(lectureId: string, dto: CheckInDto, user: any) {
    if (user?.role !== Role.STUDENT) {
      throw new ForbiddenException('تسجيل الحضور متاح للطلاب فقط');
    }
    const institutionId = user.institutionId;
    const studentId = user.userId || user.sub;
    const timeBucket = this.getTimeBucket();

    const lecture = await this.prisma.lecture.findFirst({
      where: { id: lectureId, institutionId },
      select: {
        id: true,
        courseId: true,
        qrSecret: true,
        status: true,
      },
    });
    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }
    if (lecture.status !== LectureStatus.IN_PROGRESS) {
      throw new BadRequestException('المحاضرة ليست جارية حالياً');
    }

    const enrollment = await this.prisma.enrollment.findFirst({
      where: { studentId, courseId: lecture.courseId, institutionId },
      select: { id: true },
    });
    if (!enrollment) {
      throw new ForbiddenException('غير مسجل في مادة هذه المحاضرة');
    }

    this.verifyCheckInChallenge(
      dto.challenge,
      lecture,
      studentId,
      institutionId,
    );

    if (dto.qrToken) {
      const parts = dto.qrToken.split(':');
      if (parts.length !== 4 || parts[0] !== 'QR_LECTURE') {
        throw new BadRequestException('رمز QR المسحوح غير صحيح');
      }
      const [, tokenLectureId, bucketPart, hash] = parts;
      if (tokenLectureId !== lecture.id) {
        throw new BadRequestException('رمز QR لمحاضرة أخرى');
      }
      const tokenBucket = Number(bucketPart);
      if (!Number.isInteger(tokenBucket) || Math.abs(timeBucket - tokenBucket) > 1) {
        throw new BadRequestException('انتهت صلاحية رمز الـ QR المصور');
      }
      if (!this.safeHexEqual(hash, this.qrHash(lecture.id, lecture.qrSecret, tokenBucket))) {
        throw new BadRequestException('رمز QR المسحوح غير صحيح');
      }
    } else if (dto.passcode) {
      const expected = this.passcodeFor(lecture.id, lecture.qrSecret, timeBucket);
      if (!this.safeHexEqual(dto.passcode.trim(), expected)) {
        throw new BadRequestException(
          'كود الدخول المكون من 6 أرقام غير صحيح أو انتهت صلاحيته',
        );
      }
    } else {
      throw new BadRequestException(
        'يرجى تقديم رمز QR المسحوح أو كود الدخول المكون من 6 أرقام',
      );
    }

    const existing = await this.prisma.attendanceRecord.findFirst({
      where: { lectureId, studentId, institutionId },
      select: { id: true },
    });
    if (existing) {
      return {
        success: true,
        alreadyCheckedIn: true,
        message: 'تم تسجيل الحضور مسبقاً لهذه المحاضرة',
        attendanceId: existing.id,
        timestamp: new Date().toISOString(),
        networkVerified: false,
        wifiSsid: dto.wifiSsid ?? null,
      };
    }

    try {
      const attendanceRecord = await this.prisma.attendanceRecord.create({
        data: {
          studentId,
          courseId: lecture.courseId,
          lectureId,
          status: 'PRESENT',
          date: new Date(),
          institutionId,
        },
      });
      return {
        success: true,
        alreadyCheckedIn: false,
        message: 'تم تسجيل الحضور بنجاح في المحاضرة',
        attendanceId: attendanceRecord.id,
        timestamp: new Date().toISOString(),
        // SSID supplied by the client is untrusted metadata, not proof of presence.
        networkVerified: false,
        wifiSsid: dto.wifiSsid ?? null,
      };
    } catch (error: any) {
      if (error?.code === 'P2002') {
        const concurrent = await this.prisma.attendanceRecord.findFirst({
          where: { lectureId, studentId, institutionId },
          select: { id: true },
        });
        if (concurrent) {
          return {
            success: true,
            alreadyCheckedIn: true,
            attendanceId: concurrent.id,
            timestamp: new Date().toISOString(),
            networkVerified: false,
          };
        }
      }
      throw error;
    }
  }

  async recordHeartbeat(lectureId: string, dto: HeartbeatDto, user: any) {
    if (user?.role !== Role.STUDENT) {
      throw new ForbiddenException('نبضات التواجد متاحة للطلاب فقط');
    }
    const institutionId = user.institutionId;
    const studentId = user.userId || user.sub;
    const lecture = await this.prisma.lecture.findFirst({
      where: { id: lectureId, institutionId },
      select: { id: true, status: true, startTime: true, endTime: true },
    });
    if (!lecture) {
      throw new NotFoundException('المحاضرة غير موجودة أو غير متاحة لمؤسستك');
    }
    if (lecture.status !== LectureStatus.IN_PROGRESS) {
      throw new BadRequestException('المحاضرة ليست جارية حالياً');
    }

    const attendance = await this.prisma.attendanceRecord.findFirst({
      where: { lectureId, studentId, institutionId },
      select: { id: true, durationMinutes: true },
    });
    if (!attendance) {
      throw new ForbiddenException('يجب تسجيل الحضور قبل إرسال نبضات التواجد');
    }

    // Presence is bounded by the scheduled lecture length and by one accepted
    // ping per minute. Without these bounds a student could inflate engagement
    // analytics arbitrarily by replaying heartbeats.
    const plannedMinutes = Math.max(
      1,
      Math.ceil(
        (new Date(lecture.endTime).getTime() -
          new Date(lecture.startTime).getTime()) /
          60000,
      ),
    );
    const increment = Math.min(1, Math.ceil(dto.durationSeconds / 60));
    const cutoff = new Date(Date.now() - 45_000);
    const updated = await this.prisma.attendanceRecord.updateMany({
      where: {
        id: attendance.id,
        institutionId,
        durationMinutes: { lt: plannedMinutes },
        updatedAt: { lte: cutoff },
      },
      data: { durationMinutes: { increment } },
    });

    return {
      success: true,
      persisted: updated.count === 1,
      lectureId,
      studentId,
      trackedSeconds: updated.count === 1 ? dto.durationSeconds : 0,
      timestamp: new Date().toISOString(),
    };
  }
}
