import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    const host = process.env.SMTP_HOST;
    const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        ...(user && pass ? { auth: { user, pass } } : {}),
      });
      this.logger.log(`SMTP Email Transporter initialized (${host}:${port})`);
    } else {
      this.logger.warn('SMTP_HOST is missing. Email endpoints are unavailable until SMTP is configured.');
    }
  }

  async sendOtpEmail(to: string, otp: string, userName: string = 'المستخدم'): Promise<boolean> {
    const from = process.env.SMTP_FROM || '"منصة جسر التعليمية - Jeasr" <no-reply@jeasr.edu>';
    const subject = `رمز التحقق الخاص بك في منصة جسر: ${otp}`;
    const html = `
      <div dir="rtl" style="font-family: Arial, sans-serif; background-color: #f4f6f9; padding: 30px; text-align: right;">
        <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; padding: 32px; box-shadow: 0 4px 12px rgba(0,0,0,0.08);">
          <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #0A192F; margin: 0; font-size: 24px;">منصة جسر التعليمية (jeasr)</h1>
            <p style="color: #718096; font-size: 14px; margin-top: 4px;">رمز التحقق من البريد الإلكتروني</p>
          </div>
          <p style="color: #2D3748; font-size: 16px;">مرحباً <strong>${userName}</strong>،</p>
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

    if (!this.transporter) {
      throw new ServiceUnavailableException('خدمة البريد غير مهيأة؛ تعذر إرسال رمز التحقق');
    }

    try {
      await this.transporter.sendMail({ from, to, subject, html });
      this.logger.log('Verification email sent.');
      return true;
    } catch (err: any) {
      this.logger.error('Failed to send verification email.');
      throw new ServiceUnavailableException('تعذر إرسال رسالة التحقق؛ حاول مرة أخرى لاحقًا');
    }
  }

  async sendLoginOtpEmail(to: string, otp: string, userName: string): Promise<void> {
    if (!this.transporter) throw new ServiceUnavailableException('خدمة البريد غير مهيأة؛ تعذر إرسال رمز الدخول');
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
    try {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM || 'Jeasr <no-reply@jeasr.edu>',
        to,
        subject: 'رمز التحقق لتسجيل الدخول إلى جسر',
        html: `<div dir="rtl"><p>مرحباً ${escape(userName)}،</p><p>رمز الدخول: <strong>${otp}</strong></p><p>صالح لمدة 10 دقائق ولمرة واحدة.</p></div>`,
      });
    } catch {
      this.logger.error('Login OTP delivery failed.');
      throw new ServiceUnavailableException('تعذر إرسال رمز الدخول');
    }
  }

  async sendAccountCredentialsEmail(input: {
    to: string; name: string; username: string; password: string; code: string;
    institution: string; loginUrl: string;
  }): Promise<void> {
    if (!this.transporter) throw new ServiceUnavailableException('خدمة البريد غير مهيأة');
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]!);
    const e = (value: string) => escape(value);
    const html = `<div dir="rtl" style="font-family:Arial,sans-serif"><h2>بيانات الدخول إلى جسر</h2>
      <p>مرحباً ${e(input.name)}، أنشأت مؤسسة ${e(input.institution)} حسابك.</p>
      <p>اسم المستخدم: <strong>${e(input.username)}</strong></p>
      <p>كلمة المرور المؤقتة: <strong>${e(input.password)}</strong></p>
      <p>كود الدخول: <strong>${e(input.code)}</strong></p>
      <p><a href="${e(input.loginUrl)}">رابط تسجيل الدخول</a></p>
      <p>يجب تغيير كلمة المرور عند أول دخول.</p></div>`;
    try {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM || 'Jeasr <no-reply@jeasr.edu>',
        to: input.to,
        subject: 'بيانات الدخول إلى منصة جسر',
        html,
      });
    } catch {
      this.logger.error('Credential email delivery failed.');
      throw new ServiceUnavailableException('تعذر إرسال بيانات الدخول');
    }
  }
}
