import { Module } from '@nestjs/common';
import { InstitutionAdminController } from './institution-admin.controller';
import { InstitutionAdminService } from './institution-admin.service';
import { PrismaService } from '../../core/database/prisma.service';
import { TenantScopeGuard } from '../../core/tenancy/tenant-scope.guard';
import { InstitutionAccountsService } from './institution-accounts.service';

@Module({
  controllers: [InstitutionAdminController],
  providers: [InstitutionAdminService, InstitutionAccountsService, TenantScopeGuard, PrismaService],
  exports: [InstitutionAdminService],
})
export class InstitutionAdminModule {}
