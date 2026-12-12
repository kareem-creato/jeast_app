import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PASSWORD_POLICY_REGEX } from '../../auth/password-policy';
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

export class CreateFacultyAccountDto {
  @ApiPropertyOptional({
    example: 'ahmed.mahmoud',
    description: 'يُولّد تلقائياً عند إغفاله',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(80)
  username?: string;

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
  @Matches(PASSWORD_POLICY_REGEX, {
    message:
      'كلمة المرور يجب أن تكون 12 خانة على الأقل وتحتوي أحرفاً كبيرة وصغيرة ورقماً ورمزاً',
  })
  password: string;

  @ApiProperty({
    example: 'أستاذ مساعد',
    description: 'نص قابل للتوسعة للألقاب الأكاديمية',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  academicTitle: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  confirmDuplicate?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'تأكيد إنشاء الحساب رغم تكرار البريد الشخصي',
  })
  @IsOptional()
  @IsBoolean()
  confirmDuplicateEmail?: boolean;
}

export class CreateStudentAccountDto {
  @ApiPropertyOptional({
    example: 'khaled.abdullah',
    description: 'يُولّد تلقائياً عند إغفاله',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(80)
  username?: string;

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
  @Matches(PASSWORD_POLICY_REGEX, {
    message:
      'كلمة المرور يجب أن تكون 12 خانة على الأقل وتحتوي أحرفاً كبيرة وصغيرة ورقماً ورمزاً',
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

  @ApiPropertyOptional({
    default: false,
    description: 'تأكيد إنشاء الحساب رغم تكرار البريد الشخصي',
  })
  @IsOptional()
  @IsBoolean()
  confirmDuplicateEmail?: boolean;
}
