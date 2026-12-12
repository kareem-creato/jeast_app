import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import * as crypto from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service';
import { getAuthLimits } from './auth-limits';

export type OtpCounterPurpose =
  | 'email'
  | 'institutional-email'
  | 'organization-email'
  | 'student-registration'
  | 'institution-registration';

export type OtpRateLimitClient = Pick<
  PrismaService,
  '$queryRaw' | '$executeRaw'
>;

/**
 * A single OTP send lease. The aggregate counter starts cooldown when the
 * lease is created (not after SMTP), so an unconfirmed or interrupted send
 * cannot reopen the cooldown window. The token identifies the one reservation
 * that may be finalized or released.
 */
export type OtpSendReservation = {
  readonly purpose: OtpCounterPurpose;
  readonly subject: string;
  readonly aggregateKey: string;
  readonly reservationKey: string;
  readonly windowStart: Date;
  readonly cooldownEpoch: Date;
};

type CounterRow = {
  count: bigint | number;
  window_start?: Date | string;
  updated_at?: Date | string;
};

type ReservationStateRow = {
  not_expired: boolean;
  epoch_match: boolean;
  window_match: boolean;
};

const HOUR_MS = 60 * 60 * 1000;

/**
 * Service-level OTP limits. Counter keys are HMACs of the account/purpose, so
 * rotating an IP or a bearer token cannot reset the budget. Only the shared
 * rate_limit_counters table is used; no OTP or raw address is persisted here.
 */
@Injectable()
export class OtpRateLimits {
  constructor(private readonly prisma: PrismaService) {}

