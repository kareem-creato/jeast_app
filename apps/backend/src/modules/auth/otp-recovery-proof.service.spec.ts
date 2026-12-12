import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  OtpProofCorrelationError,
  OtpProofDuplicateError,
  OtpProofError,
  OtpProofUnauthenticatedError,
  OtpRecoveryProofService,
  type OtpEvidenceAuthenticator,
  type OtpRecoveryPrismaClient,
  type OtpSendAttemptInput,
} from './otp-recovery-proof.service';
import {
  canonicalizeOtpEvidence,
  deriveOtpAggregateKey,
  deriveOtpRecipientHash,
  deriveOtpSubjectDigest,
  hashCanonicalEvidence,
  type OtpEvidenceEventType,
  type OtpObservedState,
} from './otp-proof-identity';

type AttemptState =
  | 'PENDING'
  | 'SENDING'
  | 'UNKNOWN'
  | 'ACCEPTED'
  | 'FAILED'
  | 'ABANDONED'
  | 'EXPIRED';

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
  state: AttemptState;
  aggregate_window_start: Date;
  cooldown_epoch: Date;
  hit_count_snapshot: number;
  idempotency_key: string;
  created_at: Date;
  updated_at: Date;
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
  captured_at: Date;
  received_at: Date;
  retained_until: Date;
  recorded_by: string;
  consumed_at: Date | null;
  consumed_by: string | null;
  consumed_action: string | null;
};

type HarnessOptions = {
  failAudit?: boolean;
  proofInsertErrorCode?: string;
  authenticate?: boolean;
};

function clone<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, nested) =>
      nested instanceof Date ? { __date: nested.toISOString() } : nested,
    ),
    (_key, nested) =>
      nested && typeof nested === 'object' && '__date' in nested
        ? new Date(nested.__date)
        : nested,
  ) as T;
}

function makeAuthenticator(options: HarnessOptions = {}) {
  const authenticate = jest.fn(async (submission: any) => ({
    authenticated: options.authenticate ?? true,
    authenticationMethod: 'PROVIDER_API_RESPONSE' as const,
    authenticationReference: 'auth-reference-1',
    sourceIdentity: submission.sourceIdentity,
    sourceReference: submission.sourceReference,
    eventType: submission.eventType,
    observedState: submission.observedState,
    providerMessageId: submission.providerMessageId,
    providerAccountId: submission.providerAccountId,
    providerEventTimestamp: submission.providerEventTimestamp,
  }));
  return {
    method: 'PROVIDER_API_RESPONSE' as const,
    authenticate,
  } satisfies OtpEvidenceAuthenticator;
}

