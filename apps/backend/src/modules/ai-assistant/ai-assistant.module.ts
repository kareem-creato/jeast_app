import { Module } from '@nestjs/common';
import { AiAssistantService } from './ai-assistant.service';
import { AiAssistantController } from './ai-assistant.controller';
import { PrismaService } from '../../core/database/prisma.service';
import { KnowledgeBaseService } from '../knowledge-base/knowledge-base.service';

@Module({
  controllers: [AiAssistantController],
  providers: [AiAssistantService, PrismaService, KnowledgeBaseService],
  exports: [AiAssistantService],
})
export class AiAssistantModule {}
