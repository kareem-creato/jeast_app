import {
  Injectable,
  UnauthorizedException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { PrismaService } from '../../core/database/prisma.service';
import { EmailService } from './email.service';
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
import { Role, UserStatus, JoinRequestStatus, Prisma } from '@prisma/client';
import { ACCOUNT_CODE_REGEX } from './account-code';
import { isStrongPassword } from './password-policy';
import { getAuthLimits } from './auth-limits';
import { OtpLoginService } from './otp-login.service';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';

const BCRYPT_ROUNDS = getBcryptRounds();
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(32).toString('hex'),
  BCRYPT_ROUNDS,
);
const INVALID_CREDENTIALS = 'بيانات الدخول غير صحيحة';

type LoginContext = { ip?: string; userAgent?: string };
type LoginMode = 'code' | 'admin_email' | 'google' | 'password_change';
type LoginAccount = {
  id: string;
  email: string;
  accountCode: string | null;
  passwordHash: string;
  name: string;
  role: Role;
  status: UserStatus;
  emailVerified?: boolean;
  googleId: string | null;
  avatarUrl: string | null;
  institutionId: string;
  departmentId: string | null;
  academicLevelId: string | null;
  mustChangePassword: boolean;
  tokenVersion: number;
};
type GoogleIdentity = {
  googleId: string;
  email: string;
  name: string;
  picture?: string;
};

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private emailService: EmailService,
    @Optional() private otpLoginService?: OtpLoginService,
  ) {}

  private createAccountCode(role: Role): string | null {
    if (role !== Role.STUDENT && role !== Role.FACULTY) return null;
    const prefix = role === Role.STUDENT ? 'STU' : 'FAC';
    return `${prefix}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  }

  private assertSelfRegistrationEnabled(): void {
    if (process.env.SELF_REGISTRATION_ENABLED !== 'true') {
      throw new ForbiddenException(
        'التسجيل الذاتي مغلق حالياً؛ اطلب من مسؤول المؤسسة إنشاء الحساب',
      );
    }
  }

  async login(dto: LoginDto, context: LoginContext = {}) {
    return this.authenticate({
      institutionSlug: dto.institutionSlug,
      identifier: dto.accountCode,
      password: dto.password,
      deviceId: dto.deviceId ?? null,
      mode: 'code',
      context,
    });
  }

  async loginInstitutionAdmin(
    dto: InstitutionAdminLoginDto,
    context: LoginContext = {},
  ) {
    return this.authenticate({
      institutionSlug: dto.institutionSlug,
      identifier: dto.email,
      password: dto.password,
      deviceId: dto.deviceId ?? null,
      mode: 'admin_email',
      context,
    });
  }

  private hashLoginIdentity(mode: LoginMode, value: string): string {
    const hashKey = process.env.LOGIN_EVENT_HASH_SECRET;
    if (!hashKey)
      throw new Error('LOGIN_EVENT_HASH_SECRET must be configured.');
    return crypto
      .createHmac('sha256', hashKey)
      .update(`${mode}:${value.trim().toLowerCase()}`)
      .digest('hex');
  }

  protected verifyPassword(
    candidate: string,
    passwordHash: string,
  ): Promise<boolean> {
    return bcrypt.compare(candidate, passwordHash);
  }

  private async authenticate(input: {
    institutionSlug: string;
    identifier: string;
    password: string;
    deviceId: string | null;
    mode: LoginMode;
    context: LoginContext;
  }) {
    const startedAt = Date.now();
    const normalizedIdentifier =
      input.mode === 'code'
        ? input.identifier.trim().toUpperCase()
        : input.identifier.trim().toLowerCase();
    const identifierHash = this.hashLoginIdentity(
      input.mode,
      normalizedIdentifier,
    );
    const attemptedCode =
      input.mode === 'code' && ACCOUNT_CODE_REGEX.test(normalizedIdentifier)
        ? normalizedIdentifier
        : null;
    const institution = await this.prisma.institution.findUnique({
      where: { slug: input.institutionSlug },
      select: { id: true, slug: true, name: true },
    });
    const reservation = await this.reserveLoginAttempt({
      mode: input.mode,
      identifierHash,
      attemptedCode,
      accountId: null,
      institutionId: institution?.id ?? null,
      ip: input.context.ip,
      userAgent: input.context.userAgent,
    });
    const locked = reservation.locked;
    let account: LoginAccount | null = null;

    if (institution && !locked && input.mode === 'code' && attemptedCode) {
      const codeRecord = await this.prisma.accountCode.findFirst({
        where: {
          institutionId: institution.id,
          status: 'active',
          code: { equals: normalizedIdentifier, mode: 'insensitive' },
          accountType: { in: ['student', 'faculty'] },
        },
        select: {
          accountType: true,
          account: {
            select: {
              id: true,
              email: true,
              accountCode: true,
              passwordHash: true,
              name: true,
              role: true,
              status: true,
              googleId: true,
              avatarUrl: true,
              institutionId: true,
              departmentId: true,
              academicLevelId: true,
              mustChangePassword: true,
              tokenVersion: true,
              emailVerified: true,
            },
          },
        },
      });
      const roleMatches =
        codeRecord?.account &&
        ((codeRecord.accountType === 'student' &&
          codeRecord.account.role === Role.STUDENT) ||
          (codeRecord.accountType === 'faculty' &&
            codeRecord.account.role === Role.FACULTY));
      if (roleMatches) account = codeRecord!.account as LoginAccount;
    } else if (institution && !locked && input.mode === 'admin_email') {
      account = (await this.prisma.user.findFirst({
        where: {
          institutionId: institution.id,
          email: { equals: normalizedIdentifier, mode: 'insensitive' },
          role: Role.ADMIN,
        },
        select: {
          id: true,
          email: true,
          accountCode: true,
          passwordHash: true,
          name: true,
          role: true,
          status: true,
          googleId: true,
          avatarUrl: true,
          institutionId: true,
          departmentId: true,
          academicLevelId: true,
          mustChangePassword: true,
          tokenVersion: true,
          emailVerified: true,
        },
      })) as LoginAccount | null;
    }

    const passwordValid = await this.verifyPassword(
      input.password,
      account?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    const active = account?.status === UserStatus.ACTIVE;
    const accepted = Boolean(
      institution && !locked && account && passwordValid && active,
    );
    const failureReason = !institution
      ? 'institution_not_found'
      : locked
        ? 'rate_limited'
        : !account
          ? 'account_not_found_or_disabled_or_wrong_type'
          : !passwordValid
            ? 'invalid_password'
            : !active
              ? 'account_inactive_or_pending'
              : null;

    await this.prisma.loginEvent.update({
      where: { id: reservation.id },
      data: {
        accountId: account?.id ?? null,
        success: accepted,
        failureReason,
      },
    });

    if (!accepted || !account || !institution) {
      await this.equalizeLoginResponse(startedAt);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    await this.equalizeLoginResponse(startedAt);
    if (this.otpLoginService) {
      return this.otpLoginService.loginResult(
        account,
        institution,
        input.deviceId,
        input.mode === 'admin_email' ? 'admin_email' : 'code',
        input.context,
      );
    }
    const payload = { sub: account.id, email: account.email, role: account.role,
      institutionId: institution.id, institutionSlug: institution.slug,
      tokenVersion: account.tokenVersion ?? 0, mustChangePassword: account.mustChangePassword };
    return { accessToken: this.jwtService.sign(payload), mustChangePassword: account.mustChangePassword,
      user: { id: account.id, accountCode: account.accountCode, name: account.name, email: account.email,
        role: account.role, status: account.status, emailVerified: account.emailVerified ?? false,
        googleId: account.googleId, isGoogleLinked: !!account.googleId, avatarUrl: account.avatarUrl,
        institutionId: institution.id, institutionSlug: institution.slug, institutionName: institution.name,
        departmentId: account.departmentId, academicLevelId: account.academicLevelId } };
  }

  private async equalizeLoginResponse(startedAt: number): Promise<void> {
    const remaining =
      getAuthLimits().minLoginResponseMs - (Date.now() - startedAt);
    if (remaining > 0)
      await new Promise((resolve) => setTimeout(resolve, remaining));
  }

  private async reserveLoginAttempt(event: {
    mode: LoginMode;
    identifierHash: string;
    attemptedCode: string | null;
    accountId: string | null;
    institutionId: string | null;
    ip?: string;
    userAgent?: string;
  }): Promise<{ id: string; locked: boolean }> {
    const perform = async (tx: any) => {
      const lockKeys = [
        `identity:${event.identifierHash}`,
        ...(event.ip ? [`ip:${event.ip}`] : []),
      ].sort();
      for (const key of lockKeys) {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text AS lock_acquired`;
        }
      }

      const limits = getAuthLimits();
      const since = new Date(Date.now() - limits.loginWindowMs);
      const identityFailures = await tx.loginEvent.count({
        where: {
          identifierHash: event.identifierHash,
          success: false,
          failureReason: { not: 'rate_limited' },
          createdAt: { gte: since },
        },
      });
      const ipFailures = event.ip
        ? await tx.loginEvent.count({
            where: {
              ip: event.ip,
              success: false,
              failureReason: { not: 'rate_limited' },
              createdAt: { gte: since },
            },
          })
        : 0;
      const locked =
        identityFailures >=
          (event.mode === 'password_change'
            ? limits.changePasswordFailureLimit
            : limits.accountFailureLimit) ||
        ipFailures >= limits.ipFailureLimit;
      const row = await tx.loginEvent.create({
        data: {
          accountCode: event.attemptedCode,
          identifierHash: event.identifierHash,
          accountId: event.accountId,
          institutionId: event.institutionId,
          loginType: event.mode,
          success: false,
          failureReason: locked ? 'rate_limited' : 'attempt_pending',
          ip: event.ip ?? null,
          userAgent: event.userAgent?.slice(0, 512) ?? null,
        },
        select: { id: true },
      });
      return { id: row.id, locked };
    };
    if (typeof (this.prisma as any).$transaction === 'function') {
      return (this.prisma as any).$transaction(perform, {
        maxWait: 30000,
        timeout: 30000,
      });
    }
    return perform(this.prisma as any);
  }

  private async bindGoogleAttemptToSubject(
    eventId: string,
    subjectHash: string,
  ): Promise<boolean> {
    const perform = async (tx: any) => {
      const lockKey = `identity:${subjectHash}`;
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))::text AS lock_acquired`;
      }
      const limits = getAuthLimits();
      const since = new Date(Date.now() - limits.loginWindowMs);
      const failures = await tx.loginEvent.count({
        where: {
          identifierHash: subjectHash,
          success: false,
          failureReason: { not: 'rate_limited' },
          createdAt: { gte: since },
        },
      });
      const locked = failures >= getAuthLimits().accountFailureLimit;
      await tx.loginEvent.update({
        where: { id: eventId },
        data: {
          identifierHash: subjectHash,
          failureReason: locked ? 'rate_limited' : 'attempt_pending',
        },
      });
      return locked;
    };
    if (typeof (this.prisma as any).$transaction === 'function') {
      return (this.prisma as any).$transaction(perform, {
        maxWait: 30000,
        timeout: 30000,
      });
    }
    return perform(this.prisma as any);
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    context: LoginContext = {},
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, institutionId: true, passwordHash: true, tokenVersion: true },
    });
    if (!user) throw new UnauthorizedException(INVALID_CREDENTIALS);

    const identifierHash = this.hashLoginIdentity('password_change', userId);
    const reservation = await this.reserveLoginAttempt({
      mode: 'password_change',
      identifierHash,
      attemptedCode: null,
      accountId: userId,
      institutionId: null,
      ip: context.ip,
      userAgent: context.userAgent,
    });
    const currentMatches = await this.verifyPassword(
      dto.currentPassword,
      reservation.locked ? DUMMY_PASSWORD_HASH : user.passwordHash,
    );
    if (!currentMatches || reservation.locked) {
      await this.prisma.loginEvent.update({
        where: { id: reservation.id },
        data: {
          failureReason: reservation.locked
            ? 'rate_limited'
            : 'invalid_current_password',
        },
      });
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    await this.prisma.loginEvent.update({
      where: { id: reservation.id },
      data: { success: true, failureReason: null },
    });

    if (!isStrongPassword(dto.newPassword)) {
      throw new BadRequestException(
        'كلمة المرور الجديدة يجب أن تكون 12 خانة على الأقل مع أحرف كبيرة وصغيرة ورقم ورمز',
      );
    }
    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException(
        'يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);
    const persistPasswordChange = async (tx: any) => {
      const changed = await tx.user.updateMany({
        where: { id: user.id, tokenVersion: user.tokenVersion },
        data: {
          passwordHash,
          mustChangePassword: false,
          tokenVersion: { increment: 1 },
        },
      });
      if (changed.count === 1 && this.otpLoginService) {
        await tx.trustedDevice.updateMany({ where: { accountId: user.id, institutionId: user.institutionId, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      return changed;
    };
    const result = this.otpLoginService && typeof this.prisma.$transaction === 'function'
      ? await this.prisma.$transaction(persistPasswordChange, { maxWait: 30000, timeout: 30000 })
      : await persistPasswordChange(this.prisma as any);
    if (result.count !== 1)
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    if (this.otpLoginService && typeof this.prisma.$transaction !== 'function') {
      await this.otpLoginService.revokeAll(user.id);
    }

    return {
      success: true,
      message:
        'تم تغيير كلمة المرور وإبطال الجلسات السابقة. سجّل الدخول مجدداً.',
      requiresLogin: true,
    };
  }

  async registerInstitution(dto: RegisterInstitutionDto) {
    const existingSlug = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
    });
    if (existingSlug) {
      throw new ConflictException(
        `المعرف الفريد للمؤسسة (${dto.institutionSlug}) مستخدم بالفعل`,
      );
    }

    const existingCode = await this.prisma.institution.findUnique({
      where: { code: dto.institutionCode },
    });
    if (existingCode) {
      throw new ConflictException(
        `كود المؤسسة (${dto.institutionCode}) مستخدم بالفعل`,
      );
    }

    const normalizedAdminEmail = dto.adminEmail.trim().toLowerCase();
    const existingAdmin = await this.prisma.user.findFirst({
      where: {
        email: { equals: normalizedAdminEmail, mode: 'insensitive' },
        role: Role.ADMIN,
      },
    });
    if (existingAdmin) {
      throw new ConflictException(
        'البريد الإلكتروني لمسؤول المؤسسة مسجل بالفعل في النظام',
      );
    }

    const passwordHash = await bcrypt.hash(dto.adminPassword, BCRYPT_ROUNDS);

    let result: any;
    try {
      result = await this.prisma.$transaction(async (tx) => {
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
    } catch (error: any) {
      if (error?.code === 'P2002') {
        const concurrentAdmin = await this.prisma.user.findFirst({
          where: {
            email: { equals: normalizedAdminEmail, mode: 'insensitive' },
            role: Role.ADMIN,
          },
          select: { id: true },
        });
        if (concurrentAdmin) {
          throw new ConflictException(
            'البريد الإلكتروني لمسؤول المؤسسة مسجل بالفعل في النظام',
          );
        }
      }
      throw error;
    }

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
      throw new NotFoundException(
        `المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`,
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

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
        (error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002')
      ) {
        throw new ConflictException(
          'تعذر إنشاء الحساب بسبب تعارض داخلي؛ أعد المحاولة',
        );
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
      message:
        'تم تقديم طلب الانضمام لعضو هيئة التدريس بنجاح، وهو قيد المراجعة والموافقة من قبل إدارة المؤسسة',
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
      throw new NotFoundException(
        `المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة`,
      );
    }

    const department = await this.prisma.department.findUnique({
      where: { id: dto.departmentId },
    });

    if (!department || department.institutionId !== institution.id) {
      throw new BadRequestException(
        'القسم / البرنامج الدراسي المختار غير تابع لهذه المؤسسة التعليمية',
      );
    }

    const academicLevel = await this.prisma.academicLevel.findUnique({
      where: { id: dto.academicLevelId },
    });

    if (
      !academicLevel ||
      academicLevel.departmentId !== department.id ||
      academicLevel.institutionId !== institution.id
    ) {
      throw new BadRequestException(
        'السنة الدراسية / المستوى الأكاديمي المختار غير تابع للقسم المباشر المحدد',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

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
      throw new NotFoundException(
        `المؤسسة التعليمية بالرمز (${dto.institutionSlug}) غير موجودة.`,
      );
    }

    if (dto.role && dto.role !== Role.STUDENT) {
      throw new BadRequestException(
        'لإنشاء حساب عضو هيئة تدريس استخدم مسار تسجيل هيئة التدريس',
      );
    }

    const normalizedEmail = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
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

  async sendOtp(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('المستخدم غير مسجل بهذه المؤسسة التعليمية');
    }

    const otpNumber = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otpNumber, BCRYPT_ROUNDS);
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
      message:
        'تم إرسال كود التحقق OTP إلى البريد الإلكتروني بنجاح (صالِح لمدة 10 دقائق)',
    };
  }

  async verifyOtp(userId: string, dto: VerifyOtpDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('المستخدم غير مسجل بهذه المؤسسة التعليمية');
    }

    if (!user.emailOtpHash || !user.emailOtpExpires) {
      throw new BadRequestException(
        'لم يتم إرسال كود تحقق لهذا الحساب، يرجى طلب كود جديد أولاً',
      );
    }

    if (new Date() > user.emailOtpExpires) {
      throw new BadRequestException(
        'انتهت صلاحية كود التحقق، يرجى طلب كود جديد',
      );
    }

    const isOtpValid = await bcrypt.compare(dto.otp, user.emailOtpHash);
    if (!isOtpValid) {
      throw new BadRequestException(
        'كود التحقق خاطئ، يرجى التأكد من الرقم والمحاولة مرة أخرى',
      );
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
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { institution: true },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    if (user.role !== Role.STUDENT && user.role !== Role.FACULTY) {
      throw new BadRequestException(
        'ربط البريد الجامعي متاح للطالب وعضو هيئة التدريس',
      );
    }
    const email = dto.email.trim().toLowerCase();
    if (email === user.email.toLowerCase())
      throw new BadRequestException(
        'استخدم بريدًا جامعيًا مختلفًا عن البريد الشخصي',
      );
    const collision = await this.prisma.user.findFirst({
      where: { institutionalEmail: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (collision && collision.id !== user.id)
      throw new ConflictException('هذا البريد مرتبط بحساب آخر');

    const otp = crypto.randomInt(100000, 999999).toString();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        institutionalEmailPending: email,
        institutionalEmailOtpHash: await bcrypt.hash(otp, BCRYPT_ROUNDS),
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
    if (
      user.institutionalEmailPending !== email ||
      !user.institutionalEmailOtpHash ||
      !user.institutionalEmailOtpExpires
    ) {
      throw new BadRequestException('اطلب رمز تحقق جديدًا لهذا البريد الجامعي');
    }
    if (Date.now() > user.institutionalEmailOtpExpires.getTime())
      throw new BadRequestException('انتهت صلاحية رمز التحقق');
    if (!(await bcrypt.compare(dto.otp, user.institutionalEmailOtpHash)))
      throw new BadRequestException('رمز التحقق غير صحيح');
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
      if (error?.code === 'P2002')
        throw new ConflictException('هذا البريد مرتبط بحساب آخر');
      throw error;
    }
    return {
      success: true,
      institutionalEmail: email,
      institutionalEmailVerified: true,
    };
  }

  async sendOrganizationEmailOtp(userId: string, dto: LinkEmailDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { institution: true },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    if (user.role !== Role.ADMIN)
      throw new BadRequestException('ربط بريد المؤسسة متاح لمسؤول المؤسسة فقط');
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.institution.findFirst({
      where: { organizationEmail: { equals: email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existing && existing.id !== user.institutionId)
      throw new ConflictException('هذا البريد مرتبط بمؤسسة أخرى');
    const otp = crypto.randomInt(100000, 999999).toString();
    await this.prisma.institution.update({
      where: { id: user.institutionId },
      data: {
        organizationEmailPending: email,
        organizationEmailOtpHash: await bcrypt.hash(otp, BCRYPT_ROUNDS),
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
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { institution: true },
    });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    if (user.role !== Role.ADMIN)
      throw new BadRequestException('ربط بريد المؤسسة متاح لمسؤول المؤسسة فقط');
    const institution = user.institution;
    const email = dto.email.trim().toLowerCase();
    if (
      institution.organizationEmailPending !== email ||
      !institution.organizationEmailOtpHash ||
      !institution.organizationEmailOtpExpires
    ) {
      throw new BadRequestException('اطلب رمز تحقق جديدًا لهذا البريد');
    }
    if (Date.now() > institution.organizationEmailOtpExpires.getTime())
      throw new BadRequestException('انتهت صلاحية رمز التحقق');
    if (!(await bcrypt.compare(dto.otp, institution.organizationEmailOtpHash)))
      throw new BadRequestException('رمز التحقق غير صحيح');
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
      if (error?.code === 'P2002')
        throw new ConflictException('هذا البريد مرتبط بمؤسسة أخرى');
      throw error;
    }
    return {
      success: true,
      organizationEmail: email,
      organizationEmailVerified: true,
    };
  }

  // --- Google OAuth Methods ---

  private async verifyGoogleIdToken(idToken: string): Promise<{
    googleId: string;
    email: string;
    name: string;
    picture?: string;
  }> {
    try {
      const googleClientId = process.env.GOOGLE_CLIENT_ID;
      if (googleClientId) {
        const client = new OAuth2Client(googleClientId);
        const ticket = await client.verifyIdToken({
          idToken,
          audience: googleClientId,
        });
        const payload = ticket.getPayload();
        if (
          !payload ||
          !payload.sub ||
          !payload.email ||
          !payload.email_verified
        ) {
          throw new UnauthorizedException(
            'فشل التحقق من بيانات توكن Google OAuth',
          );
        }
        return {
          googleId: payload.sub,
          email: payload.email.toLowerCase(),
          name: payload.name || payload.email.split('@')[0],
          picture: payload.picture,
        };
      } else {
        const response = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
        );
        if (!response.ok) {
          throw new UnauthorizedException(
            'توكن Google OAuth غير صالحة أو غير موثوقة من جوجل',
          );
        }
        const payload = await response.json();
        if (
          !payload.sub ||
          !payload.email ||
          payload.email_verified !== 'true'
        ) {
          throw new UnauthorizedException(
            'توكن Google OAuth لا تحتوي على بيانات مستخدم صالحة',
          );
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
      throw new UnauthorizedException(
        `فشل التحقق من كود OAuth من Google: ${e.message || e}`,
      );
    }
  }

  async googleAuth(dto: GoogleAuthDto, context: LoginContext = {}) {
    const startedAt = Date.now();
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
      select: { id: true, slug: true, name: true },
    });
    const tokenFingerprint = crypto
      .createHash('sha256')
      .update(dto.idToken)
      .digest('hex');
    const reservation = await this.reserveLoginAttempt({
      mode: 'google',
      identifierHash: this.hashLoginIdentity('google', tokenFingerprint),
      attemptedCode: null,
      accountId: null,
      institutionId: institution?.id ?? null,
      ip: context.ip,
      userAgent: context.userAgent,
    });
    if (reservation.locked || !institution) {
      await this.prisma.loginEvent.update({
        where: { id: reservation.id },
        data: {
          failureReason: reservation.locked
            ? 'rate_limited'
            : 'institution_not_found',
        },
      });
      await this.equalizeLoginResponse(startedAt);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    let googleData: GoogleIdentity;
    try {
      googleData = await this.verifyGoogleIdToken(dto.idToken);
    } catch {
      await this.prisma.loginEvent.update({
        where: { id: reservation.id },
        data: {
          failureReason: 'invalid_google_token',
        },
      });
      await this.equalizeLoginResponse(startedAt);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    const subjectHash = this.hashLoginIdentity('google', googleData.googleId);
    const subjectLocked = await this.bindGoogleAttemptToSubject(
      reservation.id,
      subjectHash,
    );

    const matchingUsers =
      !reservation.locked && institution
        ? await this.prisma.user.findMany({
            where: {
              institutionId: institution.id,
              googleId: googleData.googleId,
            },
            take: 2,
            select: {
              id: true,
              email: true,
              accountCode: true,
              passwordHash: true,
              name: true,
              role: true,
              status: true,
              googleId: true,
              avatarUrl: true,
              institutionId: true,
              departmentId: true,
              academicLevelId: true,
              mustChangePassword: true,
              tokenVersion: true,
              emailVerified: true,
            },
          })
        : [];
    const user = matchingUsers.length === 1 ? matchingUsers[0] : null;
    const accepted = Boolean(
      !subjectLocked &&
      institution &&
      user &&
      user.status === UserStatus.ACTIVE &&
      user.googleId === googleData.googleId &&
      (!dto.role || dto.role === user.role),
    );
    await this.prisma.loginEvent.update({
      where: { id: reservation.id },
      data: {
        accountId: user?.id ?? null,
        success: accepted,
        failureReason: subjectLocked
          ? 'rate_limited'
          : !institution
            ? 'institution_not_found'
            : !user
              ? 'linked_google_account_not_found_or_ambiguous'
              : !accepted
                ? 'account_inactive_or_wrong_type'
                : null,
      },
    });
    await this.equalizeLoginResponse(startedAt);
    if (!accepted || !user || !institution)
      throw new UnauthorizedException(INVALID_CREDENTIALS);

    if (this.otpLoginService) {
      return this.otpLoginService.loginResult(
        user as LoginAccount,
        institution,
        dto.deviceId,
        user.role === Role.ADMIN ? 'admin_email' : 'code',
        context,
      );
    }

    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
      tokenVersion: user.tokenVersion ?? 0,
      mustChangePassword: user.mustChangePassword,
    };

    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      mustChangePassword: user.mustChangePassword,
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
      throw new ConflictException(
        'حساب Google هذا مرتبط بالفعل بحساب آخر في النظام',
      );
    }

    const currentUser = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!currentUser) throw new NotFoundException('المستخدم غير موجود');
    if (currentUser.email.toLowerCase() !== googleData.email.toLowerCase()) {
      throw new BadRequestException(
        'يجب أن يطابق بريد Google البريد الشخصي المسجل بالحساب',
      );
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
