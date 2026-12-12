import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadResendConfig, ResendConfigService } from './resend.config';
import {
  OtpCorrelationTokenError,
  RESEND_ATTEMPT_TAG_NAME,
  ResendEmailAdapter,
} from './resend-email.adapter';

const CONFIG = {
  apiKey: 're_test_secret_value',
  providerAccountId: 'resend:v1:test:jeasr-test-account',
  from: 'JEASR Test <onboarding@resend.dev>',
  timeoutMs: 1000,
  userAgent: 'jeasr-test-agent',
};

function fakeResponse(status: number, payload: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn(async () => payload),
  };
}

function createAdapter(fetchImpl: jest.Mock) {
  const configService = { get: () => CONFIG } as unknown as ResendConfigService;
  return new ResendEmailAdapter(configService, fetchImpl as any);
}

const input = {
  to: 'recipient@example.test',
  subject: 'subject',
  html: '<p>SECRET-OTP-123456</p>',
  idempotencyKey: 'attempt-idempotency-key',
  correlationToken: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

describe('ResendEmailAdapter', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the documented request and captures the provider id', async () => {
    const fetchImpl = jest.fn(async (_url: string, _init: RequestInit) =>
      fakeResponse(200, { id: 'email-id-1' }),
    );
    const result = await createAdapter(fetchImpl).send(input);

    expect(result).toEqual({
      provider: 'RESEND',
      providerAccountId: CONFIG.providerAccountId,
      providerMessageId: 'email-id-1',
      outcome: 'ACCEPTED',
      status: 200,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: `Bearer ${CONFIG.apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': CONFIG.userAgent,
          'Idempotency-Key': input.idempotencyKey,
        }),
      }),
    );
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body as string)).toEqual({
      from: CONFIG.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      tags: [{ name: RESEND_ATTEMPT_TAG_NAME, value: input.correlationToken }],
    });
  });

  it('emits exactly one jeasr_attempt tag with the exact lifecycle token', async () => {
    const fetchImpl = jest.fn(async (_url: string, _init: RequestInit) =>
      fakeResponse(200, { id: 'email-id-tag' }),
    );
    await createAdapter(fetchImpl).send(input);

    const body = JSON.parse(fetchImpl.mock.calls[0][1].body as string);
    expect(body.tags).toHaveLength(1);
    expect(body.tags[0]).toEqual({
      name: RESEND_ATTEMPT_TAG_NAME,
      value: input.correlationToken,
    });
  });

  it('fails closed before any request when the token is missing', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse(200, { id: 'email-id' }));

    await expect(
      createAdapter(fetchImpl).send({
        ...input,
        correlationToken: undefined as unknown as string,
      }),
    ).rejects.toBeInstanceOf(OtpCorrelationTokenError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails closed before any request when the token is malformed', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse(200, { id: 'email-id' }));

    await expect(
      createAdapter(fetchImpl).send({
        ...input,
        correlationToken: 'not-a-uuid;drop',
      }),
    ).rejects.toBeInstanceOf(OtpCorrelationTokenError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('supports explicit non-attempt sends without a tag', async () => {
    const fetchImpl = jest.fn(async (_url: string, _init: RequestInit) =>
      fakeResponse(200, { id: 'email-id' }),
    );
    await createAdapter(fetchImpl).send({ ...input, correlationToken: null });

    expect(JSON.parse(fetchImpl.mock.calls[0][1].body as string)).not.toHaveProperty('tags');
  });

  it('classifies a successful response with no id as UNKNOWN', async () => {
    const fetchImpl = jest.fn(async () => fakeResponse(200, {}));
    const result = await createAdapter(fetchImpl).send(input);

    expect(result.outcome).toBe('UNKNOWN');
    expect(result.failureType).toBe('PARSE');
    expect(result.providerMessageId).toBeNull();
  });

  it('classifies an unparseable success response as UNKNOWN', async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: jest.fn(async () => {
        throw new Error('bad json');
      }),
    }));
    const result = await createAdapter(fetchImpl).send(input);

    expect(result.outcome).toBe('UNKNOWN');
    expect(result.failureType).toBe('PARSE');
  });

  it('still classifies an unparseable definitive rejection as FAILED', async () => {
    const fetchImpl = jest.fn(async () => ({
      ok: false,
      status: 401,
      json: jest.fn(async () => {
        throw new Error('bad json');
      }),
    }));
    const result = await createAdapter(fetchImpl).send(input);

    expect(result.outcome).toBe('FAILED');
    expect(result.failureType).toBe('AUTHENTICATION');
  });

  it.each([
    [401, 'AUTHENTICATION', 'FAILED'],
    [403, 'AUTHENTICATION', 'FAILED'],
    [400, 'VALIDATION', 'FAILED'],
    [422, 'VALIDATION', 'FAILED'],
    [429, 'RATE_LIMIT', 'FAILED'],
  ] as const)(
    'classifies HTTP %s as %s / %s',
    async (status, failureType, outcome) => {
      const fetchImpl = jest.fn(async () => fakeResponse(status, { type: 'error' }));
      const result = await createAdapter(fetchImpl).send(input);

      expect(result.outcome).toBe(outcome);
      expect(result.failureType).toBe(failureType);
    },
  );

  it('classifies concurrent and mismatched idempotency conflicts differently', async () => {
    const concurrent = await createAdapter(
      jest.fn(async () =>
        fakeResponse(409, { type: 'concurrent_idempotent_requests' }),
      ),
    ).send(input);
    expect(concurrent.outcome).toBe('UNKNOWN');
    expect(concurrent.failureType).toBe('IDEMPOTENCY_CONFLICT');

    const mismatched = await createAdapter(
      jest.fn(async () =>
        fakeResponse(409, { type: 'invalid_idempotent_request' }),
      ),
    ).send(input);
    expect(mismatched.outcome).toBe('FAILED');
    expect(mismatched.failureType).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('classifies provider 5xx as UNKNOWN', async () => {
    const result = await createAdapter(
      jest.fn(async () => fakeResponse(503, { type: 'internal_server_error' })),
    ).send(input);

    expect(result.outcome).toBe('UNKNOWN');
    expect(result.failureType).toBe('PROVIDER_SERVER');
  });

  it('classifies definitive pre-send connection failures as FAILED', async () => {
    const fetchImpl = jest.fn(async () => {
      throw Object.assign(new Error('fetch failed'), {
        cause: { code: 'ECONNREFUSED' },
      });
    });
    const result = await createAdapter(fetchImpl).send(input);

    expect(result.outcome).toBe('FAILED');
    expect(result.failureType).toBe('NETWORK_PRE_SEND');
  });

  it('classifies timeout and post-transmission reset as UNKNOWN', async () => {
    const timeout = await createAdapter(
      jest.fn(async () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      }),
    ).send(input);
    expect(timeout.outcome).toBe('UNKNOWN');
    expect(timeout.failureType).toBe('NETWORK_AMBIGUOUS');

    const reset = await createAdapter(
      jest.fn(async () => {
        throw Object.assign(new Error('fetch failed'), {
          cause: { code: 'ECONNRESET' },
        });
      }),
    ).send(input);
    expect(reset.outcome).toBe('UNKNOWN');
    expect(reset.failureType).toBe('NETWORK_AMBIGUOUS');
  });

  it('never logs the API key, recipient, code, or response body', async () => {
    await createAdapter(
      jest.fn(async () => fakeResponse(500, { message: 'RAW-RESPONSE-SECRET' })),
    ).send(input);

    const logged = warn.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(logged).toContain('outcome=UNKNOWN');
    expect(logged).not.toContain(CONFIG.apiKey);
    expect(logged).not.toContain(input.to);
    expect(logged).not.toContain(input.html);
    expect(logged).not.toContain(input.correlationToken);
    expect(logged).not.toContain('RAW-RESPONSE-SECRET');
  });

  it('has no SMTP fallback path', () => {
    const source = readFileSync(
      join(__dirname, 'resend-email.adapter.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/nodemailer|SMTP_HOST|SMTP_FROM/i);
  });
});

describe('loadResendConfig', () => {
  const valid = {
    RESEND_API_KEY: 're_test_secret_value',
    RESEND_FROM: 'JEASR <onboarding@resend.dev>',
    RESEND_TIMEOUT_MS: '10000',
    RESEND_PROVIDER_ACCOUNT_ID: 'resend:v1:test:jeasr-test-account',
  };

  it('loads only validated transport and identity values', () => {
    expect(loadResendConfig(valid)).toEqual({
      apiKey: valid.RESEND_API_KEY,
      providerAccountId: valid.RESEND_PROVIDER_ACCOUNT_ID,
      from: valid.RESEND_FROM,
      timeoutMs: 10000,
      userAgent: 'jeasr-backend/1.0 (+resend-f13)',
    });
  });

  it.each([
    ['missing API key', { ...valid, RESEND_API_KEY: '' }],
    ['malformed API key', { ...valid, RESEND_API_KEY: 'not-a-resend-key' }],
    [
      'placeholder API key',
      { ...valid, RESEND_API_KEY: 're_replace_with_real_key' },
    ],
    [
      'placeholder provider identity',
      { ...valid, RESEND_PROVIDER_ACCOUNT_ID: 'resend:v1:development:replace-with-stable-id' },
    ],
    ['missing sender', { ...valid, RESEND_FROM: '' }],
    [
      'placeholder sender',
      { ...valid, RESEND_FROM: 'JEASR <replace@example.test>' },
    ],
    ['timeout below minimum', { ...valid, RESEND_TIMEOUT_MS: '999' }],
  ])('fails closed on %s', (_label, env) => {
    expect(() => loadResendConfig(env)).toThrow(/missing or malformed/);
  });

  it('never includes the API key value in validation errors', () => {
    try {
      loadResendConfig({ ...valid, RESEND_TIMEOUT_MS: 'abc' });
      throw new Error('expected validation to fail');
    } catch (error) {
      expect((error as Error).message).not.toContain(valid.RESEND_API_KEY);
    }
  });
});
