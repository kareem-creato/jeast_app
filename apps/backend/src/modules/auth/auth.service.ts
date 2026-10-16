import {
  Injectable,
  UnauthorizedException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../../core/database/prisma.service';
import { EmailService } from './email.service';
import { LoginDto, RegisterDto } from './dto/login.dto';
import { RegisterInstitutionDto, RegisterFacultyDto, RegisterStudentDto } from './dto/registration.dto';
import { SendOtpDto, VerifyOtpDto, GoogleAuthDto, LinkGoogleDto, LinkEmailDto, VerifyLinkEmailDto } from './dto/auth-expansion.dto';
import { Role, UserStatus, JoinRequestStatus, Prisma } from '@prisma/client';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private emailService: EmailService,
  ) {}

  private createAccountCode(role: Role): string | null {
    if (role !== Role.STUDENT && role !== Role.FACULTY) return null;
    const prefix = role === Role.STUDENT ? 'STU' : 'FAC';
    return `${prefix}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  }

  private assertSelfRegistrationEnabled(): void {
    if (process.env.SELF_REGISTRATION_ENABLED !== 'true') {
      throw new ForbiddenException('التسجيل الذاتي مغلق حالياً؛ اطلب من مسؤول المؤسسة إنشاء الحساب');
    }
  }

  async login(dto: LoginDto) {
    // 1. Resolve institution by institutionSlug
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });

    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`);
    }

    // 2. Resolve user within this specific institution
    const identifier = dto.email.trim();
    let user = await this.prisma.user.findFirst({
      where: {
        institutionId: institution.id,
        OR: [
          { email: identifier.toLowerCase() },
          { accountCode: identifier.toUpperCase() },
          { institutionalEmail: identifier.toLowerCase(), institutionalEmailVerified: true },
        ],
      },
    });

    if (!user && institution.organizationEmailVerified && institution.organizationEmail?.toLowerCase() === identifier.toLowerCase()) {
      user = await this.prisma.user.findFirst({
        where: { institutionId: institution.id, role: Role.ADMIN },
      });
    }

    if (!user) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة أو المستخدم غير مسجل بهذه المؤسسة');
    }

    if (dto.role && dto.role !== user.role) {
      throw new UnauthorizedException('نوع الحساب المحدد لا يطابق هذا الحساب');
    }

    // 3. Verify password hash
    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    // 4. Verify Account Status
    if (user.status === UserStatus.PENDING_APPROVAL) {
      throw new UnauthorizedException('حسابك قيد المراجعة والموافقة من قبل إدارة المؤسسة التعليمية');
    }

    if (user.status === UserStatus.INACTIVE) {
      throw new UnauthorizedException('حسابك غير نشط، يرجى التواصل مع إدارة المؤسسة');
    }

    // 5. Generate JWT payload with explicit tenant institutionId
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        accountCode: user.accountCode,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        googleId: user.googleId,
        isGoogleLinked: !!user.googleId,
        avatarUrl: user.avatarUrl,
        institutionId: institution.id,
        institutionSlug: institution.slug,
        institutionName: institution.name,
        departmentId: user.departmentId,
        academicLevelId: user.academicLevelId,
      },
    };
  }

  async registerInstitution(dto: RegisterInstitutionDto) {
    const existingSlug = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });
    if (existingSlug) {
      throw new ConflictException(`المعرف الفريد للمؤسسة (${dto.institutionSlug}) مستخدم بالفعل`);
    }

    const existingCode = await this.prisma.institution.findUnique({
      where: { code: dto.institutionCode },
    });
    if (existingCode) {
      throw new ConflictException(`كود المؤسسة (${dto.institutionCode}) مستخدم بالفعل`);
    }

    const normalizedAdminEmail = dto.adminEmail.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedAdminEmail },
    });
    if (existingUser) {
      throw new ConflictException('البريد الإلكتروني لمسؤول المؤسسة مسجل بالفعل في النظام');
    }

    const passwordHash = await bcrypt.hash(dto.adminPassword, 10);

    const result = await this.prisma.$transaction(async (tx) => {
      const institution = await tx.institution.create({
        data: {
          name: dto.institutionName,
          slug: dto.institutionSlug,
          code: dto.institutionCode,
        },
      });

      const adminUser = await tx.user.create({
        data: {
          name: dto.adminName,
          email: normalizedAdminEmail,
          passwordHash,
          role: Role.ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: false,
          institutionId: institution.id,
        },
      });

      return { institution, adminUser };
    });

    const payload = {
      sub: result.adminUser.id,
      email: result.adminUser.email,
      role: result.adminUser.role,
      institutionId: result.institution.id,
      institutionSlug: result.institution.slug,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      message: 'تم تسجيل المؤسسة التعليمية وإنشاء حساب المسؤول بنجاح',
      accessToken,
      user: {
        id: result.adminUser.id,
        accountCode: result.adminUser.accountCode,
        name: result.adminUser.name,
        email: result.adminUser.email,
        role: result.adminUser.role,
        status: result.adminUser.status,
        emailVerified: result.adminUser.emailVerified,
        googleId: result.adminUser.googleId,
        isGoogleLinked: false,
        avatarUrl: result.adminUser.avatarUrl,
        institutionId: result.institution.id,
        institutionSlug: result.institution.slug,
        institutionName: result.institution.name,
      },
    };
  }

  async registerFaculty(dto: RegisterFacultyDto) {
    this.assertSelfRegistrationEnabled();
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });

    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`);
    }

    const existingUser = await this.prisma.user.findFirst({
      where: { email: dto.email.trim().toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('البريد الإلكتروني مسجل بالفعل على المنظومة');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    let facultyUser;
    try {
      facultyUser = await this.prisma.user.create({
        data: {
          name: dto.name,
          email: dto.email.trim().toLowerCase(),
          accountCode: this.createAccountCode(Role.FACULTY),
          passwordHash,
          role: Role.FACULTY,
          status: UserStatus.PENDING_APPROVAL,
          emailVerified: false,
          institutionId: institution.id,
        },
      });
    } catch (error: any) {
      if (
        error?.code === 'P2002' ||
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      ) {
        throw new ConflictException('البريد الإلكتروني مسجل بالفعل على المنظومة');
      }
      throw error;
    }

    const joinRequest = await this.prisma.facultyJoinRequest.create({
      data: {
        facultyId: facultyUser.id,
        institutionId: institution.id,
        status: JoinRequestStatus.PENDING,
        requestedDepartmentIds: dto.requestedDepartmentIds || [],
        requestedAcademicLevelIds: dto.requestedAcademicLevelIds || [],
        requestedCourseIds: dto.requestedCourseIds || [],
      },
    });

    return {
      success: true,
      message: 'تم تقديم طلب الانضمام لعضو هيئة التدريس بنجاح، وهو قيد المراجعة والموافقة من قبل إدارة المؤسسة',
      facultyId: facultyUser.id,
      accountCode: facultyUser.accountCode,
      requestId: joinRequest.id,
      status: facultyUser.status,
    };
  }

  async registerStudent(dto: RegisterStudentDto) {
    this.assertSelfRegistrationEnabled();
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });

    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`);
    }

    const department = await this.prisma.department.findUnique({
      where: { id: dto.departmentId },
    });

    if (!department || department.institutionId !== institution.id) {
      throw new BadRequestException('القسم / البرنامج الدراسي المختار غير تابع لهذه المؤسسة التعليمية');
    }

    const academicLevel = await this.prisma.academicLevel.findUnique({
      where: { id: dto.academicLevelId },
    });

    if (
      !academicLevel ||
      academicLevel.departmentId !== department.id ||
      academicLevel.institutionId !== institution.id
    ) {
      throw new BadRequestException('السنة الدراسية / المستوى الأكاديمي المختار غير تابع للقسم المباشر المحدد');
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('البريد الإلكتروني للطالب مسجل بالفعل لهذه المؤسسة');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    const studentUser = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email.trim().toLowerCase(),
        passwordHash,
        role: Role.STUDENT,
        accountCode: this.createAccountCode(Role.STUDENT),
        status: UserStatus.ACTIVE,
        emailVerified: false,
        institutionId: institution.id,
        departmentId: department.id,
        academicLevelId: academicLevel.id,
      },
    });

    const payload = {
      sub: studentUser.id,
      email: studentUser.email,
      role: studentUser.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      message: 'تم تسجيل حساب الطالب بنجاح وتسكينه في الهيكل الأكاديمي',
      accessToken,
      user: {
        id: studentUser.id,
        accountCode: studentUser.accountCode,
        name: studentUser.name,
        email: studentUser.email,
        role: studentUser.role,
        status: studentUser.status,
        emailVerified: studentUser.emailVerified,
        googleId: studentUser.googleId,
        isGoogleLinked: false,
        avatarUrl: studentUser.avatarUrl,
        institutionId: institution.id,
        institutionSlug: institution.slug,
        departmentId: department.id,
        departmentName: department.name,
        academicLevelId: academicLevel.id,
        academicLevelName: academicLevel.name,
      },
    };
  }

  async register(dto: RegisterDto) {
    this.assertSelfRegistrationEnabled();
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });

    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة.`);
    }

    if (dto.role && dto.role !== Role.STUDENT) {
      throw new BadRequestException('لإنشاء حساب عضو هيئة تدريس استخدم مسار تسجيل هيئة التدريس');
    }

    const normalizedEmail = dto.email.trim().toLowerCase();
    const existingUser = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (existingUser) {
      throw new ConflictException('البريد الإلكتروني مسجل بالفعل لهذه المؤسسة');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const role = dto.role || Role.STUDENT;

    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        name: dto.name,
        passwordHash,
        role,
        accountCode: this.createAccountCode(role),
        status: UserStatus.ACTIVE,
        emailVerified: false,
        institutionId: institution.id,
      },
    });

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        accountCode: user.accountCode,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        googleId: user.googleId,
        isGoogleLinked: false,
        avatarUrl: user.avatarUrl,
        institutionId: institution.id,
        institutionSlug: institution.slug,
        institutionName: institution.name,
      },
    };
  }

  // --- Email Verification (OTP) Methods ---

  async sendOtp(dto: SendOtpDto) {
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });
    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`);
    }

    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, institutionId: institution.id },
    });
    if (!user) {
      throw new NotFoundException('المستخدم غير مسجل بهذه المؤسسة التعليمية');
    }

    const otpNumber = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otpNumber, 10);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailOtpHash: otpHash,
        emailOtpExpires: expiresAt,
      },
    });

    try {
      await this.emailService.sendOtpEmail(user.email, otpNumber, user.name);
    } catch (error) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailOtpHash: null, emailOtpExpires: null },
      });
      throw error;
    }

    return {
      success: true,
      message: 'تم إرسال كود التحقق OTP إلى البريد الإلكتروني بنجاح (صالِح لمدة 10 دقائق)',
    };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });
    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`);
    }

    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, institutionId: institution.id },
    });
    if (!user) {
      throw new NotFoundException('المستخدم غير مسجل بهذه المؤسسة التعليمية');
    }

    if (!user.emailOtpHash || !user.emailOtpExpires) {
      throw new BadRequestException('لم يتم إرسال كود تحقق لهذا الحساب، يرجى طلب كود جديد أولاً');
    }

    if (new Date() > user.emailOtpExpires) {
      throw new BadRequestException('انتهت صلاحية كود التحقق، يرجى طلب كود جديد');
    }

    const isOtpValid = await bcrypt.compare(dto.otp, user.emailOtpHash);
    if (!isOtpValid) {
      throw new BadRequestException('كود التحقق خاطئ، يرجى التأكد من الرقم والمحاولة مرة أخرى');
    }

    // Set emailVerified = true and clear OTP hash and expiry so it CANNOT be reused!
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        emailOtpHash: null,
        emailOtpExpires: null,
      },
    });

    return {
      success: true,
      message: 'تم التحقق من البريد الإلكتروني وتوثيقه بنجاح!',
      emailVerified: true,
    };
  }

  async sendInstitutionalEmailOtp(userId: string, dto: LinkEmailDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { institution: true } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    if (user.role !== Role.STUDENT && user.role !== Role.FACULTY) {
      throw new BadRequestException('ربط البريد الجامعي متاح للطالب وعضو هيئة التدريس');
    }
    const email = dto.email.trim().toLowerCase();
    if (email === user.email.toLowerCase()) throw new BadRequestException('استخدم بريدًا جامعيًا مختلفًا عن البريد الشخصي');
    const collision = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { institutionalEmail: email }] },
    });
    if (collision && collision.id !== user.id) throw new ConflictException('هذا البريد مرتبط بحساب آخر');

    const otp = crypto.randomInt(100000, 999999).toString();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        institutionalEmailPending: email,
        institutionalEmailOtpHash: await bcrypt.hash(otp, 10),
        institutionalEmailOtpExpires: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    try {
      await this.emailService.sendOtpEmail(email, otp, user.name);
    } catch (error) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          institutionalEmailPending: null,
          institutionalEmailOtpHash: null,
          institutionalEmailOtpExpires: null,
        },
      });
      throw error;
    }
    return { success: true, message: 'تم إرسال رمز التحقق إلى البريد الجامعي' };
  }

  async verifyInstitutionalEmailOtp(userId: string, dto: VerifyLinkEmailDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    const email = dto.email.trim().toLowerCase();
    if (user.institutionalEmailPending !== email || !user.institutionalEmailOtpHash || !user.institutionalEmailOtpExpires) {
      throw new BadRequestException('اطلب رمز تحقق جديدًا لهذا البريد الجامعي');
    }
    if (Date.now() > user.institutionalEmailOtpExpires.getTime()) throw new BadRequestException('انتهت صلاحية رمز التحقق');
    if (!(await bcrypt.compare(dto.otp, user.institutionalEmailOtpHash))) throw new BadRequestException('رمز التحقق غير صحيح');
    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          institutionalEmail: email,
          institutionalEmailVerified: true,
          institutionalEmailPending: null,
          institutionalEmailOtpHash: null,
          institutionalEmailOtpExpires: null,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('هذا البريد مرتبط بحساب آخر');
      throw error;
    }
    return { success: true, institutionalEmail: email, institutionalEmailVerified: true };
  }

  async sendOrganizationEmailOtp(userId: string, dto: LinkEmailDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { institution: true } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    if (user.role !== Role.ADMIN) throw new BadRequestException('ربط بريد المؤسسة متاح لمسؤول المؤسسة فقط');
    const email = dto.email.trim().toLowerCase();
    if (email === user.email.toLowerCase()) throw new BadRequestException('استخدم بريد المؤسسة، وليس البريد الشخصي للمسؤول');
    const [existing, userEmailCollision] = await Promise.all([
      this.prisma.institution.findFirst({ where: { organizationEmail: email } }),
      this.prisma.user.findFirst({ where: { OR: [{ email }, { institutionalEmail: email }] } }),
    ]);
    if (existing && existing.id !== user.institutionId) throw new ConflictException('هذا البريد مرتبط بمؤسسة أخرى');
    if (userEmailCollision) throw new ConflictException('هذا البريد مستخدم بالفعل لحساب شخصي أو جامعي');
    const otp = crypto.randomInt(100000, 999999).toString();
    await this.prisma.institution.update({
      where: { id: user.institutionId },
      data: {
        organizationEmailPending: email,
        organizationEmailOtpHash: await bcrypt.hash(otp, 10),
        organizationEmailOtpExpires: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    try {
      await this.emailService.sendOtpEmail(email, otp, user.institution.name);
    } catch (error) {
      await this.prisma.institution.update({
        where: { id: user.institutionId },
        data: {
          organizationEmailPending: null,
          organizationEmailOtpHash: null,
          organizationEmailOtpExpires: null,
        },
      });
      throw error;
    }
    return { success: true, message: 'تم إرسال رمز التحقق إلى بريد المؤسسة' };
  }

  async verifyOrganizationEmailOtp(userId: string, dto: VerifyLinkEmailDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { institution: true } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    if (user.role !== Role.ADMIN) throw new BadRequestException('ربط بريد المؤسسة متاح لمسؤول المؤسسة فقط');
    const institution = user.institution;
    const email = dto.email.trim().toLowerCase();
    if (institution.organizationEmailPending !== email || !institution.organizationEmailOtpHash || !institution.organizationEmailOtpExpires) {
      throw new BadRequestException('اطلب رمز تحقق جديدًا لهذا البريد');
    }
    if (Date.now() > institution.organizationEmailOtpExpires.getTime()) throw new BadRequestException('انتهت صلاحية رمز التحقق');
    if (!(await bcrypt.compare(dto.otp, institution.organizationEmailOtpHash))) throw new BadRequestException('رمز التحقق غير صحيح');
    try {
      await this.prisma.institution.update({
        where: { id: institution.id },
        data: {
          organizationEmail: email,
          organizationEmailVerified: true,
          organizationEmailPending: null,
          organizationEmailOtpHash: null,
          organizationEmailOtpExpires: null,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') throw new ConflictException('هذا البريد مرتبط بمؤسسة أخرى');
      throw error;
    }
    return { success: true, organizationEmail: email, organizationEmailVerified: true };
  }

  // --- Google OAuth Methods ---

  private async verifyGoogleIdToken(idToken: string): Promise<{ googleId: string; email: string; name: string; picture?: string }> {
    try {
      const googleClientId = process.env.GOOGLE_CLIENT_ID;
      if (googleClientId) {
        const client = new OAuth2Client(googleClientId);
        const ticket = await client.verifyIdToken({
          idToken,
          audience: googleClientId,
        });
        const payload = ticket.getPayload();
        if (!payload || !payload.sub || !payload.email || !payload.email_verified) {
          throw new UnauthorizedException('فشل التحقق من بيانات توكن Google OAuth');
        }
        return {
          googleId: payload.sub,
          email: payload.email.toLowerCase(),
          name: payload.name || payload.email.split('@')[0],
          picture: payload.picture,
        };
      } else {
        const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
        if (!response.ok) {
          throw new UnauthorizedException('توكن Google OAuth غير صالحة أو غير موثوقة من جوجل');
        }
        const payload = await response.json();
        if (!payload.sub || !payload.email || payload.email_verified !== 'true') {
          throw new UnauthorizedException('توكن Google OAuth لا تحتوي على بيانات مستخدم صالحة');
        }
        return {
          googleId: payload.sub,
          email: payload.email.toLowerCase(),
          name: payload.name || payload.email.split('@')[0],
          picture: payload.picture,
        };
      }
    } catch (e: any) {
      if (e instanceof UnauthorizedException) throw e;
      throw new UnauthorizedException(`فشل التحقق من كود OAuth من Google: ${e.message || e}`);
    }
  }

  async googleAuth(dto: GoogleAuthDto) {
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });
    if (!institution) {
      throw new NotFoundException(`المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`);
    }

    const googleData = await this.verifyGoogleIdToken(dto.idToken);

    let user = await this.prisma.user.findFirst({
      where: {
        institutionId: institution.id,
        OR: [
          { googleId: googleData.googleId },
          { email: googleData.email },
        ],
      },
    });

    if (user) {
      if (dto.role && dto.role !== user.role) {
        throw new UnauthorizedException('نوع الحساب المحدد لا يطابق هذا الحساب');
      }
      if (user.status === UserStatus.PENDING_APPROVAL) {
        throw new UnauthorizedException('حسابك قيد المراجعة والموافقة من قبل إدارة المؤسسة التعليمية');
      }
      if (user.status === UserStatus.INACTIVE) {
        throw new UnauthorizedException('حسابك غير نشط، يرجى التواصل مع إدارة المؤسسة');
      }
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          googleId: googleData.googleId,
          emailVerified: true,
          avatarUrl: user.avatarUrl || googleData.picture || null,
        },
      });
    } else {
      const randomPassword = crypto.randomBytes(16).toString('hex');
      const passwordHash = await bcrypt.hash(randomPassword, 10);
      const userRole = dto.role || Role.STUDENT;
      if (userRole !== Role.STUDENT) {
        throw new BadRequestException('تسجيل Google متاح للطلاب فقط؛ حساب المؤسسة وأعضاء هيئة التدريس لهما مسارات اعتماد منفصلة');
      }

      user = await this.prisma.user.create({
        data: {
          email: googleData.email.trim().toLowerCase(),
          name: googleData.name,
          passwordHash,
          role: userRole,
          accountCode: this.createAccountCode(userRole),
          status: UserStatus.ACTIVE,
          googleId: googleData.googleId,
          emailVerified: true,
          avatarUrl: googleData.picture || null,
          institutionId: institution.id,
        },
      });
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        accountCode: user.accountCode,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        googleId: user.googleId,
        isGoogleLinked: !!user.googleId,
        avatarUrl: user.avatarUrl,
        institutionId: institution.id,
        institutionSlug: institution.slug,
        institutionName: institution.name,
      },
    };
  }

  async linkGoogleAccount(userId: string, dto: LinkGoogleDto) {
    const googleData = await this.verifyGoogleIdToken(dto.idToken);

    const existingLink = await this.prisma.user.findUnique({
      where: { googleId: googleData.googleId },
    });

    if (existingLink && existingLink.id !== userId) {
      throw new ConflictException('حساب Google هذا مرتبط بالفعل بحساب آخر في النظام');
    }

    const currentUser = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!currentUser) throw new NotFoundException('المستخدم غير موجود');
    if (currentUser.email.toLowerCase() !== googleData.email.toLowerCase()) {
      throw new BadRequestException('يجب أن يطابق بريد Google البريد الشخصي المسجل بالحساب');
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        googleId: googleData.googleId,
      },
    });

    return {
      success: true,
      message: 'تم ربط حساب Google بالحساب الحالي بنجاح!',
      googleId: updatedUser.googleId,
      isGoogleLinked: true,
      emailVerified: updatedUser.emailVerified,
    };
  }

  async unlinkGoogleAccount(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('المستخدم غير موجود');
    }

    if (!user.googleId) {
      throw new BadRequestException('حساب Google غير مرتبط بالفعل بهات الحساب');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        googleId: null,
      },
    });

    return {
      success: true,
      message: 'تم إلغاء ربط حساب Google بنجاح',
      isGoogleLinked: false,
    };
  }

  async getInstitutions() {
    const list = await this.prisma.institution.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        code: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return list;
  }
}
