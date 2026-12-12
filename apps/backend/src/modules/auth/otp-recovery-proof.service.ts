import { Inject, Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service';
import {
  OtpProofIngestionPrismaService,
  OtpRecoveryExecutionPrismaService,
} from './otp-recovery-database.service';

/** Inject this token only from a real, authenticated provider-evidence source. */
export const OTP_EVIDENCE_AUTHENTICATOR = 'OTP_EVIDENCE_AUTHENTICATOR';
import {
  OTP_ATTEMPT_STATES,
  OTP_EVIDENCE_EVENT_TYPES,
  OTP_OBSERVED_STATES,
  OTP_RECOVERY_ACTIONS,
  OTP_SEND_PURPOSES,
  OTP_SOURCE_AUTHENTICATION_METHODS,
  canonicalizeOtpEvidence,
  createOtpAttemptTokenHash,
  createOtpMessageId,
  deriveOtpAggregateKey,
  deriveOtpRecipientHash,
  deriveOtpSubjectDigest,
  hashCanonicalEvidence,
  hashRawEvidence,
  isKnownValue,
  type OtpAttemptState,
  type OtpEvidenceEventType,
  type OtpObservedState,
  type OtpProofPurpose,
  type OtpRecoveryAction,
  type OtpSourceAuthenticationMethod,
} from './otp-proof-identity';

/** Minimal transaction-capable client surface used by this foundation. */
export interface OtpRecoveryPrismaClient {
  $queryRaw<T = unknown>(
    strings: TemplateStringsArray,
    ...values: any[]
  ): Promise<T>;
  $executeRaw(
    strings: TemplateStringsArray,
    ...values: any[]
  ): Promise<number>;
  $transaction<T>(
    callback: (client: OtpRecoveryPrismaClient) => Promise<T>,
  ): Promise<T>;
}

export interface OtpSendAttemptInput {
  purpose: OtpProofPurpose;
  subject: string;
  recipient: string;
  reservedBy: string;
  aggregateWindowStart: Date;
  cooldownEpoch: Date;
  hitCountSnapshot: number;
  idempotencyKey: string;
  providerAccountId?: string | null;
  ownerId?: string | null;
}

export interface OtpSendAttemptRecord {
  attemptId: string;
  tokenHash: string;
  aggregateKey: string;
  purpose: OtpProofPurpose;
  subjectDigest: string;
  recipientHash: string;
  providerAccountId: string | null;
  messageId: string;
  providerMessageId: string | null;
  reservedBy: string;
  ownerId: string | null;
  state: OtpAttemptState;
  aggregateWindowStart: Date;
  cooldownEpoch: Date;
  hitCountSnapshot: number;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OtpEvidenceSubmission {
  attemptId: string;
  purpose: OtpProofPurpose;
  subject: string;
  recipient: string;
  rawEvidence: string;
  rawEvidenceRef: string;
  eventType: OtpEvidenceEventType;
  observedState: OtpObservedState;
  providerMessageId: string;
  providerAccountId: string;
  providerEventTimestamp: string | Date;
  sourceIdentity: string;
  sourceReference: string;
  capturedAt: Date;
  retainedUntil: Date;
  recordedBy: string;
}

export interface OtpEvidenceAuthenticationResult {
  authenticated: boolean;
  authenticationMethod: OtpSourceAuthenticationMethod;
  authenticationReference: string;
  sourceIdentity: string;
  sourceReference: string;
  eventType: OtpEvidenceEventType;
  observedState: OtpObservedState;
  providerMessageId: string;
  providerAccountId: string;
  providerEventTimestamp: string | Date;
}

/**
 * Production implementations must be supplied by an authenticated provider
 * evidence source. There is deliberately no default/fake verifier.
 */
export interface OtpEvidenceAuthenticator {
  readonly method: OtpSourceAuthenticationMethod;
  authenticate(
    submission: OtpEvidenceSubmission,
  ): Promise<OtpEvidenceAuthenticationResult>;
}

export interface OtpRecoveryInput {
  proofId: string;
  action: OtpRecoveryAction;
  operatorIdentity: string;
  reason: string;
  /** Optional caller assertion; the proof's target attempt remains authoritative. */
  expectedAttemptId?: string;
}

export interface OtpRecoveryResult {
  proofId: string;
  attemptId: string;
  action: OtpRecoveryAction;
  previousState: OtpAttemptState;
  newState: OtpAttemptState;
  auditId: string;
}

export class OtpProofError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'OTP_PROOF_ERROR',
  ) {
    super(message);
    this.name = 'OtpProofError';
  }
}

