import { Module } from '@nestjs/common';
import { FacultyDashboardController } from './faculty-dashboard.controller';
import { FacultyApplicationController } from './faculty-application.controller';
import { FacultyDashboardService } from './faculty-dashboard.service';
import { PrismaService } from '../../core/database/prisma.service';

@Module({
  controllers: [FacultyDashboardController, FacultyApplicationController],
  providers: [FacultyDashboardService, PrismaService],
  exports: [FacultyDashboardService],
})
export class FacultyModule {}
