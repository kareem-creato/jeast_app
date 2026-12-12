import {
  Controller,
  Post,
  Get,
  Body,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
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
import {
  LearningIdentityService,
  StructuredLearningIdentityResult,
} from './learning-identity.service';
import { AnalyzeLearningIdentityDto } from './dto/learning-identity.dto';

@ApiTags('Learning Identity (الهوية التعليمية الفردية للطالب)')
@ApiBearerAuth()
@Controller('learning-identity')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LearningIdentityController {
  constructor(
    private readonly learningIdentityService: LearningIdentityService,
  ) {}

  @Post('analyze')
  @Roles(Role.STUDENT, Role.ADMIN)
  @ApiOperation({
    summary:
      'تحليل الهوية التعليمية الفردية للطالب (Analyze Individual Learning Identity)',
    description:
      'يجمع التاريخ الأكاديمي الحقيقي للطالب (درجات، حضور، تفاعلات) من قاعدة البيانات وتحليل نقاط القوة والضعف والتوصيات عبر نموذج OmniRoute المحدد في OMNIROUTE_MODEL_LEARNING_IDENTITY.',
  })
  @ApiResponse({
    status: 200,
    description: 'تم إجراء التحليل وتخزين اللقطة التاريخية بنجاح.',
  })
  @ApiResponse({
    status: 403,
    description:
      'غير مصرح: الوصول متاح فقط للطالب لحسابه الشخصي، أو المسؤول الإداري للمؤسسة.',
  })
  async analyzeLearningIdentity(
    @Body() dto: AnalyzeLearningIdentityDto,
    @Request() req: any,
  ): Promise<StructuredLearningIdentityResult> {
    return this.learningIdentityService.analyzeStudentLearningIdentity(
      dto,
      req.user,
    );
  }

  @Get('history')
  @Roles(Role.STUDENT, Role.ADMIN)
  @ApiOperation({
    summary:
      'استرجاع سجل التحليلات التاريخية للهوية التعليمية (Learning Identity Snapshot History)',
  })
  async getSnapshotHistory(
    @Query('studentId') targetStudentId: string,
    @Request() req: any,
  ) {
    return this.learningIdentityService.getStudentSnapshotHistory(
      targetStudentId,
      req.user,
    );
  }
}
