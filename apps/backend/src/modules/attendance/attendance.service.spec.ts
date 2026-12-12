import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role, AttendanceStatus } from '@prisma/client';
import { AttendanceService } from './attendance.service';

describe('AttendanceService tenancy and enrollment enforcement', () => {
  const faculty = {
    userId: 'faculty-1',
    role: Role.FACULTY,
    institutionId: 'tenant-a',
  };
  const lecture = {
    id: 'lecture-1',
    courseId: 'course-1',
    startTime: new Date('2026-11-26T09:00:00Z'),
    endTime: new Date('2026-11-26T10:00:00Z'),
  };
  let prisma: any;
  let tx: any;
  let service: AttendanceService;

  beforeEach(() => {
    tx = {
      attendanceRecord: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        upsert: jest.fn().mockResolvedValue({ id: 'attendance-1' }),
      },
    };
    prisma = {
      lecture: { findFirst: jest.fn().mockResolvedValue(lecture) },
      facultyCourse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'assignment-1', isCourseLead: true }),
        findMany: jest.fn(),
      },
      enrollment: {
        findMany: jest.fn().mockResolvedValue([{ studentId: 'student-1' }]),
        findFirst: jest.fn().mockResolvedValue({ id: 'enrollment-1' }),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };
    service = new AttendanceService(prisma);
  });

  const dto = {
    lectureId: 'lecture-1',
    roster: [{ studentId: 'student-1', status: AttendanceStatus.PRESENT }],
  };

  it('rejects students who are not enrolled in the tenant course', async () => {
    prisma.enrollment.findMany.mockResolvedValue([]);
    await expect(service.markLectureAttendance(dto, faculty)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('scopes enrollment lookup to the authenticated institution', async () => {
    await service.markLectureAttendance(dto, faculty);
    expect(prisma.enrollment.findMany).toHaveBeenCalledWith({
      where: {
        institutionId: 'tenant-a',
        courseId: 'course-1',
        studentId: { in: ['student-1'] },
      },
      select: { studentId: true },
    });
  });

  it('does not convert QR check-ins outside the roster into absences', async () => {
    await service.markLectureAttendance(dto, faculty);
    expect(tx.attendanceRecord.updateMany).toHaveBeenCalledTimes(1);
    const args = tx.attendanceRecord.updateMany.mock.calls[0][0];
    expect(args.where.status).toEqual({ not: AttendanceStatus.PRESENT });
    expect(args.data).toEqual({ status: AttendanceStatus.ABSENT });
    expect(args.data.durationMinutes).toBeUndefined();
  });

  it('preserves accumulated presence duration when a roster is saved', async () => {
    await service.markLectureAttendance(dto, faculty);
    expect(tx.attendanceRecord.upsert).toHaveBeenCalledTimes(1);
    const args = tx.attendanceRecord.upsert.mock.calls[0][0];
    expect(args.update).toEqual({
      status: AttendanceStatus.PRESENT,
      date: lecture.startTime,
    });
    expect(args.update.durationMinutes).toBeUndefined();
  });

  it('rejects duplicate student ids in a roster', async () => {
    await expect(
      service.markLectureAttendance(
        {
          lectureId: 'lecture-1',
          roster: [
            { studentId: 'student-1', status: AttendanceStatus.PRESENT },
            { studentId: 'student-1', status: AttendanceStatus.ABSENT },
          ],
        },
        faculty,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns aggregate-only lecture attendance to institution admins', async () => {
    prisma.attendanceRecord.findMany.mockResolvedValue([
      { studentId: 'student-1', status: AttendanceStatus.PRESENT },
    ]);
    const result = await service.getLectureAttendance('lecture-1', {
      userId: 'admin-1',
      role: Role.ADMIN,
      institutionId: 'tenant-a',
    });
    expect(result).not.toHaveProperty('roster');
    expect(JSON.stringify(result)).not.toContain('student-1');
    expect(result.presentCount).toBe(1);
  });

  it('denies lecture attendance rosters to students', async () => {
    await expect(
      service.getLectureAttendance('lecture-1', {
        userId: 'student-1',
        role: Role.STUDENT,
        institutionId: 'tenant-a',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('omits student email and avatar from the faculty roster', async () => {
    prisma.enrollment.findMany.mockResolvedValue([
      { student: { id: 'student-1', name: 'Student One' } },
    ]);
    const result = await service.getLectureAttendance('lecture-1', faculty);
    expect(result.roster).toEqual([
      {
        studentId: 'student-1',
        studentName: 'Student One',
        status: AttendanceStatus.ABSENT,
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('@');
  });

  it('does not expose a student attendance summary to institution admins', async () => {
    await expect(
      service.getStudentAttendanceSummary('student-1', {
        userId: 'admin-1',
        role: Role.ADMIN,
        institutionId: 'tenant-a',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
