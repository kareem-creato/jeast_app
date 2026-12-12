import { OtpRateLimits, OtpSendReservation } from './otp-rate-limits';

type Counter = {
  windowStart: number;
  hitCount: number;
  updatedAt: number;
};

type HarnessOptions = {
  failNextFinalize?: Error;
};

function createLimitsHarness(options: HarnessOptions = {}) {
  const counters = new Map<string, Counter>();
  const queryCalls: Array<{ sql: string; values: any[] }> = [];
  const executeCalls: Array<{ sql: string; values: any[] }> = [];
  let failFinalize: Error | undefined = options.failNextFinalize;

  const prisma: any = {
    $queryRaw: jest.fn(async (strings: any, ...values: any[]) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
      queryCalls.push({ sql, values });

      if (sql.includes('WITH pending AS')) {
        return simulateReservation(values);
      }
      if (sql.includes('r.updated_at >')) {
        return simulateValidity(values);
      }
      if (sql.includes('SELECT hit_count AS count')) {
        const row = counters.get(String(values[0]));
        return row
          ? [
              {
                count: row.hitCount,
                updated_at: new Date(row.updatedAt),
              },
            ]
          : [];
      }
      throw new Error(`Unexpected raw query: ${sql}`);
    }),
    $executeRaw: jest.fn(async (strings: any, ...values: any[]) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
      executeCalls.push({ sql, values });
      if (sql.includes('DELETE FROM rate_limit_counters')) {
        if (failFinalize) {
          const error = failFinalize;
          failFinalize = undefined;
          throw error;
        }
        counters.delete(String(values[0]));
        return 1;
      }
      throw new Error(`Unexpected raw execute: ${sql}`);
    }),
  };

  function expiredKeys(prefix: string, cutoff: number) {
    return [...counters.keys()].filter(
      (key) => key.startsWith(prefix) && (counters.get(key)?.updatedAt ?? 0) <= cutoff,
    );
  }

  function simulateReservation(values: any[]) {
    const reservationPrefix = String(values[0]);
    const pendingCutoff = Number(values[1]);
    const aggregateKey = String(values[2]);
    const nowMs = Number(values[3]);
    const windowCutoffMs = Number(values[10]);
    const max = Number(values[11]);

    for (const key of expiredKeys(reservationPrefix, pendingCutoff)) {
      counters.delete(key);
    }

    const aggregate = counters.get(aggregateKey);
    if (aggregate && aggregate.updatedAt > pendingCutoff) return [];

    const windowExpired =
      !aggregate || aggregate.windowStart < windowCutoffMs;
    const activeReservations = [...counters.entries()].filter(
      ([key, row]) =>
        key.startsWith(reservationPrefix) && row.updatedAt > pendingCutoff,
    ).length;

    if (!windowExpired && aggregate && aggregate.hitCount >= max) return [];

    const nextWindowStart = windowExpired ? nowMs : aggregate!.windowStart;
    const nextCount = windowExpired
      ? activeReservations + 1
      : aggregate!.hitCount + 1;
    counters.set(aggregateKey, {
      windowStart: nextWindowStart,
      hitCount: nextCount,
      updatedAt: nowMs,
    });
    counters.set(String(values[14]), {
      windowStart: nextWindowStart,
      hitCount: 1,
      updatedAt: nowMs,
    });
    return [
      {
        count: nextCount,
        window_start: new Date(nextWindowStart),
        updated_at: new Date(nowMs),
      },
    ];
  }

  function simulateValidity(values: any[]) {
    const cutoff = Number(values[0]);
    const reservation = counters.get(String(values[1]));
    const aggregate = counters.get(String(values[2]));
    return [
      {
        not_expired: Boolean(reservation && reservation.updatedAt > cutoff),
        epoch_match: Boolean(
          reservation && aggregate && reservation.updatedAt === aggregate.updatedAt,
        ),
        window_match: Boolean(
          reservation && aggregate && reservation.windowStart === aggregate.windowStart,
        ),
      },
    ];
  }

  return {
    limits: new OtpRateLimits(prisma),
    prisma,
    queryCalls,
    executeCalls,
    counters,
    failNextFinalizeOnce: (error: Error) => {
      failFinalize = error;
    },
  };
}

function makeReservation(
  overrides: Partial<OtpSendReservation> = {},
): OtpSendReservation {
  return {
    purpose: 'student-registration',
    subject: 'shared@test',
    aggregateKey: 'otp-send:aggregate',
    reservationKey: 'otp-send-reservation:reservation-1',
    windowStart: new Date(),
    cooldownEpoch: new Date(),
    ...overrides,
  };
}