export class OtpProofDuplicateError extends OtpProofError {
  constructor(message = 'Duplicate OTP recovery evidence') {
    super(message, 'OTP_PROOF_DUPLICATE');
    this.name = 'OtpProofDuplicateError';
  }
}

export class OtpProofCorrelationError extends OtpProofError {
  constructor(message: string) {
    super(message, 'OTP_PROOF_CORRELATION_MISMATCH');
    this.name = 'OtpProofCorrelationError';
  }
}

export class OtpProofUnauthenticatedError extends OtpProofError {
  constructor(message = 'OTP recovery evidence is not authenticated') {
    super(message, 'OTP_PROOF_UNAUTHENTICATED');
    this.name = 'OtpProofUnauthenticatedError';
  }
}

type AttemptRow = {
  attempt_id: string;
  token_hash: string;
  aggregate_key: string;
  purpose: string;
  subject_digest: string;
  recipient_hash: string;
  provider_account_id: string | null;
  message_id: string;
  provider_message_id: string | null;
  reserved_by: string;
  owner_id: string | null;
  state: string;
  aggregate_window_start: Date | string;
  cooldown_epoch: Date | string;
  hit_count_snapshot: number | bigint;
  idempotency_key: string;
  created_at: Date | string;
  updated_at: Date | string;
};

type ProofTargetRow = {
  attempt_id: string;
  aggregate_key: string;
};

type ProofRow = {
  proof_id: string;
  attempt_id: string;
  token_hash: string;
  aggregate_key: string;
  purpose: string;
  subject_digest: string;
  message_id: string;
  provider_message_id: string;
  recipient_hash: string;
  provider_account_id: string;
  event_type: string;
  observed_state: string;
  source_identity: string;
  source_reference: string;
  canonical_evidence_hash: string;
  source_authentication_method: string;
  source_authentication_reference: string;
  retained_until: Date | string;
  consumed_at: Date | string | null;
};

const RECOVERABLE_STATES: readonly OtpAttemptState[] = ['SENDING', 'UNKNOWN'];

const ACTION_TARGET: Record<OtpRecoveryAction, OtpAttemptState> = {
  CONFIRM_ACCEPT: 'ACCEPTED',
  CONFIRM_REJECT: 'FAILED',
  ABANDON: 'ABANDONED',
};

const ACTION_EVENTS: Record<OtpRecoveryAction, readonly OtpEvidenceEventType[]> =
  {
    CONFIRM_ACCEPT: ['PROVIDER_LOG_ACCEPTED'],
    CONFIRM_REJECT: ['PROVIDER_LOG_REJECTED', 'PROVIDER_LOG_NON_ACCEPTANCE'],
    ABANDON: [
      'PROVIDER_LOG_NON_ACCEPTANCE',
      'PROVIDER_API_CANCELLED',
      'PROVIDER_API_FENCED',
    ],
  };

const ACTION_OBSERVED_STATES: Record<
  OtpRecoveryAction,
  readonly OtpObservedState[]
> = {
  CONFIRM_ACCEPT: ['SMTP_ACCEPTED'],
  CONFIRM_REJECT: ['SMTP_REJECTED_BEFORE_DATA', 'SMTP_NON_ACCEPTANCE_CONFIRMED'],
  ABANDON: [
    'SMTP_NON_ACCEPTANCE_CONFIRMED',
    'SMTP_CANCELLED',
    'SMTP_FENCED',
  ],
};

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function asText(value: string): string {
  return value.normalize('NFKC').trim();
}

function assertKnown<T extends string>(
  value: string,
  allowed: readonly T[],
  label: string,
): asserts value is T {
  if (!isKnownValue(value, allowed)) {
    throw new OtpProofError(`Unknown ${label}: ${value}`, 'OTP_PROOF_INVALID');
  }
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string } | null;
  return candidate?.code === 'P2002' || candidate?.code === '23505';
}

function requireAuthenticated(
  result: OtpEvidenceAuthenticationResult,
): asserts result is OtpEvidenceAuthenticationResult {
  if (!result.authenticated) {
    throw new OtpProofUnauthenticatedError();
  }
}

/**
 * Proof correlation and provenance foundation only. This service does not
 * perform SMTP delivery, T1/T2 authorization, legacy cutover, or cooldown
 * redesign.
 */
