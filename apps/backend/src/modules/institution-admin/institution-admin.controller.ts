import { Controller, Get, Post, Put, Patch, Delete, Param, Query, Body, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { InstitutionAdminService } from './institution-admin.service';
import {
  ApproveFacultyDto,
  RejectFacultyDto,
  UpdateFacultyAssignmentsDto,
  TransferStudentDto,
  UpdateStudentStatusDto,
  EnrollStudentCoursesDto,
  CreateCourseDto,
  UpdateCourseDto,
} from './dto/institution-admin.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role, JoinRequestStatus, UserStatus } from '@prisma/client';

@ApiTags('Institution Administration & Governance')
@Controller('institution-admin')
export class InstitutionAdminController {
  constructor(private adminService: InstitutionAdminService) {}

  @ApiOperation({ summary: 'عرض جميع أعضاء هيئة التدريس المعتمدين والمكلفين في المؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('faculty')
  async getFacultyMembers(@Req() req: any) {
    return this.adminService.getFacultyMembers(req.user);
  }

  @ApiOperation({ summary: 'عرض تفاصيل وتكليفات عضو هيئة تدريس محدد' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('faculty/:id')
  async getFacultyDetails(@Param('id') id: string, @Req() req: any) {
    return this.adminService.getFacultyDetails(id, req.user);
  }

  @ApiOperation({ summary: 'عرض طلبات انضمام وتكليف أعضاء هيئة التدريس التابعة لمؤسستك' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiQuery({ name: 'status', required: false, enum: JoinRequestStatus, description: 'تصفية الطلبات بحالتها (PENDING, APPROVED, REJECTED)' })
  @Get('faculty-requests')
  async getFacultyRequests(@Req() req: any, @Query('status') status?: JoinRequestStatus) {
    return this.adminService.getFacultyRequests(req.user, status);
  }

  @ApiOperation({ summary: 'الموافقة على طلب انضمام وتكليف عضو هيئة التدريس وتفعيل حسابه (Prisma Transaction)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('faculty/:id/approve')
  async approveFaculty(@Param('id') id: string, @Body() dto: ApproveFacultyDto, @Req() req: any) {
    return this.adminService.approveFaculty(id, dto, req.user);
  }

  @ApiOperation({ summary: 'رفض طلب انضمام عضو هيئة التدريس وتعطيل الحساب' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('faculty/:id/reject')
  async rejectFaculty(@Param('id') id: string, @Body() dto: RejectFacultyDto, @Req() req: any) {
    return this.adminService.rejectFaculty(id, dto, req.user);
  }

  @ApiOperation({ summary: 'تعديل تكليفات عضو هيئة التدريس الأكاديمية (الأقسام، السنوات، المواد) (Prisma Transaction)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put('faculty/:id/assignments')
  async updateFacultyAssignments(@Param('id') id: string, @Body() dto: UpdateFacultyAssignmentsDto, @Req() req: any) {
    return this.adminService.updateFacultyAssignments(id, dto, req.user);
  }

  @ApiOperation({ summary: 'عرض قائمة طلاب المؤسسة مع البحث والتصفية حسب القسم والسنة الدراسية والحالة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiQuery({ name: 'search', required: false, description: 'البحث باسم الطالب أو البريد' })
  @ApiQuery({ name: 'departmentId', required: false, description: 'تصفية حسب القسم' })
  @ApiQuery({ name: 'academicLevelId', required: false, description: 'تصفية حسب السنة الدراسية' })
  @ApiQuery({ name: 'status', required: false, enum: UserStatus, description: 'تصفية حسب الحالة' })
  @Get('students')
  async getStudents(
    @Req() req: any,
    @Query('search') search?: string,
    @Query('departmentId') departmentId?: string,
    @Query('academicLevelId') academicLevelId?: string,
    @Query('status') status?: UserStatus,
  ) {
    return this.adminService.getStudents(req.user, { search, departmentId, academicLevelId, status });
  }

  @ApiOperation({ summary: 'نقل الطالب وتعديل تسكينه في قسم أو سنة دراسية أخرى داخل المؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put('students/:id/transfer')
  async transferStudent(@Param('id') id: string, @Body() dto: TransferStudentDto, @Req() req: any) {
    return this.adminService.transferStudent(id, dto, req.user);
  }

  @ApiOperation({ summary: 'تسجيل الطالب في مجموعة مواد دراسية داخل المؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('students/:id/enroll')
  async enrollStudentInCourses(@Param('id') id: string, @Body() dto: EnrollStudentCoursesDto, @Req() req: any) {
    return this.adminService.enrollStudentInCourses(id, dto, req.user);
  }

  @ApiOperation({ summary: 'عرض المواد الدراسية المسجل بها الطالب' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('students/:id/enrollments')
  async getStudentEnrollments(@Param('id') id: string, @Req() req: any) {
    return this.adminService.getStudentEnrollments(id, req.user);
  }

  @ApiOperation({ summary: 'تحديث الحالة الإدارية لبروفايل الطالب (تفعيل / تعطيل)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put('students/:id/status')
  async updateStudentStatus(@Param('id') id: string, @Body() dto: UpdateStudentStatusDto, @Req() req: any) {
    return this.adminService.updateStudentStatus(id, dto, req.user);
  }

  @ApiOperation({ summary: 'عرض جميع المواد الدراسية التابعة للمؤسسة التعليمية مع التصفية حسب القسم والسنة الدراسية' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiQuery({ name: 'departmentId', required: false, description: 'تصفية حسب القسم' })
  @ApiQuery({ name: 'academicLevelId', required: false, description: 'تصفية حسب السنة الدراسية' })
  @Get('courses')
  async getCourses(
    @Req() req: any,
    @Query('departmentId') departmentId?: string,
    @Query('academicLevelId') academicLevelId?: string,
  ) {
    return this.adminService.getCourses(req.user, { departmentId, academicLevelId });
  }

  @ApiOperation({ summary: 'إنشاء مادة دراسية جديدة تابعة للمؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('courses')
  async createCourse(@Body() dto: CreateCourseDto, @Req() req: any) {
    return this.adminService.createCourse(dto, req.user);
  }

  @ApiOperation({ summary: 'استرجاع تفاصيل مادة دراسية محددة والإحصائيات التابعة لها' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('courses/:id')
  async getCourseDetails(@Param('id') id: string, @Req() req: any) {
    return this.adminService.getCourseDetails(id, req.user);
  }

  @ApiOperation({ summary: 'تحديث بيانات مادة دراسية تابعة للمؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('courses/:id')
  async updateCourse(@Param('id') id: string, @Body() dto: UpdateCourseDto, @Req() req: any) {
    return this.adminService.updateCourse(id, dto, req.user);
  }

  @ApiOperation({ summary: 'حذف مادة دراسية تابعة للمؤسسة (مع التحقق من سلامة السجلات المرتبطة)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('courses/:id')
  async deleteCourse(@Param('id') id: string, @Req() req: any) {
    return this.adminService.deleteCourse(id, req.user);
  }
}
