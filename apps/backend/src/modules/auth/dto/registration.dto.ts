import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsArray,
  IsOptional,
  Matches,
  MaxLength,
  IsUUID,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { PASSWORD_POLICY_REGEX } from '../password-policy';

export class RegisterInstitutionDto {
  @ApiProperty({
    example: 'جامعة جسور التكنولوجية',
    description: 'اسم المؤسسة التعليمية',
  })
  @IsString()
  @IsNotEmpty()
  institutionName: string;

  @ApiProperty({
    example: 'jeasr-tech',
    description: 'المعرف الفريد للمؤسسة (Slug)',
  })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({
    example: 'INST_TECH_2026',
    description: 'كود المؤسسة التعليمية',
  })
  @IsString()
  @IsNotEmpty()
  institutionCode: string;

  @ApiProperty({ example: 'د. رئيس المؤسسة', description: 'اسم مسؤول المؤسسة' })
  @IsString()
  @IsNotEmpty()
  adminName: string;

  @ApiProperty({
    example: 'admin@jeasr-tech.edu',
    description: 'البريد الإلكتروني لمسؤول المؤسسة',
  })
  @IsEmail()
  @IsNotEmpty()
  adminEmail: string;

  @ApiProperty({ example: 'adminPass123', description: 'كلمة المرور' })
  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_POLICY_REGEX, {
    message: 'كلمة المرور لا تستوفي السياسة الأمنية.',
  })
  adminPassword: string;
}

export class VerifyInstitutionRegistrationDto {
  @ApiProperty({ example: 'admin@jeasr-tech.edu' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/)
  code: string;
}

export class ResendStudentRegistrationOtpDto {
  @ApiProperty({ example: 'student@jeasr.edu' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({
    required: false,
    example: 'jeasr-demo',
    description: 'اختياري؛ يضيف نطاق المؤسسة عند توفره',
  })
  @IsOptional()
  @IsString()
  institutionSlug?: string;

  @ApiProperty({
    description: 'TASK-1D-R1: registration reference for THIS account.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  registrationReference?: string;
}

export class VerifyStudentRegistrationDto extends VerifyInstitutionRegistrationDto {
  @ApiProperty({
    required: false,
    example: 'jeasr-demo',
    description: 'اختياري؛ يضيف نطاق المؤسسة عند توفره',
  })
  @IsOptional()
  @IsString()
  institutionSlug?: string;

  @ApiProperty({
    description:
      'TASK-1D-R1: safe registration reference for THIS account (from register response). ' +
      'Used to bind OTP to the correct student; not just shared personal email.',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  registrationReference?: string;
}

export class RegisterFacultyDto {
  @ApiProperty({
    example: '4c32024a-f67c-47a0-9cda-2ce93a90e490',
    description: 'Client-generated key reused for submission retries',
  })
  @IsUUID()
  idempotencyKey: string;

  @ApiProperty({
    example: 'jeasr-demo',
    description: 'المعرف الفريد للمؤسسة (Slug)',
  })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({
    example: 'د. أحمد محمود',
    description: 'اسم عضو هيئة التدريس',
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    example: 'faculty@jeasr.edu',
    description: 'البريد الإلكتروني',
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'facultyPass123', description: 'كلمة المرور' })
  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_POLICY_REGEX, {
    message: 'كلمة المرور لا تستوفي السياسة الأمنية.',
  })
  password: string;

  @ApiProperty({
    example: ['dept_cs_101'],
    description: 'معرفات الأقسام المطلوبة للتكليف',
    required: false,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedDepartmentIds?: string[];

  @ApiProperty({
    example: ['level_year_2'],
    description: 'معرفات السنوات/المستويات المطلوبة للتكليف',
    required: false,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedAcademicLevelIds?: string[];

  @ApiProperty({
    example: ['course_cs301'],
    description: 'معرفات المواد المطلوبة للتكليف',
    required: false,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedCourseIds?: string[];
}

export class ReapplyFacultyDto {
  @ApiProperty({ example: 'jeasr-demo' })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'A1b2C3d4E5' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  accountCode: string;

  @ApiProperty({ example: 'ExistingStrongPassword123!' })
  @IsString()
  @IsNotEmpty()
  password: string;

  @ApiProperty({
    example: '4c32024a-f67c-47a0-9cda-2ce93a90e490',
    description: 'Client-generated key reused for reapplication retries',
  })
  @IsUUID()
  idempotencyKey: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedDepartmentIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedAcademicLevelIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  requestedCourseIds?: string[];
}

export class RegisterStudentDto {
  @ApiProperty({
    example: 'jeasr-demo',
    description: 'المعرف الفريد للمؤسسة (Slug)',
  })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'خالد عبد الله', description: 'اسم الطالب الثلاثي' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    example: 'student@jeasr.edu',
    description: 'البريد الإلكتروني للطالب',
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'studentPass123', description: 'كلمة المرور' })
  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_POLICY_REGEX, {
    message: 'كلمة المرور لا تستوفي السياسة الأمنية.',
  })
  password: string;

  @ApiProperty({
    example: 'dept_cs_101',
    description: 'معرف القسم / البرنامج التابع له الطالب',
  })
  @IsString()
  @IsNotEmpty()
  departmentId: string;

  @ApiProperty({
    example: 'level_year_2',
    description: 'معرف السنة الدراسية / المستوى الأكاديمي',
  })
  @IsString()
  @IsNotEmpty()
  academicLevelId: string;
}
