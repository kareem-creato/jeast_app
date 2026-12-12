import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  OtpSendLifecycleService,
  type OtpSendAttemptHandle,
  type OtpSendOutcome,
} from './otp-send-lifecycle';
import {
  isValidOtpCorrelationToken,
  ResendEmailAdapter,
  type ResendSendResult,
} from './resend-email.adapter';
import { ResendConfigService } from './resend.config';

/**
 * HTML-escape untrusted values before interpolating into email markup.
 * Reuses the same five replacements already applied by `sendLoginOtpEmail`
 * and `sendAccountCredentialsEmail`. Avoids double escaping via a single
 * regex pass. PD-01.
 */
function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  );
}

interface OtpDeliveryInput {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly handle?: OtpSendAttemptHandle;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    private readonly adapter: ResendEmailAdapter = new ResendEmailAdapter(
      new ResendConfigService(),
    ),
    private readonly lifecycle?: OtpSendLifecycleService,
  ) {}

  private async deliverOtp(input: OtpDeliveryInput): Promise<OtpSendOutcome> {
    // An OTP email is never sent unless a lifecycle-issued token is present.
    if (!input.handle || !this.lifecycle) {
      this.logger.warn('Resend OTP send refused without an attachable attempt');
      return 'UNKNOWN';
    }
    if (!isValidOtpCorrelationToken(input.handle.correlationToken)) {
      this.logger.warn('Resend OTP send refused without a valid correlation token');
      return 'UNKNOWN';
    }

    let result: ResendSendResult;
    try {
      result = await this.adapter.send({
        to: input.to,
        subject: input.subject,
        html: input.html,
        idempotencyKey: input.handle.idempotencyKey,
        correlationToken: input.handle.correlationToken,
      });
    } catch {
      this.logger.warn('Resend provider call failed before classification');
      return 'UNKNOWN';
    }

    if (result.outcome === 'ACCEPTED') {
      if (!input.handle || !this.lifecycle) {
        this.logger.warn('Resend accepted without an attachable OTP attempt');
        return 'UNKNOWN';
      }
      try {
        await this.lifecycle.attachProviderMessageId(input.handle, result);
      } catch {
        this.logger.warn('Resend provider ID attachment failed; outcome is UNKNOWN');
        return 'UNKNOWN';
      }
    }

    return result.outcome;
  }

  async sendOtpEmail(
    to: string,
    otp: string,
    userName: string = 'المستخدم',
    handle?: OtpSendAttemptHandle,
  ): Promise<OtpSendOutcome> {
    const subject = `رمز التحقق الخاص بك في منصة جسر: ${otp}`;
    const html = `
      <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #f4f6f9; padding: 30px; text-align: right;">
        <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; padding: 32px; box-shadow: 0 4px 12px rgba(0,0,0,0.08);">
          <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #0A192F; margin: 0; font-size: 24px;">منصة جسر التعليمية (jeasr)</h1>
            <p style="color: #718096; font-size: 14px; margin-top: 4px;">رمز التحقق من البريد الإلكتروني</p>
          </div>
          <p style="color: #2D3748; font-size: 16px;">مرحباً <strong>${escapeHtml(userName)}</strong>،</p>
          <p style="color: #4A5568; font-size: 15px; line-height: 1.6;">
            يرجى استخدام رمز التحقق المؤقت التالي لتأكيد ملكية بريدك الإلكتروني داخل التطبيق:
          </p>
          <div style="text-align: center; margin: 28px 0;">
            <span style="display: inline-block; background-color: #0A192F; color: #D4AF37; font-size: 32px; font-weight: bold; letter-spacing: 8px; padding: 16px 36px; border-radius: 12px;">
              ${otp}
            </span>
          </div>
          <p style="color: #E53E3E; font-size: 13px; text-align: center; margin-top: 12px;">
            ⏰ رمز التحقق هذا صالِح لمدة 10 دقائق فقط وغير قابل لإعادة الاستخدام.
          </p>
          <hr style="border: none; border-top: 1px solid #E2E8F0; margin: 24px 0;" />
          <p style="color: #A0AEC0; font-size: 12px; text-align: center;">
            إذا لم تطلب رمز التحقق هذا، يرجى تجاهل هذه الرسالة.
          </p>
        </div>
      </div>
    `;

    return this.deliverOtp({ to, subject, html, handle });
  }

  async sendLoginOtpEmail(
    to: string,
    otp: string,
    userName: string,
    handle?: OtpSendAttemptHandle,
  ): Promise<OtpSendOutcome> {
    const escape = (value: string) =>
      value.replace(
        /[&<>"']/g,
        (char) =>
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
          })[char]!,
      );

    const html = `<div dir="rtl"><p>مرحباً ${escape(userName)}،</p><p>رمز الدخول: <strong>${escape(otp)}</strong></p><p>صالح لمدة 10 دقائق ولمرة واحدة.</p></div>`;
    return this.deliverOtp({
      to,
      subject: 'رمز التحقق لتسجيل الدخول إلى جسر',
      html,
      handle,
    });
  }

  async sendAccountCredentialsEmail(input: {
    to: string;
    name: string;
    username: string;
    password: string;
    code: string;
    institution: string;
    loginUrl: string;
  }): Promise<void> {
    const escape = (value: string) =>
      value.replace(
        /[&<>"']/g,
        (char) =>
          ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
          })[char]!,
      );
    const e = (value: string) => escape(value);
    const html = `<div dir="rtl" style="font-family:Arial,sans-serif"><h2>بيانات الدخول إلى جسر</h2>
      <p>مرحباً ${e(input.name)}، أنشأت مؤسسة ${e(input.institution)} حسابك.</p>
      <p>اسم المستخدم: <strong>${e(input.username)}</strong></p>
      <p>كلمة المرور المؤقتة: <strong>${e(input.password)}</strong></p>
      <p>كود الدخول: <strong>${e(input.code)}</strong></p>
      <p><a href="${e(input.loginUrl)}">رابط تسجيل الدخول</a></p>
      <p>يجب تغيير كلمة المرور عند أول دخول.</p></div>`;

    let result: ResendSendResult;
    try {
      result = await this.adapter.send({
        to: input.to,
        subject: 'بيانات الدخول إلى منصة جسر',
        html,
        idempotencyKey: randomUUID(),
        // Explicit non-attempt transactional mail: no jeasr_attempt tag.
        correlationToken: null,
      });
    } catch {
      result = {
        provider: 'RESEND',
        providerAccountId: '',
        providerMessageId: null,
        outcome: 'FAILED',
        failureType: 'CONFIGURATION',
      };
    }

    if (result.outcome !== 'ACCEPTED') {
      this.logger.error('Credential email delivery failed.');
      throw new ServiceUnavailableException('تعذر إرسال بيانات الدخول');
    }
  }

  async sendFacultyLifecycleNotification(input: {
    to: string;
    eventType: 'SUBMISSION' | 'APPROVAL' | 'REJECTION' | 'REAPPLICATION';
    facultyName: string;
    institutionName: string;
    reason?: string;
    idempotencyKey: string;
  }): Promise<ResendSendResult> {
    const titles = {
      SUBMISSION: 'تم استلام طلب الانضمام',
      APPROVAL: 'تمت الموافقة على طلب الانضمام',
      REJECTION: 'تحديث بشأن طلب الانضمام',
      REAPPLICATION: 'تم استلام طلب إعادة التقديم',
    } as const;
    const title = titles[input.eventType];
    const reason = input.reason
      ? `<p>السبب: ${escapeHtml(input.reason)}</p>`
      : '';
    const html = `<div dir="rtl"><h2>${escapeHtml(title)}</h2><p>مرحباً ${escapeHtml(input.facultyName)}،</p><p>المؤسسة: ${escapeHtml(input.institutionName)}</p>${reason}<p>هذه رسالة إشعار بحالة طلبك. لا تتضمن بيانات اعتماد أو رموز تحقق.</p></div>`;
    return this.adapter.send({
      to: input.to,
      subject: title,
      html,
      idempotencyKey: input.idempotencyKey,
      correlationToken: null,
    });
  }
}
