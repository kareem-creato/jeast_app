import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Role, LectureStatus } from '@prisma/client';
import { LectureService } from './lecture.service';

describe('LectureService attendance security', () => {
  const student = {
    userId: 'student-1',
    sub: 'student-1',
    role: Role.STUDENT,
    institutionId: 'tenant-a',
  };
  const staff = {
    userId: 'faculty-1',
    sub: 'faculty-1',
    role: Role.FACULTY,
    institutionId: 'tenant-a',
  };
  const lecture = {
    id: 'lecture-1',
    institutionId: 'tenant-a',
    courseId: 'course-1',
    facultyId: 'faculty-1',
    type: 'IN_PERSON',
    qrSecret: 'db-secret',
    status: LectureStatus.IN_PROGRESS,
    startTime: new Date('2026-11-26T09:00:00Z'),
    endTime: new Date('2026-11-26T10:00:00Z'),
  };
  type LecturePrismaMock = {
    course: { findFirst: jest.Mock; findMany: jest.Mock };
    facultyCourse: { findFirst: jest.Mock };
    user: { findMany: jest.Mock };
    lecture: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      deleteMany: jest.Mock;
    };
    lectureEngagement: { create: jest.Mock; findFirst: jest.Mock; update: jest.Mock };
    enrollment: { findFirst: jest.Mock };
    attendanceRecord: { findFirst: jest.Mock; create: jest.Mock; updateMany: jest.Mock };
  };
  let prisma: LecturePrismaMock;
  let service: LectureService;

  beforeEach(() => {
    prisma = {
      course: { findFirst: jest.fn().mockResolvedValue({ id: 'course-1' }), findMany: jest.fn() },
      facultyCourse: { findFirst: jest.fn().mockResolvedValue({ id: 'assignment-1' }) },
      user: { findMany: jest.fn() },
      lecture: {
        findFirst: jest.fn().mockResolvedValue(lecture),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(lecture),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      lectureEngagement: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      enrollment: { findFirst: jest.fn().mockResolvedValue({ id: 'enrollment-1' }) },
      attendanceRecord: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'attendance-1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    service = new LectureService(
      prisma as unknown as ConstructorParameters<typeof LectureService>[0],
    );
  });

  const validChallenge = async (): Promise<string> => {
    const issued = await service.createCheckInChallenge(lecture.id, student);
    return issued.challenge;
  };

  it('issues a student-bound challenge only for an enrolled active lecture', async () => {
    const issued = await service.createCheckInChallenge(lecture.id, student);
    expect(issued.challenge).toMatch(
      /^CHK_LECTURE:lecture-1:\d{1,12}:[a-f0-9]{20}$/,
    );
    expect(Date.parse(issued.expiresAt)).toBeGreaterThan(Date.now());
  });

  it('rejects check-in without a valid student-bound challenge', async () => {
    await expect(
      service.checkIn(
        lecture.id,
        { challenge: 'CHK_LECTURE:lecture-1:0:aaaaaaaaaaaaaaaaaaaa', passcode: '000000' },
        student,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.attendanceRecord.create).not.toHaveBeenCalled();
  });

  it('never falls back to a demo course id on check-in', async () => {
    const { qrToken } = await service.getLectureQrCode(lecture.id, staff);
    await service.checkIn(
      lecture.id,
      {
        challenge: await validChallenge(),
        qrToken,
      },
      student,
    );
    expect(prisma.attendanceRecord.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          courseId: 'course-1',
          institutionId: 'tenant-a',
        }),
      }),
    );
  });

  it('rejects a tampered QR HMAC', async () => {
    const { qrToken } = await service.getLectureQrCode(lecture.id, staff);
    const tampered = `${qrToken.slice(0, -1)}${qrToken.endsWith('a') ? 'b' : 'a'}`;
    await expect(
      service.checkIn(
        lecture.id,
        {
          challenge: await validChallenge(),
          qrToken: tampered,
        },
        student,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.attendanceRecord.create).not.toHaveBeenCalled();
  });

  it('rejects check-in for an unenrolled student', async () => {
    const challenge = await validChallenge();
    prisma.enrollment.findFirst.mockResolvedValue(null);
    await expect(
      service.checkIn(
        lecture.id,
        { challenge, passcode: '000000' },
        student,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('scopes lecture deletion to the authenticated tenant', async () => {
    prisma.lecture.findFirst.mockResolvedValue(null);
    await expect(service.deleteLecture(lecture.id, staff)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.lecture.findFirst).toHaveBeenCalledWith({
      where: { id: lecture.id, institutionId: 'tenant-a' },
    });
    expect(prisma.lecture.deleteMany).not.toHaveBeenCalled();
  });

  it('persists heartbeat duration only for checked-in students', async () => {
    await expect(
      service.recordHeartbeat(lecture.id, { durationSeconds: 60 }, student),
    ).rejects.toThrow(ForbiddenException);

    prisma.attendanceRecord.findFirst.mockResolvedValue({ id: 'attendance-1' });
    const result = await service.recordHeartbeat(
      lecture.id,
      { durationSeconds: 120 },
      student,
    );
    expect(result.persisted).toBe(true);
    expect(prisma.attendanceRecord.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'attendance-1',
          institutionId: 'tenant-a',
          durationMinutes: { lt: 60 },
        }),
        data: { durationMinutes: { increment: 1 } },
      }),
    );
  });

  it('reschedules only tenant-scoped lectures owned by the staff member', async () => {
    prisma.lecture.findFirst.mockResolvedValue(null);
    await expect(
      service.rescheduleLecture(
        lecture.id,
        {
          startTime: '2026-11-27T09:00:00.000Z',
          endTime: '2026-11-27T10:00:00.000Z',
        },
        staff,
      ),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.lecture.update).not.toHaveBeenCalled();

    prisma.lecture.findFirst.mockResolvedValue(lecture);
    prisma.lecture.findMany.mockResolvedValue([]);
    await service.rescheduleLecture(
      lecture.id,
      {
        startTime: '2026-11-27T09:00:00.000Z',
        endTime: '2026-11-27T10:00:00.000Z',
        locationName: 'قاعة 9',
      },
      staff,
    );
    expect(prisma.lecture.findFirst).toHaveBeenCalledWith({
      where: { id: lecture.id, institutionId: 'tenant-a' },
      select: expect.any(Object),
    });
    expect(prisma.lecture.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: lecture.id },
        data: expect.objectContaining({ locationName: 'قاعة 9' }),
      }),
    );
  });

  it('blocks drag-and-drop reschedules that collide in time and place', async () => {
    prisma.lecture.findFirst.mockResolvedValue(lecture);
    prisma.lecture.findMany.mockResolvedValue([
      {
        id: 'lecture-2',
        facultyId: 'faculty-2',
        facultyName: 'د. أستاذ آخر',
        title: 'محاضرة متعارضة',
        type: 'IN_PERSON',
        locationName: 'قاعة 9',
        startTime: new Date('2026-11-27T08:30:00Z'),
        endTime: new Date('2026-11-27T09:30:00Z'),
      },
    ]);
    await expect(
      service.rescheduleLecture(
        lecture.id,
        {
          startTime: '2026-11-27T09:00:00.000Z',
          endTime: '2026-11-27T10:00:00.000Z',
          locationName: 'قاعة 9',
        },
        staff,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.update).not.toHaveBeenCalled();
  });

  it('rejects reschedule attempts by a faculty member who does not own the lecture', async () => {
    prisma.lecture.findFirst.mockResolvedValue({
      ...lecture,
      facultyId: 'another-faculty',
    });
    await expect(
      service.rescheduleLecture(lecture.id, { locationName: 'قاعة 9' }, staff),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.lecture.update).not.toHaveBeenCalled();
  });

  it('checks conflicts for every row in a batch save, including rows in the same batch', async () => {
    (prisma as any).$transaction = jest.fn(async (cb: any) => cb(prisma));
    prisma.course.findMany.mockResolvedValue([{ id: 'course-1' }]);
    prisma.user.findMany.mockResolvedValue([{ id: 'faculty-1' }]);

    const created = {
      id: 'lecture-created-1',
      title: 'محاضرة أولى',
      facultyId: 'faculty-1',
      facultyName: 'د. أحمد',
      type: 'IN_PERSON',
      locationName: 'قاعة 1',
      startTime: new Date('2026-12-06T09:00:00Z'),
      endTime: new Date('2026-12-06T10:00:00Z'),
    };
    let reads = 0;
    prisma.lecture.findMany.mockImplementation(async () =>
      reads++ === 0 ? [] : [created],
    );
    prisma.lecture.create.mockResolvedValue(created);

    await expect(
      service.batchCreateLectures(
        {
          lectures: [
            {
              title: 'محاضرة أولى',
              courseId: 'course-1',
              facultyId: 'faculty-1',
              facultyName: 'د. أحمد',
              type: 'IN_PERSON' as any,
              startTime: '2026-12-06T09:00:00.000Z',
              endTime: '2026-12-06T10:00:00.000Z',
              locationName: 'قاعة 1',
            },
            {
              title: 'محاضرة ثانية',
              courseId: 'course-1',
              facultyId: 'faculty-1',
              facultyName: 'د. أحمد',
              type: 'IN_PERSON' as any,
              startTime: '2026-12-06T09:30:00.000Z',
              endTime: '2026-12-06T10:30:00.000Z',
              locationName: 'قاعة 2',
            },
          ],
        },
        staff,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.create).toHaveBeenCalledTimes(1);
  });

  // REPAIR-001 regression: central scheduling academic-year integrity.
  it('batch persists a tenant-valid academicYearId (central scheduling REPAIR-001)', async () => {
    (prisma as any).$transaction = jest.fn(async (cb: any) => cb(prisma));
    prisma.course.findMany.mockResolvedValue([{ id: 'course-1' }]);
    prisma.user.findMany.mockResolvedValue([{ id: 'faculty-1' }]);
    prisma.lecture.findMany.mockResolvedValue([]);
    prisma.lecture.create.mockResolvedValue({ id: 'lecture-created-1' });
    const academicYearFindFirst = jest.fn().mockResolvedValue({ id: 'ay-1' });
    (prisma as any).academicYear = { findFirst: academicYearFindFirst };

    await service.batchCreateLectures(
      {
        lectures: [
          {
            title: 'محاضرة',
            courseId: 'course-1',
            facultyId: 'faculty-1',
            facultyName: 'د. أحمد',
            type: 'IN_PERSON' as any,
            startTime: '2026-12-06T09:00:00.000Z',
            endTime: '2026-12-06T10:00:00.000Z',
            academicYearId: 'ay-1',
          },
        ],
      },
      staff,
    );

    // tenant-scoped re-validation against existing AcademicYear
    expect(academicYearFindFirst).toHaveBeenCalledWith({
      where: { id: 'ay-1', institutionId: 'tenant-a' },
      select: { id: true },
    });
    // persisted relationship, not just a client label
    expect(prisma.lecture.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ academicYearId: 'ay-1' }),
      }),
    );
  });

  it('batch rejects an invalid/cross-tenant academicYearId (REPAIR-001)', async () => {
    (prisma as any).$transaction = jest.fn(async (cb: any) => cb(prisma));
    prisma.course.findMany.mockResolvedValue([{ id: 'course-1' }]);
    prisma.user.findMany.mockResolvedValue([{ id: 'faculty-1' }]);
    prisma.lecture.findMany.mockResolvedValue([]);
    (prisma as any).academicYear = { findFirst: jest.fn().mockResolvedValue(null) };

    await expect(
      service.batchCreateLectures(
        {
          lectures: [
            {
              title: 'محاضرة',
              courseId: 'course-1',
              facultyId: 'faculty-1',
              facultyName: 'د. أحمد',
              type: 'IN_PERSON' as any,
              startTime: '2026-12-06T09:00:00.000Z',
              endTime: '2026-12-06T10:00:00.000Z',
              academicYearId: 'not-owned',
            },
          ],
        },
        staff,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.create).not.toHaveBeenCalled();
  });

  it('batch still works when academicYearId is omitted (backward compatibility)', async () => {
    (prisma as any).$transaction = jest.fn(async (cb: any) => cb(prisma));
    prisma.course.findMany.mockResolvedValue([{ id: 'course-1' }]);
    prisma.user.findMany.mockResolvedValue([{ id: 'faculty-1' }]);
    prisma.lecture.findMany.mockResolvedValue([]);
    prisma.lecture.create.mockResolvedValue({ id: 'lecture-created-1' });
    const academicYearFindFirst = jest.fn();
    (prisma as any).academicYear = { findFirst: academicYearFindFirst };

    await service.batchCreateLectures(
      {
        lectures: [
          {
            title: 'محاضرة',
            courseId: 'course-1',
            facultyId: 'faculty-1',
            facultyName: 'د. أحمد',
            type: 'IN_PERSON' as any,
            startTime: '2026-12-06T09:00:00.000Z',
            endTime: '2026-12-06T10:00:00.000Z',
          },
        ],
      },
      staff,
    );

    expect(academicYearFindFirst).not.toHaveBeenCalled();
    const created = prisma.lecture.create.mock.calls[0][0].data;
    // omitted → Prisma leaves column at DB default (null); not a bogus value
    expect(created.academicYearId ?? null).toBeNull();
    expect(created.academicYearId).not.toBe('not-owned');
  });

  it('generator detects partial overlaps with persisted faculty and room bookings', async () => {
    prisma.course.findMany.mockResolvedValue([
      {
        id: 'course-1',
        name: 'مادة',
        code: 'C1',
        departmentId: null,
        academicLevelId: null,
        academicYearId: null,
        facultyCourses: [
          { faculty: { id: 'faculty-9', name: 'د. سارة' } },
        ],
      },
    ]);
    prisma.lecture.findMany.mockResolvedValue([
      {
        id: 'persisted-1',
        title: 'محاضرة محفوظة',
        facultyId: 'faculty-2',
        facultyName: 'د. خالد',
        type: 'IN_PERSON',
        locationName: 'قاعة المحاضرات الرئيسية',
        startTime: new Date('2026-01-04T09:30:00Z'),
        endTime: new Date('2026-01-04T10:30:00Z'),
      },
    ]);

    const result = await service.generateSchedule(
      {
        courseIds: ['course-1'],
        timeSlots: [
          { dayOfWeek: 'SUNDAY', startTime: '10:00', endTime: '11:00' },
        ],
      },
      { ...staff, userId: 'admin-1', role: Role.ADMIN, name: 'مدير' },
    );

    expect(result.conflictsCount).toBe(1);
    expect(result.conflicts[0]).toContain('القاعة');
  });

  // REPAIR-003 regression: single lecture creation academic-year integrity.
  it('POST /lectures persists tenant-valid academicYearId when provided (REPAIR-003)', async () => {
    prisma.course.findFirst.mockResolvedValue({ id: 'course-1' });
    prisma.facultyCourse.findFirst.mockResolvedValue({ id: 'assignment-1' });
    prisma.lecture.findMany.mockResolvedValue([]);
    prisma.lecture.create.mockResolvedValue({ id: 'lecture-created-1' });
    (prisma.lectureEngagement.create as any).mockResolvedValue({});
    const academicYearFindFirst = jest.fn().mockResolvedValue({ id: 'ay-1' });
    (prisma as any).academicYear = { findFirst: academicYearFindFirst };

    await service.createLecture(
      {
        title: 'محاضرة', courseId: 'course-1', type: 'IN_PERSON' as any,
        startTime: '2026-12-06T09:00:00.000Z', endTime: '2026-12-06T10:00:00.000Z',
        academicYearId: 'ay-1',
      },
      staff,
    );

    expect(academicYearFindFirst).toHaveBeenCalledWith({
      where: { id: 'ay-1', institutionId: 'tenant-a' }, select: { id: true },
    });
    expect(prisma.lecture.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ academicYearId: 'ay-1' }) }),
    );
  });

  it('POST /lectures rejects invalid/cross-tenant academicYearId (REPAIR-003)', async () => {
    prisma.course.findFirst.mockResolvedValue({ id: 'course-1' });
    prisma.facultyCourse.findFirst.mockResolvedValue({ id: 'assignment-1' });
    (prisma as any).academicYear = { findFirst: jest.fn().mockResolvedValue(null) };

    await expect(
      service.createLecture(
        {
          title: 'محاضرة', courseId: 'course-1', type: 'IN_PERSON' as any,
          startTime: '2026-12-06T09:00:00.000Z', endTime: '2026-12-06T10:00:00.000Z',
          academicYearId: 'not-owned',
        },
        staff,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.create).not.toHaveBeenCalled();
  });

  it('POST /lectures works when academicYearId is omitted (optional/backward compatible)', async () => {
    prisma.course.findFirst.mockResolvedValue({ id: 'course-1' });
    prisma.facultyCourse.findFirst.mockResolvedValue({ id: 'assignment-1' });
    prisma.lecture.findMany.mockResolvedValue([]);
    prisma.lecture.create.mockResolvedValue({ id: 'lecture-created-1' });
    (prisma.lectureEngagement.create as any).mockResolvedValue({});
    const academicYearFindFirst = jest.fn();
    (prisma as any).academicYear = { findFirst: academicYearFindFirst };

    await service.createLecture(
      {
        title: 'محاضرة', courseId: 'course-1', type: 'IN_PERSON' as any,
        startTime: '2026-12-06T09:00:00.000Z', endTime: '2026-12-06T10:00:00.000Z',
      },
      staff,
    );

    expect(academicYearFindFirst).not.toHaveBeenCalled();
    const data = prisma.lecture.create.mock.calls[0][0].data;
    expect(data.academicYearId ?? null).toBeNull();
  });

  // TASK-1B regression: single-create academic-year + assigned lecturer integrity.
  function baseCreate(overrides: any = {}): any {
    return {
      title: 'محاضرة', courseId: 'course-1', type: 'IN_PERSON' as any,
      startTime: '2026-12-06T09:00:00.000Z', endTime: '2026-12-06T10:00:00.000Z',
      ...overrides,
    };
  }
  function stubCreate() {
    prisma.course.findFirst.mockResolvedValue({ id: 'course-1' });
    prisma.facultyCourse.findFirst.mockResolvedValue({ id: 'assignment-1', faculty: { name: 'د. محاضر' } });
    prisma.lecture.findMany.mockResolvedValue([]);
    prisma.lecture.create.mockResolvedValue({ id: 'lecture-created-1' });
    (prisma.lectureEngagement.create as any).mockResolvedValue({});
  }

  it('rejects endTime <= startTime (no fixed duration)', async () => {
    stubCreate();
    await expect(service.createLecture(baseCreate({ endTime: '2026-12-06T09:00:00.000Z' }), staff)).rejects.toThrow(BadRequestException);
    await expect(service.createLecture(baseCreate({ endTime: '2026-12-06T08:00:00.000Z' }), staff)).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.create).not.toHaveBeenCalled();
  });

  it('sends real times + correct academicYearId; not display label (TASK-1B)', async () => {
    stubCreate();
    (prisma as any).academicYear = { findFirst: jest.fn().mockResolvedValue({ id: 'ay-1' }) };
    await service.createLecture(baseCreate({ academicYearId: 'ay-1', startTime: '2026-12-06T09:30:00.000Z', endTime: '2026-12-06T10:45:00.000Z' }), staff);
    const data = prisma.lecture.create.mock.calls[0][0].data;
    expect(data.academicYearId).toBe('ay-1');
    expect(data.startTime.toISOString()).toBe('2026-12-06T09:30:00.000Z');
    expect(data.endTime.toISOString()).toBe('2026-12-06T10:45:00.000Z');
    expect(data.academicYearId).not.toContain('2026');
  });

  it('works when academicYearId omitted (optional; no invented year)', async () => {
    stubCreate();
    await service.createLecture(baseCreate(), staff);
    const data = prisma.lecture.create.mock.calls[0][0].data;
    expect(data.academicYearId ?? null).toBeNull();
  });

  it('rejects invalid/cross-tenant academicYearId', async () => {
    stubCreate();
    (prisma as any).academicYear = { findFirst: jest.fn().mockResolvedValue(null) };
    await expect(service.createLecture(baseCreate({ academicYearId: 'not-owned' }), staff)).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.create).not.toHaveBeenCalled();
  });

  it('ADMIN is not implicitly lecturer; uses assigned FacultyCourse facultyId (TASK-1B)', async () => {
    stubCreate();
    // ADMIN user creating; dto.facultyId = actual assigned lecturer
    await service.createLecture(baseCreate({ facultyId: 'faculty-1' }), { ...staff, role: Role.ADMIN, userId: 'admin-1', sub: 'admin-1' });
    const data = prisma.lecture.create.mock.calls[0][0].data;
    expect(data.facultyId).toBe('faculty-1');
    expect(data.facultyId).not.toBe('admin-1');
    expect(data.facultyName).toBe('د. محاضر');
    expect(prisma.facultyCourse.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ facultyId: 'faculty-1', courseId: 'course-1', institutionId: 'tenant-a' }) }));
  });

  it('rejects assigning faculty not assigned to course/institution (TASK-1B)', async () => {
    prisma.course.findFirst.mockResolvedValue({ id: 'course-1' });
    prisma.facultyCourse.findFirst.mockResolvedValueOnce({ id: 'assignment-1' }); // assertCourseAccess
    prisma.facultyCourse.findFirst.mockResolvedValueOnce(null); // assigned check
    await expect(service.createLecture(baseCreate({ facultyId: 'unassigned' }), staff)).rejects.toThrow(BadRequestException);
    expect(prisma.lecture.create).not.toHaveBeenCalled();
  });

  it('defaults facultyId to creating user when not overridden', async () => {
    stubCreate();
    await service.createLecture(baseCreate(), staff);
    expect(prisma.lecture.create.mock.calls[0][0].data.facultyId).toBe('faculty-1');
  });
});