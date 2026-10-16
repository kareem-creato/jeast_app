import { IsNotEmpty, IsString, IsArray, IsOptional, IsInt, Min, Max } from 'class-validator';

export class ScheduleTimeSlotDto {
  @IsString()
  @IsNotEmpty()
  dayOfWeek: string; // 'SUNDAY', 'MONDAY', etc.

  @IsString()
  @IsNotEmpty()
  startTime: string; // '08:00'

  @IsString()
  @IsNotEmpty()
  endTime: string; // '10:00'
}

export class GenerateScheduleDto {
  @IsString()
  @IsOptional()
  academicYearId?: string;

  @IsString()
  @IsOptional()
  departmentId?: string;

  @IsString()
  @IsOptional()
  academicLevelId?: string;

  @IsArray()
  @IsString({ each: true })
  courseIds: string[];

  @IsArray()
  timeSlots: ScheduleTimeSlotDto[];

  @IsArray()
  @IsOptional()
  @IsString({ each: true })
  locationNames?: string[];
}

export class BatchCreateLecturesDto {
  @IsArray()
  lectures: {
    title: string;
    courseId: string;
    facultyId: string;
    facultyName: string;
    type: 'IN_PERSON' | 'ONLINE';
    startTime: string;
    endTime: string;
    locationName?: string;
    meetingUrl?: string;
    departmentId?: string;
    academicLevelId?: string;
    academicYearId?: string;
  }[];
}

export class UpdateLectureStatusDto {
  @IsString()
  @IsNotEmpty()
  status: 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
}

export class UpdateMeetingDto {
  @IsString()
  @IsNotEmpty()
  meetingUrl: string;

  @IsString()
  @IsOptional()
  meetingProvider?: 'CUSTOM' | 'ZOOM' | 'TEAMS' | 'MEET';
}
