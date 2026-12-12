import {
  Controller,
  Get,
  Param,
  UseGuards,
  Req,
  Patch,
  Body,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { FacultyDashboardService } from './faculty-dashboard.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';
import { UpdateFacultyCoursePermissionsDto } from '../assessments/dto/assessments.dto';

@ApiTags('Faculty Dashboard & Course Management')
@Controller('faculty')
export class FacultyDashboardController {
  constructor(private readonly facultyService: FacultyDashboardService) {}

  @ApiOperation({
    summary: 'عرض الداشبورد والملخص الإحصائي الخاص بعضو هيئة التدريس',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get('dashboard')
  async getDashboardSummary(@Req() req: any) {
    return this.facultyService.getDashboardSummary(req.user);
  }

  @ApiOperation({
    summary: 'عرض قائمة المواد المكلف بتدريسها عضو هيئة التدريس',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get('courses')
  async getMyCourses(@Req() req: any) {
    return this.facultyService.getMyCourses(req.user);
  }

  @ApiOperation({
    summary:
      'عرض تفاصيل مادة محددة مع الطلاب واللوائح والمستندات والتقييمات والمحاضرات',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get('courses/:id/details')
  async getCourseDetails(@Param('id') id: string, @Req() req: any) {
    return this.facultyService.getCourseDetails(id, req.user);
  }

  @ApiOperation({ summary: 'عرض تفاصيل مادة محددة لعضو هيئة التدريس' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get('courses/:id')
  async getCourseById(@Param('id') id: string, @Req() req: any) {
    return this.facultyService.getCourseDetails(id, req.user);
  }

  @ApiOperation({
    summary:
      'إدارة صلاحيات أعضاء هيئة التدريس المساعدين في مقرر يقوده عضو هيئة التدريس الحالي',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY)
  @Patch('courses/:id/faculty/:facultyId/permissions')
  async updateCourseFacultyPermissions(
    @Param('id') courseId: string,
    @Param('facultyId') facultyId: string,
    @Body() dto: UpdateFacultyCoursePermissionsDto,
    @Req() req: any,
  ) {
    return this.facultyService.updateCourseFacultyPermissions(
      courseId,
      facultyId,
      dto,
      req.user,
    );
  }
}
