import { Module } from '@nestjs/common';
import { FacultyDashboardController } from './faculty-dashboard.controller';
import { FacultyDashboardService } from './faculty-dashboard.service';
import { PrismaService } from '../../core/database/prisma.service';

@Module({
  controllers: [FacultyDashboardController],
  providers: [FacultyDashboardService, PrismaService],
  exports: [FacultyDashboardService],
})
export class FacultyModule {}
