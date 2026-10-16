import { Controller, Post, Body, Get, UseGuards, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto } from './dto/login.dto';
import { RegisterInstitutionDto, RegisterFacultyDto, RegisterStudentDto } from './dto/registration.dto';
import { SendOtpDto, VerifyOtpDto, GoogleAuthDto, LinkGoogleDto, LinkEmailDto, VerifyLinkEmailDto } from './dto/auth-expansion.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

@ApiTags('Authentication & Authorization')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

  @ApiOperation({ summary: 'تسجيل الدخول مع تحديد institutionSlug وتوليد JWT Token' })
  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @ApiOperation({ summary: 'إنشاء حساب جديد للمؤسسة التعليمية وإنشاء حساب مسؤول المؤسسة (Atomic Transaction)' })
  @Post('register/institution')
  async registerInstitution(@Body() dto: RegisterInstitutionDto) {
    return this.authService.registerInstitution(dto);
  }

  @ApiOperation({ summary: 'تقديم طلب تسجيل وتكليف جديد لعضو هيئة التدريس (Pending Approval)' })
  @Post('register/faculty')
  async registerFaculty(@Body() dto: RegisterFacultyDto) {
    return this.authService.registerFaculty(dto);
  }

  @ApiOperation({ summary: 'تسجيل حساب طالب جديد وتسكينه في القسم والسنة الدراسية مع التحقق الحتمي من التبعية' })
  @Post('register/student')
  async registerStudent(@Body() dto: RegisterStudentDto) {
    return this.authService.registerStudent(dto);
  }

  @ApiOperation({ summary: 'التسجيل العام للمستخدمين (Legacy Compatibility Endpoint)' })
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOperation({ summary: 'إرسال كود تحقق OTP عشوائي إلى البريد الإلكتروني (الانتهاء بعد 10 دقائق)' })
  @Post('email/send-otp')
  async sendOtp(@Body() dto: SendOtpDto) {
    return this.authService.sendOtp(dto);
  }

  @ApiOperation({ summary: 'التحقق من كود الـ OTP وتوثيق البريد الإلكتروني (Server-Side Verification)' })
  @Post('email/verify-otp')
  async verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/institutional/send-otp')
  async sendInstitutionalEmailOtp(@Req() req: any, @Body() dto: LinkEmailDto) {
    return this.authService.sendInstitutionalEmailOtp(req.user.id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/institutional/verify-otp')
  async verifyInstitutionalEmailOtp(@Req() req: any, @Body() dto: VerifyLinkEmailDto) {
    return this.authService.verifyInstitutionalEmailOtp(req.user.id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/organization/send-otp')
  async sendOrganizationEmailOtp(@Req() req: any, @Body() dto: LinkEmailDto) {
    return this.authService.sendOrganizationEmailOtp(req.user.id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/organization/verify-otp')
  async verifyOrganizationEmailOtp(@Req() req: any, @Body() dto: VerifyLinkEmailDto) {
    return this.authService.verifyOrganizationEmailOtp(req.user.id, dto);
  }

  @ApiOperation({ summary: 'تسجيل الدخول / إنشاء حساب عبر Google OAuth ID Token الحقيقي' })
  @Post('google')
  async googleAuth(@Body() dto: GoogleAuthDto) {
    return this.authService.googleAuth(dto);
  }

  @ApiOperation({ summary: 'ربط حساب Google بحساب المستخدم الحالي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('google/link')
  async linkGoogleAccount(@Req() req: any, @Body() dto: LinkGoogleDto) {
    return this.authService.linkGoogleAccount(req.user.id, dto);
  }

  @ApiOperation({ summary: 'إلغاء ربط حساب Google بحساب المستخدم الحالي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('google/unlink')
  async unlinkGoogleAccount(@Req() req: any) {
    return this.authService.unlinkGoogleAccount(req.user.id);
  }

  @ApiOperation({ summary: 'قائمة المؤسسات التعليمية المتاحة لاختيار الـ institutionSlug' })
  @Get('institutions')
  async getInstitutions() {
    return this.authService.getInstitutions();
  }

  @ApiOperation({ summary: 'استرجاع معلومات المستخدم الحالي والتوكن النشط' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getProfile(@Req() req: any) {
    return {
      user: req.user,
    };
  }
}
