import { Module } from '@nestjs/common';
import { AiAssistantService } from './ai-assistant.service';
import { AiAssistantController } from './ai-assistant.controller';
import { PrismaService } from '../../core/database/prisma.service';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';
import { AiQuotaService } from './ai-quota.service';

@Module({
  controllers: [AiAssistantController],
  providers: [
    AiAssistantService,
    AiQuotaService,
    PrismaService,
    KnowledgeBaseService,
  ],
  exports: [AiAssistantService, AiQuotaService],
})
export class AiAssistantModule {}
