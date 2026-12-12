import { Logger } from '@nestjs/common';
import * as dns from 'node:dns';
import { isIP } from 'node:net';

const logger = new Logger('OmniRouteClient');

const FORBIDDEN_GATEWAY_MESSAGE =
  'AI_GATEWAY_URL must not point to a loopback, private, link-local, multicast, or reserved address.';

export type OmniRouteFunction = 'assistant' | 'reports' | 'learning_identity';

const modelEnvironmentVariables: Record<OmniRouteFunction, string> = {
  assistant: 'OMNIROUTE_MODEL_ASSISTANT',
  reports: 'OMNIROUTE_MODEL_REPORTS',
  learning_identity: 'OMNIROUTE_MODEL_LEARNING_IDENTITY',
};

/** Reads the explicit model for one job; the model choice never falls back. */
export function getOmniRouteModel(job: OmniRouteFunction): string {
  const variable = modelEnvironmentVariables[job];
  const model = process.env[variable]?.trim();
  if (!model || model.startsWith('replace-')) {
    throw new Error(
      `${variable} is required. Set it to an available model identifier from the OmniRoute catalog.`,
    );
  }
  return model;
}

/** Resolves the gateway URL. Production never silently uses a default. */
function getGatewayUrl(): string {
  const configured = process.env.AI_GATEWAY_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'AI_GATEWAY_URL must be configured explicitly in production.',
    );
  }
  return 'https://ai-gateway.jeasr.internal/v1';
}

/** Normalizes a URL host before IP/name classification. */
function normalizeGatewayHost(hostname: string): string {
  let host = hostname.trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  while (host.endsWith('.')) host = host.slice(0, -1);
  return host;
}

function parseNumericPart(part: string): number | null {
  if (/^0x[0-9a-f]+$/i.test(part)) return Number.parseInt(part.slice(2), 16);
  if (/^0[0-7]+$/.test(part)) return Number.parseInt(part, 8);
  if (/^\d+$/.test(part)) return Number.parseInt(part, 10);
  return null;
}

function ipv4FromInteger(value: number): string | null {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) return null;
  return `${(value >>> 24) & 0xff}.${(value >>> 16) & 0xff}.${(value >>> 8) & 0xff}.${value & 0xff}`;
}

/** Detects decimal, hexadecimal, octal and shortened IPv4 host forms. */
function decodeNumericHost(host: string): string | null {
  if (isIP(host) === 4) return host;
  const whole = parseNumericPart(host);
  if (whole !== null) return ipv4FromInteger(whole);

  const parts = host.split('.');
  if (parts.length < 2 || parts.length > 4) return null;
  const values = parts.map(parseNumericPart);
  if (values.some((value) => value === null || !Number.isSafeInteger(value)))
    return null;
  const numbers = values as number[];
  if (numbers.slice(0, -1).some((value) => value < 0 || value > 255))
    return null;
  const maxLast = 0xffffffff >>> (8 * (parts.length - 1));
  const last = numbers[numbers.length - 1];
  if (last < 0 || last > maxLast) return null;
  let combined = last;
  for (let index = 0; index < parts.length - 1; index++)
    combined += numbers[index] * 2 ** (8 * (parts.length - 1 - index));
  return ipv4FromInteger(combined);
}

function isForbiddenIpv4(address: string): boolean {
  const octets = address.split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)
  )
    return true;
  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true; // multicast and the reserved 240/4 block
  return false;
}

function isForbiddenIpv6(address: string): boolean {
  const value = address.trim().toLowerCase();
  if (!value || value.includes('%')) return true;
  // Only global unicast (2000::/3) is acceptable; this rejects unspecified,
  // loopback, link-local, unique-local, multicast and IPv4-mapped addresses.
  if (!/^[23][0-9a-f]*:/.test(value)) return true;
  if (
    /^2001:0*db8:/.test(value) ||
    /^2001:0{0,4}:/.test(value) ||
    value.startsWith('2002:')
  )
    return true;
  return false;
}

/** Static URL gate used at startup and before every gateway request. */
export function assertSafeGatewayUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('AI_GATEWAY_URL must be a valid absolute URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    throw new Error('AI_GATEWAY_URL must use HTTP(S).');

  const host = normalizeGatewayHost(parsed.hostname);
  if (
    !host ||
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local')
  )
    throw new Error(FORBIDDEN_GATEWAY_MESSAGE);

  if (isIP(host) === 6) {
    if (isForbiddenIpv6(host)) throw new Error(FORBIDDEN_GATEWAY_MESSAGE);
    return parsed;
  }
  const numericHost = decodeNumericHost(host);
  if (numericHost && isForbiddenIpv4(numericHost))
    throw new Error(FORBIDDEN_GATEWAY_MESSAGE);
  return parsed;
}

type LookupAddress = { address: string; family: number };

