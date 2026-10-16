import { IsString, IsEmail, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class SendOtpDto {
  @ApiProperty({ example: 'student@jeasr.edu', description: 'البريد الإلكتروني لإرسال كود التحقق' })
  @IsEmail({}, { message: 'صيغة البريد الإلكتروني غير صحيحة' })
  @IsNotEmpty({ message: 'البريد الإلكتروني مطلوب' })
  email: string;

  @ApiProperty({ example: 'jeasr-demo', description: 'رمز المؤسسة التعليمية' })
  @IsString()
  @IsNotEmpty({ message: 'رمز المؤسسة مطلوب' })
  institutionSlug: string;
}

export class VerifyOtpDto {
  @ApiProperty({ example: 'student@jeasr.edu', description: 'البريد الإلكتروني' })
  @IsEmail({}, { message: 'صيغة البريد الإلكتروني غير صحيحة' })
  @IsNotEmpty({ message: 'البريد الإلكتروني مطلوب' })
  email: string;

  @ApiProperty({ example: 'jeasr-demo', description: 'رمز المؤسسة التعليمية' })
  @IsString()
  @IsNotEmpty({ message: 'رمز المؤسسة مطلوب' })
  institutionSlug: string;

  @ApiProperty({ example: '123456', description: 'رمز التحقق OTP المكون من 6 أرقام' })
  @IsString()
  @IsNotEmpty({ message: 'رمز التحقق مطلوب' })
  otp: string;
}

export class GoogleAuthDto {
  @ApiProperty({ description: 'Google OAuth ID Token المحصل عليه بعد تسجيل الدخول الحقيقي من Google' })
  @IsString()
  @IsNotEmpty({ message: 'idToken الخاص بجوجل مطلوب' })
  idToken: string;

  @ApiProperty({ example: 'jeasr-demo', description: 'رمز المؤسسة التعليمية' })
  @IsString()
  @IsNotEmpty({ message: 'رمز المؤسسة مطلوب' })
  institutionSlug: string;

  @ApiPropertyOptional({ enum: Role, default: Role.STUDENT, description: 'الدور في حالة إنشاء حساب جديد عبر جوجل' })
  @IsOptional()
  role?: Role;
}

export class LinkGoogleDto {
  @ApiProperty({ description: 'Google OAuth ID Token الخاص بحساب جوجل المراد ربطه' })
  @IsString()
  @IsNotEmpty({ message: 'idToken الخاص بجوجل مطلوب' })
  idToken: string;
}

export class LinkEmailDto {
  @ApiProperty({ example: 'name@university.edu' })
  @IsEmail({}, { message: 'صيغة البريد الإلكتروني غير صحيحة' })
  email: string;
}

export class VerifyLinkEmailDto extends LinkEmailDto {
  @ApiProperty({ example: '123456', description: 'رمز تحقق صالح لمدة 10 دقائق' })
  @IsString()
  @IsNotEmpty()
  otp: string;
}
