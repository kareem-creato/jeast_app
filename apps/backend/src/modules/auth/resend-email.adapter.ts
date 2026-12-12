import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ResendConfig, ResendConfigService } from './resend.config';

export type ResendSendOutcome = 'ACCEPTED' | 'FAILED' | 'UNKNOWN';

export type ResendFailureType =
  | 'CONFIGURATION'
  | 'AUTHENTICATION'
  | 'VALIDATION'
  | 'RATE_LIMIT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'PROVIDER_SERVER'
  | 'NETWORK_PRE_SEND'
  | 'NETWORK_AMBIGUOUS'
  | 'PARSE';

export interface ResendSendResult {
  readonly provider: 'RESEND';
  readonly providerAccountId: string;
  readonly providerMessageId: string | null;
  readonly outcome: ResendSendOutcome;
  readonly failureType?: ResendFailureType;
  readonly status?: number;
}

export interface ResendSendInput {
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly idempotencyKey: string;
  /**
   * Opaque per-attempt UUID emitted as the `jeasr_attempt` Resend tag.
   * `null` is an explicit opt-out for non-attempt transactional mail only;
   * `undefined` is a programming error and is rejected before any request.
   */
  readonly correlationToken: string | null;
}

/** UUID v4 in lowercase hex/dash form: valid for Resend tags and opaque. */
const CORRELATION_TOKEN_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const RESEND_ATTEMPT_TAG_NAME = 'jeasr_attempt';

export function isValidOtpCorrelationToken(value: unknown): value is string {
  return typeof value === 'string' && CORRELATION_TOKEN_PATTERN.test(value);
}

export class OtpCorrelationTokenError extends Error {
  constructor(message = 'OTP correlation token is missing or invalid') {
    super(message);
    this.name = 'OtpCorrelationTokenError';
  }
}

type FetchLike = (
  url: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const DEFINITIVE_PRE_SEND_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ERR_INVALID_URL',
]);

function isValidProviderEmailId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    !/[\u0000-\u001f\u007f]/.test(value) &&
    value.trim() === value
  );
}

function errorTypeOf(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const type = (payload as { type?: unknown }).type;
  return typeof type === 'string' ? type : undefined;
}

function emailIdOf(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const direct = (payload as { id?: unknown }).id;
  if (isValidProviderEmailId(direct)) return direct;
  const nested = (payload as { data?: { id?: unknown } }).data;
  if (nested && isValidProviderEmailId(nested.id)) return nested.id;
  return null;
}

/**
 * Resend-only transport adapter. It performs one documented POST /emails call,
 * returns a typed result, and never logs secrets, recipients, bodies, or headers.
 */
@Injectable()
export class ResendEmailAdapter {
  private readonly logger = new Logger(ResendEmailAdapter.name);

  constructor(
    private readonly configService: ResendConfigService,
    @Optional() @Inject('RESEND_FETCH') private readonly fetchImpl?: FetchLike,
  ) {}

