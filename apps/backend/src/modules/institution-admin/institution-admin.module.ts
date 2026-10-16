import { Module } from '@nestjs/common';
import { InstitutionAdminController } from './institution-admin.controller';
import { InstitutionAdminService } from './institution-admin.service';
import { PrismaService } from '../../core/database/prisma.service';

@Module({
  controllers: [InstitutionAdminController],
  providers: [InstitutionAdminService, PrismaService],
  exports: [InstitutionAdminService],
})
export class InstitutionAdminModule {}
