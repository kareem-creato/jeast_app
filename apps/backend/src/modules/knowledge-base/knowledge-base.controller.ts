import { Controller, Get, Post, Body, UseGuards, Req, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { KnowledgeBaseService } from './knowledge-base.service';
import { SemanticSearchDto } from './dto/knowledge-base.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Institution Knowledge Base')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('knowledge-base')
export class KnowledgeBaseController {
  constructor(private knowledgeBaseService: KnowledgeBaseService) {}

  @ApiOperation({ summary: 'رفع PDF وفهرسة نصه وتخزين الملف والمقاطع في قاعدة البيانات' })
  @Roles(Role.ADMIN)
  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } }))
  upload(@UploadedFile() file: Express.Multer.File, @Body('title') title: string, @Req() req: any) {
    if (!file) throw new BadRequestException('اختر ملف PDF أولاً');
    return this.knowledgeBaseService.uploadPdf(file, title, req.user);
  }

  @ApiOperation({ summary: 'مستندات المؤسسة المسجلة' })
  @Roles(Role.ADMIN, Role.FACULTY, Role.STUDENT)
  @Get('documents')
  getDocuments(@Req() req: any) { return this.knowledgeBaseService.getDocuments(req.user); }

  @ApiOperation({ summary: 'البحث في نصوص ملفات PDF التابعة للمؤسسة فقط' })
  @Roles(Role.ADMIN, Role.FACULTY, Role.STUDENT)
  @Post('search')
  searchSemantic(@Body() dto: SemanticSearchDto, @Req() req: any) {
    return this.knowledgeBaseService.searchSemantic(dto, req.user);
  }
}
