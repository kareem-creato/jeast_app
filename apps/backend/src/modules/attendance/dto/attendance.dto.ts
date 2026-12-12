import {
  IsNotEmpty,
  IsString,
  IsArray,
  IsEnum,
  ArrayMaxSize,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { AttendanceStatus } from '@prisma/client';

export class AttendanceRosterItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  studentId: string;

  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;
}

export class MarkLectureAttendanceDto {
  @IsString()
  @IsNotEmpty()
  lectureId: string;

  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => AttendanceRosterItemDto)
  roster: AttendanceRosterItemDto[];
}
