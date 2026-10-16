import { Module } from '@nestjs/common';
import { KnowledgeBaseService } from './knowledge-base.service';
import { KnowledgeBaseController } from './knowledge-base.controller';
import { PrismaService } from '../../core/database/prisma.service';

@Module({
  controllers: [KnowledgeBaseController],
  providers: [KnowledgeBaseService, PrismaService],
  exports: [KnowledgeBaseService],
})
export class KnowledgeBaseModule {}
