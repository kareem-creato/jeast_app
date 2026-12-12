import { Controller, Post, Body, UseGuards, Request } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';
import { ReportsService, CohortStatusReportSnapshot } from './reports.service';
import { GenerateCohortReportDto } from './dto/cohort-report.dto';

@ApiTags('Reports & Analytics (تقارير وإحصائيات الدفعات)')
@ApiBearerAuth()
@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Post('cohort-status')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary:
      'تقرير حالة الدفعة الأكاديمية بضغطة زر (One-Click Cohort Status Report)',
    description:
      'يسمح لمسؤول المؤسسة التعليمية فقط بإنشاء تقرير شامل عن دفعة أكاديمية محددة بناءً على بيانات قاعدة البيانات المباشرة والتحليل الذكي عبر بوابة OmniRoute بالنموذج المحدد في OMNIROUTE_MODEL_REPORTS.',
  })
  @ApiResponse({
    status: 200,
    description: 'تم إنشاء تقرير حالة الدفعة الأكاديمية بنجاح.',
  })
  @ApiResponse({
    status: 403,
    description: 'غير مصرح: الوصول متاح فقط لمسؤول المؤسسة (ADMIN).',
  })
  @ApiResponse({
    status: 404,
    description:
      'القسم أو المستوى الأكاديمي غير موجود أو لا ينتمي إلى هذه المؤسسة التعليمية.',
  })
  async generateCohortStatusReport(
    @Body() dto: GenerateCohortReportDto,
    @Request() req: any,
  ): Promise<CohortStatusReportSnapshot> {
    return this.reportsService.generateCohortStatusReport(dto, req.user);
  }
}