  private digest(purpose: OtpCounterPurpose, subject: string): string {
    const secret = process.env.LOGIN_EVENT_HASH_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error('LOGIN_EVENT_HASH_SECRET must be configured.');
    }
    return crypto
      .createHmac('sha256', secret)
      .update(`${purpose}:${subject.trim().toLowerCase()}`)
      .digest('hex')
      .slice(0, 48);
  }

  private reservationPrefix(purpose: OtpCounterPurpose, subject: string) {
    return `otp-send-reservation:${this.digest(purpose, subject)}:`;
  }

  private async increment(key: string, windowMs: number): Promise<CounterRow> {
    const now = new Date();
    const windowStart = new Date(now.getTime() - windowMs);
    const rows = await this.prisma.$queryRaw<CounterRow[]>`
      INSERT INTO rate_limit_counters (counter_key, window_start, hit_count, updated_at)
      VALUES (${key}, ${now}, 1, ${now})
      ON CONFLICT (counter_key) DO UPDATE
      SET window_start = CASE
            WHEN rate_limit_counters.window_start < ${windowStart} THEN ${now}
            ELSE rate_limit_counters.window_start
          END,
          hit_count = CASE
            WHEN rate_limit_counters.window_start < ${windowStart} THEN 1
            ELSE rate_limit_counters.hit_count + 1
          END,
          updated_at = ${now}
      RETURNING hit_count AS count, window_start, updated_at`;
    return rows[0] ?? { count: 0 };
  }

  /** Increment and bound verification attempts for one account/purpose. */
  async assertVerificationAllowed(
    purpose: OtpCounterPurpose,
    subject: string,
  ): Promise<void> {
    const limits = getAuthLimits();
    const key = `otp-verify:${this.digest(purpose, subject)}`;
    const row = await this.increment(key, limits.otpVerificationWindowMs);
    if (Number(row.count ?? 0) >= limits.otpVerificationFailureLimit) {
      throw new ForbiddenException(
        'تجاوزت عدد محاولات التحقق المسموح بها. اطلب رمزاً جديداً.',
      );
    }
  }

  /** A successful proof consumes the challenge and clears its failure budget. */
  async clearVerification(purpose: OtpCounterPurpose, subject: string) {
    const key = `otp-verify:${this.digest(purpose, subject)}`;
    await this.prisma.$executeRaw`
      DELETE FROM rate_limit_counters WHERE counter_key = ${key}`;
  }

  /**
   * Resolve why a send reservation was conditionally rejected. This is a
   * read-only follow-up; the rejected UPSERT itself never increments the row.
   */
  private async throwSendLimit(
    client: OtpRateLimitClient,
    key: string,
    cooldownCutoff: Date,
  ): Promise<never> {
    const rows = await client.$queryRaw<CounterRow[]>`
      SELECT hit_count AS count, updated_at
      FROM rate_limit_counters WHERE counter_key = ${key}`;
    const updatedAt = rows[0]?.updated_at
      ? new Date(rows[0].updated_at as Date | string).getTime()
      : 0;
    if (Number.isFinite(updatedAt) && updatedAt > cooldownCutoff.getTime()) {
      throw new HttpException('انتظر قبل طلب رمز جديد', 429);
    }
    throw new HttpException('تم تجاوز حد إرسال الرموز؛ حاول لاحقاً', 429);
  }

  /**
   * Legacy aggregate reservation. Disabled: every OTP send must use the owned,
   * fenced lifecycle so no unowned cooldown-only path can authorize SMTP.
   */
  async reserveSend(
    _purpose: OtpCounterPurpose,
    _subject: string,
    _client: OtpRateLimitClient = this.prisma,
  ): Promise<never> {
    throw new Error(
      'reserveSend() is disabled; use OtpSendLifecycleService for OTP sends',
    );
  }

  /**
   * Reserve one OTP send lease. Cooldown starts here, at the database write,
   * so SMTP confirmation is not required for protection. The conditional
   * UPSERT, stale-reservation reclamation, and owner-row insertion are one
   * atomic statement. Because every lease expires on the same cooldown that
   * gates a new reservation, a successful reservation also reclaims all older
   * leases for the same identity; the pending CTE only guards the defensive
   * case where a cooldown exceeds the hourly window. Passing a transaction
   * client makes pre-delivery failures roll the lease back with the account
   * write.
   */
  async reserveOwnedSend(
    purpose: OtpCounterPurpose,
    subject: string,
    client: OtpRateLimitClient = this.prisma,
  ): Promise<OtpSendReservation> {
    const limits = getAuthLimits();
    const normalizedSubject = subject.trim().toLowerCase();
    const fingerprint = this.digest(purpose, normalizedSubject);
    const aggregateKey = `otp-send:${fingerprint}`;
    const reservationPrefix = this.reservationPrefix(purpose, normalizedSubject);
    const reservationKey = `${reservationPrefix}${crypto.randomUUID()}`;
    const now = new Date();
    const windowStart = new Date(now.getTime() - HOUR_MS);
    const cooldownCutoff = new Date(
      now.getTime() - limits.otpSendCooldownMs,
    );
    const rows = await client.$queryRaw<CounterRow[]>`
      WITH pending AS (
        SELECT COUNT(*)::int AS count
        FROM rate_limit_counters
        WHERE counter_key LIKE ${reservationPrefix} || '%'
          AND updated_at > ${cooldownCutoff}
      ),
      aggregate AS (
        INSERT INTO rate_limit_counters (counter_key, window_start, hit_count, updated_at)
        VALUES (${aggregateKey}, ${now}, 1, ${now})
        ON CONFLICT (counter_key) DO UPDATE
        SET window_start = CASE
              WHEN rate_limit_counters.window_start < ${windowStart} THEN ${now}
              ELSE rate_limit_counters.window_start
            END,
            hit_count = CASE
              WHEN rate_limit_counters.window_start < ${windowStart}
                THEN (SELECT count FROM pending) + 1
              ELSE rate_limit_counters.hit_count + 1
            END,
            updated_at = ${now}
        WHERE rate_limit_counters.updated_at <= ${cooldownCutoff}
          AND (
            rate_limit_counters.window_start < ${windowStart}
            OR rate_limit_counters.hit_count < ${limits.otpSendMaxPerHour}
          )
        RETURNING window_start, updated_at, hit_count
      ),
      expired AS (
        DELETE FROM rate_limit_counters
        WHERE counter_key LIKE ${reservationPrefix} || '%'
          AND updated_at <= ${cooldownCutoff}
        RETURNING counter_key
      ),
      reservation AS (
        INSERT INTO rate_limit_counters (counter_key, window_start, hit_count, updated_at)
        SELECT ${reservationKey}, aggregate.window_start, 1, aggregate.updated_at
        FROM aggregate
        RETURNING counter_key
      )
      SELECT
        aggregate.window_start AS window_start,
        aggregate.updated_at AS updated_at,
        aggregate.hit_count AS count
      FROM aggregate
      INNER JOIN reservation ON reservation.counter_key = ${reservationKey}`;
    const row = rows[0];
    if (!row) {
      await this.throwSendLimit(client, aggregateKey, cooldownCutoff);
    }
    return {
      purpose,
      subject: normalizedSubject,
      aggregateKey,
      reservationKey,
      windowStart: new Date(row.window_start ?? now),
      cooldownEpoch: new Date(row.updated_at ?? now),
    };
  }

  /**
   * A lease is still usable only if it is unexpired and its cooldown epoch and
   * hourly window generation still match the aggregate. Any newer reservation
   * or window reset invalidates it, so a stale process must reacquire instead
   * of sending on top of another request's cooldown.
   */
  async isSendReservationValid(
    reservation: OtpSendReservation,
    client: OtpRateLimitClient = this.prisma,
  ): Promise<boolean> {
    const limits = getAuthLimits();
    const cooldownCutoff = new Date(
      Date.now() - limits.otpSendCooldownMs,
    );
    const rows = await client.$queryRaw<ReservationStateRow[]>`
      SELECT
        r.updated_at > ${cooldownCutoff} AS not_expired,
        r.updated_at = a.updated_at AS epoch_match,
        r.window_start = a.window_start AS window_match
      FROM (
        SELECT updated_at, window_start FROM rate_limit_counters
        WHERE counter_key = ${reservation.reservationKey}
      ) r
      CROSS JOIN (
        SELECT updated_at, window_start FROM rate_limit_counters
        WHERE counter_key = ${reservation.aggregateKey}
      ) a`;
    const row = rows[0];
    return Boolean(
      row?.not_expired && row.epoch_match && row.window_match,
    );
  }

  /** Finalize a lease after delivery. Cooldown was already set at reservation. */
  async markSendDelivered(
    reservation: OtpSendReservation,
    client: OtpRateLimitClient = this.prisma,
  ) {
    await client.$executeRaw`
      DELETE FROM rate_limit_counters
      WHERE counter_key = ${reservation.reservationKey}`;
  }

  /**
   * Release only this lease. Cooldown and the hourly charge deliberately stay
   * in force: SMTP outcome is uncertain, and cleanup must never roll back
   * another request's protection.
   */
  async releaseSend(
    reservation: OtpSendReservation,
    client: OtpRateLimitClient = this.prisma,
  ) {
    await client.$executeRaw`
      DELETE FROM rate_limit_counters
      WHERE counter_key = ${reservation.reservationKey}`;
  }
}
