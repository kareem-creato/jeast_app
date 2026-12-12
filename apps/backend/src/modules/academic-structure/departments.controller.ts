import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DepartmentsService } from './departments.service';
import { CreateDepartmentDto, UpdateDepartmentDto } from './dto/department.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { Role } from '@prisma/client';

@ApiTags('Academic Structure - Departments')
@Controller('departments')
export class DepartmentsController {
  constructor(private departmentsService: DepartmentsService) {}

  @ApiOperation({ summary: 'عرض أقسام وبرامج المؤسسة الحالية فقط' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.FACULTY, Role.STUDENT)
  @Get()
  async getDepartments(@Req() req: any) {
    return this.departmentsService.getDepartments(req.user);
  }

  @ApiOperation({ summary: 'استرجاع تفاصيل قسم محدد مع المستويات التابعة له' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.FACULTY, Role.STUDENT)
  @Get(':id')
  async getDepartmentById(@Param('id') id: string, @Req() req: any) {
    return this.departmentsService.getDepartmentById(id, req.user);
  }

  @ApiOperation({
    summary: 'إنشاء قسم دراسي جديد للمؤسسة (Institution Admin Only)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  async createDepartment(@Body() dto: CreateDepartmentDto, @Req() req: any) {
    return this.departmentsService.createDepartment(dto, req.user);
  }

  @ApiOperation({
    summary: 'تعديل اسم أو كود القسم الدراسي (Institution Admin Only)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put(':id')
  async updateDepartment(
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentDto,
    @Req() req: any,
  ) {
    return this.departmentsService.updateDepartment(id, dto, req.user);
  }

  @ApiOperation({
    summary: 'حذف قسم دراسي من المؤسسة (Institution Admin Only)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete(':id')
  async deleteDepartment(@Param('id') id: string, @Req() req: any) {
    return this.departmentsService.deleteDepartment(id, req.user);
  }
}
