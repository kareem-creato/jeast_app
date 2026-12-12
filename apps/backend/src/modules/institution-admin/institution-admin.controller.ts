import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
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
import { TenantScopeGuard } from '../../core/tenancy/tenant-scope.guard';
import { InstitutionAccountsService } from './institution-accounts.service';
import {
  CreateFacultyAccountDto,
  CreateStudentAccountDto,
} from './dto/create-institution-account.dto';
import { ResendCredentialsDto } from './dto/resend-credentials.dto';
import { UpdateAccountEmailDto } from './dto/update-account-email.dto';
import { AiQuotaService } from '../ai-assistant/ai-quota.service';
import { AiQuotaPolicyDto } from '../ai-assistant/dto/ai-quota.dto';

@ApiTags('Institution Administration & Governance')
@Controller('institution-admin')
export class InstitutionAdminController {
  constructor(
    private adminService: InstitutionAdminService,
    private institutionAccountsService: InstitutionAccountsService,
    private aiQuotaService: AiQuotaService,
  ) {}

  @ApiOperation({ summary: 'بيانات هوية المؤسسة لمسؤولها المخول' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('identity')
  async getInstitutionIdentity(@Req() req: any) {
    return this.adminService.getInstitutionIdentity(req.user);
  }

  @ApiOperation({ summary: 'معاينة تكلفة سياسة حصة المساعد الذكي دون حفظها' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Roles(Role.ADMIN)
  @Post('ai-quota/preview')
  async previewAiQuota(@Body() dto: AiQuotaPolicyDto, @Req() req: any) {
    return this.aiQuotaService.preview(req.user.institutionId, dto);
  }

  @ApiOperation({ summary: 'اعتماد إصدار جديد من سياسة حصة المساعد الذكي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Roles(Role.ADMIN)
  @Post('ai-quota/policies')
  async completeAiQuota(@Body() dto: AiQuotaPolicyDto, @Req() req: any) {
    return this.aiQuotaService.complete(
      req.user.institutionId,
      req.user.userId,
      dto,
    );
  }

  @ApiOperation({ summary: 'سجل إصدارات سياسة حصة المساعد الذكي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('ai-quota/history')
  async aiQuotaHistory(@Req() req: any) {
    return this.aiQuotaService.history(req.user.institutionId);
  }

  @ApiOperation({
    summary: 'استهلاك المساعد الذكي لهذا الشهر حسب الدور والمستخدم',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('ai-quota/usage')
  async aiQuotaUsage(@Req() req: any) {
    return this.aiQuotaService.institutionUsage(req.user.institutionId);
  }

  @ApiOperation({
    summary: 'إنشاء حساب عضو هيئة تدريس باسم وبريد شخصي ولقب أكاديمي',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Roles(Role.ADMIN)
  @Post('accounts/faculty')
  async createFacultyAccount(
    @Body() dto: CreateFacultyAccountDto,
    @Req() req: any,
  ) {
    return this.institutionAccountsService.createFacultyAccount(dto, req.user);
  }

  @ApiOperation({
    summary: 'إنشاء حساب طالب وتسكينه في قسم وسنة من المؤسسة الحالية',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Roles(Role.ADMIN)
  @Post('accounts/students')
  async createStudentAccount(
    @Body() dto: CreateStudentAccountDto,
    @Req() req: any,
  ) {
    return this.institutionAccountsService.createStudentAccount(dto, req.user);
  }

  @ApiOperation({
    summary: 'عرض حساب طالب أو عضو هيئة تدريس تابع للمؤسسة الحالية',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('accounts/:id')
  async getManagedAccount(@Param('id') id: string, @Req() req: any) {
    return this.institutionAccountsService.getManagedAccount(id, req.user);
  }

  @ApiOperation({
    summary: 'إعادة تعيين كلمة المرور وإرسال بيانات الدخول لحساب تابع للمؤسسة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Roles(Role.ADMIN)
  @Post('accounts/:id/resend-credentials')
  async resendCredentials(
    @Param('id') id: string,
    @Body() dto: ResendCredentialsDto,
    @Req() req: any,
  ) {
    return this.institutionAccountsService.resendCredentials(
      id,
      dto.password,
      req.user,
    );
  }

  @ApiOperation({
    summary: 'تصحيح البريد الشخصي لحساب وإعادة إرسال بيانات الدخول',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Roles(Role.ADMIN)
  @Patch('accounts/:id/personal-email')
  async updateAccountEmail(
    @Param('id') id: string,
    @Body() dto: UpdateAccountEmailDto,
    @Req() req: any,
  ) {
    return this.institutionAccountsService.updatePersonalEmailAndResend(
      id,
      dto.email,
      dto.password,
      req.user,
    );
  }

  @ApiOperation({ summary: 'عرض حالات إرسال بيانات الدخول التابعة للمؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get('account-email-deliveries')
  async getCredentialDeliveryStatuses(@Req() req: any) {
    return this.institutionAccountsService.getCredentialDeliveryStatuses(
      req.user,
    );
  }

  @ApiOperation({ summary: 'استيراد طلاب أو أعضاء هيئة تدريس من CSV' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, TenantScopeGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('accounts/import/:kind')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 1_048_576, files: 1 } }),
  )
  async importAccountsCsv(
    @Param('kind') kind: string,
    @UploadedFile() file: Express.Multer.File,
    @Query('confirmDuplicateNames') confirmDuplicateNames: string,
    @Req() req: any,
  ) {
    if (!['students', 'faculty'].includes(kind))
      throw new BadRequestException(
        'نوع الاستيراد يجب أن يكون students أو faculty',
      );
    if (!file) throw new BadRequestException('ملف CSV مطلوب');
    if (
      file.mimetype !== 'text/csv' &&
      !file.originalname.toLowerCase().endsWith('.csv')
    )
      throw new BadRequestException('يجب رفع ملف CSV');
    return this.institutionAccountsService.importAccountsCsv(
      file.buffer.toString('utf8'),
      kind as 'students' | 'faculty',
      confirmDuplicateNames === 'true',
      req.user,
    );
  }

  @ApiOperation({
    summary: 'عرض جميع أعضاء هيئة التدريس المعتمدين والمكلفين في المؤسسة',
  })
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

  @ApiOperation({
    summary: 'عرض طلبات انضمام وتكليف أعضاء هيئة التدريس التابعة لمؤسستك',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiQuery({
    name: 'status',
    required: false,
    enum: JoinRequestStatus,
    description: 'تصفية الطلبات بحالتها (PENDING, APPROVED, REJECTED)',
  })
  @Get('faculty-requests')
  async getFacultyRequests(
    @Req() req: any,
    @Query('status') status?: JoinRequestStatus,
  ) {
    return this.adminService.getFacultyRequests(req.user, status);
  }

  @ApiOperation({
    summary:
      'الموافقة على طلب انضمام وتكليف عضو هيئة التدريس وتفعيل حسابه (Prisma Transaction)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('faculty/:id/approve')
  async approveFaculty(
    @Param('id') id: string,
    @Body() dto: ApproveFacultyDto,
    @Req() req: any,
  ) {
    return this.adminService.approveFaculty(id, dto, req.user);
  }

  @ApiOperation({ summary: 'رفض طلب انضمام عضو هيئة التدريس وتعطيل الحساب' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('faculty/:id/reject')
  async rejectFaculty(
    @Param('id') id: string,
    @Body() dto: RejectFacultyDto,
    @Req() req: any,
  ) {
    return this.adminService.rejectFaculty(id, dto, req.user);
  }

  @ApiOperation({
    summary:
      'تعديل تكليفات عضو هيئة التدريس الأكاديمية (الأقسام، السنوات، المواد) (Prisma Transaction)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put('faculty/:id/assignments')
  async updateFacultyAssignments(
    @Param('id') id: string,
    @Body() dto: UpdateFacultyAssignmentsDto,
    @Req() req: any,
  ) {
    return this.adminService.updateFacultyAssignments(id, dto, req.user);
  }

  @ApiOperation({
    summary:
      'عرض قائمة طلاب المؤسسة مع البحث والتصفية حسب القسم والسنة الدراسية والحالة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'البحث باسم الطالب أو البريد',
  })
  @ApiQuery({
    name: 'departmentId',
    required: false,
    description: 'تصفية حسب القسم',
  })
  @ApiQuery({
    name: 'academicLevelId',
    required: false,
    description: 'تصفية حسب السنة الدراسية',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: UserStatus,
    description: 'تصفية حسب الحالة',
  })
  @Get('students')
  async getStudents(
    @Req() req: any,
    @Query('search') search?: string,
    @Query('departmentId') departmentId?: string,
    @Query('academicLevelId') academicLevelId?: string,
    @Query('status') status?: UserStatus,
  ) {
    return this.adminService.getStudents(req.user, {
      search,
      departmentId,
      academicLevelId,
      status,
    });
  }

  @ApiOperation({
    summary: 'نقل الطالب وتعديل تسكينه في قسم أو سنة دراسية أخرى داخل المؤسسة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put('students/:id/transfer')
  async transferStudent(
    @Param('id') id: string,
    @Body() dto: TransferStudentDto,
    @Req() req: any,
  ) {
    return this.adminService.transferStudent(id, dto, req.user);
  }

  @ApiOperation({ summary: 'تسجيل الطالب في مجموعة مواد دراسية داخل المؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('students/:id/enroll')
  async enrollStudentInCourses(
    @Param('id') id: string,
    @Body() dto: EnrollStudentCoursesDto,
    @Req() req: any,
  ) {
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

  @ApiOperation({
    summary: 'تحديث الحالة الإدارية لبروفايل الطالب (تفعيل / تعطيل)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put('students/:id/status')
  async updateStudentStatus(
    @Param('id') id: string,
    @Body() dto: UpdateStudentStatusDto,
    @Req() req: any,
  ) {
    return this.adminService.updateStudentStatus(id, dto, req.user);
  }

  @ApiOperation({
    summary:
      'عرض جميع المواد الدراسية التابعة للمؤسسة التعليمية مع التصفية حسب القسم والسنة الدراسية',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiQuery({
    name: 'departmentId',
    required: false,
    description: 'تصفية حسب القسم',
  })
  @ApiQuery({
    name: 'academicLevelId',
    required: false,
    description: 'تصفية حسب السنة الدراسية',
  })
  @Get('courses')
  async getCourses(
    @Req() req: any,
    @Query('departmentId') departmentId?: string,
    @Query('academicLevelId') academicLevelId?: string,
  ) {
    return this.adminService.getCourses(req.user, {
      departmentId,
      academicLevelId,
    });
  }

  @ApiOperation({ summary: 'إنشاء مادة دراسية جديدة تابعة للمؤسسة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('courses')
  async createCourse(@Body() dto: CreateCourseDto, @Req() req: any) {
    return this.adminService.createCourse(dto, req.user);
  }

  @ApiOperation({
    summary: 'استرجاع تفاصيل مادة دراسية محددة والإحصائيات التابعة لها',
  })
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
  async updateCourse(
    @Param('id') id: string,
    @Body() dto: UpdateCourseDto,
    @Req() req: any,
  ) {
    return this.adminService.updateCourse(id, dto, req.user);
  }

  @ApiOperation({
    summary:
      'حذف مادة دراسية تابعة للمؤسسة (مع التحقق من سلامة السجلات المرتبطة)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('courses/:id')
  async deleteCourse(@Param('id') id: string, @Req() req: any) {
    return this.adminService.deleteCourse(id, req.user);
  }
}
