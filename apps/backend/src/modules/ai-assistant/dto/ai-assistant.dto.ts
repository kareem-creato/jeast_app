import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AskQuestionDto {
  @ApiProperty({
    example: 'ما هي نسبة الحضور المسموحة؟',
    description: 'سؤال الطالب للمساعد الذكي',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question: string;

  @ApiProperty({
    example: 'sess_101',
    description: 'معرف جلسة المحادثة الحالية',
    required: false,
  })
  @IsOptional()
  @IsString()
  sessionId?: string;

  @ApiProperty({
    example: 'document-chunk-id',
    description: 'مصدر مختار من نتائج البحث؛ يتحقق الخادم من انتمائه للمؤسسة',
    required: false,
  })
  @IsOptional()
  @IsString()
  sourceChunkId?: string;

  @ApiProperty({
    example: 'تنص اللائحة الأكاديمية على أن الحضور يجب ألا يقل عن 75%...',
    description: 'سياق النص المختار من البحث الدلالي',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(12000)
  contextText?: string;

  @ApiProperty({
    example: 'لائحة الدراسة 2026',
    description: 'عنوان المستند المختار من البحث الدلالي',
    required: false,
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  docTitle?: string;
}

export class CreateSessionDto {
  @ApiProperty({
    example: 'استفسارات اللائحة الأكاديمية',
    description: 'عنوان الجلسة الجديدة',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;
}
