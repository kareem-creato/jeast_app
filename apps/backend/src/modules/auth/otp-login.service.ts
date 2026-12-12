import {
  BadRequestException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as crypto from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service';
import { EmailService } from './email.service';
import { OtpRateLimits } from './otp-rate-limits';
import {
  OtpSendLifecycleService,
  type OtpSendAttemptHandle,
} from './otp-send-lifecycle';

type LoginAccount = {
  id: string;
  email: string;
  accountCode: string | null;
  name: string;
  role: Role;
  status: string;
  googleId: string | null;
  avatarUrl: string | null;
  institutionId: string;
  departmentId: string | null;
  academicLevelId: string | null;
  mustChangePassword: boolean;
  tokenVersion: number;
  emailVerified?: boolean;
};
type Institution = { id: string; slug: string; name: string };
type Context = { ip?: string; userAgent?: string };

const GENERIC_OTP_ERROR = 'رمز التحقق غير صحيح أو منتهي الصلاحية';

@Injectable()
export class OtpLoginService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly email: EmailService,
    private readonly otpLimits?: OtpRateLimits,
    private readonly lifecycle?: OtpSendLifecycleService,
  ) {}

  private sendLifecycle(): OtpSendLifecycleService {
    return (
      this.lifecycle ??
      new OtpSendLifecycleService(
        this.prisma,
        this.otpLimits ?? new OtpRateLimits(this.prisma),
      )
    );
  }

  private loginSubject(
    account: LoginAccount,
    institution: Institution,
    mode: 'code' | 'admin_email',
  ): string {
    return `login:${institution.id}:${account.id}:${mode}`;
  }

  private async finishLoginSend(
    handle: OtpSendAttemptHandle,
    outcome: 'ACCEPTED' | 'FAILED' | 'UNKNOWN',
    challengeId: string,
    expectedOtpHash: string,
    unavailableMessage: string,
  ): Promise<void> {
    await this.sendLifecycle().finalize(handle, outcome);
    if (outcome === 'ACCEPTED') return;

    if (outcome === 'FAILED') {
      // Definitive pre-send failure: no email could have been emitted, so the
      // challenge may be consumed as before.
      await this.prisma.authOtpChallenge.updateMany({
        where: { id: challengeId, otpHash: expectedOtpHash, consumedAt: null },
        data: { consumedAt: new Date(), otpHash: '' },
      });
    }
    // UNKNOWN keeps the challenge intact. No retry is issued here.
    throw new ServiceUnavailableException(unavailableMessage);
  }

  private value(
    name: string,
    fallback: number,
    min: number,
    max: number,
  ): number {
    const raw = process.env[name];
    if (!raw) return fallback;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max)
      throw new Error(`${name} must be an integer between ${min} and ${max}.`);
    return parsed;
  }

  private digest(purpose: string, value: string) {
    const key = process.env.LOGIN_EVENT_HASH_SECRET;
    if (!key || key.length < 32)
      throw new Error('LOGIN_EVENT_HASH_SECRET must be configured.');
    return crypto
      .createHmac('sha256', key)
      .update(`${purpose}:${value}`)
      .digest('hex');
  }

  private deviceHash(deviceId?: string | null): string | null {
    if (!deviceId) return null;
    let decoded: Buffer;
    try {
      decoded = Buffer.from(deviceId, 'base64url');
    } catch {
      throw new BadRequestException('معرّف الجهاز غير صالح');
    }
    if (decoded.length !== 32 || decoded.toString('base64url') !== deviceId)
      throw new BadRequestException('معرّف الجهاز غير صالح');
    return crypto.createHash('sha256').update(decoded).digest('hex');
  }

  private tokenPayload(account: LoginAccount, institution: Institution) {
    return {
      sub: account.id,
      email: account.email,
      role: account.role,
      institutionId: institution.id,
      institutionSlug: institution.slug,
      tokenVersion: account.tokenVersion,
      mustChangePassword: account.mustChangePassword,
    };
  }

  private userResult(account: LoginAccount, institution: Institution) {
    return {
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
    };
  }

  async loginResult(
    account: LoginAccount,
    institution: Institution,
    deviceId: string | null | undefined,
    mode: 'code' | 'admin_email',
    context: Context,
  ) {
    const deviceIdHash = mode === 'code' ? this.deviceHash(deviceId) : null;
    if (mode === 'code' && !deviceIdHash)
      throw new BadRequestException('معرّف الجهاز مطلوب');
    if (mode === 'code' && deviceIdHash) {
      const trusted = await this.prisma.trustedDevice.findFirst({
        where: {
          accountId: account.id,
          institutionId: institution.id,
          deviceIdHash,
          revokedAt: null,
        },
      });
      const trustDays = this.value('OTP_TRUST_DAYS', 30, 1, 365);
      if (
        trusted &&
        trusted.lastUsedAt.getTime() >= Date.now() - trustDays * 86400000
      ) {
        await this.prisma.trustedDevice.update({
          where: { id: trusted.id },
          data: { lastUsedAt: new Date() },
        });
        return {
          accessToken: this.jwt.sign(this.tokenPayload(account, institution)),
          mustChangePassword: account.mustChangePassword,
          user: this.userResult(account, institution),
        };
      }
    }
    return this.createChallenge(
      account,
      institution,
      deviceIdHash,
      mode,
      context,
    );
  }

  private async reserveDelivery(
    account: LoginAccount,
    institution: Institution,
    context: Context,
  ) {
    const accountHash = this.digest(
      'otp-account',
      `${institution.id}:${account.id}`,
    );
    const since = new Date(Date.now() - 60 * 60 * 1000);
    return this.prisma.$transaction(
      async (tx) => {
        const keys = [
          `identity:${accountHash}`,
          ...(context.ip ? [`ip:${context.ip}`] : []),
        ].sort();
        for (const key of keys)
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text AS lock_acquired`;
        const accountSent = await tx.loginEvent.count({
          where: {
            identifierHash: accountHash,
            loginType: { in: ['code', 'admin_email'] },
            failureReason: { in: ['otp_sent', 'otp_resent'] },
            createdAt: { gte: since },
          },
        });
        const ipSent = context.ip
          ? await tx.loginEvent.count({
              where: {
                ip: context.ip,
                loginType: { in: ['code', 'admin_email'] },
                failureReason: { in: ['otp_sent', 'otp_resent'] },
                createdAt: { gte: since },
              },
            })
          : 0;
        if (
          accountSent >= this.value('OTP_ACCOUNT_SENDS_PER_HOUR', 5, 1, 100) ||
          ipSent >= this.value('OTP_IP_SENDS_PER_HOUR', 20, 1, 500)
        )
          throw new HttpException('تم تجاوز حد إرسال الرموز؛ حاول لاحقاً', 429);
        await tx.loginEvent.create({
          data: {
            identifierHash: accountHash,
            accountId: account.id,
            institutionId: institution.id,
            loginType: account.role === Role.ADMIN ? 'admin_email' : 'code',
            success: true,
            failureReason: accountSent === 0 ? 'otp_sent' : 'otp_resent',
            ip: context.ip ?? null,
            userAgent: context.userAgent?.slice(0, 512) ?? null,
          },
        });
      },
      { maxWait: 30000, timeout: 30000 },
    );
  }

  private async createChallenge(
    account: LoginAccount,
    institution: Institution,
    deviceIdHash: string | null,
    mode: 'code' | 'admin_email',
    context: Context,
  ) {
    await this.reserveDelivery(account, institution, context);
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const otpHash = this.digest('login-otp', `${account.id}:${code}`);
    let challengeId = '';
    const handle = await this.sendLifecycle().begin({
      purpose: 'email',
      subject: this.loginSubject(account, institution, mode),
      recipient: account.email,
      reservedBy: 'otp-login-service',
      idempotencyKey: crypto.randomUUID(),
      persist: async (tx) => {
        const challenge = await tx.authOtpChallenge.create({
          data: {
            accountId: account.id,
            institutionId: institution.id,
            otpHash,
            deviceIdHash,
            loginType: mode,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        });
        challengeId = challenge.id;
      },
    });
    const outcome = await this.email.sendLoginOtpEmail(
      account.email,
      code,
      account.name,
      handle,
    );
    await this.finishLoginSend(
      handle,
      outcome,
      challengeId,
      otpHash,
      'تعذر إرسال رمز التحقق إلى البريد الشخصي؛ لن يتم تسجيل الدخول حتى نجاح الإرسال',
    );
    const accessToken = this.jwt.sign(
      {
        ...this.tokenPayload(account, institution),
        purpose: 'otp_pending',
        otpChallengeId: challengeId,
      },
      { expiresIn: '10m' },
    );
    return {
      otpRequired: true,
      accessToken,
      expiresIn: 600,
      resendAfterSeconds: this.value(
        'OTP_RESEND_COOLDOWN_SECONDS',
        60,
        1,
        3600,
      ),
      mustChangePassword: account.mustChangePassword,
    };
  }

  async verify(actor: any, code: string, context: Context) {
    if (!/^\d{6}$/.test(code) || !actor.otpChallengeId)
      throw new UnauthorizedException(GENERIC_OTP_ERROR);
    const challenge = await this.prisma.authOtpChallenge.findFirst({
      where: {
        id: actor.otpChallengeId,
        accountId: actor.userId,
        institutionId: actor.institutionId,
      },
    });
    const now = new Date();
    if (
      !challenge ||
      challenge.consumedAt ||
      challenge.expiresAt <= now ||
      challenge.attempts >= this.value('OTP_MAX_ATTEMPTS', 5, 1, 10)
    )
      throw new UnauthorizedException(GENERIC_OTP_ERROR);
    const candidate = this.digest(
      'login-otp',
      `${challenge.accountId}:${code}`,
    );
    if (
      !crypto.timingSafeEqual(
        Buffer.from(candidate),
        Buffer.from(challenge.otpHash),
      )
    ) {
      await this.prisma.authOtpChallenge.updateMany({
        where: {
          id: challenge.id,
          consumedAt: null,
          attempts: { lt: this.value('OTP_MAX_ATTEMPTS', 5, 1, 10) },
        },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException(GENERIC_OTP_ERROR);
    }
    const consumed = await this.prisma.authOtpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: this.value('OTP_MAX_ATTEMPTS', 5, 1, 10) },
      },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1)
      throw new UnauthorizedException(GENERIC_OTP_ERROR);
    if (challenge.loginType === 'code' && challenge.deviceIdHash)
      await this.trustDevice(
        challenge.accountId,
        challenge.institutionId,
        challenge.deviceIdHash,
      );
    const account = await this.prisma.user.findFirst({
      where: {
        id: challenge.accountId,
        institutionId: challenge.institutionId,
        status: 'ACTIVE',
      },
    });
    const institution = await this.prisma.institution.findUnique({
      where: { id: challenge.institutionId },
    });
    if (!account || !institution)
      throw new UnauthorizedException(GENERIC_OTP_ERROR);
    const shaped = { ...account, status: account.status } as LoginAccount;
    return {
      accessToken: this.jwt.sign(this.tokenPayload(shaped, institution)),
      mustChangePassword: shaped.mustChangePassword,
      user: this.userResult(shaped, institution),
    };
  }

  private async trustDevice(
    accountId: string,
    institutionId: string,
    deviceIdHash: string,
  ) {
    const max = this.value('TRUSTED_DEVICE_MAX', 5, 1, 50);
    await this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`trusted-device:${accountId}`}, 0))::text AS lock_acquired`;
        const existing = await tx.trustedDevice.findFirst({
          where: { accountId, institutionId, deviceIdHash },
        });
        if (existing) {
          await tx.trustedDevice.update({
            where: { id: existing.id },
            data: { revokedAt: null, lastUsedAt: new Date() },
          });
        } else {
          const active = await tx.trustedDevice.findMany({
            where: { accountId, institutionId, revokedAt: null },
            orderBy: { lastUsedAt: 'asc' },
            select: { id: true },
          });
          if (active.length >= max)
            await tx.trustedDevice.updateMany({
              where: {
                id: {
                  in: active
                    .slice(0, active.length - max + 1)
                    .map((item) => item.id),
                },
              },
              data: { revokedAt: new Date() },
            });
          await tx.trustedDevice.create({
            data: {
              accountId,
              institutionId,
              deviceIdHash,
              lastUsedAt: new Date(),
            },
          });
        }
      },
      { maxWait: 30000, timeout: 30000 },
    );
  }

  async resend(actor: any, context: Context) {
    const challenge = await this.prisma.authOtpChallenge.findFirst({
      where: {
        id: actor.otpChallengeId,
        accountId: actor.userId,
        institutionId: actor.institutionId,
      },
    });
    const now = Date.now();
    if (
      !challenge ||
      challenge.consumedAt ||
      challenge.expiresAt.getTime() <= now ||
      challenge.resendCount >= this.value('OTP_MAX_RESENDS', 3, 0, 10)
    )
      throw new BadRequestException(GENERIC_OTP_ERROR);
    const cooldown =
      this.value('OTP_RESEND_COOLDOWN_SECONDS', 60, 1, 3600) * 1000;
    if (now - challenge.lastSentAt.getTime() < cooldown)
      throw new HttpException('انتظر قبل طلب رمز جديد', 429);
    const account = await this.prisma.user.findFirst({
      where: {
        id: challenge.accountId,
        institutionId: challenge.institutionId,
        status: 'ACTIVE',
      },
    });
    const institution = await this.prisma.institution.findUnique({
      where: { id: challenge.institutionId },
    });
    if (!account || !institution)
      throw new UnauthorizedException(GENERIC_OTP_ERROR);
    const accountShape = account as LoginAccount;
    await this.reserveDelivery(accountShape, institution, context);
    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    const otpHash = this.digest('login-otp', `${account.id}:${code}`);
    const handle = await this.sendLifecycle().begin({
      purpose: 'email',
      subject: this.loginSubject(
        accountShape,
        institution,
        challenge.loginType as 'code' | 'admin_email',
      ),
      recipient: account.email,
      reservedBy: 'otp-login-service',
      idempotencyKey: crypto.randomUUID(),
      persist: async (tx) => {
        const resend = await tx.authOtpChallenge.updateMany({
          where: {
            id: challenge.id,
            accountId: actor.userId,
            institutionId: actor.institutionId,
            otpHash: challenge.otpHash,
            consumedAt: null,
            expiresAt: { gt: new Date(now) },
            resendCount: { lt: this.value('OTP_MAX_RESENDS', 3, 0, 10) },
            lastSentAt: { lte: new Date(now - cooldown) },
            AND: [
              { resendCount: challenge.resendCount },
              { lastSentAt: challenge.lastSentAt },
            ],
          },
          data: {
            otpHash,
            expiresAt: new Date(now + 600000),
            attempts: 0,
            resendCount: { increment: 1 },
            lastSentAt: new Date(now),
          },
        });
        if (resend.count !== 1) {
          throw new HttpException(
            'تم تجاوز حد إعادة الإرسال؛ حاول لاحقاً',
            429,
          );
        }
      },
    });
    const outcome = await this.email.sendLoginOtpEmail(
      account.email,
      code,
      account.name,
      handle,
    );
    await this.finishLoginSend(
      handle,
      outcome,
      challenge.id,
      otpHash,
      'تعذر إرسال رمز التحقق؛ لن يتم تجاوز التحقق',
    );
    return {
      sent: true,
      expiresIn: 600,
      resendAfterSeconds: this.value(
        'OTP_RESEND_COOLDOWN_SECONDS',
        60,
        1,
        3600,
      ),
    };
  }

  async listDevices(actor: any) {
    return this.prisma.trustedDevice.findMany({
      where: {
        accountId: actor.userId,
        institutionId: actor.institutionId,
        revokedAt: null,
      },
      select: { id: true, lastUsedAt: true, createdAt: true },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  async revokeDevice(actor: any, id: string) {
    const result = await this.prisma.trustedDevice.updateMany({
      where: {
        id,
        accountId: actor.userId,
        institutionId: actor.institutionId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (!result.count) throw new BadRequestException('الجهاز غير موجود');
    return { revoked: true };
  }

  async revokeAll(accountId: string) {
    await this.prisma.trustedDevice.updateMany({
      where: { accountId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
