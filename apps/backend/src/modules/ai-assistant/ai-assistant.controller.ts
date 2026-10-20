import { Controller, Get, Post, Body, UseGuards, Req, Sse, UsePipes, ValidationPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AiAssistantService } from './ai-assistant.service';
import { AskQuestionDto } from './dto/ai-assistant.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { AiAssistantPrivacyGuard } from './ai-assistant-privacy.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';
import { Observable } from 'rxjs';
import { AiQuotaService } from './ai-quota.service';

@ApiTags('Student AI Assistant & OmniRoute Gateway')
@Controller('ai-assistant')
export class AiAssistantController {
  constructor(private aiAssistantService: AiAssistantService, private quotaService: AiQuotaService) {}

  @ApiOperation({ summary: 'استفسار المساعد الذكي الخاص بالطالب مع تغذية الـ RAG وحماية الخصوصية' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard, AiAssistantPrivacyGuard)
  @Roles(Role.STUDENT, Role.FACULTY)
  @Post('chat')
  async askQuestion(@Body() dto: AskQuestionDto, @Req() req: any) {
    return this.aiAssistantService.askQuestion(dto, req.user);
  }

  @ApiOperation({ summary: 'البث التدريجي المتتابع لإجابة المساعد الذكي عبر Server-Sent Events (SSE Stream)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard, AiAssistantPrivacyGuard)
  @Roles(Role.STUDENT, Role.FACULTY)
  @Sse('stream')
  streamQuestion(@Body() dto: AskQuestionDto, @Req() req: any): Observable<any> {
    return this.aiAssistantService.streamQuestion(dto, req.user);
  }

  @ApiOperation({ summary: 'استرجاع كافة جلسات محادثة الطالب الخاصة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard, AiAssistantPrivacyGuard)
  @Roles(Role.STUDENT, Role.FACULTY)
  @Get('sessions')
  async getSessions(@Req() req: any) {
    return this.aiAssistantService.getSessions(req.user);
  }

  @ApiOperation({ summary: 'الحصة اليومية المتبقية للمستخدم الحالي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard, AiAssistantPrivacyGuard)
  @Roles(Role.STUDENT, Role.FACULTY)
  @Get('quota')
  async getQuota(@Req() req: any) {
    return this.quotaService.remaining(req.user.institutionId, req.user.userId, req.user.role);
  }
}
