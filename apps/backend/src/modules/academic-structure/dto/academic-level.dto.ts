import {
  IsNotEmpty,
  IsString,
  IsNumber,
  IsOptional,
  IsInt,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateAcademicLevelDto {
  @ApiProperty({
    example: 'السنة الثانية (Year 2)',
    description: 'اسم المستوى الأكاديمي أو السنة الدراسية',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name: string;

  @ApiProperty({
    example: 'dept_cs_101',
    description: 'معرف القسم التابع له المستوى',
  })
  @IsString()
  @IsNotEmpty()
  departmentId: string;

  @ApiProperty({
    example: 2,
    description: 'ترتيب المستوى السنوي داخل القسم',
    required: false,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  orderIndex?: number;
}

export class UpdateAcademicLevelDto {
  @ApiProperty({
    example: 'المستوى الثاني التخصصي',
    description: 'اسم المستوى الجديد',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @ApiProperty({ example: 2, description: 'الترتيب الجديد', required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  orderIndex?: number;
}
