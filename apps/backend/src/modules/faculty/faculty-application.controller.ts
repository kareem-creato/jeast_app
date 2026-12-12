import {
  Body,
  Controller,
  Post,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/jwt-auth.guard';
import { FacultyDashboardService } from './faculty-dashboard.service';
import { FacultyApplicationStatusDto } from './dto/faculty-application-status.dto';

@ApiTags('Faculty Applications')
@Controller('auth/register/faculty')
export class FacultyApplicationController {
  constructor(private readonly facultyService: FacultyDashboardService) {}

  @ApiOperation({
    summary: 'عرض سجل طلبات faculty بعد إثبات بيانات الحساب',
  })
  @Public()
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Post('status')
  async getApplicationStatus(@Body() dto: FacultyApplicationStatusDto) {
    return this.facultyService.getOwnApplicationHistory(dto);
  }
}
