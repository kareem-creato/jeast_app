import * as crypto from 'node:crypto';

export const OTP_SEND_PURPOSES = [
  'email',
  'institutional-email',
  'organization-email',
  'student-registration',
  'institution-registration',
] as const;

export const OTP_SOURCE_AUTHENTICATION_METHODS = [
  'PROVIDER_SIGNED_WEBHOOK',
  'PROVIDER_API_RESPONSE',
  'CONTROLLED_EXPORT_MANIFEST',
] as const;

export const OTP_EVIDENCE_EVENT_TYPES = [
  'PROVIDER_LOG_ACCEPTED',
  'PROVIDER_LOG_REJECTED',
  'PROVIDER_LOG_NON_ACCEPTANCE',
  'PROVIDER_API_CANCELLED',
  'PROVIDER_API_FENCED',
] as const;

export const OTP_OBSERVED_STATES = [
  'SMTP_ACCEPTED',
  'SMTP_REJECTED_BEFORE_DATA',
  'SMTP_NON_ACCEPTANCE_CONFIRMED',
  'SMTP_CANCELLED',
  'SMTP_FENCED',
] as const;

export const OTP_ATTEMPT_STATES = [
  'PENDING',
  'SENDING',
  'UNKNOWN',
  'ACCEPTED',
  'FAILED',
  'ABANDONED',
  'EXPIRED',
] as const;

export const OTP_RECOVERY_ACTIONS = [
  'CONFIRM_ACCEPT',
  'CONFIRM_REJECT',
  'ABANDON',
] as const;

export type OtpProofPurpose = (typeof OTP_SEND_PURPOSES)[number];
export type OtpSourceAuthenticationMethod =
  (typeof OTP_SOURCE_AUTHENTICATION_METHODS)[number];
export type OtpEvidenceEventType = (typeof OTP_EVIDENCE_EVENT_TYPES)[number];
export type OtpObservedState = (typeof OTP_OBSERVED_STATES)[number];
export type OtpAttemptState = (typeof OTP_ATTEMPT_STATES)[number];
export type OtpRecoveryAction = (typeof OTP_RECOVERY_ACTIONS)[number];

export type OtpCanonicalEvidence = {
  attemptId: string;
  tokenHash: string;
  aggregateKey: string;
  purpose: OtpProofPurpose;
  subjectDigest: string;
  messageId: string;
  providerMessageId: string;
  recipientHash: string;
  providerAccountId: string;
  eventType: OtpEvidenceEventType;
  observedState: OtpObservedState;
  providerEventTimestamp: string;
  sourceIdentity: string;
  sourceReference: string;
  rawEvidenceHash: string;
};

function requireHashSecret(): string {
  const secret = process.env.LOGIN_EVENT_HASH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('LOGIN_EVENT_HASH_SECRET must be configured.');
  }
  return secret;
}

function normalizeSubject(subject: string): string {
  return subject.trim().toLowerCase();
}

export function deriveOtpSubjectDigest(
  purpose: OtpProofPurpose,
  subject: string,
): string {
  return crypto
    .createHmac('sha256', requireHashSecret())
    .update(`${purpose}:${normalizeSubject(subject)}`)
    .digest('hex')
    .slice(0, 48);
}

export function deriveOtpAggregateKey(
  purpose: OtpProofPurpose,
  subject: string,
): string {
  return `otp-send:${deriveOtpSubjectDigest(purpose, subject)}`;
}

export function deriveOtpRecipientHash(recipient: string): string {
  return crypto
    .createHmac('sha256', requireHashSecret())
    .update(`recipient:${normalizeSubject(recipient)}`)
    .digest('hex');
}

/**
 * Creates an opaque server-side attempt token fingerprint. The generated
 * random token is never persisted; only its SHA-256 digest is stored.
 */
export function createOtpAttemptTokenHash(): string {
  return crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex');
}

/**
 * Generates a provider-independent message identity before SMTP submission.
 * It is stored on the attempt so evidence can be correlated even when the
 * generic SMTP provider does not expose its own Message-ID.
 */
export function createOtpMessageId(): string {
  return `${crypto.randomUUID()}@otp.jeasr.local`;
}

function normalizeCanonicalString(value: string): string {
  const normalized = value.normalize('NFKC').trim();
  if (/[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error('Canonical evidence contains forbidden control characters.');
  }
  return normalized;
}

function normalizeCanonicalTimestamp(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Canonical evidence contains an invalid timestamp.');
  }
  return date.toISOString();
}

/**
 * Produces deterministic evidence bytes. Property order, Unicode form,
 * whitespace, explicit null handling, and timestamp format are fixed here.
 */
export function canonicalizeOtpEvidence(input: OtpCanonicalEvidence): string {
  const normalized: Record<string, string | null> = {
    attemptId: normalizeCanonicalString(input.attemptId),
    tokenHash: normalizeCanonicalString(input.tokenHash).toLowerCase(),
    aggregateKey: normalizeCanonicalString(input.aggregateKey),
    purpose: normalizeCanonicalString(input.purpose).toLowerCase(),
    subjectDigest: normalizeCanonicalString(input.subjectDigest).toLowerCase(),
    messageId: normalizeCanonicalString(input.messageId),
    providerMessageId: normalizeCanonicalString(input.providerMessageId),
    recipientHash: normalizeCanonicalString(input.recipientHash).toLowerCase(),
    providerAccountId: normalizeCanonicalString(input.providerAccountId),
    eventType: normalizeCanonicalString(input.eventType).toUpperCase(),
    observedState: normalizeCanonicalString(input.observedState).toUpperCase(),
    providerEventTimestamp: normalizeCanonicalTimestamp(
      input.providerEventTimestamp,
    ),
    sourceIdentity: normalizeCanonicalString(input.sourceIdentity),
    sourceReference: normalizeCanonicalString(input.sourceReference),
    rawEvidenceHash: normalizeCanonicalString(input.rawEvidenceHash).toLowerCase(),
  };

  const ordered = Object.keys(normalized)
    .sort()
    .reduce<Record<string, string | null>>((acc, key) => {
      acc[key] = normalized[key];
      return acc;
    }, {});

  return JSON.stringify(ordered);
}

export function hashCanonicalEvidence(canonicalEvidence: string): string {
  return crypto.createHash('sha256').update(canonicalEvidence).digest('hex');
}

export function hashRawEvidence(rawEvidence: string): string {
  return crypto.createHash('sha256').update(rawEvidence).digest('hex');
}

export function isKnownValue<T extends string>(
  value: string,
  allowed: readonly T[],
): value is T {
  return (allowed as readonly string[]).includes(value);
}
