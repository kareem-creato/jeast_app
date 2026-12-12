import {
  Module,
  NestModule,
  MiddlewareConsumer,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';

import { AppController } from './app.controller';
import { AppService } from './app.service';

import { PrismaModule } from './core/database/prisma.module';
import { TenancyMiddleware } from './core/tenancy/tenancy.middleware';
import { AbuseRateLimitMiddleware } from './core/security/abuse-rate-limit.middleware';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { StudentModule } from './modules/student/student.module';
import { LectureModule } from './modules/lecture/lecture.module';
import { KnowledgeBaseModule } from './modules/knowledge-base/knowledge-base.module';
import { AiAssistantModule } from './modules/ai-assistant/ai-assistant.module';
import { AcademicStructureModule } from './modules/academic-structure/academic-structure.module';
import { InstitutionAdminModule } from './modules/institution-admin/institution-admin.module';
import { ReportsModule } from './modules/reports/reports.module';
import { LearningIdentityModule } from './modules/learning-identity/learning-identity.module';
import { FacultyModule } from './modules/faculty/faculty.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { AssessmentsModule } from './modules/assessments/assessments.module';

@Module({
  imports: [
    // Centralized Prisma service
    PrismaModule,

    // Application modules
    AuthModule,
    UsersModule,
    StudentModule,
    LectureModule,
    KnowledgeBaseModule,
    AiAssistantModule,
    AcademicStructureModule,
    InstitutionAdminModule,
    ReportsModule,
    LearningIdentityModule,
    FacultyModule,
    DocumentsModule,
    AttendanceModule,
    AssessmentsModule,
  ],

  controllers: [AppController],

  providers: [
    AppService,
    // Default-deny: every route must authenticate unless explicitly @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // DTO validation is enforced everywhere, including routes without a local pipe.
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenancyMiddleware, AbuseRateLimitMiddleware).forRoutes('*');
  }
}
