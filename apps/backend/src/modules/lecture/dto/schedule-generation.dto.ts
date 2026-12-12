import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { LectureType, LectureStatus, MeetingProvider } from '@prisma/client';
import { IsSafeHttpsUrl } from '../../../core/validation/safe-https-url.validator';

export const SCHEDULE_DAYS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

export class ScheduleTimeSlotDto {
  @IsString()
  @IsIn(SCHEDULE_DAYS as unknown as string[])
  dayOfWeek: string; // 'SUNDAY', 'MONDAY', etc.

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime: string; // '08:00'

  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime: string; // '10:00'
}

export class GenerateScheduleDto {
  @IsString()
  @IsOptional()
  @IsNotEmpty()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  departmentId?: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  academicLevelId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  courseIds: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => ScheduleTimeSlotDto)
  timeSlots: ScheduleTimeSlotDto[];

  @IsArray()
  @ArrayMaxSize(20)
  @IsOptional()
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  locationNames?: string[];
}

export class BatchCreateLectureItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  courseId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  facultyId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  facultyName: string;

  @IsEnum(LectureType)
  type: LectureType;

  @IsString()
  @IsDateString()
  startTime: string;

  @IsString()
  @IsDateString()
  endTime: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  locationName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(2048)
  @IsSafeHttpsUrl()
  meetingUrl?: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  departmentId?: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  academicLevelId?: string;

  @IsString()
  @IsOptional()
  @IsNotEmpty()
  academicYearId?: string;
}

export class BatchCreateLecturesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BatchCreateLectureItemDto)
  lectures: BatchCreateLectureItemDto[];
}

export class RescheduleLectureDto {
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  @IsDateString()
  startTime?: string;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  @IsDateString()
  endTime?: string;

  @IsString()
  @IsOptional()
  @MaxLength(200)
  locationName?: string;
}

export class UpdateLectureStatusDto {
  @IsString()
  @IsNotEmpty()
  @IsEnum(LectureStatus)
  status: LectureStatus;
}

export class UpdateMeetingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @IsSafeHttpsUrl()
  meetingUrl: string;

  @IsString()
  @IsOptional()
  @IsEnum(MeetingProvider)
  meetingProvider?: MeetingProvider;
}
