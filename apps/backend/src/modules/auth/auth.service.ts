import {
  Injectable,
  UnauthorizedException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  GoneException,
  Logger,
  Optional,
  ServiceUnavailableException,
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
  VerifyInstitutionRegistrationDto,
  ResendStudentRegistrationOtpDto,
  VerifyStudentRegistrationDto,
  ReapplyFacultyDto,
} from './dto/registration.dto';
import {
  SendOtpDto,
  VerifyOtpDto,
  GoogleAuthDto,
  LinkGoogleDto,
  LinkEmailDto,
  VerifyLinkEmailDto,
} from './dto/auth-expansion.dto';
import {
  FacultyNotificationEvent,
  Role,
  UserStatus,
  JoinRequestStatus,
  Prisma,
} from '@prisma/client';
import {
  ACCOUNT_CODE_REGEX,
  createAccountCodeWithRetry,
} from './account-code';
import { isStrongPassword } from './password-policy';
import { getAuthLimits } from './auth-limits';
import { OtpLoginService } from './otp-login.service';
import { getBcryptRounds } from '../../core/security/bcrypt-rounds';
import { hasPendingEmailVerification } from './email-verification-state';
import { OtpRateLimits } from './otp-rate-limits';
import {
  OtpSendLifecycleService,
  type OtpSendAttemptHandle,
  type OtpSendOutcome,
} from './otp-send-lifecycle';

const BCRYPT_ROUNDS = getBcryptRounds();
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(32).toString('hex'),
  BCRYPT_ROUNDS,
);

function sameRequestedIds(stored: unknown, requested?: string[]): boolean {
  const storedIds = Array.isArray(stored) ? [...stored].sort() : [];
  const requestedIds = [...(requested || [])].sort();
  return (
    storedIds.length === requestedIds.length &&
    storedIds.every((id, index) => id === requestedIds[index])
  );
}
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
  emailOtpHash?: string | null;
  emailOtpExpires?: Date | null;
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

/**
 * Deterministic transaction-scoped advisory-lock key for public registration.
 *
 * The two signed 32-bit values are the first eight bytes of SHA-256 over
 * `institutionId\0role\0scopeKey`. Collisions are theoretically possible
 * but can only cause conservative serialization of unrelated registrations;
 * they never widen tenant scope or allow two same-scope registrations through.
 */
