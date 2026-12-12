import {
  IsNotEmpty,
  IsString,
  IsArray,
  IsEnum,
  IsOptional,
  ArrayNotEmpty,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { UserStatus } from '@prisma/client';

export class ApproveFacultyDto {
  @ApiProperty({
    example: ['dept_cs_101'],
    description: 'معرفات الأقسام المعتمدة للتكليف',
    required: false,
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  approvedDepartmentIds?: string[];

  @ApiProperty({
    example: ['level_year_2'],
    description: 'معرفات المستويات المعتمدة للتكليف',
    required: false,
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  approvedAcademicLevelIds?: string[];

  @ApiProperty({
    example: ['course_cs301'],
    description: 'معرفات المواد المعتمدة للتكليف',
    required: false,
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  approvedCourseIds?: string[];
}

export class RejectFacultyDto {
  @ApiProperty({
    example: 'عدم اكتمال المستندات الأكاديمية المطلوب تقديمها',
    description: 'سبب رفض الطلب',
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class UpdateFacultyAssignmentsDto {
  @ApiProperty({
    example: ['dept_cs_101', 'dept_is_102'],
    description: 'قائمة الأقسام المكانية المكلف بها',
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  departmentIds: string[];

  @ApiProperty({
    example: ['level_year_2', 'level_year_3'],
    description: 'قائمة المستويات الأكاديمية المكلف بها',
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  academicLevelIds: string[];

  @ApiProperty({
    example: ['course_cs301', 'course_cs302'],
    description: 'قائمة المواد التدريسية المكلف بها',
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  courseIds: string[];
}

export class TransferStudentDto {
  @ApiProperty({
    example: 'dept_cs_101',
    description: 'معرف القسم الجديد التابع لنفس المؤسسة',
  })
  @IsString()
  @IsNotEmpty()
  newDepartmentId: string;

  @ApiProperty({
    example: 'level_year_3',
    description: 'معرف المستوى الأكاديمي الجديد التابع للقسم والمؤسسة',
  })
  @IsString()
  @IsNotEmpty()
  newAcademicLevelId: string;
}

export class UpdateStudentStatusDto {
  @ApiProperty({
    enum: UserStatus,
    example: 'ACTIVE',
    description: 'الحالة الإدارية للطالب (ACTIVE, INACTIVE)',
  })
  @IsEnum(UserStatus)
  status: UserStatus;
}

export class EnrollStudentCoursesDto {
  @ApiProperty({
    example: ['course_cs301', 'course_cs302'],
    description: 'قائمة المواد الدراسية المراد تسجيل الطالب بها',
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  courseIds: string[];
}

export class CreateCourseDto {
  @ApiProperty({
    example: 'برمجة بالحاسوب 1',
    description: 'اسم المادة الدراسية',
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'CS101', description: 'كود المادة الدراسية' })
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty({
    example: 'مقدمة في الأساسيات والخوارزميات',
    description: 'وصف المادة الدراسية',
    required: false,
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: 'dept_cs_101',
    description: 'معرف القسم التابع له المادة',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;

  @ApiProperty({
    example: 'level_year_1',
    description: 'معرف المستوى الأكاديمي',
    required: false,
  })
  @IsOptional()
  @IsString()
  academicLevelId?: string;

  @ApiProperty({
    example: 'year_2026',
    description: 'معرف العام الأكاديمي',
    required: false,
  })
  @IsOptional()
  @IsString()
  academicYearId?: string;
}

export class UpdateCourseDto {
  @ApiProperty({
    example: 'برمجة بالحاسوب 1 - المتقدمة',
    description: 'اسم المادة الدراسية',
    required: false,
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({
    example: 'CS101-ADV',
    description: 'كود المادة الدراسية',
    required: false,
  })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiProperty({
    example: 'وصف محدث للمادة',
    description: 'وصف المادة الدراسية',
    required: false,
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: 'dept_cs_101',
    description: 'معرف القسم',
    required: false,
  })
  @IsOptional()
  @IsString()
  departmentId?: string;

  @ApiProperty({
    example: 'level_year_1',
    description: 'معرف المستوى الأكاديمي',
    required: false,
  })
  @IsOptional()
  @IsString()
  academicLevelId?: string;

  @ApiProperty({
    example: 'year_2026',
    description: 'معرف العام الأكاديمي',
    required: false,
  })
  @IsOptional()
  @IsString()
  academicYearId?: string;
}
