import { IsNotEmpty, IsString, IsOptional, IsEnum, IsInt } from 'class-validator';
import { DocumentFileType } from '@prisma/client';

export class CreateCourseDocumentDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsNotEmpty()
  fileUrl: string;

  @IsString()
  @IsOptional()
  storageKey?: string;

  @IsEnum(DocumentFileType)
  @IsOptional()
  fileType?: DocumentFileType;

  @IsInt()
  @IsOptional()
  fileSize?: number;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsString()
  @IsOptional()
  departmentId?: string;

  @IsString()
  @IsOptional()
  academicLevelId?: string;

  @IsString()
  @IsOptional()
  academicYearId?: string;
}
