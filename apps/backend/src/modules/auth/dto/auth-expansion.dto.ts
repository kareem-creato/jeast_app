import {
  IsString,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  Matches,
  Length,
  IsEnum,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class SendOtpDto {
  @ApiPropertyOptional({
    description:
      'Ignored: the authenticated account determines the destination email.',
  })
  @IsOptional()
  @IsEmail({}, { message: 'صيغة البريد الإلكتروني غير صحيحة' })
  email?: string;

  @ApiPropertyOptional({
    description:
      'Ignored: the authenticated account determines the institution.',
  })
  @IsOptional()
  @IsString()
  institutionSlug?: string;
}

export class VerifyOtpDto {
  @ApiProperty({
    example: '123456',
    description: 'رمز التحقق OTP المكون من 6 أرقام',
  })
  @IsString()
  @IsNotEmpty({ message: 'رمز التحقق مطلوب' })
  @Matches(/^\d{6}$/, { message: 'رمز التحقق يجب أن يتكون من 6 أرقام' })
  otp: string;
}

export class VerifyLoginOtpDto {
  @ApiProperty({
    example: '123456',
    description: 'رمز الدخول المكون من 6 أرقام',
  })
  @IsString()
  @Matches(/^\d{6}$/)
  code: string;
}

export class GoogleAuthDto {
  @ApiProperty({
    description:
      'Google OAuth ID Token المحصل عليه بعد تسجيل الدخول الحقيقي من Google',
  })
  @IsString()
  @IsNotEmpty({ message: 'idToken الخاص بجوجل مطلوب' })
  idToken: string;

  @ApiProperty({ example: 'base64url-encoded-32-byte-device-id' })
  @IsOptional()
  @IsString()
  @Length(43, 43)
  deviceId?: string;

  @ApiProperty({ example: 'jeasr-demo', description: 'رمز المؤسسة التعليمية' })
  @IsString()
  @IsNotEmpty({ message: 'رمز المؤسسة مطلوب' })
  institutionSlug: string;

  @ApiPropertyOptional({
    enum: Role,
    default: Role.STUDENT,
    description: 'الدور في حالة إنشاء حساب جديد عبر جوجل',
  })
  @IsOptional()
  @IsEnum(Role, { message: 'دور حساب غير صالح' })
  role?: Role;
}

export class LinkGoogleDto {
  @ApiProperty({
    description: 'Google OAuth ID Token الخاص بحساب جوجل المراد ربطه',
  })
  @IsString()
  @IsNotEmpty({ message: 'idToken الخاص بجوجل مطلوب' })
  idToken: string;
}

export class LinkEmailDto {
  @ApiProperty({ example: 'name@university.edu' })
  @IsString()
  @IsNotEmpty()
  @IsEmail({}, { message: 'صيغة البريد الإلكتروني غير صحيحة' })
  @MaxLength(320)
  email: string;
}

export class VerifyLinkEmailDto extends LinkEmailDto {
  @ApiProperty({
    example: '123456',
    description: 'رمز تحقق صالح لمدة 10 دقائق',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{6}$/, { message: 'رمز التحقق يجب أن يتكون من 6 أرقام' })
  otp: string;
}
