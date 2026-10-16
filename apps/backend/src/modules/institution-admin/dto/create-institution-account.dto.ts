import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const STRONG_PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

export class CreateFacultyAccountDto {
  @ApiProperty({ example: 'د. أحمد محمود' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiProperty({ example: 'ahmed.personal@example.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  @Matches(STRONG_PASSWORD_PATTERN, {
    message: 'كلمة المرور يجب أن تكون 12 خانة على الأقل وتحتوي أحرفاً كبيرة وصغيرة ورقماً ورمزاً',
  })
  password: string;

  @ApiProperty({ example: 'أستاذ مساعد', description: 'نص قابل للتوسعة للألقاب الأكاديمية' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  academicTitle: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;
}

export class CreateStudentAccountDto {
  @ApiProperty({ example: 'خالد عبد الله' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiProperty({ example: 'khaled.personal@example.com' })
  @IsEmail()
  @MaxLength(320)
  email: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  @Matches(STRONG_PASSWORD_PATTERN, {
    message: 'كلمة المرور يجب أن تكون 12 خانة على الأقل وتحتوي أحرفاً كبيرة وصغيرة ورقماً ورمزاً',
  })
  password: string;

  @ApiProperty({ example: 'department-id' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  departmentId: string;

  @ApiProperty({ example: 'academic-level-id' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  academicLevelId: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;
}
