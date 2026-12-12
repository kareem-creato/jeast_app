import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEnum,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { DocumentFileType } from '@prisma/client';
import { IsSafeHttpsUrl } from '../../../core/validation/safe-https-url.validator';

export class CreateCourseDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsOptional()
  @MaxLength(2000)
  description?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  @IsSafeHttpsUrl()
  fileUrl: string;

  @IsString()
  @IsOptional()
  storageKey?: string;

  @IsEnum(DocumentFileType)
  @IsOptional()
  fileType?: DocumentFileType;

  @IsInt()
  @Min(0)
  @Max(50 * 1024 * 1024)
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
