import { Injectable } from '@nestjs/common';

export interface ResendConfig {
  readonly apiKey: string;
  readonly providerAccountId: string;
  readonly from: string;
  readonly timeoutMs: number;
  readonly userAgent: string;
}

const PROVIDER_ACCOUNT_ID_PATTERN =
  /^resend:v1:[a-z0-9][a-z0-9-]{0,31}:[A-Za-z0-9][A-Za-z0-9._:-]{1,127}$/;
const API_KEY_PATTERN = /^re_[A-Za-z0-9_-]{8,}$/;
const PLACEHOLDER_FRAGMENTS = [
  'replace',
  'changeme',
  'example',
  'placeholder',
  'your-',
  'owner-assigned',
];
const DEFAULT_USER_AGENT = 'jeasr-backend/1.0 (+resend-f13)';

function invalid(name: string): Error {
  return new Error(`${name} is missing or malformed.`);
}

function isPlaceholder(value: string): boolean {
  const lowered = value.toLowerCase();
  return PLACEHOLDER_FRAGMENTS.some((fragment) => lowered.includes(fragment));
}

function requireControlFree(value: string, name: string): string {
  if (/[\u0000-\u001f\u007f]/.test(value)) throw invalid(name);
  return value;
}

/**
 * Loads only non-secret identity/transport metadata values needed by F-13.
 * The API key value is never returned in errors or logs.
 */
export function loadResendConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResendConfig {
  const apiKey = (env.RESEND_API_KEY ?? '').trim();
  if (!API_KEY_PATTERN.test(apiKey) || isPlaceholder(apiKey)) {
    throw invalid('RESEND_API_KEY');
  }

  const providerAccountId = requireControlFree(
    (env.RESEND_PROVIDER_ACCOUNT_ID ?? '').trim(),
    'RESEND_PROVIDER_ACCOUNT_ID',
  );
  if (
    !PROVIDER_ACCOUNT_ID_PATTERN.test(providerAccountId) ||
    isPlaceholder(providerAccountId)
  ) {
    throw invalid('RESEND_PROVIDER_ACCOUNT_ID');
  }

  const from = requireControlFree((env.RESEND_FROM ?? '').trim(), 'RESEND_FROM');
  if (
    !from.includes('@') ||
    from.length < 3 ||
    from.length > 320 ||
    isPlaceholder(from)
  ) {
    throw invalid('RESEND_FROM');
  }

  const timeoutRaw = (env.RESEND_TIMEOUT_MS ?? '').trim();
  if (!/^\d+$/.test(timeoutRaw)) throw invalid('RESEND_TIMEOUT_MS');
  const timeoutMs = Number(timeoutRaw);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    throw invalid('RESEND_TIMEOUT_MS');
  }

  return {
    apiKey,
    providerAccountId,
    from,
    timeoutMs,
    userAgent: DEFAULT_USER_AGENT,
  };
}

/**
 * Lazy provider configuration. Validation happens before OTP email work is
 * accepted, not at module import time, so unrelated test modules are unaffected.
 */
@Injectable()
export class ResendConfigService {
  get(): ResendConfig {
    return loadResendConfig(process.env);
  }
}