@Injectable()
export class OtpRecoveryProofService {
  constructor(
    @Inject(PrismaService) private readonly prisma: OtpRecoveryPrismaClient,
    @Inject(OtpProofIngestionPrismaService)
    private readonly ingestionClient: OtpRecoveryPrismaClient,
    @Inject(OtpRecoveryExecutionPrismaService)
    private readonly recoveryClient: OtpRecoveryPrismaClient,
    @Optional()
    @Inject(OTP_EVIDENCE_AUTHENTICATOR)
    private readonly authenticator?: OtpEvidenceAuthenticator,
  ) {}

  /** Creates the durable attempt identity before SMTP submission. */
  async createAttempt(input: OtpSendAttemptInput): Promise<OtpSendAttemptRecord> {
    assertKnown(input.purpose, OTP_SEND_PURPOSES, 'OTP purpose');

    const attemptId = cryptoUuid();
    const tokenHash = createOtpAttemptTokenHash();
    const aggregateKey = deriveOtpAggregateKey(input.purpose, input.subject);
    const subjectDigest = deriveOtpSubjectDigest(input.purpose, input.subject);
    const recipientHash = deriveOtpRecipientHash(input.recipient);
    const messageId = createOtpMessageId();
    const now = new Date();

    const inserted = await this.prisma.$executeRaw`
      /* otp_recovery_create_attempt */
      INSERT INTO "otp_send_attempts" (
        "attempt_id", "token_hash", "aggregate_key", "purpose",
        "subject_digest", "recipient_hash", "provider_account_id",
        "message_id", "provider_message_id", "reserved_by", "owner_id",
        "state", "aggregate_window_start", "cooldown_epoch",
        "hit_count_snapshot", "idempotency_key", "created_at", "updated_at"
      ) VALUES (
        ${attemptId}, ${tokenHash}, ${aggregateKey}, ${input.purpose},
        ${subjectDigest}, ${recipientHash}, ${input.providerAccountId ?? null},
        ${messageId}, NULL, ${asText(input.reservedBy)}, ${input.ownerId ?? null},
        'PENDING', ${input.aggregateWindowStart}, ${input.cooldownEpoch},
        ${input.hitCountSnapshot}, ${asText(input.idempotencyKey)}, ${now}, ${now}
      )
    `;
    if (inserted !== 1) {
      throw new OtpProofError(
        `Attempt insert affected ${inserted} rows, expected 1`,
        'OTP_ATTEMPT_INSERT_COUNT',
      );
    }

    return {
      attemptId,
      tokenHash,
      aggregateKey,
      purpose: input.purpose,
      subjectDigest,
      recipientHash,
      providerAccountId: input.providerAccountId ?? null,
      messageId,
      providerMessageId: null,
      reservedBy: asText(input.reservedBy),
      ownerId: input.ownerId ?? null,
      state: 'PENDING',
      aggregateWindowStart: input.aggregateWindowStart,
      cooldownEpoch: input.cooldownEpoch,
      hitCountSnapshot: input.hitCountSnapshot,
      idempotencyKey: asText(input.idempotencyKey),
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Dedicated ingestion boundary. With no authenticated provider evidence
   * source configured this method always fails closed.
   */
  async ingestAuthenticatedEvidence(
    submission: OtpEvidenceSubmission,
  ): Promise<{ proofId: string; canonicalEvidenceHash: string }> {
    if (!this.authenticator) {
      throw new OtpProofUnauthenticatedError(
        'No authenticated provider evidence source is configured',
      );
    }

    assertKnown(submission.purpose, OTP_SEND_PURPOSES, 'OTP purpose');
    assertKnown(
      submission.eventType,
      OTP_EVIDENCE_EVENT_TYPES,
      'evidence event type',
    );
    assertKnown(
      submission.observedState,
      OTP_OBSERVED_STATES,
      'observed state',
    );

    const authentication = await this.authenticator.authenticate(submission);
    requireAuthenticated(authentication);
    assertKnown(
      authentication.authenticationMethod,
      OTP_SOURCE_AUTHENTICATION_METHODS,
      'source authentication method',
    );
    if (
      authentication.authenticationMethod !== this.authenticator.method ||
      asText(authentication.sourceIdentity) !== asText(submission.sourceIdentity) ||
      asText(authentication.sourceReference) !== asText(submission.sourceReference) ||
      authentication.eventType !== submission.eventType ||
      authentication.observedState !== submission.observedState ||
      asText(authentication.providerMessageId) !== asText(submission.providerMessageId) ||
      asText(authentication.providerAccountId) !== asText(submission.providerAccountId) ||
      asDate(authentication.providerEventTimestamp).toISOString() !==
        asDate(submission.providerEventTimestamp).toISOString()
    ) {
      throw new OtpProofUnauthenticatedError(
        'Authenticated evidence does not match the submitted evidence',
      );
    }
    if (!asText(authentication.authenticationReference)) {
      throw new OtpProofUnauthenticatedError(
        'Evidence authentication reference is missing',
      );
    }

    const proofId = cryptoUuid();
    const rawEvidenceHash = hashRawEvidence(submission.rawEvidence);

    return this.ingestionClient.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT set_config('jeasr.otp_proof_ingest_authorization', 'authorized', true)
      `;

      const attempts = await tx.$queryRaw<AttemptRow[]>`
        /* otp_recovery_proof_attempt_lookup */
        SELECT
          attempt_id, token_hash, aggregate_key, purpose, subject_digest,
          recipient_hash, provider_account_id, message_id, provider_message_id,
          reserved_by, owner_id, state, aggregate_window_start, cooldown_epoch,
          hit_count_snapshot, idempotency_key, created_at, updated_at
        FROM "otp_send_attempts"
        WHERE attempt_id = ${submission.attemptId}
        FOR UPDATE
      `;
      const attempt = attempts[0];
      if (!attempt) {
        throw new OtpProofCorrelationError('Target attempt does not exist');
      }

      const expectedSubjectDigest = deriveOtpSubjectDigest(
        submission.purpose,
        submission.subject,
      );
      const expectedRecipientHash = deriveOtpRecipientHash(submission.recipient);
      const expectedAggregateKey = deriveOtpAggregateKey(
        submission.purpose,
        submission.subject,
      );

      if (
        attempt.aggregate_key !== expectedAggregateKey ||
        attempt.purpose !== submission.purpose ||
        attempt.subject_digest !== expectedSubjectDigest ||
        attempt.recipient_hash !== expectedRecipientHash ||
        !asText(attempt.message_id)
      ) {
        throw new OtpProofCorrelationError(
          'Submitted evidence identity does not match the target attempt',
        );
      }
      if (
        !attempt.provider_message_id ||
        asText(attempt.provider_message_id) !==
          asText(submission.providerMessageId)
      ) {
        throw new OtpProofCorrelationError(
          'Attempt provider message identity is unknown or mismatched',
        );
      }
      if (!attempt.provider_account_id) {
        throw new OtpProofCorrelationError(
          'Attempt provider account identity is unknown',
        );
      }
      if (
        asText(attempt.provider_account_id) !==
        asText(submission.providerAccountId)
      ) {
        throw new OtpProofCorrelationError(
          'Provider account identity mismatch',
        );
      }
      if (!RECOVERABLE_STATES.includes(attempt.state as OtpAttemptState)) {
        throw new OtpProofError(
          'Evidence may only be ingested for a recoverable attempt',
          'OTP_PROOF_INVALID_STATE',
        );
      }

      const canonicalEvidence = canonicalizeOtpEvidence({
        attemptId: attempt.attempt_id,
        tokenHash: attempt.token_hash,
        aggregateKey: attempt.aggregate_key,
        purpose: attempt.purpose as OtpProofPurpose,
        subjectDigest: attempt.subject_digest,
        messageId: attempt.message_id,
        providerMessageId: submission.providerMessageId,
        recipientHash: attempt.recipient_hash,
        providerAccountId: submission.providerAccountId,
        eventType: submission.eventType,
        observedState: submission.observedState,
        providerEventTimestamp: asDate(
          submission.providerEventTimestamp,
        ).toISOString(),
        sourceIdentity: submission.sourceIdentity,
        sourceReference: submission.sourceReference,
        rawEvidenceHash,
      });
      const canonicalEvidenceHash = hashCanonicalEvidence(canonicalEvidence);

      try {
        const inserted = await tx.$executeRaw`
          /* otp_recovery_proof_insert */
          INSERT INTO "otp_recovery_proofs" (
            "proof_id", "attempt_id", "token_hash", "aggregate_key", "purpose",
            "subject_digest", "message_id", "provider_message_id",
            "recipient_hash", "provider_account_id", "event_type",
            "observed_state", "source_identity", "source_reference",
            "canonical_evidence_hash", "raw_evidence_hash", "raw_evidence_ref",
            "source_authentication_method", "source_authentication_reference",
            "captured_at", "received_at", "retained_until", "recorded_by"
          ) VALUES (
            ${proofId}, ${attempt.attempt_id}, ${attempt.token_hash},
            ${attempt.aggregate_key}, ${attempt.purpose}, ${attempt.subject_digest},
            ${attempt.message_id}, ${asText(submission.providerMessageId)},
            ${attempt.recipient_hash}, ${asText(submission.providerAccountId)},
            ${submission.eventType}, ${submission.observedState},
            ${asText(submission.sourceIdentity)}, ${asText(submission.sourceReference)},
            ${canonicalEvidenceHash}, ${rawEvidenceHash},
            ${asText(submission.rawEvidenceRef)},
            ${authentication.authenticationMethod},
            ${asText(authentication.authenticationReference)},
            ${submission.capturedAt}, now(), ${submission.retainedUntil},
            ${asText(submission.recordedBy)}
          )
        `;
        if (inserted !== 1) {
          throw new OtpProofError(
            `Proof insert affected ${inserted} rows, expected 1`,
            'OTP_PROOF_INSERT_COUNT',
          );
        }
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new OtpProofDuplicateError();
        }
        throw error;
      }

      return { proofId, canonicalEvidenceHash };
    });
  }

  /**
   * Atomic proof-bound recovery. The proof's immutable target identity is
   * authoritative; a caller-supplied attempt ID may only agree with it.
   */
  async recover(input: OtpRecoveryInput): Promise<OtpRecoveryResult> {
    assertKnown(input.action, OTP_RECOVERY_ACTIONS, 'recovery action');

    const targetRows = await this.recoveryClient.$queryRaw<ProofTargetRow[]>`
      /* otp_recovery_proof_target_lookup */
      SELECT attempt_id, aggregate_key
      FROM "otp_recovery_proofs"
      WHERE proof_id = ${input.proofId}
    `;
    const target = targetRows[0];
    if (!target) {
      throw new OtpProofError('Recovery proof does not exist', 'OTP_PROOF_MISSING');
    }
    if (
      input.expectedAttemptId &&
      asText(input.expectedAttemptId) !== asText(target.attempt_id)
    ) {
      throw new OtpProofCorrelationError(
        'Caller attempt ID conflicts with the proof target attempt',
      );
    }

    return this.recoveryClient.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT set_config('jeasr.otp_recovery_authorization', 'authorized', true)
      `;
      await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${target.aggregate_key}, 0))
      `;

      const attempts = await tx.$queryRaw<AttemptRow[]>`
        /* otp_recovery_attempt_lock */
        SELECT
          attempt_id, token_hash, aggregate_key, purpose, subject_digest,
          recipient_hash, provider_account_id, message_id, provider_message_id,
          reserved_by, owner_id, state, aggregate_window_start, cooldown_epoch,
          hit_count_snapshot, idempotency_key, created_at, updated_at
        FROM "otp_send_attempts"
        WHERE attempt_id = ${target.attempt_id}
        FOR UPDATE
      `;
      const attempt = attempts[0];
      if (!attempt) {
        throw new OtpProofCorrelationError('Target attempt does not exist');
      }

      const proofs = await tx.$queryRaw<ProofRow[]>`
        /* otp_recovery_proof_lock */
        SELECT
          proof_id, attempt_id, token_hash, aggregate_key, purpose,
          subject_digest, message_id, provider_message_id, recipient_hash,
          provider_account_id, event_type, observed_state, source_identity,
          source_reference, canonical_evidence_hash,
          source_authentication_method, source_authentication_reference,
          retained_until, consumed_at
        FROM "otp_recovery_proofs"
        WHERE proof_id = ${input.proofId}
        FOR UPDATE
      `;
      const proof = proofs[0];
      if (!proof) {
        throw new OtpProofError('Recovery proof does not exist', 'OTP_PROOF_MISSING');
      }

      this.assertProofMatchesAttempt(proof, attempt);

      if (proof.consumed_at !== null) {
        throw new OtpProofError('Recovery proof was already consumed', 'OTP_PROOF_REPLAY');
      }
      if (asDate(proof.retained_until) <= new Date()) {
        throw new OtpProofError('Recovery proof retention expired', 'OTP_PROOF_EXPIRED');
      }
      if (!RECOVERABLE_STATES.includes(attempt.state as OtpAttemptState)) {
        throw new OtpProofError(
          'Attempt is not recoverable from its current state',
          'OTP_ATTACK_INVALID_STATE',
        );
      }
      if (!ACTION_EVENTS[input.action].includes(proof.event_type as OtpEvidenceEventType)) {
        throw new OtpProofError(
          'Recovery action is not supported by the evidence event type',
          'OTP_RECOVERY_ACTION_MISMATCH',
        );
      }
      if (
        !ACTION_OBSERVED_STATES[input.action].includes(
          proof.observed_state as OtpObservedState,
        )
      ) {
        throw new OtpProofError(
          'Recovery action is not supported by the observed provider state',
          'OTP_RECOVERY_OBSERVED_STATE_MISMATCH',
        );
      }
      assertKnown(
        proof.source_authentication_method,
        OTP_SOURCE_AUTHENTICATION_METHODS,
        'source authentication method',
      );
      if (
        !asText(proof.source_authentication_reference) ||
        !asText(proof.source_identity)
      ) {
        throw new OtpProofUnauthenticatedError(
          'Proof has no authenticated source identity',
        );
      }

      const newState = ACTION_TARGET[input.action];
      const auditId = cryptoUuid();
      const previousState = attempt.state as OtpAttemptState;

      const attemptUpdates = await tx.$executeRaw`
        /* otp_recovery_attempt_update */
        UPDATE "otp_send_attempts"
        SET state = ${newState}, updated_at = now()
        WHERE attempt_id = ${proof.attempt_id}
          AND state IN ('SENDING','UNKNOWN')
      `;
      if (attemptUpdates !== 1) {
        throw new OtpProofError(
          `Attempt transition affected ${attemptUpdates} rows, expected 1`,
          'OTP_RECOVERY_ATTEMPT_COUNT',
        );
      }

      const proofUpdates = await tx.$executeRaw`
        /* otp_recovery_proof_consume */
        UPDATE "otp_recovery_proofs"
        SET consumed_at = now(),
            consumed_by = ${asText(input.operatorIdentity)},
            consumed_action = ${input.action}
        WHERE proof_id = ${proof.proof_id}
          AND consumed_at IS NULL
      `;
      if (proofUpdates !== 1) {
        throw new OtpProofError(
          `Proof consumption affected ${proofUpdates} rows, expected 1`,
          'OTP_RECOVERY_PROOF_COUNT',
        );
      }

      const auditInserts = await tx.$executeRaw`
        /* otp_recovery_audit_insert */
        INSERT INTO "otp_recovery_audits" (
          "audit_id", "attempt_id", "proof_id", "previous_state", "new_state",
          "action", "source_identity", "source_reference", "operator_identity",
          "reason", "canonical_evidence_hash", "created_at"
        ) VALUES (
          ${auditId}, ${proof.attempt_id}, ${proof.proof_id}, ${previousState},
          ${newState}, ${input.action}, ${proof.source_identity},
          ${proof.source_reference}, ${asText(input.operatorIdentity)},
          ${asText(input.reason)}, ${proof.canonical_evidence_hash}, now()
        )
      `;
      if (auditInserts !== 1) {
        throw new OtpProofError(
          `Audit insertion affected ${auditInserts} rows, expected 1`,
          'OTP_RECOVERY_AUDIT_COUNT',
        );
      }

      return {
        proofId: proof.proof_id,
        attemptId: proof.attempt_id,
        action: input.action,
        previousState,
        newState,
        auditId,
      };
    });
  }

  private assertProofMatchesAttempt(proof: ProofRow, attempt: AttemptRow): void {
    const comparisons: Array<[string, string | null, string | null]> = [
      ['attempt ID', proof.attempt_id, attempt.attempt_id],
      ['token hash', proof.token_hash, attempt.token_hash],
      ['aggregate key', proof.aggregate_key, attempt.aggregate_key],
      ['purpose', proof.purpose, attempt.purpose],
      ['subject digest', proof.subject_digest, attempt.subject_digest],
      ['message ID', proof.message_id, attempt.message_id],
      ['recipient hash', proof.recipient_hash, attempt.recipient_hash],
      ['provider account', proof.provider_account_id, attempt.provider_account_id],
    ];

    for (const [label, left, right] of comparisons) {
      if (left === null || right === null || asText(left) !== asText(right)) {
        throw new OtpProofCorrelationError(`${label} mismatch`);
      }
    }

    if (
      !attempt.provider_message_id ||
      asText(proof.provider_message_id) !== asText(attempt.provider_message_id)
    ) {
      throw new OtpProofCorrelationError('Provider message ID mismatch');
    }
  }
}

function cryptoUuid(): string {
  return randomUUID();
}