  private fetcher(): FetchLike {
    return this.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit));
  }

  async send(input: ResendSendInput): Promise<ResendSendResult> {
    // OTP sends must carry an exact token; a missing value is fail-closed.
    // Explicit null is reserved for non-attempt transactional messages only.
    if (input.correlationToken === undefined) {
      throw new OtpCorrelationTokenError('OTP correlation token is required');
    }
    if (
      input.correlationToken !== null &&
      !isValidOtpCorrelationToken(input.correlationToken)
    ) {
      throw new OtpCorrelationTokenError('OTP correlation token is malformed');
    }

    let config: ResendConfig | null = null;
    try {
      config = this.configService.get();
    } catch {
      return {
        provider: 'RESEND',
        providerAccountId: '',
        providerMessageId: null,
        outcome: 'FAILED',
        failureType: 'CONFIGURATION',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);

    try {
      const response = await this.fetcher()(RESEND_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          'User-Agent': config.userAgent,
          'Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify({
          from: config.from,
          to: input.to,
          subject: input.subject,
          html: input.html,
          ...(input.correlationToken === null
            ? {}
            : {
                tags: [
                  {
                    name: RESEND_ATTEMPT_TAG_NAME,
                    value: input.correlationToken,
                  },
                ],
              }),
        }),
        signal: controller.signal,
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        if (!response.ok) {
          return this.logResult(
            this.classifyHttpError(config, response.status, null),
          );
        }
        return this.logResult({
          provider: 'RESEND',
          providerAccountId: config.providerAccountId,
          providerMessageId: null,
          outcome: 'UNKNOWN',
          failureType: 'PARSE',
          status: response.status,
        });
      }

      if (response.ok) {
        const providerMessageId = emailIdOf(payload);
        if (!providerMessageId) {
          return this.logResult({
            provider: 'RESEND',
            providerAccountId: config.providerAccountId,
            providerMessageId: null,
            outcome: 'UNKNOWN',
            failureType: 'PARSE',
            status: response.status,
          });
        }
        return this.logResult({
          provider: 'RESEND',
          providerAccountId: config.providerAccountId,
          providerMessageId,
          outcome: 'ACCEPTED',
          status: response.status,
        });
      }

      return this.logResult(this.classifyHttpError(config, response.status, payload));
    } catch (error: unknown) {
      const code = this.errorCode(error);
      if (DEFINITIVE_PRE_SEND_CODES.has(code)) {
        return this.logResult({
          provider: 'RESEND',
          providerAccountId: config.providerAccountId,
          providerMessageId: null,
          outcome: 'FAILED',
          failureType: 'NETWORK_PRE_SEND',
        });
      }
      return this.logResult({
        provider: 'RESEND',
        providerAccountId: config.providerAccountId,
        providerMessageId: null,
        outcome: 'UNKNOWN',
        failureType: 'NETWORK_AMBIGUOUS',
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private classifyHttpError(
    config: ResendConfig,
    status: number,
    payload: unknown,
  ): ResendSendResult {
    const base = {
      provider: 'RESEND' as const,
      providerAccountId: config.providerAccountId,
      providerMessageId: null,
      status,
    };
    const type = errorTypeOf(payload);

    if (status === 401 || status === 403) {
      return {
        ...base,
        outcome: 'FAILED',
        failureType: 'AUTHENTICATION',
      };
    }
    if (status === 400 || status === 422) {
      return { ...base, outcome: 'FAILED', failureType: 'VALIDATION' };
    }
    if (status === 429) {
      return { ...base, outcome: 'FAILED', failureType: 'RATE_LIMIT' };
    }
    if (status === 409) {
      if (type === 'invalid_idempotent_request') {
        return {
          ...base,
          outcome: 'FAILED',
          failureType: 'IDEMPOTENCY_CONFLICT',
        };
      }
      // Concurrent or unknown idempotency conflicts may have accepted the send.
      return {
        ...base,
        outcome: 'UNKNOWN',
        failureType: 'IDEMPOTENCY_CONFLICT',
      };
    }
    if (status >= 500) {
      return {
        ...base,
        outcome: 'UNKNOWN',
        failureType: 'PROVIDER_SERVER',
      };
    }
    return { ...base, outcome: 'FAILED', failureType: 'VALIDATION' };
  }

  private errorCode(error: unknown): string {
    const nested = (error as { cause?: { code?: unknown } })?.cause?.code;
    if (typeof nested === 'string') return nested.toUpperCase();
    const direct = (error as { code?: unknown })?.code;
    if (typeof direct === 'string') return direct.toUpperCase();
    const name = (error as { name?: unknown })?.name;
    return typeof name === 'string' ? name.toUpperCase() : '';
  }

  private logResult(result: ResendSendResult): ResendSendResult {
    this.logger.warn(
      `Resend send outcome=${result.outcome}; failure=${result.failureType ?? 'none'}; status=${result.status ?? 'none'}`,
    );
    return result;
  }
}
