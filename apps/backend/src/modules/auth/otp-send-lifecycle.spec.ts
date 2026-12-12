import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OtpRateLimits } from './otp-rate-limits';
import { ResendConfigService } from './resend.config';
import type { ResendSendResult } from './resend-email.adapter';
import {
  OtpProviderAttachmentError,
  OtpSendLifecycleService,
  OtpSendStaleOwnerError,
  type OtpSendAttemptHandle,
} from './otp-send-lifecycle';

// Test-only UUID queue: lets a focused test force a duplicate correlation token
// without altering the production token generator or its call sites.
jest.mock('node:crypto', () => {
  const actual = jest.requireActual('node:crypto');
  return {
    ...actual,
    randomUUID: () => {
      const queue = (globalThis as any).__jeasrUuidQueue__ as
        | string[]
        | undefined;
      return queue?.length ? queue.shift()! : actual.randomUUID();
    },
  };
});

const HASH_SECRET = 'x'.repeat(48);
const PROVIDER_ACCOUNT_ID = 'resend:v1:test:jeasr-test-account';

type FakeAttemptRow = {
  attemptId: string;
  tokenHash: string;
  aggregateKey: string;
  purpose: string;
  subjectDigest: string;
  recipientHash: string;
  messageId: string;
  providerAccountId: string;
  providerMessageId: string | null;
  correlationToken: string;
  reservedBy: string;
  ownerId: string | null;
  state: string;
  generation: number;
  windowStart: Date;
  cooldownEpoch: Date;
  idempotencyKey: string;
};

function acceptedResult(
  providerMessageId: string,
  overrides: Partial<ResendSendResult> = {},
): ResendSendResult {
  return {
    provider: 'RESEND',
    providerAccountId: PROVIDER_ACCOUNT_ID,
    providerMessageId,
    outcome: 'ACCEPTED',
    ...overrides,
  };
}