function makeHarness(options: HarnessOptions = {}) {
  const attempts = new Map<string, AttemptRow>();
  const proofs = new Map<string, ProofRow>();
  const audits: any[] = [];

  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('set_config')) return [];
      if (sql.includes('pg_advisory_xact_lock')) return [];
      if (sql.includes('otp_recovery_proof_target_lookup')) {
        const proof = proofs.get(String(values[0]));
        return proof
          ? [{ attempt_id: proof.attempt_id, aggregate_key: proof.aggregate_key }]
          : [];
      }
      if (
        sql.includes('otp_recovery_proof_attempt_lookup') ||
        sql.includes('otp_recovery_attempt_lock')
      ) {
        const attempt = attempts.get(String(values[0]));
        return attempt ? [clone(attempt)] : [];
      }
      if (sql.includes('otp_recovery_proof_lock')) {
        const proof = proofs.get(String(values[0]));
        return proof ? [clone(proof)] : [];
      }
      throw new Error(`Unexpected raw query: ${sql}`);
    },
    $executeRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('otp_recovery_proof_insert')) {
        if (options.proofInsertErrorCode) {
          throw Object.assign(new Error('duplicate'), {
            code: options.proofInsertErrorCode,
          });
        }
        const proof: ProofRow = {
          proof_id: String(values[0]),
          attempt_id: String(values[1]),
          token_hash: String(values[2]),
          aggregate_key: String(values[3]),
          purpose: String(values[4]),
          subject_digest: String(values[5]),
          message_id: String(values[6]),
          provider_message_id: String(values[7]),
          recipient_hash: String(values[8]),
          provider_account_id: String(values[9]),
          event_type: String(values[10]),
          observed_state: String(values[11]),
          source_identity: String(values[12]),
          source_reference: String(values[13]),
          canonical_evidence_hash: String(values[14]),
          raw_evidence_hash: String(values[15]),
          raw_evidence_ref: String(values[16]),
          source_authentication_method: String(values[17]),
          source_authentication_reference: String(values[18]),
          captured_at: new Date(values[19]),
          received_at: new Date(),
          retained_until: new Date(values[20]),
          recorded_by: String(values[21]),
          consumed_at: null,
          consumed_by: null,
          consumed_action: null,
        };
        proofs.set(proof.proof_id, proof);
        return 1;
      }
      if (sql.includes('otp_recovery_attempt_update')) {
        const attempt = attempts.get(String(values[1]));
        if (!attempt || !['SENDING', 'UNKNOWN'].includes(attempt.state)) return 0;
        attempt.state = values[0] as AttemptState;
        attempt.updated_at = new Date();
        return 1;
      }
      if (sql.includes('otp_recovery_proof_consume')) {
        const proof = proofs.get(String(values[2]));
        if (!proof || proof.consumed_at) return 0;
        proof.consumed_at = new Date();
        proof.consumed_by = String(values[0]);
        proof.consumed_action = String(values[1]);
        return 1;
      }
      if (sql.includes('otp_recovery_audit_insert')) {
        if (options.failAudit) {
          throw new Error('audit insert failed');
        }
        audits.push({ values: [...values] });
        return 1;
      }
      throw new Error(`Unexpected raw execute: ${sql}`);
    },
  };

  const prisma = {
    $queryRaw: tx.$queryRaw,
    $executeRaw: tx.$executeRaw,
    $transaction: async <T>(callback: (client: any) => Promise<T>): Promise<T> => {
      const snapshot = {
        attempts: clone([...attempts.entries()]),
        proofs: clone([...proofs.entries()]),
        audits: clone(audits),
      };
      try {
        return await callback(tx);
      } catch (error) {
        attempts.clear();
        for (const [key, value] of snapshot.attempts) attempts.set(key, value);
        proofs.clear();
        for (const [key, value] of snapshot.proofs) proofs.set(key, value);
        audits.length = 0;
        audits.push(...clone(snapshot.audits));
        throw error;
      }
    },
  } as unknown as OtpRecoveryPrismaClient;

  return { prisma, attempts, proofs, audits };
}

/**
 * Existing behaviour tests intentionally share one fake client across all
 * three injected identities. The dedicated-routing tests below use distinct
 * fakes to prove separation.
 */
function makeService(
  h: ReturnType<typeof makeHarness>,
  authenticator?: OtpEvidenceAuthenticator,
): OtpRecoveryProofService {
  return new OtpRecoveryProofService(
    h.prisma,
    h.prisma,
    h.prisma,
    authenticator,
  );
}

