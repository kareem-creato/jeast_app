import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Req,
  UsePipes,
  ValidationPipe,
  Param,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  InstitutionAdminLoginDto,
  LoginDto,
  RegisterDto,
} from './dto/login.dto';
import {
  RegisterInstitutionDto,
  RegisterFacultyDto,
  RegisterStudentDto,
} from './dto/registration.dto';
import {
  SendOtpDto,
  VerifyOtpDto,
  GoogleAuthDto,
  LinkGoogleDto,
  LinkEmailDto,
  VerifyLinkEmailDto,
} from './dto/auth-expansion.dto';
import { AllowOtpPending, AllowPasswordChange, JwtAuthGuard } from './jwt-auth.guard';
import { OtpLoginService } from './otp-login.service';
import { VerifyLoginOtpDto } from './dto/auth-expansion.dto';

@ApiTags('Authentication & Authorization')
@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService, private otpLoginService: OtpLoginService) {}

  @ApiOperation({
    summary: 'تسجيل الدخول مع تحديد institutionSlug وتوليد JWT Token',
  })
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: any) {
    return this.authService.login(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiOperation({
    summary: 'تسجيل دخول مسؤول المؤسسة بالبريد الشخصي وكلمة المرور',
  })
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Post('login/admin')
  async loginInstitutionAdmin(
    @Body() dto: InstitutionAdminLoginDto,
    @Req() req: any,
  ) {
    return this.authService.loginInstitutionAdmin(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @AllowOtpPending()
  @UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
  @Post('login/verify-otp')
  async verifyLoginOtp(@Req() req: any, @Body() dto: VerifyLoginOtpDto) {
    return this.otpLoginService.verify(req.user, dto.code, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @AllowOtpPending()
  @Post('login/resend-otp')
  async resendLoginOtp(@Req() req: any) {
    return this.otpLoginService.resend(req.user, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('trusted-devices')
  async listTrustedDevices(@Req() req: any) {
    return this.otpLoginService.listDevices(req.user);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('trusted-devices/:id/revoke')
  async revokeTrustedDevice(@Req() req: any, @Param('id') id: string) {
    return this.otpLoginService.revokeDevice(req.user, id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @AllowPasswordChange()
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @Post('change-password')
  async changePassword(@Req() req: any, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(req.user.userId, dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiOperation({
    summary:
      'إنشاء حساب جديد للمؤسسة التعليمية وإنشاء حساب مسؤول المؤسسة (Atomic Transaction)',
  })
  @Post('register/institution')
  async registerInstitution(@Body() dto: RegisterInstitutionDto) {
    return this.authService.registerInstitution(dto);
  }

  @ApiOperation({
    summary: 'تقديم طلب تسجيل وتكليف جديد لعضو هيئة التدريس (Pending Approval)',
  })
  @Post('register/faculty')
  async registerFaculty(@Body() dto: RegisterFacultyDto) {
    return this.authService.registerFaculty(dto);
  }

  @ApiOperation({
    summary:
      'تسجيل حساب طالب جديد وتسكينه في القسم والسنة الدراسية مع التحقق الحتمي من التبعية',
  })
  @Post('register/student')
  async registerStudent(@Body() dto: RegisterStudentDto) {
    return this.authService.registerStudent(dto);
  }

  @ApiOperation({
    summary: 'التسجيل العام للمستخدمين (Legacy Compatibility Endpoint)',
  })
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @ApiOperation({
    summary:
      'إرسال كود تحقق OTP عشوائي إلى البريد الإلكتروني (الانتهاء بعد 10 دقائق)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/send-otp')
  async sendOtp(@Req() req: any, @Body() _dto: SendOtpDto) {
    return this.authService.sendOtp(req.user.userId);
  }

  @ApiOperation({
    summary:
      'التحقق من كود الـ OTP وتوثيق البريد الإلكتروني (Server-Side Verification)',
  })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/verify-otp')
  async verifyOtp(@Req() req: any, @Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(req.user.userId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/institutional/send-otp')
  async sendInstitutionalEmailOtp(@Req() req: any, @Body() dto: LinkEmailDto) {
    return this.authService.sendInstitutionalEmailOtp(req.user.userId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/institutional/verify-otp')
  async verifyInstitutionalEmailOtp(
    @Req() req: any,
    @Body() dto: VerifyLinkEmailDto,
  ) {
    return this.authService.verifyInstitutionalEmailOtp(req.user.userId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/organization/send-otp')
  async sendOrganizationEmailOtp(@Req() req: any, @Body() dto: LinkEmailDto) {
    return this.authService.sendOrganizationEmailOtp(req.user.userId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('email/organization/verify-otp')
  async verifyOrganizationEmailOtp(
    @Req() req: any,
    @Body() dto: VerifyLinkEmailDto,
  ) {
    return this.authService.verifyOrganizationEmailOtp(req.user.userId, dto);
  }

  @ApiOperation({
    summary: 'تسجيل الدخول / إنشاء حساب عبر Google OAuth ID Token الحقيقي',
  })
  @Post('google')
  async googleAuth(@Body() dto: GoogleAuthDto, @Req() req: any) {
    return this.authService.googleAuth(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiOperation({ summary: 'ربط حساب Google بحساب المستخدم الحالي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('google/link')
  async linkGoogleAccount(@Req() req: any, @Body() dto: LinkGoogleDto) {
    return this.authService.linkGoogleAccount(req.user.userId, dto);
  }

  @ApiOperation({ summary: 'إلغاء ربط حساب Google بحساب المستخدم الحالي' })
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('google/unlink')
  async unlinkGoogleAccount(@Req() req: any) {
    return this.authService.unlinkGoogleAccount(req.user.userId);
  }

  @ApiOperation({
    summary: 'قائمة المؤسسات التعليمية المتاحة لاختيار الـ institutionSlug',
  })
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
