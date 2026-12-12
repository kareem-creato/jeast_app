import { IsString, IsOptional, MinLength, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProfileDto {
  @ApiPropertyOptional({
    description: 'الاسم الكامل للمستخدم',
    example: 'د. أحمد عبدالله',
  })
  @IsOptional()
  @IsString({ message: 'الاسم يجب أن يكون نصاً صالحاً' })
  @MinLength(2, { message: 'الاسم يجب أن يتكون من حرفين على الأقل' })
  @MaxLength(100, { message: 'الاسم يتجاوز الحد الأقصى (100 حرف)' })
  name?: string;
}
