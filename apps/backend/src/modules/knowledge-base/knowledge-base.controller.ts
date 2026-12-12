import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Req,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  Patch,
  Param,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { KnowledgeBaseService } from './knowledge-base.service';
import { SemanticSearchDto, StudentSearchDto } from './dto/knowledge-base.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';
import { PdfUploadInterceptor } from './pdf-upload.interceptor';

@ApiTags('Institution Knowledge Base')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('knowledge-base')
export class KnowledgeBaseController {
  constructor(private knowledgeBaseService: KnowledgeBaseService) {}

  @ApiOperation({
    summary: 'رفع PDF وفهرسة نصه وتخزين الملف والمقاطع في قاعدة البيانات',
  })
  @Roles(Role.ADMIN)
  @Post('upload')
  @UseInterceptors(PdfUploadInterceptor)
  upload(
    @UploadedFile() file: Express.Multer.File,
    @Body('title') title: string,
    @Req() req: any,
  ) {
    if (!file) throw new BadRequestException('اختر ملف PDF أولاً');
    return this.knowledgeBaseService.uploadPdf(file, title, req.user, req.body);
  }

  @ApiOperation({ summary: 'مستندات المؤسسة المسجلة' })
  @Roles(Role.ADMIN, Role.FACULTY)
  @Get('documents')
  getDocuments(@Req() req: any) {
    return this.knowledgeBaseService.getDocuments(req.user);
  }

  @ApiOperation({ summary: 'البحث في نصوص ملفات PDF التابعة للمؤسسة فقط' })
  @Roles(Role.ADMIN, Role.FACULTY)
  @Post('search')
  searchSemantic(@Body() dto: SemanticSearchDto, @Req() req: any) {
    return this.knowledgeBaseService.searchSemantic(dto, req.user);
  }

  @ApiOperation({ summary: 'بحث الطالب في ملفات نطاقه الدراسي' })
  @Roles(Role.STUDENT)
  @Post('student-search')
  studentSearch(@Body() dto: StudentSearchDto, @Req() req: any) {
    return this.knowledgeBaseService.searchStudentDocuments(dto, req.user);
  }

  @ApiOperation({
    summary: 'تحديد نطاق ملف ليظهر لطلاب القسم والسنة أو المقرر',
  })
  @Roles(Role.ADMIN)
  @Patch('documents/:id/scope')
  setDocumentScope(
    @Param('id') id: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    return this.knowledgeBaseService.setDocumentScope(id, body, req.user);
  }
}