function lookupGatewayHost(hostname: string): Promise<LookupAddress[]> {
  return new Promise((resolve, reject) => {
    dns.lookup(hostname, { all: true }, (error, addresses) => {
      if (error) reject(error);
      else resolve((addresses ?? []) as LookupAddress[]);
    });
  });
}

/**
 * Runtime DNS gate for production. It is asynchronous, does not make an HTTP
 * request, and fails closed if resolution errors or resolves to a blocked range.
 */
export async function assertSafeGatewayDns(parsed: URL): Promise<void> {
  const host = normalizeGatewayHost(parsed.hostname);
  if (!host || isIP(host)) return;
  let addresses: LookupAddress[];
  try {
    addresses = await lookupGatewayHost(host);
  } catch {
    throw new Error('AI_GATEWAY_URL hostname could not be resolved safely.');
  }
  if (!Array.isArray(addresses) || addresses.length === 0)
    throw new Error('AI_GATEWAY_URL hostname could not be resolved safely.');
  for (const entry of addresses) {
    const address = normalizeGatewayHost(entry?.address ?? '');
    const version = isIP(address);
    if (!version) throw new Error(FORBIDDEN_GATEWAY_MESSAGE);
    if (version === 4 && isForbiddenIpv4(address))
      throw new Error(FORBIDDEN_GATEWAY_MESSAGE);
    if (version === 6 && isForbiddenIpv6(address))
      throw new Error(FORBIDDEN_GATEWAY_MESSAGE);
  }
}

/** Validates all per-job models before the backend starts accepting traffic. */
export function validateOmniRouteModels(): void {
  for (const job of Object.keys(
    modelEnvironmentVariables,
  ) as OmniRouteFunction[]) {
    getOmniRouteModel(job);
  }

  const gatewayUrl = getGatewayUrl();
  const parsedGateway = assertSafeGatewayUrl(gatewayUrl);
  if (process.env.NODE_ENV === 'production') {
    if (parsedGateway.protocol !== 'https:') {
      throw new Error('AI_GATEWAY_URL must use HTTPS in production.');
    }
    if (!process.env.OMNIROUTE_API_KEY?.trim()) {
      throw new Error(
        'OMNIROUTE_API_KEY is required in production when OmniRoute requires authentication.',
      );
    }
  }
}

export type OmniRouteMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};
export type OmniRouteUsage = { inputTokens?: number; outputTokens?: number };

/** Sends one request to the configured OpenAI-compatible OmniRoute gateway. */
export async function callOmniRouteChatCompletion(
  messages: OmniRouteMessage[],
  model: string,
  job: OmniRouteFunction,
  onUsage?: (usage: OmniRouteUsage) => Promise<void> | void,
): Promise<string> {
  const variable = modelEnvironmentVariables[job];
  const configuredModel = getOmniRouteModel(job);
  if (model !== configuredModel) {
    throw new Error(
      `${variable} does not permit the supplied model. A fallback or override model is not allowed.`,
    );
  }
  const gatewayUrl = getGatewayUrl();
  const parsedGateway = assertSafeGatewayUrl(gatewayUrl);
  const apiKey = process.env.OMNIROUTE_API_KEY?.trim();
  if (process.env.NODE_ENV === 'production' && !apiKey) {
    throw new Error('OMNIROUTE_API_KEY is required in production.');
  }
  if (process.env.NODE_ENV === 'production')
    await assertSafeGatewayDns(parsedGateway);
  const endpoint = `${gatewayUrl}/chat/completions`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ model, messages }),
    signal: AbortSignal.timeout(60_000),
    // DNS/URL validation must not be bypassed by an upstream redirect.
    redirect: 'manual',
  });

  if (response.status >= 300 && response.status < 400) {
    throw new Error('OmniRoute redirects are not permitted');
  }
  if (!response.ok) {
    throw new Error(`OmniRoute returned HTTP ${response.status}`);
  }

  type CompletionResponse = {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: {
      prompt_tokens?: unknown;
      input_tokens?: unknown;
      completion_tokens?: unknown;
      output_tokens?: unknown;
    };
  };
  const tokenCount = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  const result = (await response.json()) as CompletionResponse;
  const content = result.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('OmniRoute response did not contain assistant text');
  }
  // Usage is billable only after a valid assistant response exists. Settling
  // before this check charged failed/invalid completions as completed work.
  const usage = result.usage;
  const inputTokens = tokenCount(
    usage?.prompt_tokens ?? usage?.input_tokens,
  );
  const outputTokens = tokenCount(
    usage?.completion_tokens ?? usage?.output_tokens,
  );
  logger.log(
    `usage job=${job} model=${model} input_tokens=${inputTokens ?? 'unknown'} output_tokens=${outputTokens ?? 'unknown'}`,
  );
  await onUsage?.({ inputTokens, outputTokens });
  return content.trim();
}

/** Parses JSON returned as plain text or inside a Markdown code fence. */
export function parseOmniRouteJson(content: string): any {
  const normalized = content
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  return JSON.parse(normalized);
}
