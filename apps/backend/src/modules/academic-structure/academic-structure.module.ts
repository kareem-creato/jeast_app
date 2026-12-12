import { Module } from '@nestjs/common';
import { DepartmentsController } from './departments.controller';
import { DepartmentsService } from './departments.service';
import { AcademicLevelsController } from './academic-levels.controller';
import { AcademicLevelsService } from './academic-levels.service';
import { AcademicYearsController } from './academic-years.controller';
import { AcademicYearsService } from './academic-years.service';
import { PrismaService } from '../../core/database/prisma.service';

@Module({
  controllers: [
    DepartmentsController,
    AcademicLevelsController,
    AcademicYearsController,
  ],
  providers: [
    DepartmentsService,
    AcademicLevelsService,
    AcademicYearsService,
    PrismaService,
  ],
  exports: [DepartmentsService, AcademicLevelsService, AcademicYearsService],
})
export class AcademicStructureModule {}
