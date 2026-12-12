import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsOptional,
  Matches,
  IsEnum,
  MaxLength,
  Length,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PASSWORD_POLICY_REGEX } from '../password-policy';
import { Role } from '@prisma/client';

export class LoginDto {
  @ApiProperty({
    example: 'jeasr-demo',
    description: 'Unique institution slug',
  })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({
    example: 'A1b2C3d4E5',
    description: 'The account code assigned to a student or faculty member',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  accountCode: string;

  @ApiProperty({ example: 'base64url-encoded-32-byte-device-id' })
  @IsOptional()
  @IsString()
  @Length(43, 43)
  deviceId?: string;

  @ApiProperty({ example: 'password123', description: 'User password' })
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class InstitutionAdminLoginDto {
  @ApiProperty({
    example: 'jeasr-demo',
    description: 'Unique institution slug',
  })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({
    example: 'admin@example.com',
    description: 'Personal email of the institution administrator',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  email: string;

  @ApiProperty({ example: 'base64url-encoded-32-byte-device-id' })
  @IsOptional()
  @IsString()
  @Length(43, 43)
  deviceId?: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  @IsNotEmpty()
  password: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'InitialStrong123!' })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({ example: 'NewStrongPass456!' })
  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_POLICY_REGEX)
  newPassword: string;
}

export class RegisterDto {
  @ApiProperty({
    example: 'jeasr-demo',
    description: 'Unique institution slug',
  })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'أحمد محمود', description: 'Full user name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    example: 'student@jeasr.edu',
    description: 'User email address',
  })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'password123', description: 'User password' })
  @IsString()
  @IsNotEmpty()
  @Matches(PASSWORD_POLICY_REGEX, {
    message: 'كلمة المرور لا تستوفي السياسة الأمنية.',
  })
  password: string;

  @ApiProperty({
    enum: Role,
    default: Role.STUDENT,
    description: 'User role: STUDENT, FACULTY, ADMIN',
  })
  @IsEnum(Role)
  @IsOptional()
  role?: Role;
}
