import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EmailService } from './email.service';
import type { ResendSendResult } from './resend-email.adapter';
import type { OtpSendAttemptHandle } from './otp-send-lifecycle';

const PROVIDER_ACCOUNT_ID = 'resend:v1:test:jeasr-test-account';
const API_KEY = 're_test_secret_value';

function accepted(providerMessageId = 'resend-email-1'): ResendSendResult {
  return {
    provider: 'RESEND',
    providerAccountId: PROVIDER_ACCOUNT_ID,
    providerMessageId,
    outcome: 'ACCEPTED',
  };
}

function handle(): OtpSendAttemptHandle {
  return {
    attemptId: 'attempt-1',
    ownerId: 'owner-1',
    generation: 2,
    state: 'SENDING',
    purpose: 'email',
    subject: 'subject',
    recipient: 'recipient@example.test',
    aggregateKey: 'aggregate',
    messageId: 'message@otp.jeasr.local',
    correlationToken: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    providerAccountId: PROVIDER_ACCOUNT_ID,
    idempotencyKey: 'idempotency-1',
    reservation: {} as any,
  };
}

function createService(result: ResendSendResult, events: string[]) {
  const send = jest.fn(async () => {
    events.push('provider');
    return result;
  });
  const attach = jest.fn(async () => {
    events.push('attach');
  });
  const adapter = { send } as any;
  const lifecycle = { attachProviderMessageId: attach } as any;
  return { service: new EmailService(adapter, lifecycle), send, attach };
}

describe('EmailService Resend integration', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('passes the attempt idempotency key and attaches before returning ACCEPTED', async () => {
    const events: string[] = [];
    const { service, send, attach } = createService(accepted(), events);

    const outcome = await service.sendOtpEmail(
      'recipient@example.test',
      '123456',
      'Test User',
      handle(),
    );

    expect(outcome).toBe('ACCEPTED');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: 'idempotency-1',
        correlationToken: handle().correlationToken,
      }),
    );
    expect(attach).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['provider', 'attach']);
  });

  it('does not attach for FAILED or UNKNOWN provider results', async () => {
    for (const outcome of ['FAILED', 'UNKNOWN'] as const) {
      const events: string[] = [];
      const result: ResendSendResult = {
        provider: 'RESEND',
        providerAccountId: PROVIDER_ACCOUNT_ID,
        providerMessageId: null,
        outcome,
      };
      const { service, attach } = createService(result, events);

      await expect(
        service.sendOtpEmail(
          'recipient@example.test',
          '123456',
          'Test User',
          handle(),
        ),
      ).resolves.toBe(outcome);
      expect(attach).not.toHaveBeenCalled();
    }
  });

  it('refuses OTP delivery before the provider when no attempt token exists', async () => {
    const { service, send, attach } = createService(accepted(), []);

    await expect(
      service.sendOtpEmail('recipient@example.test', '123456'),
    ).resolves.toBe('UNKNOWN');
    expect(send).not.toHaveBeenCalled();
    expect(attach).not.toHaveBeenCalled();
  });

  it('refuses OTP delivery before the provider when the token is invalid', async () => {
    const { service, send, attach } = createService(accepted(), []);

    await expect(
      service.sendOtpEmail('recipient@example.test', '123456', 'Test User', {
        ...handle(),
        correlationToken: 'invalid-token',
      }),
    ).resolves.toBe('UNKNOWN');
    expect(send).not.toHaveBeenCalled();
    expect(attach).not.toHaveBeenCalled();
  });

  it('converts attachment failure into UNKNOWN', async () => {
    const events: string[] = [];
    const { service, attach } = createService(accepted(), events);
    attach.mockRejectedValueOnce(new Error('attachment conflict'));

    await expect(
      service.sendOtpEmail(
        'recipient@example.test',
        '123456',
        'Test User',
        handle(),
      ),
    ).resolves.toBe('UNKNOWN');
  });

  it('classifies provider configuration failure as FAILED without attachment', async () => {
    const events: string[] = [];
    const result: ResendSendResult = {
      provider: 'RESEND',
      providerAccountId: '',
      providerMessageId: null,
      outcome: 'FAILED',
      failureType: 'CONFIGURATION',
    };
    const { service, attach } = createService(result, events);

    await expect(
      service.sendOtpEmail(
        'recipient@example.test',
        '123456',
        'Test User',
        handle(),
      ),
    ).resolves.toBe('FAILED');
    expect(attach).not.toHaveBeenCalled();
  });

  it('sends login OTPs through the same Resend boundary', async () => {
    const events: string[] = [];
    const { service, send, attach } = createService(accepted('resend-login'), events);

    await expect(
      service.sendLoginOtpEmail(
        'recipient@example.test',
        '654321',
        'Test User',
        handle(),
      ),
    ).resolves.toBe('ACCEPTED');
    expect(send).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(1);
  });

  it('sends credential email without provider-ID attachment and rejects rejection', async () => {
    const events: string[] = [];
    const { service, send, attach } = createService(accepted('resend-credentials'), events);
    const input = {
      to: 'recipient@example.test',
      name: 'Test User',
      username: 'user',
      password: 'test-password',
      code: 'CODE123',
      institution: 'Test Institution',
      loginUrl: 'http://localhost/login',
    };

    await expect(service.sendAccountCredentialsEmail(input)).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ correlationToken: null }),
    );
    expect(attach).not.toHaveBeenCalled();

    const rejected = createService(
      {
        provider: 'RESEND',
        providerAccountId: PROVIDER_ACCOUNT_ID,
        providerMessageId: null,
        outcome: 'FAILED',
        failureType: 'AUTHENTICATION',
      },
      [],
    ).service;
    await expect(rejected.sendAccountCredentialsEmail(input)).rejects.toThrow();
  });

  it('contains no SMTP transport or fallback source path', () => {
    const source = readFileSync(join(__dirname, 'email.service.ts'), 'utf8');
    expect(source).not.toMatch(/nodemailer|SMTP_HOST|SMTP_PORT|SMTP_FROM|createTransport/i);
  });

  it('never logs the provider key, recipient, or OTP body', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const send = jest.fn(async () => ({
      provider: 'RESEND',
      providerAccountId: PROVIDER_ACCOUNT_ID,
      providerMessageId: null,
      outcome: 'UNKNOWN' as const,
      failureType: 'PROVIDER_SERVER' as const,
    }));
    const service = new EmailService({ send } as any, undefined);

    await service.sendOtpEmail('recipient@example.test', 'SECRET-OTP-123456');
    const logs = [...warn.mock.calls, ...error.mock.calls]
      .map((call) => call.join(' '))
      .join('\n');
    expect(logs).not.toContain(API_KEY);
    expect(logs).not.toContain('recipient@example.test');
    expect(logs).not.toContain('SECRET-OTP-123456');
  });
});