function makeAttempt(overrides: Partial<AttemptRow> = {}): AttemptRow {
  const purpose = 'student-registration';
  const subject = 'student@example.test';
  const now = new Date('2026-11-26T12:00:00.000Z');
  return {
    attempt_id: '11111111-1111-4111-8111-111111111111',
    token_hash: 'a'.repeat(64),
    aggregate_key: deriveOtpAggregateKey(purpose, subject),
    purpose,
    subject_digest: deriveOtpSubjectDigest(purpose, subject),
    recipient_hash: deriveOtpRecipientHash(subject),
    provider_account_id: 'smtp-account-1',
    message_id: 'message-a@otp.jeasr.local',
    provider_message_id: 'provider-message-a',
    reserved_by: 'worker-1',
    owner_id: 'worker-1',
    state: 'SENDING',
    aggregate_window_start: now,
    cooldown_epoch: now,
    hit_count_snapshot: 1,
    idempotency_key: 'idempotency-a',
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function makeProof(
  attempt: AttemptRow,
  overrides: Partial<ProofRow> = {},
): ProofRow {
  const now = new Date('2026-11-26T12:01:00.000Z');
  return {
    proof_id: '22222222-2222-4222-8222-222222222222',
    attempt_id: attempt.attempt_id,
    token_hash: attempt.token_hash,
    aggregate_key: attempt.aggregate_key,
    purpose: attempt.purpose,
    subject_digest: attempt.subject_digest,
    message_id: attempt.message_id,
    provider_message_id: attempt.provider_message_id ?? 'provider-message-a',
    recipient_hash: attempt.recipient_hash,
    provider_account_id: attempt.provider_account_id ?? 'smtp-account-1',
    event_type: 'PROVIDER_LOG_ACCEPTED',
    observed_state: 'SMTP_ACCEPTED',
    source_identity: 'provider-api',
    source_reference: 'provider-event-a',
    canonical_evidence_hash: 'c'.repeat(64),
    source_authentication_method: 'PROVIDER_API_RESPONSE',
    source_authentication_reference: 'auth-reference-a',
    captured_at: now,
    received_at: now,
    retained_until: new Date('2027-11-26T12:01:00.000Z'),
    recorded_by: 'proof-ingestor',
    consumed_at: null,
    consumed_by: null,
    consumed_action: null,
    ...overrides,
  };
}

function makeSubmission(attempt: AttemptRow) {
  return {
    attemptId: attempt.attempt_id,
    purpose: attempt.purpose as 'student-registration',
    subject: 'student@example.test',
    recipient: 'student@example.test',
    rawEvidence: '{"event":"accepted"}',
    rawEvidenceRef: 'raw-evidence-a',
    eventType: 'PROVIDER_LOG_ACCEPTED' as OtpEvidenceEventType,
    observedState: 'SMTP_ACCEPTED' as OtpObservedState,
    providerMessageId: 'provider-message-a',
    providerAccountId: 'smtp-account-1',
    providerEventTimestamp: '2026-11-26T12:00:30.000Z',
    sourceIdentity: 'provider-api',
    sourceReference: 'provider-event-a',
    capturedAt: new Date('2026-11-26T12:01:00.000Z'),
    retainedUntil: new Date('2027-11-26T12:01:00.000Z'),
    recordedBy: 'proof-ingestor',
  };
}

describe('OTP recovery proof correlation foundation (unit)', () => {
  const priorSecret = process.env.LOGIN_EVENT_HASH_SECRET;

  beforeAll(() => {
    process.env.LOGIN_EVENT_HASH_SECRET = 'x'.repeat(48);
  });

  afterAll(() => {
    if (priorSecret === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = priorSecret;
  });

  it('canonicalizes evidence deterministically and hashes the canonical bytes', () => {
    const canonical = canonicalizeOtpEvidence({
      attemptId: 'attempt-a',
      tokenHash: 'a'.repeat(64),
      aggregateKey: 'otp-send:digest',
      purpose: 'student-registration',
      subjectDigest: 'b'.repeat(48),
      messageId: 'message-a@otp.jeasr.local',
      providerMessageId: 'provider-a',
      recipientHash: 'c'.repeat(64),
      providerAccountId: 'account-a',
      eventType: 'PROVIDER_LOG_ACCEPTED',
      observedState: 'SMTP_ACCEPTED',
      providerEventTimestamp: '2026-11-26T12:00:00.000Z',
      sourceIdentity: 'provider-api',
      sourceReference: 'event-a',
      rawEvidenceHash: 'd'.repeat(64),
    });
    expect(canonical).toContain('"attemptId":"attempt-a"');
    expect(canonical.indexOf('"attemptId"')).toBeLessThan(
      canonical.indexOf('"tokenHash"'),
    );
    expect(hashCanonicalEvidence(canonical)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('ingests authenticated evidence bound to an existing attempt', async () => {
    const h = makeHarness();
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    const service = makeService(h, makeAuthenticator());

    const result = await service.ingestAuthenticatedEvidence(
      makeSubmission(attempt),
    );

    expect(result.proofId).toMatch(/^[0-9a-f-]{36}$/);
    expect(h.proofs.get(result.proofId)?.attempt_id).toBe(attempt.attempt_id);
  });

  it('rejects proof for attempt A when caller targets attempt B', async () => {
    const h = makeHarness();
    const attemptA = makeAttempt();
    const attemptB = makeAttempt({
      attempt_id: '33333333-3333-4333-8333-333333333333',
      token_hash: 'b'.repeat(64),
      message_id: 'message-b@otp.jeasr.local',
      provider_message_id: 'provider-message-b',
      idempotency_key: 'idempotency-b',
    });
    h.attempts.set(attemptA.attempt_id, attemptA);
    h.attempts.set(attemptB.attempt_id, attemptB);
    h.proofs.set('22222222-2222-4222-8222-222222222222', makeProof(attemptA));
    const service = makeService(h, makeAuthenticator());

    await expect(
      service.recover({
        proofId: '22222222-2222-4222-8222-222222222222',
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'test',
        expectedAttemptId: attemptB.attempt_id,
      }),
    ).rejects.toBeInstanceOf(OtpProofCorrelationError);
  });

  it.each([
    ['token hash', { token_hash: 'f'.repeat(64) }],
    ['aggregate key', { aggregate_key: 'otp-send:wrong' }],
    ['message ID', { message_id: 'message-wrong@otp.jeasr.local' }],
    ['provider message ID', { provider_message_id: 'provider-message-wrong' }],
    ['recipient hash', { recipient_hash: 'd'.repeat(64) }],
    ['provider account', { provider_account_id: 'smtp-account-wrong' }],
  ])('rejects mismatched %s', async (_label, proofOverrides) => {
    const h = makeHarness();
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    h.proofs.set(
      '22222222-2222-4222-8222-222222222222',
      makeProof(attempt, proofOverrides),
    );
    const service = makeService(h, makeAuthenticator());

    await expect(
      service.recover({
        proofId: '22222222-2222-4222-8222-222222222222',
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'test',
      }),
    ).rejects.toBeInstanceOf(OtpProofCorrelationError);
  });

  it('rejects a proof whose target attempt does not exist', async () => {
    const h = makeHarness();
    const ghost = makeAttempt({
      attempt_id: '44444444-4444-4444-8444-444444444444',
    });
    h.proofs.set('22222222-2222-4222-8222-222222222222', makeProof(ghost));
    const service = makeService(h, makeAuthenticator());

    await expect(
      service.recover({
        proofId: '22222222-2222-4222-8222-222222222222',
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'test',
      }),
    ).rejects.toBeInstanceOf(OtpProofCorrelationError);
  });

  it('rejects ingestion without an exact target attempt', async () => {
    const h = makeHarness();
    const ghost = makeAttempt({
      attempt_id: '66666666-6666-4666-8666-666666666666',
    });
    const service = makeService(h, makeAuthenticator());

    await expect(
      service.ingestAuthenticatedEvidence(makeSubmission(ghost)),
    ).rejects.toBeInstanceOf(OtpProofCorrelationError);
  });

  it('rejects ingestion when no authenticated evidence source is configured', async () => {
    const h = makeHarness();
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    const service = makeService(h);

    await expect(
      service.ingestAuthenticatedEvidence(makeSubmission(attempt)),
    ).rejects.toBeInstanceOf(OtpProofUnauthenticatedError);
  });

  it('rejects unauthenticated evidence', async () => {
    const h = makeHarness();
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    const service = makeService(h, makeAuthenticator({ authenticate: false }));

    await expect(
      service.ingestAuthenticatedEvidence(makeSubmission(attempt)),
    ).rejects.toBeInstanceOf(OtpProofUnauthenticatedError);
  });

  it.each(['P2002', '23505'])(
    'rejects duplicate evidence insertion (%s)',
    async (code) => {
      const h = makeHarness({ proofInsertErrorCode: code });
      const attempt = makeAttempt();
      h.attempts.set(attempt.attempt_id, attempt);
      const service = makeService(h, makeAuthenticator());

      await expect(
        service.ingestAuthenticatedEvidence(makeSubmission(attempt)),
      ).rejects.toBeInstanceOf(OtpProofDuplicateError);
    },
  );

  it('rejects replay of a consumed proof', async () => {
    const h = makeHarness();
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    h.proofs.set('22222222-2222-4222-8222-222222222222', makeProof(attempt));
    const service = makeService(h, makeAuthenticator());

    await service.recover({
      proofId: '22222222-2222-4222-8222-222222222222',
      action: 'CONFIRM_ACCEPT',
      operatorIdentity: 'operator-1',
      reason: 'first',
    });

    await expect(
      service.recover({
        proofId: '22222222-2222-4222-8222-222222222222',
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'replay',
      }),
    ).rejects.toMatchObject({ code: 'OTP_PROOF_REPLAY' });
  });

  it('rejects contradictory recovery after a terminal state', async () => {
    const h = makeHarness();
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    h.proofs.set(
      '22222222-2222-4222-8222-222222222222',
      makeProof(attempt),
    );
    const service = makeService(h, makeAuthenticator());

    await service.recover({
      proofId: '22222222-2222-4222-8222-222222222222',
      action: 'CONFIRM_ACCEPT',
      operatorIdentity: 'operator-1',
      reason: 'accepted',
    });

    h.proofs.set(
      '55555555-5555-4555-8555-555555555555',
      makeProof(attempt, {
        proof_id: '55555555-5555-4555-8555-555555555555',
        event_type: 'PROVIDER_LOG_REJECTED',
        observed_state: 'SMTP_REJECTED_BEFORE_DATA',
        source_reference: 'provider-event-reject',
        canonical_evidence_hash: 'e'.repeat(64),
      }),
    );

    await expect(
      service.recover({
        proofId: '55555555-5555-4555-8555-555555555555',
        action: 'CONFIRM_REJECT',
        operatorIdentity: 'operator-2',
        reason: 'contradiction',
      }),
    ).rejects.toMatchObject({ code: 'OTP_ATTACK_INVALID_STATE' });
  });

  it('rolls back attempt update and proof consumption when audit insertion fails', async () => {
    const h = makeHarness({ failAudit: true });
    const attempt = makeAttempt();
    h.attempts.set(attempt.attempt_id, attempt);
    h.proofs.set('22222222-2222-4222-8222-222222222222', makeProof(attempt));
    const service = makeService(h, makeAuthenticator());

    await expect(
      service.recover({
        proofId: '22222222-2222-4222-8222-222222222222',
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'audit failure',
      }),
    ).rejects.toThrow('audit insert failed');

    expect(h.attempts.get(attempt.attempt_id)?.state).toBe('SENDING');
    expect(h.proofs.get('22222222-2222-4222-8222-222222222222')?.consumed_at).toBeNull();
    expect(h.audits).toHaveLength(0);
  });

  it('rejects unknown recovery actions', async () => {
    const service = makeService(makeHarness(), makeAuthenticator());
    await expect(
      service.recover({
        proofId: '22222222-2222-4222-8222-222222222222',
        action: 'INVALID' as any,
        operatorIdentity: 'operator-1',
        reason: 'test',
      }),
    ).rejects.toBeInstanceOf(OtpProofError);
  });
});

describe('OTP recovery proof dedicated database identities (unit, mocked clients)', () => {
  const PROOF_ID = '22222222-2222-4222-8222-222222222222';

  function throwingClient(label: string): OtpRecoveryPrismaClient {
    const reject = async (): Promise<never> => {
      throw new Error(`${label} client must not be used for this operation`);
    };
    return {
      $queryRaw: reject,
      $executeRaw: reject,
      $transaction: reject,
    } as unknown as OtpRecoveryPrismaClient;
  }

  function makeAttemptClient() {
    const statements: string[] = [];
    const client = {
      $queryRaw: async () => {
        throw new Error('unexpected $queryRaw on normal client');
      },
      $executeRaw: async (strings: TemplateStringsArray, ..._values: any[]) => {
        statements.push(strings.join(' '));
        return 1;
      },
      $transaction: async () => {
        throw new Error('unexpected $transaction on normal client');
      },
    } as unknown as OtpRecoveryPrismaClient;
    return { client, statements };
  }

  function makeSendAttemptInput(): OtpSendAttemptInput {
    const at = new Date('2026-11-26T12:00:00.000Z');
    return {
      purpose: 'student-registration',
      subject: 'student@example.test',
      recipient: 'student@example.test',
      reservedBy: 'worker-1',
      aggregateWindowStart: at,
      cooldownEpoch: at,
      hitCountSnapshot: 1,
      idempotencyKey: 'idempotency-a',
    };
  }

  it('routes evidence ingestion only through the dedicated ingestion client', async () => {
    const ingestion = makeHarness();
    const attempt = makeAttempt();
    ingestion.attempts.set(attempt.attempt_id, attempt);
    const service = new OtpRecoveryProofService(
      throwingClient('normal'),
      ingestion.prisma,
      throwingClient('recovery'),
      makeAuthenticator(),
    );

    const result = await service.ingestAuthenticatedEvidence(
      makeSubmission(attempt),
    );

    expect(ingestion.proofs.get(result.proofId)?.attempt_id).toBe(
      attempt.attempt_id,
    );
  });

  it('routes recovery lookup, transaction, and mutations only through the dedicated recovery client', async () => {
    const recovery = makeHarness();
    const attempt = makeAttempt();
    recovery.attempts.set(attempt.attempt_id, attempt);
    recovery.proofs.set(PROOF_ID, makeProof(attempt));
    const service = new OtpRecoveryProofService(
      throwingClient('normal'),
      throwingClient('ingestion'),
      recovery.prisma,
      makeAuthenticator(),
    );

    const result = await service.recover({
      proofId: PROOF_ID,
      action: 'CONFIRM_ACCEPT',
      operatorIdentity: 'operator-1',
      reason: 'dedicated-identity-routing',
    });

    expect(result.proofId).toBe(PROOF_ID);
    expect(recovery.audits).toHaveLength(1);
    expect(recovery.proofs.get(PROOF_ID)?.consumed_at).not.toBeNull();
  });

  it('keeps ordinary attempt creation on the normal client', async () => {
    const normal = makeAttemptClient();
    const service = new OtpRecoveryProofService(
      normal.client,
      throwingClient('ingestion'),
      throwingClient('recovery'),
      makeAuthenticator(),
    );

    const result = await service.createAttempt(makeSendAttemptInput());

    expect(result.attemptId).toMatch(/^[0-9a-f-]{36}$/);
    expect(normal.statements).toHaveLength(1);
    expect(normal.statements[0]).toContain('otp_recovery_create_attempt');
  });

  it('does not fall back to the normal client when the ingestion client fails', async () => {
    const normal = makeAttemptClient();
    const service = new OtpRecoveryProofService(
      normal.client,
      throwingClient('ingestion'),
      throwingClient('recovery'),
      makeAuthenticator(),
    );

    await expect(
      service.ingestAuthenticatedEvidence(makeSubmission(makeAttempt())),
    ).rejects.toThrow('ingestion client must not be used');
    expect(normal.statements).toHaveLength(0);
  });

  it('does not fall back to the normal client when the recovery client fails', async () => {
    const normal = makeAttemptClient();
    const service = new OtpRecoveryProofService(
      normal.client,
      throwingClient('ingestion'),
      throwingClient('recovery'),
      makeAuthenticator(),
    );

    await expect(
      service.recover({
        proofId: PROOF_ID,
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'no-fallback',
      }),
    ).rejects.toThrow('recovery client must not be used');
    expect(normal.statements).toHaveLength(0);
  });

  it('keeps protected recovery mutations atomic on the dedicated client', async () => {
    const recovery = makeHarness({ failAudit: true });
    const attempt = makeAttempt();
    recovery.attempts.set(attempt.attempt_id, attempt);
    recovery.proofs.set(PROOF_ID, makeProof(attempt));
    const service = new OtpRecoveryProofService(
      throwingClient('normal'),
      throwingClient('ingestion'),
      recovery.prisma,
      makeAuthenticator(),
    );

    await expect(
      service.recover({
        proofId: PROOF_ID,
        action: 'CONFIRM_ACCEPT',
        operatorIdentity: 'operator-1',
        reason: 'atomicity',
      }),
    ).rejects.toThrow('audit insert failed');

    expect(recovery.attempts.get(attempt.attempt_id)?.state).toBe('SENDING');
    expect(recovery.proofs.get(PROOF_ID)?.consumed_at).toBeNull();
    expect(recovery.audits).toHaveLength(0);
  });

  it('keeps protected transactions on dedicated clients and does not export them (source-text assertions)', () => {
    const serviceSource = readFileSync(
      join(__dirname, 'otp-recovery-proof.service.ts'),
      'utf8',
    );
    expect(serviceSource).not.toContain('this.prisma.$transaction');
    expect(serviceSource).not.toContain('this.prisma.$queryRaw');
    expect(serviceSource).toContain('this.ingestionClient.$transaction');
    expect(serviceSource).toContain('this.recoveryClient.$transaction');
    expect(serviceSource).toContain('this.recoveryClient.$queryRaw');

    const moduleSource = readFileSync(
      join(__dirname, 'auth.module.ts'),
      'utf8',
    );
    const providers = moduleSource.match(/providers:\s*\[([\s\S]*?)\]/)?.[1] ?? '';
    const exportsSection =
      moduleSource.match(/exports:\s*\[([^\]]*)\]/)?.[1] ?? '';
    expect(providers).toContain('OtpProofIngestionPrismaService');
    expect(providers).toContain('OtpRecoveryExecutionPrismaService');
    expect(exportsSection).not.toContain('OtpProofIngestionPrismaService');
    expect(exportsSection).not.toContain('OtpRecoveryExecutionPrismaService');
  });
});

describe('OTP recovery proof migration guards (source text assertions)', () => {
  const migrationSql = readFileSync(
    join(
      __dirname,
      '../../../prisma/migrations/20261127000000_add_otp_recovery_proof_foundation/migration.sql',
    ),
    'utf8',
  );

  it('enforces immutable proof identity fields in SQL', () => {
    expect(migrationSql).toContain(
      'OTP recovery proof identity fields are immutable',
    );
    expect(migrationSql).toContain('BEFORE UPDATE ON "otp_recovery_proofs"');
  });

  it('enforces append-only recovery audits in SQL', () => {
    expect(migrationSql).toContain('OTP recovery audit is append-only');
    expect(migrationSql).toContain(
      'BEFORE INSERT OR UPDATE OR DELETE ON "otp_recovery_audits"',
    );
  });

  it('requires foreign keys that protect proof and audit history', () => {
    expect(migrationSql).toContain(
      'REFERENCES "otp_send_attempts" ("attempt_id") ON DELETE RESTRICT',
    );
    expect(migrationSql).toContain(
      'REFERENCES "otp_recovery_proofs" ("proof_id") ON DELETE RESTRICT',
    );
  });

  it('requires authorized proof ingestion and duplicate replay guards in SQL', () => {
    expect(migrationSql).toContain(
      'OTP recovery proof ingestion is not authorized',
    );
    expect(migrationSql).toContain(
      'jeasr_otp_proof_ingestor',
    );
    expect(migrationSql).toContain(
      'jeasr_otp_recovery_operator',
    );
    expect(migrationSql).toContain(
      'OTP recovery proof can only be consumed once',
    );
    expect(migrationSql).toContain(
      'UNIQUE INDEX "otp_recovery_proofs_source_reference_key"',
    );
    expect(migrationSql).toContain(
      'UNIQUE INDEX "otp_recovery_proofs_attempt_event_provider_key"',
    );
  });

  it('matches the Prisma model columns to the migration columns', () => {
    const schemaSql = readFileSync(
      join(__dirname, '../../../prisma/schema.prisma'),
      'utf8',
    );
    const expectedColumns: Record<string, string[]> = {
      otp_send_attempts: [
        'attempt_id',
        'token_hash',
        'aggregate_key',
        'purpose',
        'subject_digest',
        'recipient_hash',
        'provider_account_id',
        'message_id',
        'provider_message_id',
        'reserved_by',
        'owner_id',
        'state',
        'aggregate_window_start',
        'cooldown_epoch',
        'hit_count_snapshot',
        'idempotency_key',
        'created_at',
        'updated_at',
      ],
      otp_recovery_proofs: [
        'proof_id',
        'attempt_id',
        'token_hash',
        'aggregate_key',
        'purpose',
        'subject_digest',
        'message_id',
        'provider_message_id',
        'recipient_hash',
        'provider_account_id',
        'event_type',
        'observed_state',
        'source_identity',
        'source_reference',
        'canonical_evidence_hash',
        'raw_evidence_hash',
        'raw_evidence_ref',
        'source_authentication_method',
        'source_authentication_reference',
        'captured_at',
        'received_at',
        'retained_until',
        'recorded_by',
        'consumed_at',
        'consumed_by',
        'consumed_action',
      ],
      otp_recovery_audits: [
        'audit_id',
        'attempt_id',
        'proof_id',
        'previous_state',
        'new_state',
        'action',
        'source_identity',
        'source_reference',
        'operator_identity',
        'reason',
        'canonical_evidence_hash',
        'created_at',
      ],
    };

    for (const [table, columns] of Object.entries(expectedColumns)) {
      expect(migrationSql).toContain(`CREATE TABLE "${table}"`);
      expect(schemaSql).toContain(`@@map("${table}")`);
      for (const column of columns) {
        expect(migrationSql).toContain(`"${column}"`);
        expect(schemaSql).toContain(`@map("${column}")`);
      }
    }
  });
});
