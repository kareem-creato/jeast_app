import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  UseGuards,
  Req,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiConsumes,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('User Profile & Settings')
@Controller('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private usersService: UsersService) {}

  @ApiOperation({
    summary: 'استرجاع ملف الشخصي والتأكيدات الأمنية وحالة حساب Google والصورة',
  })
  @Get('profile')
  async getProfile(@Req() req: any) {
    return this.usersService.getProfile(req.user.id);
  }

  @ApiOperation({ summary: 'استرجاع الحالة والتقدم الأكاديمي الكامل للطالب' })
  @UseGuards(RolesGuard)
  @Roles(Role.STUDENT)
  @Get('student-status')
  async getStudentStatus(@Req() req: any) {
    return this.usersService.getStudentStatus(req.user);
  }

  @ApiOperation({
    summary: 'تحديث بيانات الملف الشخصي (الاسم والبيانات المسموح بها)',
  })
  @Patch('profile')
  async updateProfile(
    @Req() req: any,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.id, updateProfileDto);
  }

  @ApiOperation({
    summary: 'رفع وتحديث صورة الملف الشخصي (Max 5MB - JPG, PNG, WEBP)',
  })
  @ApiConsumes('multipart/form-data')
  @Post('profile/avatar')
  @UseInterceptors(FileInterceptor('file'))
  async uploadAvatar(
    @Req() req: any,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.usersService.updateAvatar(req.user.id, file);
  }

  @ApiOperation({ summary: 'حذف صورة الملف الشخصي والعودة للصورة الافتراضية' })
  @Delete('profile/avatar')
  async deleteAvatar(@Req() req: any) {
    return this.usersService.deleteAvatar(req.user.id);
  }
}
