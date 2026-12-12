import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  Req,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { AssessmentsService } from './assessments.service';
import {
  CreateAssessmentDto,
  SubmitAssessmentDto,
  GradeSubmissionDto,
} from './dto/assessments.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Assessments & Student Submissions')
@Controller('assessments')
export class AssessmentsController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @ApiOperation({
    summary:
      'عرض قائمة التكليفات الخاصة بعضو هيئة التدريس بحسب المقررات المكلف بها',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @ApiQuery({ name: 'courseId', required: false })
  @Get()
  async getFacultyAssessments(
    @Req() req: any,
    @Query('courseId') courseId?: string,
  ) {
    return this.assessmentsService.getFacultyAssessments(req.user, courseId);
  }

  @ApiOperation({
    summary: 'إنشاء تقييم أو تكليف جديد لمادة دراسية (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Post()
  async createAssessment(@Body() dto: CreateAssessmentDto, @Req() req: any) {
    return this.assessmentsService.createAssessment(dto, req.user);
  }

  @ApiOperation({
    summary: 'عرض قائمة التقييمات والتكليفات المتاحة لمادة محددة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN, Role.STUDENT)
  @Get('courses/:courseId')
  async getCourseAssessments(
    @Param('courseId') courseId: string,
    @Req() req: any,
  ) {
    return this.assessmentsService.getCourseAssessments(courseId, req.user);
  }

  @ApiOperation({
    summary: 'عرض تفاصيل تكليف محدد مع بيانات المقرر وإحصائيات التسليم',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN, Role.STUDENT)
  @Get(':id')
  async getAssessmentDetails(@Param('id') id: string, @Req() req: any) {
    return this.assessmentsService.getAssessmentDetails(id, req.user);
  }

  @ApiOperation({
    summary: 'تقديم حل التكليف أو الواجب من قبل الطالب (Student)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.STUDENT)
  @Post(':id/submit')
  async submitAssessment(
    @Param('id') id: string,
    @Body() dto: SubmitAssessmentDto,
    @Req() req: any,
  ) {
    return this.assessmentsService.submitAssessment(id, dto, req.user);
  }

  @ApiOperation({
    summary: 'عرض قائمة تسليمات الطلاب لتكليف محدد (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get(':id/submissions')
  async getSubmissions(@Param('id') id: string, @Req() req: any) {
    return this.assessmentsService.getSubmissions(id, req.user);
  }

  @ApiOperation({
    summary: 'تصحيح وتسجيل درجة وتسليم الطالب (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Patch('submissions/:submissionId/grade')
  async gradeSubmission(
    @Param('submissionId') submissionId: string,
    @Body() dto: GradeSubmissionDto,
    @Req() req: any,
  ) {
    return this.assessmentsService.gradeSubmission(submissionId, dto, req.user);
  }
}
