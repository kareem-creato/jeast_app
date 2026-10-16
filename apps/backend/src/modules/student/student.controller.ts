import { Controller, Get, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { StudentService } from './student.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Student Progress & Status')
@Controller('student')
export class StudentController {
  constructor(private studentService: StudentService) {}

  @ApiOperation({ summary: 'جلب حالة الطالب: نسب الحضور الإجمالية والمواد، الدرجات، والتقييمات المتبقية' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.STUDENT, Role.FACULTY, Role.ADMIN)
  @Get('status')
  async getStudentStatus(@Req() req: any) {
    const user = req.user;
    return this.studentService.getStudentStatus(user?.userId, user);
  }
}
