import { IsEmail, IsNotEmpty, IsString, MinLength, IsArray, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegisterInstitutionDto {
  @ApiProperty({ example: 'جامعة جسور التكنولوجية', description: 'اسم المؤسسة التعليمية' })
  @IsString()
  @IsNotEmpty()
  institutionName: string;

  @ApiProperty({ example: 'jeasr-tech', description: 'المعرف الفريد للمؤسسة (Slug)' })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'INST_TECH_2026', description: 'كود المؤسسة التعليمية' })
  @IsString()
  @IsNotEmpty()
  institutionCode: string;

  @ApiProperty({ example: 'د. رئيس المؤسسة', description: 'اسم مسؤول المؤسسة' })
  @IsString()
  @IsNotEmpty()
  adminName: string;

  @ApiProperty({ example: 'admin@jeasr-tech.edu', description: 'البريد الإلكتروني لمسؤول المؤسسة' })
  @IsEmail()
  @IsNotEmpty()
  adminEmail: string;

  @ApiProperty({ example: 'adminPass123', description: 'كلمة المرور' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  adminPassword: string;
}

export class RegisterFacultyDto {
  @ApiProperty({ example: 'jeasr-demo', description: 'المعرف الفريد للمؤسسة (Slug)' })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'د. أحمد محمود', description: 'اسم عضو هيئة التدريس' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'faculty@jeasr.edu', description: 'البريد الإلكتروني' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'facultyPass123', description: 'كلمة المرور' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password: string;

  @ApiProperty({ example: ['dept_cs_101'], description: 'معرفات الأقسام المطلوبة للتكليف', required: false })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedDepartmentIds?: string[];

  @ApiProperty({ example: ['level_year_2'], description: 'معرفات السنوات/المستويات المطلوبة للتكليف', required: false })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedAcademicLevelIds?: string[];

  @ApiProperty({ example: ['course_cs301'], description: 'معرفات المواد المطلوبة للتكليف', required: false })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedCourseIds?: string[];
}

export class RegisterStudentDto {
  @ApiProperty({ example: 'jeasr-demo', description: 'المعرف الفريد للمؤسسة (Slug)' })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'خالد عبد الله', description: 'اسم الطالب الثلاثي' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'student@jeasr.edu', description: 'البريد الإلكتروني للطالب' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'studentPass123', description: 'كلمة المرور' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password: string;

  @ApiProperty({ example: 'dept_cs_101', description: 'معرف القسم / البرنامج التابع له الطالب' })
  @IsString()
  @IsNotEmpty()
  departmentId: string;

  @ApiProperty({ example: 'level_year_2', description: 'معرف السنة الدراسية / المستوى الأكاديمي' })
  @IsString()
  @IsNotEmpty()
  academicLevelId: string;
}