function registrationLockKey(
  institutionId: string,
  role: Role,
  scopeKey: string,
): { key1: number; key2: number } {
  const digest = crypto
    .createHash('sha256')
    .update(`${institutionId}\u0000${role}\u0000${scopeKey}`)
    .digest();
  return { key1: digest.readInt32BE(0), key2: digest.readInt32BE(4) };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private emailService: EmailService,
    @Optional() private otpLoginService?: OtpLoginService,
    @Optional() private readonly otpLimits?: OtpRateLimits,
    @Optional() private readonly otpSend?: OtpSendLifecycleService,
  ) {}

  private otpRateLimits(): OtpRateLimits {
    // Tests and legacy callers may construct AuthService without DI; fall back
    // to the injected Prisma client so account-level limits are never skipped.
    return this.otpLimits ?? new OtpRateLimits(this.prisma);
  }

  private sendLifecycle(): OtpSendLifecycleService {
    return (
      this.otpSend ??
      new OtpSendLifecycleService(this.prisma, this.otpRateLimits())
    );
  }

  private assertOtpAttempts(
    purpose: Parameters<OtpRateLimits['assertVerificationAllowed']>[0],
    subject: string,
  ) {
    return this.otpRateLimits().assertVerificationAllowed(purpose, subject);
  }

  private clearOtpAttempts(
    purpose: Parameters<OtpRateLimits['clearVerification']>[0],
    subject: string,
  ) {
    return this.otpRateLimits().clearVerification(purpose, subject);
  }

  /**
   * Finalizes the owned attempt before any flow reacts to the SMTP outcome.
   * Definitive pre-send failures may run a conditional state cleanup; ambiguous
   * outcomes deliberately leave OTP/challenge state intact.
   */
  private async finishOwnedOtpSend(
    handle: OtpSendAttemptHandle,
    outcome: OtpSendOutcome,
    unavailableMessage: string,
    onDefinitiveFailure?: () => Promise<void>,
  ): Promise<void> {
    await this.sendLifecycle().finalize(handle, outcome);
    if (outcome === 'ACCEPTED') return;
    if (outcome === 'FAILED' && onDefinitiveFailure) {
      await onDefinitiveFailure();
    }
    throw new ServiceUnavailableException(unavailableMessage);
  }

  /**
   * Serializes registration work for one identity scope using a PostgreSQL
   * transaction-level advisory lock. The lock is taken on the transaction
   * client, so commit/rollback always releases it.
   */
  private async withRegistrationLock<T>(
    tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
    institutionId: string,
    role: Role,
    scopeKey: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const { key1, key2 } = registrationLockKey(
      institutionId,
      role,
      scopeKey,
    );
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${key1}, ${key2})`;
    return operation();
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
              emailOtpHash: true,
              emailOtpExpires: true,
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
      if (roleMatches) account = codeRecord.account;
    } else if (institution && !locked && input.mode === 'admin_email') {
      account = await this.prisma.user.findFirst({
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
          emailOtpHash: true,
          emailOtpExpires: true,
        },
      });
    }

    const passwordValid = await this.verifyPassword(
      input.password,
      account?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    const active = account?.status === UserStatus.ACTIVE;
    const pendingVerification = hasPendingEmailVerification(account);
    const accepted = Boolean(
      institution &&
        !locked &&
        account &&
        passwordValid &&
        active &&
        !pendingVerification,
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
              : pendingVerification
                ? 'email_verification_pending'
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
    const payload = {
      sub: account.id,
      email: account.email,
      role: account.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
      tokenVersion: account.tokenVersion ?? 0,
      mustChangePassword: account.mustChangePassword,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      mustChangePassword: account.mustChangePassword,
      user: {
        id: account.id,
        accountCode: account.accountCode,
        name: account.name,
        email: account.email,
        role: account.role,
        status: account.status,
        emailVerified: account.emailVerified ?? false,
        googleId: account.googleId,
        isGoogleLinked: !!account.googleId,
        avatarUrl: account.avatarUrl,
        institutionId: institution.id,
        institutionSlug: institution.slug,
        institutionName: institution.name,
        departmentId: account.departmentId,
        academicLevelId: account.academicLevelId,
      },
    };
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
      select: {
        id: true,
        institutionId: true,
        passwordHash: true,
        tokenVersion: true,
      },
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
        await tx.trustedDevice.updateMany({
          where: {
            accountId: user.id,
            institutionId: user.institutionId,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
      }
      return changed;
    };
    const result =
      this.otpLoginService && typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction(persistPasswordChange, {
            maxWait: 30000,
            timeout: 30000,
          })
        : await persistPasswordChange(this.prisma as any);
    if (result.count !== 1)
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    if (
      this.otpLoginService &&
      typeof this.prisma.$transaction !== 'function'
    ) {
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
    this.assertSelfRegistrationEnabled();

    if (!/^[a-z0-9][a-z0-9-]{2,47}$/.test(dto.institutionSlug)) {
      throw new BadRequestException(
        'معرف المؤسسة يجب أن يتكون من 3 إلى 48 حرفاً لاتينياً صغيراً أو رقماً أو شرطة.',
      );
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{2,47}$/.test(dto.institutionCode)) {
      throw new BadRequestException(
        'كود المؤسسة يجب أن يتكون من 3 إلى 48 حرفاً كبيراً أو رقماً أو شرطة أو شرطة سفلية.',
      );
    }
    if (!isStrongPassword(dto.adminPassword)) {
      throw new BadRequestException('كلمة مرور المسؤول لا تستوفي السياسة.');
    }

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
    // BK-02: do NOT reveal whether an ADMIN email exists before email-ownership
    // proof. Unified generic response; no new institution/admin is created for
    // an already-registered admin; no duplicate admin; safe recovery happens
    // via OTP verification/resend on the existing account, not a new record.
    if (existingAdmin) {
      return {
        success: true,
        message:
          'إذا كان البريد صالحاً، سيتم إرسال رمز تحقق إليك. تحقق من بريدك لاستكمال التسجيل.',
        requiresEmailVerification: true,
      };
    }

    const passwordHash = await bcrypt.hash(dto.adminPassword, BCRYPT_ROUNDS);
    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);
    const otpExpires = new Date(Date.now() + 10 * 60 * 1000);

    let result!: { institution: any; adminUser: any };
    try {
      const handle = await this.sendLifecycle().begin({
        purpose: 'institution-registration',
        subject: normalizedAdminEmail,
        recipient: normalizedAdminEmail,
        reservedBy: 'auth-service',
        idempotencyKey: crypto.randomUUID(),
        persist: async (tx) => {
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
              status: UserStatus.PENDING_APPROVAL,
              emailVerified: false,
              emailOtpHash: otpHash,
              emailOtpExpires: otpExpires,
              institutionId: institution.id,
            },
          });
          result = { institution, adminUser };
        },
      });

      const outcome = await this.emailService.sendOtpEmail(
        normalizedAdminEmail,
        otp,
        dto.adminName,
        handle,
      );
      await this.finishOwnedOtpSend(
        handle,
        outcome,
        'تعذر إرسال رمز تحقق؛ حاول مرة أخرى لاحقًا',
      );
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

    return {
      message:
        'تم إنشاء طلب المؤسسة. فعّل حساب المسؤول برمز البريد قبل تسجيل الدخول.',
      requiresEmailVerification: true,
      email: normalizedAdminEmail,
      user: {
        id: result.adminUser.id,
        name: result.adminUser.name,
        email: result.adminUser.email,
        role: result.adminUser.role,
        status: result.adminUser.status,
        institutionId: result.institution.id,
        institutionSlug: result.institution.slug,
        institutionName: result.institution.name,
      },
    };
  }

  async verifyInstitutionRegistration(
    dto: VerifyInstitutionRegistrationDto,
    _context: LoginContext = {},
  ) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const admin = await this.prisma.user.findFirst({
      where: {
        email: { equals: normalizedEmail, mode: 'insensitive' },
        role: Role.ADMIN,
        status: UserStatus.PENDING_APPROVAL,
      },
      include: { institution: true },
    });

    if (
      !admin ||
      !admin.emailOtpHash ||
      !admin.emailOtpExpires ||
      admin.emailOtpExpires.getTime() <= Date.now()
    ) {
      throw new BadRequestException('رمز التفعيل غير صالح أو منتهي الصلاحية.');
    }

    const failureWindow = new Date(Date.now() - 15 * 60 * 1000);
    const failedAttempts = await this.prisma.accountAuditLog.count({
      where: {
        targetAccountId: admin.id,
        action: 'INSTITUTION_REGISTRATION_OTP_FAILED',
        createdAt: { gte: failureWindow },
      },
    });
    if (failedAttempts >= 5) {
      throw new ForbiddenException(
        'تجاوزت عدد محاولات التفعيل المسموح بها. اطلب إعادة إرسال الرمز.',
      );
    }

    await this.assertOtpAttempts('institution-registration', normalizedEmail);

    const matches = await bcrypt.compare(dto.code, admin.emailOtpHash);
    if (!matches) {
      await this.prisma.accountAuditLog.create({
        data: {
          institutionId: admin.institutionId,
          actorId: admin.id,
          targetAccountId: admin.id,
          action: 'INSTITUTION_REGISTRATION_OTP_FAILED',
        },
      });
      throw new UnauthorizedException('رمز التفعيل غير صحيح.');
    }

    // Recheck expiry at commit time. The pre-read timestamp above is not
    // sufficient because bcrypt comparison and rate limiting are asynchronous.
    const verificationTime = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.user.updateMany({
        where: {
          id: admin.id,
          institutionId: admin.institutionId,
          role: Role.ADMIN,
          status: UserStatus.PENDING_APPROVAL,
          emailVerified: false,
          emailOtpHash: admin.emailOtpHash,
          emailOtpExpires: { gt: verificationTime },
          tokenVersion: admin.tokenVersion,
        },
        data: {
          status: UserStatus.ACTIVE,
          emailVerified: true,
          emailOtpHash: null,
          emailOtpExpires: null,
          tokenVersion: { increment: 1 },
        },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('رمز التفعيل غير صالح أو منتهي الصلاحية.');
      }
      const user = await tx.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      await tx.accountAuditLog.create({
        data: {
          institutionId: admin.institutionId,
          actorId: admin.id,
          targetAccountId: admin.id,
          action: 'INSTITUTION_REGISTRATION_VERIFIED',
        },
      });
      return user;
    });
    // Counter cleanup is abuse control, not authorization. A cleanup failure
    // must not turn an already committed verification into a false failure or
    // make the consumed OTP reusable.
    try {
      await this.clearOtpAttempts('institution-registration', normalizedEmail);
    } catch (error) {
      this.logger.warn(
        `Institution registration verification counter cleanup failed for account ${admin.id}: ${String(error)}`,
      );
    }

    const payload = {
      sub: updated.id,
      email: updated.email,
      role: updated.role,
      institutionId: admin.institutionId,
      institutionSlug: admin.institution.slug,
      tokenVersion: updated.tokenVersion ?? 0,
      mustChangePassword: updated.mustChangePassword,
    };

    return {
      message: 'تم تفعيل المؤسسة وحساب المسؤول بنجاح.',
      accessToken: this.jwtService.sign(payload),
      user: {
        id: updated.id,
        accountCode: updated.accountCode,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        status: updated.status,
        emailVerified: updated.emailVerified,
        googleId: updated.googleId,
        isGoogleLinked: !!updated.googleId,
        avatarUrl: updated.avatarUrl,
        institutionId: admin.institutionId,
        institutionSlug: admin.institution.slug,
        institutionName: admin.institution.name,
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

    const normalizedEmail = dto.email.trim().toLowerCase();
    if (!isStrongPassword(dto.password)) {
      throw new BadRequestException('كلمة المرور لا تستوفي السياسة الأمنية.');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    let result: {
      facultyUser: any;
      joinRequest: any;
      replayed: boolean;
    };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        return this.withRegistrationLock(
          tx,
          institution.id,
          Role.FACULTY,
          dto.idempotencyKey,
          async () => {
            const existingRequest = await tx.facultyJoinRequest.findFirst({
              where: {
                institutionId: institution.id,
                idempotencyKey: dto.idempotencyKey,
              },
            });
            if (existingRequest) {
              const existingUser = await tx.user.findFirst({
                where: {
                  id: existingRequest.facultyId,
                  institutionId: institution.id,
                  role: Role.FACULTY,
                },
              });
              if (!existingUser) {
                throw new ConflictException(
                  'مفتاح الطلب مرتبط بطلب غير صالح لهذه المؤسسة',
                );
              }
              const samePassword = await bcrypt.compare(
                dto.password,
                existingUser.passwordHash,
              );
              if (
                existingUser.name !== dto.name ||
                existingUser.email?.trim().toLowerCase() !== normalizedEmail ||
                !samePassword ||
                !sameRequestedIds(
                  existingRequest.requestedDepartmentIds,
                  dto.requestedDepartmentIds,
                ) ||
                !sameRequestedIds(
                  existingRequest.requestedAcademicLevelIds,
                  dto.requestedAcademicLevelIds,
                ) ||
                !sameRequestedIds(
                  existingRequest.requestedCourseIds,
                  dto.requestedCourseIds,
                )
              ) {
                throw new ConflictException(
                  'مفتاح الطلب مستخدم مع بيانات مختلفة',
                );
              }
              return {
                facultyUser: existingUser,
                joinRequest: existingRequest,
                replayed: true,
              };
            }

            const created = await tx.user.create({
              data: {
                name: dto.name,
                email: normalizedEmail,
                accountCode: null,
                passwordHash,
                role: Role.FACULTY,
                status: UserStatus.PENDING_APPROVAL,
                emailVerified: false,
                institutionId: institution.id,
              },
            });
            const code = await createAccountCodeWithRetry(tx, {
              accountType: 'faculty',
              accountId: created.id,
              institutionId: institution.id,
            });
            await tx.user.update({
              where: { id: created.id },
              data: { accountCode: code.code },
            });
            const facultyUser = { ...created, accountCode: code.code };
            const joinRequest = await tx.facultyJoinRequest.create({
              data: {
                facultyId: created.id,
                institutionId: institution.id,
                status: JoinRequestStatus.PENDING,
                idempotencyKey: dto.idempotencyKey,
                requestedDepartmentIds: dto.requestedDepartmentIds || [],
                requestedAcademicLevelIds:
                  dto.requestedAcademicLevelIds || [],
                requestedCourseIds: dto.requestedCourseIds || [],
              },
            });
            await tx.notificationOutbox.create({
              data: {
                institutionId: institution.id,
                targetAccountId: created.id,
                eventType: FacultyNotificationEvent.SUBMISSION,
                destination: normalizedEmail,
                payload: {
                  facultyName: dto.name,
                  institutionName: institution.name,
                },
                idempotencyKey: `faculty:${joinRequest.id}:SUBMISSION`,
              },
            });
            return { facultyUser, joinRequest, replayed: false };
          },
        );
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

    return {
      success: true,
      message: result.replayed
        ? 'تم استلام هذا الطلب مسبقاً وهو محفوظ لدى المؤسسة'
        : 'تم تقديم طلب الانضمام لعضو هيئة التدريس بنجاح، وهو قيد المراجعة والموافقة من قبل إدارة المؤسسة',
      facultyId: result.facultyUser.id,
      accountCode: result.facultyUser.accountCode,
      requestId: result.joinRequest.id,
      status: result.facultyUser.status,
      replayed: result.replayed,
    };
  }

  async reapplyFaculty(dto: ReapplyFacultyDto) {
    this.assertSelfRegistrationEnabled();
    const institution = await this.prisma.institution.findUnique({
      where: { slug: dto.institutionSlug },
      select: { id: true, name: true },
    });
    if (!institution) {
      throw new NotFoundException('المؤسسة التعليمية غير موجودة');
    }

    const normalizedCode = dto.accountCode.trim().toUpperCase();
    const faculty = await this.prisma.user.findFirst({
      where: {
        accountCode: { equals: normalizedCode, mode: 'insensitive' },
        institutionId: institution.id,
        role: Role.FACULTY,
      },
      select: {
        id: true,
        accountCode: true,
        email: true,
        name: true,
        passwordHash: true,
        status: true,
        tokenVersion: true,
        institutionId: true,
      },
    });
    const passwordMatches = await bcrypt.compare(
      dto.password,
      faculty?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!faculty || !passwordMatches) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const result = await this.prisma.$transaction(async (tx) =>
      this.withRegistrationLock(
        tx,
        institution.id,
        Role.FACULTY,
        faculty.id,
        async () => {
          const existingRequest = await tx.facultyJoinRequest.findFirst({
            where: {
              institutionId: institution.id,
              idempotencyKey: dto.idempotencyKey,
            },
          });
          if (existingRequest) {
            if (existingRequest.facultyId !== faculty.id) {
              throw new ConflictException(
                'مفتاح الطلب مستخدم لطلب آخر',
              );
            }
            if (
              !sameRequestedIds(
                existingRequest.requestedDepartmentIds,
                dto.requestedDepartmentIds,
              ) ||
              !sameRequestedIds(
                existingRequest.requestedAcademicLevelIds,
                dto.requestedAcademicLevelIds,
              ) ||
              !sameRequestedIds(
                existingRequest.requestedCourseIds,
                dto.requestedCourseIds,
              )
            ) {
              throw new ConflictException(
                'مفتاح الطلب مستخدم مع بيانات مختلفة',
              );
            }
            const currentFaculty = await tx.user.findFirstOrThrow({
              where: {
                id: faculty.id,
                institutionId: institution.id,
                role: Role.FACULTY,
              },
              select: { status: true },
            });
            return {
              request: existingRequest,
              replayed: true,
              status: currentFaculty.status,
            };
          }

          const latestRequest = await tx.facultyJoinRequest.findFirst({
            where: { facultyId: faculty.id, institutionId: institution.id },
            orderBy: { createdAt: 'desc' },
          });
          if (
            faculty.status !== UserStatus.INACTIVE ||
            latestRequest?.status !== JoinRequestStatus.REJECTED
          ) {
            throw new ConflictException(
              'إعادة التقديم متاحة للحسابات المرفوضة فقط',
            );
          }

          const transitioned = await tx.user.updateMany({
            where: {
              id: faculty.id,
              institutionId: institution.id,
              role: Role.FACULTY,
              status: UserStatus.INACTIVE,
              tokenVersion: faculty.tokenVersion,
            },
            data: {
              status: UserStatus.PENDING_APPROVAL,
              tokenVersion: { increment: 1 },
            },
          });
          if (transitioned.count !== 1) {
            throw new ConflictException(
              'تغيرت حالة الحساب؛ حدّث الصفحة ثم أعد المحاولة',
            );
          }

          const request = await tx.facultyJoinRequest.create({
            data: {
              facultyId: faculty.id,
              institutionId: institution.id,
              status: JoinRequestStatus.PENDING,
              idempotencyKey: dto.idempotencyKey,
              requestedDepartmentIds: dto.requestedDepartmentIds || [],
              requestedAcademicLevelIds:
                dto.requestedAcademicLevelIds || [],
              requestedCourseIds: dto.requestedCourseIds || [],
            },
          });
          await tx.notificationOutbox.create({
            data: {
              institutionId: institution.id,
              targetAccountId: faculty.id,
              eventType: FacultyNotificationEvent.REAPPLICATION,
              destination: faculty.email,
              payload: {
                facultyName: faculty.name,
                institutionName: institution.name,
              },
              idempotencyKey: `faculty:${request.id}:REAPPLICATION`,
            },
          });
          return {
            request,
            replayed: false,
            status: UserStatus.PENDING_APPROVAL,
          };
        },
      ),
    );

    return {
      success: true,
      facultyId: faculty.id,
      accountCode: faculty.accountCode,
      requestId: result.request.id,
      status: result.status,
      replayed: result.replayed,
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
    if (!isStrongPassword(dto.password)) {
      throw new BadRequestException('كلمة المرور لا تستوفي السياسة الأمنية.');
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

    const normalizedEmail = dto.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);
    const otpExpires = new Date(Date.now() + 10 * 60 * 1000);
    let studentUser!: {
      id: string;
      accountCode: string | null;
      name: string;
      email: string;
      role: Role;
      status: UserStatus;
      emailVerified: boolean;
      googleId?: string | null;
      avatarUrl?: string | null;
      institutionId: string;
      departmentId: string | null;
      academicLevelId: string | null;
    };
    // TASK-1D-R3: make `student.id` KNOWN before `OtpSendLifecycle.begin`.
    // Create the account + OTP state atomically first (`withRegistrationLock`
    // + `@unique` accountCode + P2002; NOT `@unique email`); then create the
    // OTP send attempt with `subject = student.id`, `recipient = email`
    // (email is recipient-only, NOT account identity). No external email
    // inside the DB transaction. Unified `registrationReference = student.id`.
    // BK-02′ shared personal email NOT reverted; no pre-OTP `409`.
    let handle!: Awaited<ReturnType<OtpSendLifecycleService['begin']>>;
    try {
      studentUser = await this.prisma.$transaction(async (tx) =>
        this.withRegistrationLock(
          tx,
          institution.id,
          Role.STUDENT,
          normalizedEmail,
          async () => {
            const created = await tx.user.create({
              data: {
                name: dto.name,
                email: normalizedEmail,
                passwordHash,
                role: Role.STUDENT,
                accountCode: null,
                status: UserStatus.ACTIVE,
                emailVerified: false,
                emailOtpHash: otpHash,
                emailOtpExpires: otpExpires,
                institutionId: institution.id,
                departmentId: department.id,
                academicLevelId: academicLevel.id,
              },
            });
            const code = await createAccountCodeWithRetry(tx, {
              accountType: 'student',
              accountId: created.id,
              institutionId: institution.id,
            });
            await tx.user.update({
              where: { id: created.id },
              data: { accountCode: code.code },
            });
            return { ...created, accountCode: code.code };
          },
        ),
      );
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

    // `student.id` is now known. Unified subject across register + resend + verify.
    // Account `@transaction` has committed before OTP reservation. If `begin`
    // rejects or its reservation `@transaction` rolls back, no external email
    // is attempted and no OTP is represented as sent. The committed,
    // unverified account remains; rethrow with exact account-specific reference
    // so caller can use existing resend recovery, never re-register.
    try {
      handle = await this.sendLifecycle().begin({
        purpose: 'student-registration',
        subject: studentUser.id,
        recipient: normalizedEmail,
        reservedBy: 'auth-service',
        idempotencyKey: crypto.randomUUID(),
      });
    } catch (error: any) {
      this.logger.warn(
        `Student registration OTP reservation failed for account ${studentUser.id}; no email attempted.`,
      );
      const recoveryError =
        error instanceof Error
          ? error
          : new ServiceUnavailableException(
              'تعذر تجهيز رمز التحقق؛ استخدم إعادة إرسال الرمز.',
            );
      Object.assign(recoveryError, {
        registrationReference: studentUser.id,
        otpReservationFailed: true,
        emailDelivery: 'failed',
        recovery: 'resend',
      });
      throw recoveryError;
    }

    let emailDelivery: 'sent' | 'failed' | 'rate_limited' = 'sent';
    try {
      const outcome = await this.emailService.sendOtpEmail(
        normalizedEmail,
        otp,
        dto.name,
        handle,
      );
      await this.sendLifecycle().finalize(handle, outcome);
      if (outcome !== 'ACCEPTED') {
        emailDelivery = 'failed';
        this.logger.warn(
          `Student registration OTP send outcome=${outcome} for account ${studentUser.id}.`,
        );
      }
    } catch (error: any) {
      emailDelivery = 'rate_limited';
      this.logger.warn(
        `Student registration OTP send was not authorized for account ${studentUser.id}.`,
      );
      if (error instanceof ServiceUnavailableException) {
        emailDelivery = 'failed';
      }
    }

    // No access token until the email OTP is verified.
    return {
      message:
        emailDelivery === 'sent'
          ? 'تم إنشاء حساب الطالب. فعّل البريد الإلكتروني برمز التحقق قبل تسجيل الدخول.'
          : emailDelivery === 'failed'
            ? 'تم إنشاء حساب الطالب. تعذر إرسال رسالة التحقق؛ استخدم إعادة إرسال الرمز.'
            : 'تم إنشاء حساب الطالب. تعذر إرسال رسالة التحقق حالياً؛ أعد المحاولة لاحقاً.',
      requiresEmailVerification: true,
      emailDelivery,
      email: normalizedEmail,
      // TASK-1D-R1: safe, unguessable registration reference for THIS
      // independent account. Client uses it in verify + resend; OTP bound to
      // this account, not just shared personal email. No JWT before verify.
      registrationReference: studentUser.id,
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

  async resendStudentRegistrationOtp(dto: ResendStudentRegistrationOtpDto) {
    this.assertSelfRegistrationEnabled();
    const email = dto.email.trim().toLowerCase();
    const genericResponse = {
      success: true,
      message: 'إذا كان الحساب بانتظار التحقق، تم إرسال رمز جديد.',
    };
    const institution = dto.institutionSlug
      ? await this.prisma.institution.findUnique({
          where: { slug: dto.institutionSlug },
          select: { id: true },
        })
      : null;
    if (dto.institutionSlug && !institution) return genericResponse;
    // TASK-1D-R1: prefer safe `registrationReference` for THIS account.
    let student: { id: string; name: string; emailOtpHash: string | null } | null = null;
    if (dto.registrationReference) {
      const ref = await this.prisma.user.findUnique({
        where: { id: dto.registrationReference },
        select: { id: true, name: true, emailOtpHash: true, email: true, role: true, emailVerified: true, institutionId: true },
      });
      if (
        ref &&
        ref.role === Role.STUDENT &&
        !ref.emailVerified &&
        ref.email.trim().toLowerCase() === email &&
        (!institution || ref.institutionId === institution.id)
      ) {
        student = { id: ref.id, name: ref.name, emailOtpHash: ref.emailOtpHash };
      }
    } else {
      const matches = await this.prisma.user.findMany({
        where: {
          email: { equals: email, mode: 'insensitive' },
          role: Role.STUDENT,
          emailVerified: false,
          ...(institution ? { institutionId: institution.id } : {}),
        },
        select: { id: true, name: true, emailOtpHash: true },
        take: 2,
      });
      // Email is not globally unique. Never choose an arbitrary account when a
      // challenge is addressed only by email.
      if (matches.length === 1) student = matches[0];
    }
    if (!student) return genericResponse;

    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const handle = await this.sendLifecycle().begin({
      purpose: 'student-registration',
      subject: student.id, // TASK-1D-R2: OTP send identity per account, not shared email
      recipient: email,
      reservedBy: 'auth-service',
      idempotencyKey: crypto.randomUUID(),
      persist: async (tx) => {
        // Conditional on the hash observed before authorization. A newer
        // challenge cannot be overwritten by this attempt.
        const updated = await tx.user.updateMany({
          where: {
            id: student.id,
            emailVerified: false,
            emailOtpHash: student.emailOtpHash,
          },
          data: { emailOtpHash: otpHash, emailOtpExpires: expiresAt },
        });
        if (updated.count !== 1) {
          throw new ConflictException(
            'تعذر إعادة إرسال الرمز؛ تم تحديث حالة الحساب بالفعل',
          );
        }
      },
    });

    const outcome = await this.emailService.sendOtpEmail(
      email,
      otp,
      student.name,
      handle,
    );
    await this.finishOwnedOtpSend(
      handle,
      outcome,
      'تعذر إرسال رمز التحقق؛ حاول مرة أخرى لاحقًا',
      async () => {
        await this.prisma.user.updateMany({
          where: { id: student.id, emailOtpHash: otpHash },
          data: { emailOtpHash: null, emailOtpExpires: null },
        });
      },
    );

    return {
      success: true,
      message: 'تم إرسال رمز تحقق جديد إلى البريد الإلكتروني',
    };
  }

  async verifyStudentRegistration(dto: VerifyStudentRegistrationDto) {
    this.assertSelfRegistrationEnabled();
    const email = dto.email.trim().toLowerCase();
    const institution = dto.institutionSlug
      ? await this.prisma.institution.findUnique({
          where: { slug: dto.institutionSlug },
          select: { id: true },
        })
      : null;
    if (dto.institutionSlug && !institution) {
      throw new BadRequestException('رمز التحقق غير صالح أو منتهي الصلاحية.');
    }
    // TASK-1D-R1: bind verification to a specific independent account.
    // `registrationReference` (safe ref returned at register) targets THIS
    // student; never `findFirst` by shared personal email; not random.
    let student: any;
    if (dto.registrationReference) {
      const ref = await this.prisma.user.findUnique({
        where: { id: dto.registrationReference },
        include: { institution: true },
      });
      if (
        !ref ||
        ref.role !== Role.STUDENT ||
        ref.emailVerified ||
        ref.email.trim().toLowerCase() !== email ||
        (institution && ref.institutionId !== institution.id)
      ) {
        throw new BadRequestException('رمز التحقق غير صالح أو منتهي الصلاحية.');
      }
      student = ref;
    } else {
      // Legacy without reference: only proceed if exactly one unambiguous
      // match; NEVER pick an arbitrary account on shared personal email.
      const matches = await this.prisma.user.findMany({
        where: {
          email: { equals: email, mode: 'insensitive' },
          role: Role.STUDENT,
          emailVerified: false,
          ...(institution ? { institutionId: institution.id } : {}),
        },
        include: { institution: true },
        take: 2,
      });
      if (matches.length !== 1) {
        throw new BadRequestException('رمز التحقق غير صالح أو منتهي الصلاحية.');
      }
      student = matches[0];
    }
    if (
      !student.emailOtpHash ||
      !student.emailOtpExpires ||
      student.emailOtpExpires.getTime() <= Date.now()
    ) {
      throw new BadRequestException('رمز التحقق غير صالح أو منتهي الصلاحية.');
    }

    const failureWindow = new Date(Date.now() - 15 * 60 * 1000);
    const failedAttempts = await this.prisma.accountAuditLog.count({
      where: {
        institutionId: student.institutionId,
        targetAccountId: student.id,
        action: 'STUDENT_REGISTRATION_OTP_FAILED',
        createdAt: { gte: failureWindow },
      },
    });
    if (failedAttempts >= 5) {
      throw new ForbiddenException(
        'تجاوزت عدد محاولات التحقق المسموح بها. اطلب رمزاً جديداً.',
      );
    }

    await this.assertOtpAttempts('student-registration', dto.registrationReference ?? email);

    if (!(await bcrypt.compare(dto.code, student.emailOtpHash))) {
      await this.prisma.accountAuditLog.create({
        data: {
          institutionId: student.institutionId,
          actorId: student.id,
          targetAccountId: student.id,
          action: 'STUDENT_REGISTRATION_OTP_FAILED',
        },
      });
      throw new UnauthorizedException('رمز التحقق غير صحيح.');
    }

    // Recheck expiry at commit time against the exact hash observed by bcrypt.
    // A resend that replaced that hash invalidates this request atomically.
    const verificationTime = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.user.updateMany({
        where: {
          id: student.id,
          institutionId: student.institutionId,
          role: Role.STUDENT,
          emailVerified: false,
          emailOtpHash: student.emailOtpHash,
          emailOtpExpires: { gt: verificationTime },
          tokenVersion: student.tokenVersion,
        },
        data: {
          emailVerified: true,
          emailOtpHash: null,
          emailOtpExpires: null,
          tokenVersion: { increment: 1 },
        },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('رمز التحقق غير صالح أو منتهي الصلاحية.');
      }
      const user = await tx.user.findUniqueOrThrow({
        where: { id: student.id },
      });
      await tx.accountAuditLog.create({
        data: {
          institutionId: student.institutionId,
          actorId: student.id,
          targetAccountId: student.id,
          action: 'STUDENT_REGISTRATION_VERIFIED',
        },
      });
      return user;
    });
    // Counter cleanup is abuse control, not authorization. A cleanup failure
    // must not turn an already committed verification into a false failure or
    // make the consumed OTP reusable.
    try {
      await this.clearOtpAttempts('student-registration', dto.registrationReference ?? email);
    } catch (error) {
      this.logger.warn(
        `Student registration verification counter cleanup failed for account ${student.id}: ${String(error)}`,
      );
    }

    const payload = {
      sub: updated.id,
      email: updated.email,
      role: updated.role,
      institutionId: student.institutionId,
      institutionSlug: student.institution.slug,
      tokenVersion: updated.tokenVersion ?? 0,
      mustChangePassword: updated.mustChangePassword,
    };

    return {
      message: 'تم توثيق البريد الإلكتروني بنجاح.',
      accessToken: this.jwtService.sign(payload),
      emailVerified: true,
      user: {
        id: updated.id,
        accountCode: updated.accountCode,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        status: updated.status,
        emailVerified: updated.emailVerified,
        institutionId: student.institutionId,
        institutionSlug: student.institution.slug,
      },
    };
  }

  /**
   * The compatibility route is retired: it minted a full session for an
   * unverified account and created login identifiers outside the canonical
   * account_codes table. Clients must use the explicit registration flows.
   */
  async register(_dto: RegisterDto): Promise<never> {
    this.assertSelfRegistrationEnabled();
    throw new GoneException(
      'استخدم /auth/register/student أو /auth/register/faculty',
    );
  }

  // --- Email Verification (OTP) Methods ---

  async sendOtp(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('المستخدم غير مسجل بهذه المؤسسة التعليمية');
    }

    const subject = `${user.institutionId}:${user.id}`;
    const otpNumber = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otpNumber, BCRYPT_ROUNDS);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes expiry

    const handle = await this.sendLifecycle().begin({
      purpose: 'email',
      subject,
      recipient: user.email,
      reservedBy: 'auth-service',
      idempotencyKey: crypto.randomUUID(),
      persist: async (tx) => {
        const updated = await tx.user.updateMany({
          where: {
            id: user.id,
            emailOtpHash: user.emailOtpHash,
            emailOtpExpires: user.emailOtpExpires,
          },
          data: { emailOtpHash: otpHash, emailOtpExpires: expiresAt },
        });
        if (updated.count !== 1) {
          throw new ConflictException(
            'تعذر إرسال الرمز؛ تم تحديث حالة التحقق بالفعل',
          );
        }
      },
    });

    const outcome = await this.emailService.sendOtpEmail(
      user.email,
      otpNumber,
      user.name,
      handle,
    );
    await this.finishOwnedOtpSend(
      handle,
      outcome,
      'تعذر إرسال رمز التحقق؛ حاول مرة أخرى لاحقًا',
      async () => {
        await this.prisma.user.updateMany({
          where: { id: user.id, emailOtpHash: otpHash },
          data: { emailOtpHash: null, emailOtpExpires: null },
        });
      },
    );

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

    const subject = `${user.institutionId}:${user.id}`;
    await this.assertOtpAttempts('email', subject);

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
    await this.clearOtpAttempts('email', subject);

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

    const subject = `${user.institutionId}:${user.id}:${email}`;
    const otp = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const handle = await this.sendLifecycle().begin({
      purpose: 'institutional-email',
      subject,
      recipient: email,
      reservedBy: 'auth-service',
      idempotencyKey: crypto.randomUUID(),
      persist: async (tx) => {
        const updated = await tx.user.updateMany({
          where: {
            id: user.id,
            institutionalEmailPending: user.institutionalEmailPending,
            institutionalEmailOtpHash: user.institutionalEmailOtpHash,
            institutionalEmailOtpExpires: user.institutionalEmailOtpExpires,
          },
          data: {
            institutionalEmailPending: email,
            institutionalEmailOtpHash: otpHash,
            institutionalEmailOtpExpires: expiresAt,
          },
        });
        if (updated.count !== 1) {
          throw new ConflictException(
            'تعذر إرسال الرمز؛ تم تحديث حالة البريد الجامعي بالفعل',
          );
        }
      },
    });

    const outcome = await this.emailService.sendOtpEmail(
      email,
      otp,
      user.name,
      handle,
    );
    await this.finishOwnedOtpSend(
      handle,
      outcome,
      'تعذر إرسال رمز التحقق؛ حاول مرة أخرى لاحقًا',
      async () => {
        await this.prisma.user.updateMany({
          where: {
            id: user.id,
            institutionalEmailPending: email,
            institutionalEmailOtpHash: otpHash,
          },
          data: {
            institutionalEmailPending: null,
            institutionalEmailOtpHash: null,
            institutionalEmailOtpExpires: null,
          },
        });
      },
    );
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

    const subject = `${user.institutionId}:${user.id}:${email}`;
    await this.assertOtpAttempts('institutional-email', subject);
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
      await this.clearOtpAttempts('institutional-email', subject);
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
    const subject = `${user.institutionId}:${email}`;
    const otp = crypto.randomInt(100000, 999999).toString();
    const otpHash = await bcrypt.hash(otp, BCRYPT_ROUNDS);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const handle = await this.sendLifecycle().begin({
      purpose: 'organization-email',
      subject,
      recipient: email,
      reservedBy: 'auth-service',
      idempotencyKey: crypto.randomUUID(),
      persist: async (tx) => {
        const updated = await tx.institution.updateMany({
          where: {
            id: user.institutionId,
            organizationEmailPending: user.institution.organizationEmailPending,
            organizationEmailOtpHash: user.institution.organizationEmailOtpHash,
            organizationEmailOtpExpires: user.institution.organizationEmailOtpExpires,
          },
          data: {
            organizationEmailPending: email,
            organizationEmailOtpHash: otpHash,
            organizationEmailOtpExpires: expiresAt,
          },
        });
        if (updated.count !== 1) {
          throw new ConflictException(
            'تعذر إرسال الرمز؛ تم تحديث حالة بريد المؤسسة بالفعل',
          );
        }
      },
    });

    const outcome = await this.emailService.sendOtpEmail(
      email,
      otp,
      user.institution.name,
      handle,
    );
    await this.finishOwnedOtpSend(
      handle,
      outcome,
      'تعذر إرسال رمز التحقق؛ حاول مرة أخرى لاحقًا',
      async () => {
        await this.prisma.institution.updateMany({
          where: {
            id: user.institutionId,
            organizationEmailPending: email,
            organizationEmailOtpHash: otpHash,
          },
          data: {
            organizationEmailPending: null,
            organizationEmailOtpHash: null,
            organizationEmailOtpExpires: null,
          },
        });
      },
    );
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
    // Service-boundary tenant isolation; no caller-supplied institution ID.
    if (user.institutionId !== institution.id) {
      throw new BadRequestException('تم رفض الوصول خارج المؤسسة');
    }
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

    const subject = `${user.institutionId}:${email}`;
    await this.assertOtpAttempts('organization-email', subject);
    if (!(await bcrypt.compare(dto.otp, institution.organizationEmailOtpHash)))
      throw new BadRequestException('رمز التحقق غير صحيح');
    try {
      // `@transaction`: recheck conflict + consume OTP + update institution +
      // durable audit atomically. `organizationEmail @unique`, `P2002`, stable
      // `institution.id`; no tenant change; `@Matches(/^\d{6}$/)`, `@IsNotEmpty`.
      await this.prisma.$transaction(async (tx) => {
        const conflict = await tx.institution.findFirst({
          where: {
            id: { not: institution.id },
            organizationEmail: { equals: email, mode: 'insensitive' },
          },
          select: { id: true },
        });
        if (conflict) {
          throw new ConflictException('هذا البريد مرتبط بمؤسسة أخرى');
        }

        const previousOrganizationEmail = institution.organizationEmail;
        const consumed = await tx.institution.updateMany({
          where: {
            id: institution.id,
            organizationEmailPending: email,
            organizationEmailOtpHash: institution.organizationEmailOtpHash,
            organizationEmailOtpExpires: { gt: new Date() },
          },
          data: {
            organizationEmail: email,
            organizationEmailVerified: true,
            organizationEmailPending: null,
            organizationEmailOtpHash: null,
            organizationEmailOtpExpires: null,
          },
        });
        if (consumed.count !== 1) {
          throw new ConflictException(
            'تم استخدام الرمز أو تغييرت حالة بريد المؤسسة؛ اطلب رمزاً جديداً',
          );
        }

        await tx.institutionAuditLog.create({
          data: {
            institutionId: institution.id,
            actorId: user.id,
            action: 'ORGANIZATION_EMAIL_CHANGED',
            previousValue: previousOrganizationEmail,
            newValue: email,
            result: 'SUCCESS',
            metadata: {
              field: 'organizationEmail',
              institutionSlug: institution.slug,
            },
          },
        });
      });
      await this.clearOtpAttempts('organization-email', subject);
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
    const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!googleClientId || googleClientId.startsWith('replace-')) {
      // Never fall back to Google tokeninfo: it does not bind the ID token to
      // this application's audience and would accept tokens for other clients.
      throw new UnauthorizedException(
        'Google login is not configured. GOOGLE_CLIENT_ID is required.',
      );
    }

    try {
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
        !payload.email_verified ||
        payload.aud !== googleClientId ||
        (payload.iss !== 'accounts.google.com' &&
          payload.iss !== 'https://accounts.google.com')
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
    } catch (e: any) {
      if (e instanceof UnauthorizedException) throw e;
      throw new UnauthorizedException(
        'فشل التحقق من بيانات توكن Google OAuth',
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
              emailOtpHash: true,
              emailOtpExpires: true,
            },
          })
        : [];
    const user = matchingUsers.length === 1 ? matchingUsers[0] : null;
    const pendingVerification = hasPendingEmailVerification(user);
    const accepted = Boolean(
      !subjectLocked &&
      institution &&
      user &&
      user.status === UserStatus.ACTIVE &&
      !pendingVerification &&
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
              : pendingVerification
                ? 'email_verification_pending'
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
        user,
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

  /**
   * Minimal, public-by-slug metadata for self-registration screens.
   * Never exposes users, student data, or authenticated academic endpoints.
   */
  async getRegistrationMetadata(institutionSlug: string) {
    const slug = institutionSlug?.trim();
    if (!slug) {
      throw new BadRequestException('معرّف المؤسسة مطلوب');
    }
    const institution = await this.prisma.institution.findFirst({
      where: { slug },
      select: { id: true, name: true, slug: true },
    });
    if (!institution) {
      throw new NotFoundException('المؤسسة غير موجودة');
    }
    const [departments, academicLevels] = await Promise.all([
      this.prisma.department.findMany({
        where: { institutionId: institution.id },
        select: { id: true, name: true, code: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.academicLevel.findMany({
        where: { institutionId: institution.id },
        select: { id: true, name: true, departmentId: true, orderIndex: true },
        orderBy: { orderIndex: 'asc' },
      }),
    ]);
    return { institution, departments, academicLevels };
  }
}
