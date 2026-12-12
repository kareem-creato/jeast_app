import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DocumentsService } from './documents.service';
import { CreateCourseDocumentDto } from './dto/documents.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Course Documents & Materials Storage')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @ApiOperation({
    summary: 'عرض المستندات والمقررات الدراسية الخاصة بمادة محددة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('courses/:courseId')
  async getCourseDocuments(
    @Param('courseId') courseId: string,
    @Req() req: any,
  ) {
    return this.documentsService.getCourseDocuments(courseId, req.user);
  }

  @ApiOperation({
    summary:
      'رفع/ربط مقرر دراسي أو مستند تعليمي بمادة دراسية (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Post()
  async createCourseDocument(
    @Body() dto: CreateCourseDocumentDto,
    @Req() req: any,
  ) {
    return this.documentsService.createCourseDocument(dto, req.user);
  }

  @ApiOperation({
    summary: 'حذف مقرر دراسي أو مستند تعلييمي (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Delete(':id')
  async deleteCourseDocument(@Param('id') id: string, @Req() req: any) {
    return this.documentsService.deleteCourseDocument(id, req.user);
  }
}
