import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AttendanceService } from './attendance.service';
import { MarkLectureAttendanceDto } from './dto/attendance.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Attendance & Roster Tracking')
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @ApiOperation({
    summary: 'تسجيل وتحديث كشف الحضور والغياب للمحاضرة (Faculty / Admin)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Post('mark-lecture')
  async markLectureAttendance(
    @Body() dto: MarkLectureAttendanceDto,
    @Req() req: any,
  ) {
    return this.attendanceService.markLectureAttendance(dto, req.user);
  }

  @ApiOperation({
    summary:
      'عرض كشف حضور وإحصائيات محاضرة محددة (Faculty: كشف محدود / Admin: إحصائيات فقط)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.FACULTY, Role.ADMIN)
  @Get('lectures/:lectureId')
  async getLectureAttendance(
    @Param('lectureId') lectureId: string,
    @Req() req: any,
  ) {
    return this.attendanceService.getLectureAttendance(lectureId, req.user);
  }

  @ApiOperation({ summary: 'عرض سجل ونسبة حضور طالب محدد' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.STUDENT, Role.FACULTY)
  @Get('students/:studentId')
  async getStudentAttendanceSummary(
    @Param('studentId') studentId: string,
    @Req() req: any,
  ) {
    return this.attendanceService.getStudentAttendanceSummary(
      studentId,
      req.user,
    );
  }
}
