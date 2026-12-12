import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AnalyzeLearningIdentityDto {
  @ApiProperty({
    example: 'student_uuid_101',
    description:
      'معرف الطالب المراد تحليله (اختياري، بالنسبة للطالب يتم حسابه تلقائياً من توكن الـ JWT)',
    required: false,
  })
  @IsString()
  @IsOptional()
  targetStudentId?: string;
}
