import { IsNotEmpty, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class GenerateCohortReportDto {
  @ApiProperty({
    example: 'dept_cs_101',
    description: 'معرف القسم / البرنامج الدراسي التابع للمؤسسة',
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
