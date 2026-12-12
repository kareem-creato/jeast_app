import {
  Controller,
  Get,
  Post,
  Put,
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
import { AcademicLevelsService } from './academic-levels.service';
import {
  CreateAcademicLevelDto,
  UpdateAcademicLevelDto,
} from './dto/academic-level.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Academic Structure - Academic Levels')
@Controller('academic-levels')
export class AcademicLevelsController {
  constructor(private academicLevelsService: AcademicLevelsService) {}

  @ApiOperation({
    summary:
      'عرض المستويات/السنوات الأكاديمية التابعة لمؤسستك مع إمكانية التصفية بالقسم',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.FACULTY, Role.STUDENT)
  @ApiQuery({
    name: 'departmentId',
    required: false,
    description: 'تصفية المستويات حسب القسم الدراسي',
  })
  @Get()
  async getAcademicLevels(
    @Req() req: any,
    @Query('departmentId') departmentId?: string,
  ) {
    return this.academicLevelsService.getAcademicLevels(req.user, departmentId);
  }

  @ApiOperation({ summary: 'استرجاع تفاصيل سنة/مستوى أكاديمي محدد' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.FACULTY, Role.STUDENT)
  @Get(':id')
  async getAcademicLevelById(@Param('id') id: string, @Req() req: any) {
    return this.academicLevelsService.getAcademicLevelById(id, req.user);
  }

  @ApiOperation({
    summary:
      'إنشاء سنة/مستوى أكاديمي جديد وربطه بالقسم والمؤسسة (Institution Admin Only)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  async createAcademicLevel(
    @Body() dto: CreateAcademicLevelDto,
    @Req() req: any,
  ) {
    return this.academicLevelsService.createAcademicLevel(dto, req.user);
  }

  @ApiOperation({
    summary: 'تعديل اسم أو ترتيب المستوى الأكاديمي (Institution Admin Only)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put(':id')
  async updateAcademicLevel(
    @Param('id') id: string,
    @Body() dto: UpdateAcademicLevelDto,
    @Req() req: any,
  ) {
    return this.academicLevelsService.updateAcademicLevel(id, dto, req.user);
  }

  @ApiOperation({ summary: 'حذف مستوى أكاديمي (Institution Admin Only)' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete(':id')
  async deleteAcademicLevel(@Param('id') id: string, @Req() req: any) {
    return this.academicLevelsService.deleteAcademicLevel(id, req.user);
  }
}
