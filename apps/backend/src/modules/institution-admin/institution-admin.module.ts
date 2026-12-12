import { Module } from '@nestjs/common';
import { InstitutionAdminController } from './institution-admin.controller';
import { InstitutionAdminService } from './institution-admin.service';
import { PrismaService } from '../../core/database/prisma.service';
import { TenantScopeGuard } from '../../core/tenancy/tenant-scope.guard';
import { InstitutionAccountsService } from './institution-accounts.service';
import { AuthModule } from '../auth/auth.module';
import { AiAssistantModule } from '../ai-assistant/ai-assistant.module';
import { NotificationOutboxService } from './notification-outbox.service';

@Module({
  controllers: [InstitutionAdminController],
  imports: [AuthModule, AiAssistantModule],
  providers: [
    InstitutionAdminService,
    InstitutionAccountsService,
    TenantScopeGuard,
    PrismaService,
    NotificationOutboxService,
  ],
  exports: [InstitutionAdminService],
})
export class InstitutionAdminModule {}
