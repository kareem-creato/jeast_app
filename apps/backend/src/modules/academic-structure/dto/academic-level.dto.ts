import { IsNotEmpty, IsString, IsNumber, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateAcademicLevelDto {
  @ApiProperty({ example: 'السنة الثانية (Year 2)', description: 'اسم المستوى الأكاديمي أو السنة الدراسية' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'dept_cs_101', description: 'معرف القسم التابع له المستوى' })
  @IsString()
  @IsNotEmpty()
  departmentId: string;

  @ApiProperty({ example: 2, description: 'ترتيب المستوى السنوي داخل القسم', required: false })
  @IsOptional()
  @IsNumber()
  orderIndex?: number;
}

export class UpdateAcademicLevelDto {
  @ApiProperty({ example: 'المستوى الثاني التخصصي', description: 'اسم المستوى الجديد', required: false })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ example: 2, description: 'الترتيب الجديد', required: false })
  @IsOptional()
  @IsNumber()
  orderIndex?: number;
}
