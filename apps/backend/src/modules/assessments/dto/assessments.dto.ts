import { IsNotEmpty, IsString, IsOptional, IsNumber, Min, IsDateString, IsBoolean } from 'class-validator';

export class CreateAssessmentDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsNumber()
  @Min(1)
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
  submissionText?: string;
}

export class GradeSubmissionDto {
  @IsNumber()
  score: number;

  @IsString()
  @IsOptional()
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