describe('OTP reservation lifecycle (simulated deterministic state)', () => {
  const START = Date.UTC(2026, 10, 26, 12, 0, 0);
  const priorSecret = process.env.LOGIN_EVENT_HASH_SECRET;
  const priorCooldown = process.env.OTP_RESEND_COOLDOWN_SECONDS;
  const priorMax = process.env.OTP_SEND_MAX_PER_HOUR;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(START));
    process.env.LOGIN_EVENT_HASH_SECRET = 'test-secret'.padEnd(48, 'x');
    process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
    process.env.OTP_SEND_MAX_PER_HOUR = '2';
  });

  afterEach(() => {
    jest.useRealTimers();
    if (priorSecret === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = priorSecret;
    if (priorCooldown === undefined) delete process.env.OTP_RESEND_COOLDOWN_SECONDS;
    else process.env.OTP_RESEND_COOLDOWN_SECONDS = priorCooldown;
    if (priorMax === undefined) delete process.env.OTP_SEND_MAX_PER_HOUR;
    else process.env.OTP_SEND_MAX_PER_HOUR = priorMax;
  });

  it('starts cooldown at reservation and keeps it after confirmed delivery', async () => {
    const h = createLimitsHarness();
    const reservation = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );

    expect(h.counters.get(reservation.aggregateKey)).toMatchObject({
      hitCount: 1,
      updatedAt: START,
    });
    expect(h.counters.has(reservation.reservationKey)).toBe(true);

    await h.limits.markSendDelivered(reservation);
    expect(h.counters.has(reservation.reservationKey)).toBe(false);
    expect(h.counters.get(reservation.aggregateKey)?.updatedAt).toBe(START);

    await expect(
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ).rejects.toMatchObject({ status: 429 });
    expect(h.counters.get(reservation.aggregateKey)?.hitCount).toBe(1);
  });

  it('keeps cooldown when delivery finalization fails and recovers by cleanup', async () => {
    const h = createLimitsHarness({ failNextFinalize: new Error('db down') });
    const first = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    await expect(h.limits.markSendDelivered(first)).rejects.toThrow('db down');

    expect(h.counters.has(first.reservationKey)).toBe(true);
    await expect(
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ).rejects.toMatchObject({ status: 429 });

    jest.setSystemTime(new Date(START + 2_000));
    const recovered = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );

    expect(h.counters.has(first.reservationKey)).toBe(false);
    expect(recovered.reservationKey).not.toBe(first.reservationKey);
    expect(h.counters.get(recovered.aggregateKey)?.updatedAt).toBe(START + 2_000);
    expect(h.limits.isSendReservationValid(first)).resolves.toBe(false);
  });

  it('leaves the same fail-closed state when the process is interrupted before confirmation', async () => {
    const h = createLimitsHarness();
    const first = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    // No markSendDelivered() call: models a termination after SMTP success.
    expect(h.counters.has(first.reservationKey)).toBe(true);
    await expect(
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ).rejects.toMatchObject({ status: 429 });
  });

  it('does not let a second request reserve while the first is pending', async () => {
    const h = createLimitsHarness();
    const outcomes = await Promise.allSettled([
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
    expect(
      [...h.counters.keys()].filter((key) => key.startsWith('otp-send-reservation:')),
    ).toHaveLength(1);
  });

  it('invalidates a stale reservation after another request delivers', async () => {
    const h = createLimitsHarness();
    const first = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    jest.setSystemTime(new Date(START + 2_000));
    const second = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    await h.limits.markSendDelivered(second);

    expect(await h.limits.isSendReservationValid(first)).toBe(false);
    expect(await h.limits.isSendReservationValid(second)).toBe(false);
    expect(h.counters.get(first.aggregateKey)?.updatedAt).toBe(START + 2_000);
  });

  it('releases only the owning reservation and preserves another active lease', async () => {
    const h = createLimitsHarness();
    const first = await h.limits.reserveOwnedSend(
      'student-registration',
      'first@test',
    );
    const second = await h.limits.reserveOwnedSend(
      'student-registration',
      'second@test',
    );

    await h.limits.releaseSend(first);

    expect(h.counters.has(first.reservationKey)).toBe(false);
    expect(h.counters.has(second.reservationKey)).toBe(true);
    expect(await h.limits.isSendReservationValid(second)).toBe(true);
    expect(h.counters.get(first.aggregateKey)?.hitCount).toBe(1);
  });

  it('does not roll back another request\'s cooldown on a failed send', async () => {
    const h = createLimitsHarness();
    const delivered = await h.limits.reserveOwnedSend(
      'student-registration',
      'delivered@test',
    );
    await h.limits.markSendDelivered(delivered);

    const failed = await h.limits.reserveOwnedSend(
      'student-registration',
      'failed@test',
    );
    await h.limits.releaseSend(failed);

    expect(h.counters.get(delivered.aggregateKey)?.updatedAt).toBe(START);
    await expect(
      h.limits.reserveOwnedSend('student-registration', 'delivered@test'),
    ).rejects.toMatchObject({ status: 429 });
  });

  it('reclaims a reservation that expires while its process is still active', async () => {
    const h = createLimitsHarness();
    const stale = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    jest.setSystemTime(new Date(START + 2_000));

    expect(await h.limits.isSendReservationValid(stale)).toBe(false);
    await h.limits.releaseSend(stale);
    await h.limits.reserveOwnedSend('student-registration', 'shared@test');

    expect(h.counters.has(stale.reservationKey)).toBe(false);
  });

  it('does not consume capacity for cooldown or cap rejections', async () => {
    const h = createLimitsHarness();
    const first = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    await h.limits.markSendDelivered(first);

    await expect(
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ).rejects.toMatchObject({ status: 429 });
    expect(h.counters.get(first.aggregateKey)?.hitCount).toBe(1);

    jest.setSystemTime(new Date(START + 2_000));
    await h.limits.reserveOwnedSend('student-registration', 'shared@test');
    await expect(
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ).rejects.toMatchObject({ status: 429 });
    expect(h.counters.get(first.aggregateKey)?.hitCount).toBe(2);
  });

  it('keeps current-window accounting intact across a rollover and late confirmation', async () => {
    const h = createLimitsHarness();
    const late = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    // Process interruption: no confirmation and no release.
    jest.setSystemTime(new Date(START + 60 * 60 * 1000 + 2_000));

    const current = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    expect(h.counters.get(current.aggregateKey)?.windowStart).toBe(
      START + 60 * 60 * 1000 + 2_000,
    );
    expect(h.counters.get(current.aggregateKey)?.hitCount).toBe(1);

    jest.setSystemTime(new Date(START + 60 * 60 * 1000 + 4_000));
    await h.limits.reserveOwnedSend('student-registration', 'shared@test');
    await expect(
      h.limits.reserveOwnedSend('student-registration', 'shared@test'),
    ).rejects.toMatchObject({ status: 429 });
    expect(h.counters.get(current.aggregateKey)?.hitCount).toBe(2);

    await h.limits.markSendDelivered(late);
    expect(h.counters.get(current.aggregateKey)?.hitCount).toBe(2);
    expect(h.counters.get(current.aggregateKey)?.windowStart).toBe(
      START + 60 * 60 * 1000 + 2_000,
    );
  });

  it('is idempotent for repeated confirmation and release', async () => {
    const h = createLimitsHarness();
    const confirmed = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    const released = await h.limits.reserveOwnedSend(
      'student-registration',
      'other@test',
    );

    await h.limits.markSendDelivered(confirmed);
    await h.limits.markSendDelivered(confirmed);
    await h.limits.releaseSend(released);
    await h.limits.releaseSend(released);

    expect(h.counters.get(confirmed.aggregateKey)?.hitCount).toBe(1);
    expect(h.counters.get(released.aggregateKey)?.hitCount).toBe(1);
    expect(h.counters.has(confirmed.reservationKey)).toBe(false);
    expect(h.counters.has(released.reservationKey)).toBe(false);
  });

  it('keeps concurrent attempts for different identities independent', async () => {
    const h = createLimitsHarness();
    const outcomes = await Promise.allSettled([
      h.limits.reserveOwnedSend('student-registration', 'a@test'),
      h.limits.reserveOwnedSend('student-registration', 'b@test'),
    ]);

    expect(outcomes.every((outcome) => outcome.status === 'fulfilled')).toBe(true);
    expect(
      [...h.counters.keys()].filter((key) => key.startsWith('otp-send-reservation:')),
    ).toHaveLength(2);
  });

  it('keeps purposes in separate aggregate namespaces', async () => {
    const h = createLimitsHarness();
    const student = await h.limits.reserveOwnedSend(
      'student-registration',
      'shared@test',
    );
    const email = await h.limits.reserveOwnedSend('email', 'shared@test');

    expect(student.aggregateKey).not.toBe(email.aggregateKey);
    expect(h.counters.get(student.aggregateKey)?.hitCount).toBe(1);
    expect(h.counters.get(email.aggregateKey)?.hitCount).toBe(1);
  });
});
