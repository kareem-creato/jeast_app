import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { LectureService } from './lecture.service';
import {
  CheckInDto,
  HeartbeatDto,
  CreateLectureDto,
  UploadRecordingDto,
} from './dto/lecture.dto';
import {
  GenerateScheduleDto,
  BatchCreateLecturesDto,
  UpdateLectureStatusDto,
  UpdateMeetingDto,
  RescheduleLectureDto,
} from './dto/schedule-generation.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role, LectureStatus } from '@prisma/client';

@ApiTags('Lectures, Attendance & Admin Scheduling')
@Controller('lectures')
export class LectureController {
  constructor(private lectureService: LectureService) {}

  @ApiOperation({
    summary: 'عرض المحاضرات المصفاة بحسب الصلاحيات والـ Multi-Tenancy',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiQuery({ name: 'courseId', required: false })
  @ApiQuery({ name: 'departmentId', required: false })
  @ApiQuery({ name: 'academicLevelId', required: false })
  @ApiQuery({ name: 'status', required: false, enum: LectureStatus })
  @Get()
  async getLectures(
    @Req() req: any,
    @Query('courseId') courseId?: string,
    @Query('departmentId') departmentId?: string,
    @Query('academicLevelId') academicLevelId?: string,
    @Query('status') status?: LectureStatus,
  ) {
    return this.lectureService.getLecturesFiltered(req.user, {
      courseId,
      departmentId,
      academicLevelId,
      status,
    });
  }

  @ApiOperation({ summary: 'عرض تفاصيل المحاضرة الكاملة' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get(':id')
  async getLectureDetails(@Param('id') id: string, @Req() req: any) {
    return this.lectureService.getLectureDetails(id, req.user);
  }

  @ApiOperation({
    summary:
      'إنشاء محاضرة جديدة مع فحص المنع التلقائي للتعارضات (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Post()
  async createLecture(@Body() dto: CreateLectureDto, @Req() req: any) {
    return this.lectureService.createLecture(dto, req.user);
  }

  @ApiOperation({
    summary:
      'خوارزمية حساب الجدول الدراسي وحل التعارضات الزمني (Admin Central Solver)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('generate-schedule')
  async generateSchedule(@Body() dto: GenerateScheduleDto, @Req() req: any) {
    return this.lectureService.generateSchedule(dto, req.user);
  }

  @ApiOperation({
    summary: 'حفظ الجدول الدراسي المنشأ دفعة واحدة في داتا بيز PostgreSQL',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post('batch')
  async batchCreateLectures(
    @Body() dto: BatchCreateLecturesDto,
    @Req() req: any,
  ) {
    return this.lectureService.batchCreateLectures(dto, req.user);
  }

  @ApiOperation({
    summary:
      'تحديث حالة المحاضرة (SCHEDULED -> IN_PROGRESS -> COMPLETED / CANCELLED)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Patch(':id/status')
  async updateLectureStatus(
    @Param('id') id: string,
    @Body() dto: UpdateLectureStatusDto,
    @Req() req: any,
  ) {
    return this.lectureService.updateLectureStatus(id, dto, req.user);
  }

  @ApiOperation({
    summary:
      'تحديث رابط الاجتماع التفاعلي ومزود البث (Zoom / Teams / Meet / Custom)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Patch(':id/meeting')
  async updateMeetingDetails(
    @Param('id') id: string,
    @Body() dto: UpdateMeetingDto,
    @Req() req: any,
  ) {
    return this.lectureService.updateMeetingDetails(id, dto, req.user);
  }

  @ApiOperation({
    summary: 'إعادة جدولة محاضرة بعد فحص التعارضات (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Patch(':id/reschedule')
  async rescheduleLecture(
    @Param('id') id: string,
    @Body() dto: RescheduleLectureDto,
    @Req() req: any,
  ) {
    return this.lectureService.rescheduleLecture(id, dto, req.user);
  }

  @ApiOperation({ summary: 'حذف محاضرة من الجدول (Faculty / Admin)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Delete(':id')
  async deleteLecture(@Param('id') id: string, @Req() req: any) {
    return this.lectureService.deleteLecture(id, req.user);
  }

  @ApiOperation({
    summary: 'رفع رابط التسجيل السحابي للمحاضرة (Cloudflare R2 / AWS S3)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Post(':id/recording')
  async uploadRecording(
    @Param('id') id: string,
    @Body() dto: UploadRecordingDto,
    @Req() req: any,
  ) {
    return this.lectureService.uploadRecording(id, dto, req.user);
  }

  @ApiOperation({
    summary: 'توليد رمز QR ديناميكي يتغير كل 60 ثانية للمحاضرات الحاضرة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get(':id/qr-code')
  async getLectureQrCode(@Param('id') id: string, @Req() req: any) {
    return this.lectureService.getLectureQrCode(id, req.user);
  }

  @ApiOperation({
    summary: 'توليد كود دخول 6 أرقام مؤقت (OTP) لعرضه لشاشات الويب والديسكتاوب',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get(':id/passcode')
  async getLecturePasscode(@Param('id') id: string, @Req() req: any) {
    return this.lectureService.getLecturePasscode(id, req.user);
  }

  @ApiOperation({
    summary: 'تحدي حضور قصير مرتبط بالطالب والمحاضرة قبل إرسال رمز QR أو كلمة المرور',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.STUDENT)
  @Post(':id/check-in-challenge')
  async createCheckInChallenge(@Param('id') id: string, @Req() req: any) {
    return this.lectureService.createCheckInChallenge(id, req.user);
  }

  @ApiOperation({
    summary:
      'تسجيل الحضور عبر الـ QR المسحوح أو كود الـ 6 أرقام + معلمة الشبكة',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.STUDENT)
  @Post(':id/check-in')
  async checkIn(
    @Param('id') id: string,
    @Body() dto: CheckInDto,
    @Req() req: any,
  ) {
    return this.lectureService.checkIn(id, dto, req.user);
  }

  @ApiOperation({
    summary:
      'نبضة التواجد الفعلي (Heartbeat Ping every 60s) للمحاضرات الأونلاين',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.STUDENT)
  @Post(':id/heartbeat')
  async recordHeartbeat(
    @Param('id') id: string,
    @Body() dto: HeartbeatDto,
    @Req() req: any,
  ) {
    return this.lectureService.recordHeartbeat(id, dto, req.user);
  }
}
