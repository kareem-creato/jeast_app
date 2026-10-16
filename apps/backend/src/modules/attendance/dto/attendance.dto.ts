import { IsNotEmpty, IsString, IsArray, IsEnum, IsOptional } from 'class-validator';
import { AttendanceStatus } from '@prisma/client';

export class AttendanceRosterItemDto {
  @IsString()
  @IsNotEmpty()
  studentId: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;
}

export class MarkLectureAttendanceDto {
  @IsString()
  @IsNotEmpty()
  lectureId: string;

  @IsArray()
  roster: AttendanceRosterItemDto[];
}