function createHarness() {
  const previousSecret = process.env.LOGIN_EVENT_HASH_SECRET;
  process.env.LOGIN_EVENT_HASH_SECRET = HASH_SECRET;

  const events: string[] = [];
  const rows = new Map<string, FakeAttemptRow>();
  const reservations: any[] = [];
  let transactionOptions: any;
  let forcedAttachCount: number | null = null;
  let tokenAtCreate: string | undefined;

  const markSendDelivered = jest.fn(async (reservation: any) => {
    events.push('finalize-reservation');
    reservations.push(reservation);
  });
  const limits = {
    reserveOwnedSend: jest.fn(
      async (purpose: string, subject: string, client: any) => {
        events.push('reserve');
        const reservation = {
          purpose,
          subject: subject.trim().toLowerCase(),
          aggregateKey: `otp-send:${purpose}:${subject}`,
          reservationKey: `otp-send-reservation:${purpose}:${Date.now()}`,
          windowStart: new Date('2026-01-01T00:00:00.000Z'),
          cooldownEpoch: new Date('2026-01-01T00:00:00.000Z'),
          client,
        };
        reservations.push(reservation);
        return reservation;
      },
    ),
    markSendDelivered,
  } as unknown as OtpRateLimits;

  const executeRaw = jest.fn(
    async (strings: TemplateStringsArray, ...values: any[]): Promise<number> => {
      const sql = strings.join(' ');

      if (sql.includes('otp_send_lifecycle_create_pending')) {
        const [
          attemptId,
          tokenHash,
          aggregateKey,
          purpose,
          subjectDigest,
          recipientHash,
          providerAccountId,
          messageId,
          correlationToken,
          reservedBy,
          windowStart,
          cooldownEpoch,
          idempotencyKey,
        ] = values;
        // Simulates the additive partial unique index from the F-13 migration.
        for (const existing of rows.values()) {
          if (existing.correlationToken === correlationToken) {
            throw new Error(
              'duplicate key value violates unique constraint "otp_send_attempts_correlation_token_uq"',
            );
          }
        }
        tokenAtCreate = correlationToken;
        rows.set(attemptId, {
          attemptId,
          tokenHash,
          aggregateKey,
          purpose,
          subjectDigest,
          recipientHash,
          providerAccountId,
          providerMessageId: null,
          correlationToken,
          messageId,
          reservedBy,
          ownerId: null,
          state: 'PENDING',
          generation: 1,
          windowStart,
          cooldownEpoch,
          idempotencyKey,
        });
        events.push('create-pending');
        return 1;
      }

      if (sql.includes('otp_send_lifecycle_authorize')) {
        const [ownerId, attemptId] = values;
        const row = rows.get(attemptId);
        if (
          !row ||
          row.state !== 'PENDING' ||
          row.ownerId !== null ||
          row.generation !== 1
        ) {
          return 0;
        }
        row.ownerId = ownerId;
        row.state = 'SENDING';
        row.generation = 2;
        events.push('authorize');
        return 1;
      }

      if (sql.includes('otp_send_lifecycle_attach_provider_message')) {
        const [
          providerMessageId,
          attemptId,
          ownerId,
          generation,
          providerAccountId,
          repeatedProviderMessageId,
        ] = values;
        const row = rows.get(attemptId);
        const eligible =
          !!row &&
          row.ownerId === ownerId &&
          row.generation === generation &&
          row.state === 'SENDING' &&
          row.providerAccountId === providerAccountId &&
          providerMessageId === repeatedProviderMessageId &&
          (row.providerMessageId === null ||
            row.providerMessageId === providerMessageId);
        if (forcedAttachCount !== null) return forcedAttachCount;
        if (!eligible) return 0;
        row.providerMessageId = providerMessageId;
        events.push('attach-provider-message');
        return 1;
      }

      if (sql.includes('otp_send_lifecycle_finalize')) {
        const [outcome, attemptId, ownerId, generation, requireProviderMessageId] =
          values;
        const row = rows.get(attemptId);
        if (
          !row ||
          row.ownerId !== ownerId ||
          row.generation !== generation ||
          row.state !== 'SENDING' ||
          (requireProviderMessageId && !row.providerMessageId)
        ) {
          return 0;
        }
        row.state = outcome;
        row.generation += 1;
        events.push(`finalize:${outcome}`);
        return 1;
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
  );

  const tx = { $executeRaw: executeRaw };
  const prisma = {
    $executeRaw: executeRaw,
    $transaction: jest.fn(async (callback: any, options: any) => {
      events.push('transaction-start');
      transactionOptions = options;
      const snapshot = new Map(rows);
      try {
        const result = await callback(tx);
        events.push('transaction-commit');
        return result;
      } catch (error) {
        rows.clear();
        for (const [id, row] of snapshot) rows.set(id, row);
        events.push('transaction-rollback');
        throw error;
      }
    }),
  } as any;

  const config = {
    get: () => ({ providerAccountId: PROVIDER_ACCOUNT_ID }),
  } as unknown as ResendConfigService;
  const service = new OtpSendLifecycleService(prisma, limits, config);

  return {
    service,
    limits,
    prisma,
    events,
    rows,
    reservations,
    markSendDelivered,
    getTransactionOptions: () => transactionOptions,
    getTokenAtCreate: () => tokenAtCreate,
    setForcedAttachCount: (count: number | null) => {
      forcedAttachCount = count;
    },
    restore: () => {
      if (previousSecret === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
      else process.env.LOGIN_EVENT_HASH_SECRET = previousSecret;
    },
  };
}

function beginInput(overrides: Partial<Parameters<OtpSendLifecycleService['begin']>[0]> = {}) {
  return {
    purpose: 'email' as const,
    subject: 'institution-1:user-1',
    recipient: 'Student@Example.test',
    reservedBy: 'test-harness',
    idempotencyKey: 'idempotency-1',
    persist: async () => undefined,
    ...overrides,
  };
}

function source(relativePath: string): string {
  return readFileSync(join(__dirname, relativePath), 'utf8');
}

describe('OtpSendLifecycleService', () => {
  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    harness = createHarness();
  });

  afterEach(() => {
    harness.restore();
    jest.restoreAllMocks();
    delete (globalThis as any).__jeasrUuidQueue__;
  });

  it('authorizes PENDING -> SENDING inside one transaction before a provider is possible', async () => {
    const persist = jest.fn(async () => {
      harness.events.push('persist-executed');
    });

    const handle = await harness.service.begin(beginInput({ persist }));

    expect(harness.events).toEqual([
      'transaction-start',
      'reserve',
      'create-pending',
      'persist-executed',
      'authorize',
      'transaction-commit',
    ]);
    expect(harness.getTransactionOptions()).toEqual({
      maxWait: 30_000,
      timeout: 30_000,
    });

    const row = harness.rows.get(handle.attemptId)!;
    expect(row.state).toBe('SENDING');
    expect(row.ownerId).toBe(handle.ownerId);
    expect(row.generation).toBe(2);
    expect(row.providerAccountId).toBe(PROVIDER_ACCOUNT_ID);
    expect(handle.generation).toBe(2);
    expect(handle.providerAccountId).toBe(PROVIDER_ACCOUNT_ID);
    expect(handle.idempotencyKey).toBe('idempotency-1');

    // Simulates the caller's provider step after begin() returned.
    harness.events.push('provider');
    expect(harness.events.indexOf('transaction-commit')).toBeLessThan(
      harness.events.indexOf('provider'),
    );
  });

  it('generates a backend-owned UUID token and ignores any client-supplied value', async () => {
    const first = await harness.service.begin(beginInput());
    const second = await harness.service.begin(
      beginInput({ idempotencyKey: 'idempotency-2' }),
    );

    expect(first.correlationToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(first.correlationToken).not.toBe(second.correlationToken);
    expect(harness.rows.get(first.attemptId)!.correlationToken).toBe(
      first.correlationToken,
    );
    expect(harness.getTokenAtCreate()).toBe(second.correlationToken);

    const clientAttempted = await harness.service.begin({
      ...beginInput({ idempotencyKey: 'idempotency-client' }),
      correlationToken: 'client-supplied-token',
    } as any);
    expect(clientAttempted.correlationToken).not.toBe('client-supplied-token');
  });

  it('persists the token inside the creation transaction before a provider is possible', async () => {
    const handle = await harness.service.begin(beginInput());

    expect(harness.getTokenAtCreate()).toBe(handle.correlationToken);
    expect(harness.rows.get(handle.attemptId)!.correlationToken).toBe(
      handle.correlationToken,
    );
    expect(harness.events.indexOf('authorize')).toBeLessThan(
      harness.events.indexOf('transaction-commit'),
    );

    harness.events.push('provider');
    expect(harness.events.indexOf('transaction-commit')).toBeLessThan(
      harness.events.indexOf('provider'),
    );
  });

  it('leaves no partially created attempt when the creation transaction fails', async () => {
    await expect(
      harness.service.begin(
        beginInput({
          persist: async () => {
            throw new Error('simulated flow-state failure');
          },
        }),
      ),
    ).rejects.toThrow('simulated flow-state failure');

    expect(harness.rows.size).toBe(0);
    expect(harness.events).toContain('transaction-rollback');
    expect(harness.events).not.toContain('transaction-commit');
  });

  it('rejects a duplicate correlation token before committing the attempt', async () => {
    const duplicate = '11111111-1111-4111-8111-111111111111';
    const queue = [
      duplicate,
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
      '44444444-4444-4444-8444-444444444444',
      duplicate,
      '55555555-5555-4555-8555-555555555555',
      '66666666-6666-4666-8666-666666666666',
      '77777777-7777-4777-8777-777777777777',
    ];
    const firstToken = queue[0];
    (globalThis as any).__jeasrUuidQueue__ = queue;

    const first = await harness.service.begin(beginInput());
    expect(first.correlationToken).toBe(firstToken);

    await expect(
      harness.service.begin(beginInput({ idempotencyKey: 'idempotency-duplicate' })),
    ).rejects.toThrow(/correlation_token_uq/);
  });

  it('never mutates the token and keeps the existing fencing surface intact', async () => {
    const handle = await harness.service.begin(beginInput());
    const original = handle.correlationToken;

    await harness.service.attachProviderMessageId(
      handle,
      acceptedResult('resend-email-token-immutable'),
    );
    await harness.service.finalize(handle, 'ACCEPTED');

    expect(harness.rows.get(handle.attemptId)!.correlationToken).toBe(original);
    expect(source('otp-send-lifecycle.ts')).not.toMatch(
      /SET\s+"correlation_token"/,
    );
    expect(
      Object.getOwnPropertyNames(OtpSendLifecycleService.prototype).sort(),
    ).toEqual(['attachProviderMessageId', 'begin', 'constructor', 'finalize']);
  });

  it('has additive schema and migration sources for the correlation token', () => {
    const schema = readFileSync(
      join(__dirname, '../../../prisma/schema.prisma'),
      'utf8',
    );
    const migration = readFileSync(
      join(
        __dirname,
        '../../../prisma/migrations/20261127030000_add_otp_correlation_token/migration.sql',
      ),
      'utf8',
    );

    expect(schema).toMatch(/correlationToken\s+String\?\s+@map\("correlation_token"\)/);
    expect(schema).toContain(
      '@@unique([correlationToken], map: "otp_send_attempts_correlation_token_uq")',
    );
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS "correlation_token" TEXT');
    expect(migration).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS "otp_send_attempts_correlation_token_uq"',
    );
    expect(migration).toContain('WHERE "correlation_token" IS NOT NULL');
    expect(migration).toContain('"correlation_token" IS NULL');
  });

  it('attaches the provider message ID with exact fencing and no generation change', async () => {
    const handle = await harness.service.begin(beginInput());
    await harness.service.attachProviderMessageId(
      handle,
      acceptedResult('resend-email-1'),
    );

    const row = harness.rows.get(handle.attemptId)!;
    expect(row.providerMessageId).toBe('resend-email-1');
    expect(row.generation).toBe(2);
    expect(row.state).toBe('SENDING');
  });

  it('accepts an idempotent repeat of the same provider message ID', async () => {
    const handle = await harness.service.begin(beginInput());
    const result = acceptedResult('resend-email-1');
    await harness.service.attachProviderMessageId(handle, result);
    await expect(
      harness.service.attachProviderMessageId(handle, result),
    ).resolves.toBeUndefined();

    expect(harness.rows.get(handle.attemptId)!.providerMessageId).toBe(
      'resend-email-1',
    );
  });

  it('rejects a different existing provider message ID', async () => {
    const handle = await harness.service.begin(beginInput());
    await harness.service.attachProviderMessageId(
      handle,
      acceptedResult('resend-email-1'),
    );

    await expect(
      harness.service.attachProviderMessageId(
        handle,
        acceptedResult('resend-email-2'),
      ),
    ).rejects.toBeInstanceOf(OtpProviderAttachmentError);

    expect(harness.rows.get(handle.attemptId)!.providerMessageId).toBe(
      'resend-email-1',
    );
  });

  it.each([
    ['wrong attempt', { attemptId: 'other-attempt' }],
    ['wrong owner', { ownerId: 'other-owner' }],
    ['stale generation', { generation: 999 }],
  ])('rejects attachment with %s', async (_label, overrides) => {
    const handle = await harness.service.begin(beginInput());
    await expect(
      harness.service.attachProviderMessageId(
        { ...handle, ...overrides },
        acceptedResult('resend-email-1'),
      ),
    ).rejects.toBeInstanceOf(OtpProviderAttachmentError);
    expect(harness.rows.get(handle.attemptId)!.providerMessageId).toBeNull();
  });

  it('rejects attachment outside SENDING and on provider-account mismatch', async () => {
    const handle = await harness.service.begin(beginInput());
    await harness.service.finalize(handle, 'FAILED');

    await expect(
      harness.service.attachProviderMessageId(
        handle,
        acceptedResult('resend-email-1'),
      ),
    ).rejects.toBeInstanceOf(OtpProviderAttachmentError);

    const second = await harness.service.begin(
      beginInput({ idempotencyKey: 'idempotency-mismatch' }),
    );
    await expect(
      harness.service.attachProviderMessageId(
        second,
        acceptedResult('resend-email-2', {
          providerAccountId: 'resend:v1:test:other-account',
        }),
      ),
    ).rejects.toBeInstanceOf(OtpProviderAttachmentError);
  });

  it('fails closed on an unexpected attachment affected-row count', async () => {
    const handle = await harness.service.begin(beginInput());
    harness.setForcedAttachCount(2);

    await expect(
      harness.service.attachProviderMessageId(
        handle,
        acceptedResult('resend-email-1'),
      ),
    ).rejects.toBeInstanceOf(OtpProviderAttachmentError);
    expect(harness.rows.get(handle.attemptId)!.providerMessageId).toBeNull();
  });

  it('refuses ACCEPTED finalization without an attached provider message ID', async () => {
    const handle = await harness.service.begin(beginInput());

    await expect(
      harness.service.finalize(handle, 'ACCEPTED'),
    ).rejects.toBeInstanceOf(OtpSendStaleOwnerError);
    expect(harness.rows.get(handle.attemptId)!.state).toBe('SENDING');
  });

  it('finalizes only the exact attempt and increments the fencing generation', async () => {
    const handle = await harness.service.begin(beginInput());
    await harness.service.attachProviderMessageId(
      handle,
      acceptedResult('resend-email-finalize'),
    );
    await harness.service.finalize(handle, 'ACCEPTED');

    const row = harness.rows.get(handle.attemptId)!;
    expect(row.state).toBe('ACCEPTED');
    expect(row.generation).toBe(3);
    expect(harness.markSendDelivered).toHaveBeenCalledTimes(1);
    expect(harness.markSendDelivered).toHaveBeenCalledWith(handle.reservation);
  });

  it.each(['FAILED', 'UNKNOWN'] as const)(
    'persists the %s outcome without clearing the attempt',
    async (outcome) => {
      const handle = await harness.service.begin(
        beginInput({ idempotencyKey: `idempotency-${outcome}` }),
      );

      await harness.service.finalize(handle, outcome);

      expect(harness.rows.get(handle.attemptId)!.state).toBe(outcome);
      expect(harness.markSendDelivered).toHaveBeenCalledTimes(
        outcome === 'UNKNOWN' ? 0 : 1,
      );
    },
  );

  it('keeps the terminal attempt state when lease cleanup fails', async () => {
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const handle = await harness.service.begin(
      beginInput({ idempotencyKey: 'idempotency-cleanup-failure' }),
    );
    await harness.service.attachProviderMessageId(
      handle,
      acceptedResult('resend-email-cleanup'),
    );
    harness.markSendDelivered.mockRejectedValueOnce(new Error('cleanup down'));

    await expect(
      harness.service.finalize(handle, 'ACCEPTED'),
    ).resolves.toBeUndefined();

    expect(harness.rows.get(handle.attemptId)!.state).toBe('ACCEPTED');
    expect(harness.rows.get(handle.attemptId)!.generation).toBe(3);
    expect(harness.markSendDelivered).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'OTP send lease cleanup failed; cooldown remains authoritative',
    );
  });

  it('rejects stale, wrong-owner, and wrong-generation finalization as no-ops', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const handle: OtpSendAttemptHandle = await harness.service.begin(beginInput());
    await harness.service.attachProviderMessageId(
      handle,
      acceptedResult('resend-email-stale'),
    );

    await expect(
      harness.service.finalize({ ...handle, ownerId: 'other-owner' }, 'ACCEPTED'),
    ).rejects.toBeInstanceOf(OtpSendStaleOwnerError);
    await expect(
      harness.service.finalize({ ...handle, generation: 999 }, 'ACCEPTED'),
    ).rejects.toBeInstanceOf(OtpSendStaleOwnerError);

    expect(harness.rows.get(handle.attemptId)!.state).toBe('SENDING');
    expect(harness.rows.get(handle.attemptId)!.generation).toBe(2);
    expect(harness.markSendDelivered).not.toHaveBeenCalled();

    await harness.service.finalize(handle, 'ACCEPTED');
    await expect(
      harness.service.finalize(handle, 'FAILED'),
    ).rejects.toBeInstanceOf(OtpSendStaleOwnerError);

    const row = harness.rows.get(handle.attemptId)!;
    expect(row.state).toBe('ACCEPTED');
    expect(row.generation).toBe(3);
    expect(harness.markSendDelivered).toHaveBeenCalledTimes(1);

    const logged = warn.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(logged).toContain('Stale OTP send finalization rejected');
    expect(logged).not.toContain(beginInput().recipient);
    expect(logged).not.toContain('token_hash');
  });

  it('exposes no reclaim, takeover, expiry, or heartbeat operation', () => {
    expect(
      Object.getOwnPropertyNames(OtpSendLifecycleService.prototype).sort(),
    ).toEqual(['attachProviderMessageId', 'begin', 'constructor', 'finalize']);
  });

  it('routes all eight OTP send paths through the fenced lifecycle with provider attachment context', () => {
    const auth = source('auth.service.ts');
    const login = source('otp-login.service.ts');

    expect(auth.match(/sendLifecycle\(\)\.begin\(\{/g) ?? []).toHaveLength(6);
    expect(login.match(/sendLifecycle\(\)\.begin\(\{/g) ?? []).toHaveLength(2);
    expect(auth.match(/idempotencyKey: crypto\.randomUUID\(\)/g) ?? []).toHaveLength(6);
    expect(login.match(/idempotencyKey: crypto\.randomUUID\(\)/g) ?? []).toHaveLength(2);

    expect(auth).toContain("purpose: 'institution-registration'");
    expect(auth.match(/purpose: 'student-registration'/g) ?? []).toHaveLength(2);
    expect(auth).toContain("purpose: 'email'");
    expect(auth).toContain("purpose: 'institutional-email'");
    expect(auth).toContain("purpose: 'organization-email'");
    expect(login.match(/purpose: 'email'/g) ?? []).toHaveLength(2);
    expect(login).toContain(
      'return `login:${institution.id}:${account.id}:${mode}`',
    );

    for (const [label, text, method] of [
      ['auth', auth, 'sendOtpEmail('],
      ['login', login, 'sendLoginOtpEmail('],
    ] as const) {
      const lines = text.split(/\r?\n/);
      const callIndexes = lines
        .map((line, index) => (line.includes(method) ? index : -1))
        .filter((index) => index >= 0);
      expect(callIndexes.length).toBe(label === 'auth' ? 6 : 2);
      for (const index of callIndexes) {
        expect(lines.slice(index, index + 8).join('\n')).toContain('handle,');
      }
    }

    expect(source('email.service.ts')).toContain(
      'correlationToken: input.handle.correlationToken',
    );
    expect(source('email.service.ts')).toContain(
      'attachProviderMessageId(input.handle, result)',
    );
    expect(auth).not.toMatch(/\breserve(?:Owned)?Send\(/);
    expect(login).not.toMatch(/\breserve(?:Owned)?Send\(/);
    expect(source('otp-rate-limits.ts')).toContain(
      'reserveSend() is disabled; use OtpSendLifecycleService for OTP sends',
    );
    expect(source('otp-proof-identity.ts')).not.toContain('login-email');
    expect(source('otp-rate-limits.ts')).not.toContain('login-email');
  });

  it('has matching schema and migration sources for the fencing generation', () => {
    const schema = readFileSync(
      join(__dirname, '../../../prisma/schema.prisma'),
      'utf8',
    );
    const migration = readFileSync(
      join(
        __dirname,
        '../../../prisma/migrations/20261127010000_add_otp_send_fencing/migration.sql',
      ),
      'utf8',
    );

    expect(schema).toContain(
      'fencingGeneration  BigInt    @default(1) @map("fencing_generation")',
    );
    expect(migration).toContain(
      'ADD COLUMN IF NOT EXISTS "fencing_generation" BIGINT NOT NULL DEFAULT 1',
    );
    expect(migration).toContain(
      'BEFORE UPDATE ON "otp_send_attempts"',
    );
  });
});
