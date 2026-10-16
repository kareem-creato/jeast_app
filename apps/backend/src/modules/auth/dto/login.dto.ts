import { IsEmail, IsNotEmpty, IsString, MinLength, IsEnum, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class LoginDto {
  @ApiProperty({ example: 'jeasr-demo', description: 'Unique institution slug' })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'student@jeasr.edu or STU-ABC123', description: 'Personal email or account code' })
  @IsString()
  @IsNotEmpty()
  email: string;

  @ApiPropertyOptional({ enum: Role, description: 'Expected account role selected in the login form' })
  @IsEnum(Role)
  @IsOptional()
  role?: Role;

  @ApiProperty({ example: 'password123', description: 'User password' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'jeasr-demo', description: 'Unique institution slug' })
  @IsString()
  @IsNotEmpty()
  institutionSlug: string;

  @ApiProperty({ example: 'أحمد محمود', description: 'Full user name' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'student@jeasr.edu', description: 'User email address' })
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @ApiProperty({ example: 'password123', description: 'User password' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password: string;

  @ApiProperty({ enum: Role, default: Role.STUDENT, description: 'User role: STUDENT, FACULTY, ADMIN' })
  @IsEnum(Role)
  @IsOptional()
  role?: Role;
}
