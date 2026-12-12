import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsNumber,
  Min,
  IsDateString,
  IsBoolean,
  Max,
  MaxLength,
} from 'class-validator';

export class CreateAssessmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsNumber()
  @Min(1)
  @Max(10000)
  @IsOptional()
  maxScore?: number;

  @IsDateString()
  @IsNotEmpty()
  dueDate: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;
}

export class SubmitAssessmentDto {
  @IsString()
  @IsOptional()
  fileUrl?: string;

  @IsString()
  @IsOptional()
  @MaxLength(20000)
  submissionText?: string;
}

export class GradeSubmissionDto {
  @IsNumber()
  @Min(0)
  score: number;

  @IsString()
  @IsOptional()
  @MaxLength(5000)
  feedback?: string;
}

export class UpdateFacultyCoursePermissionsDto {
  @IsOptional()
  @IsBoolean()
  canViewStudentProgress?: boolean;

  @IsOptional()
  @IsBoolean()
  canManageAttendance?: boolean;

  @IsOptional()
  @IsBoolean()
  canCreateAssessments?: boolean;

  @IsOptional()
  @IsBoolean()
  canGradeSubmissions?: boolean;
}
