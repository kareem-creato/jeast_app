import { IsString, IsNotEmpty, IsEnum, IsNumber, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum DocumentFileTypeDto {
  PDF = 'PDF',
  DOCX = 'DOCX',
  PPTX = 'PPTX',
}

export class UploadDocumentDto {
  @ApiProperty({ example: 'لائحة الدراسة والدليل الأكاديمي 2026', description: 'عنوان المستند المستورد' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({ example: 'academic_regulations_2026.pdf', description: 'اسم الملف الأصلي' })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({ enum: DocumentFileTypeDto, example: 'PDF', description: 'نوع المستند (PDF, DOCX, PPTX)' })
  @IsEnum(DocumentFileTypeDto)
  fileType: DocumentFileTypeDto;

  @ApiProperty({ example: 1048576, description: 'حجم الملف بالبايت' })
  @IsNumber()
  fileSize: number;

  @ApiProperty({ example: 'نص المستند الكامل المراد تقسيمه لـ embeddings...', description: 'النص الخام للمستند المراد تقسيمه', required: false })
  @IsOptional()
  @IsString()
  rawText?: string;
}

export class SemanticSearchDto {
  @ApiProperty({ example: 'ما هي النسبة المسموحة للغياب في المقررات؟', description: 'استعلام الطالب الدلالي' })
  @IsString()
  @IsNotEmpty()
  query: string;

  @ApiProperty({ example: 5, description: 'عدد النتائج المطابقة المراد إرجاعها', required: false })
  @IsOptional()
  @IsNumber()
  topK?: number;
}
