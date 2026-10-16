import { IsNotEmpty, IsString, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateDepartmentDto {
  @ApiProperty({ example: 'قسم علوم الحاسب والتكنولوجيا', description: 'اسم القسم أو البرنامج الدراسية' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'CS_DEPT', description: 'كود القسم الفريد داخل المؤسسة' })
  @IsString()
  @IsNotEmpty()
  code: string;
}

export class UpdateDepartmentDto {
  @ApiProperty({ example: 'قسم علوم الحاسب والذكاء الاصطناعي', description: 'اسم القسم الجديد', required: false })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ example: 'CS_AI_DEPT', description: 'كود القسم الجديد', required: false })
  @IsOptional()
  @IsString()
  code?: string;
}
