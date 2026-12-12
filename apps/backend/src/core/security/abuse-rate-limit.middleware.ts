import {
  Injectable,
  NestMiddleware,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import * as crypto from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../database/prisma.service';
import {
  JWT_ALGORITHM,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from '../../modules/auth/jwt-config';

type RateRule = {
  name: string;
  pattern: RegExp;
  limit: number;
  windowMs: number;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Database-backed abuse limits. The counter table is shared by every backend
 * replica, so limits remain correct under horizontal scaling.
 */
const RULES: RateRule[] = [
  {
    name: 'login',
    pattern: /^\/auth\/(login|login\/admin)$/,
    limit: 30,
    windowMs: MINUTE,
  },
  {
    name: 'student-registration-otp',
    pattern: /^\/auth\/register\/student\/(resend-otp|verify-otp)$/,
    limit: 30,
    windowMs: MINUTE,
  },
  {
    name: 'registration',
    pattern: /^\/auth\/(register|register\/.*|google)$/,
    limit: 10,
    windowMs: HOUR,
  },
  {
    name: 'email-otp',
    pattern: /^\/auth\/email\//,
    limit: 30,
    windowMs: MINUTE,
  },
  {
    name: 'lecture-attendance',
    pattern: /^\/lectures\/[^/]+\/(qr-code|passcode|check-in|heartbeat)$/,
    limit: 60,
    windowMs: MINUTE,
  },
  {
    name: 'knowledge-search',
    pattern: /^\/knowledge-base\/(search|student-search)$/,
    limit: 60,
    windowMs: MINUTE,
  },
  {
    name: 'ai-chat',
    pattern: /^\/ai-assistant\/(chat|discuss|stream)$/,
    limit: 30,
    windowMs: MINUTE,
  },
  {
    name: 'learning-identity',
    pattern: /^\/learning-identity\/analyze$/,
    limit: 10,
    windowMs: MINUTE,
  },
  {
    name: 'cohort-report',
    pattern: /^\/reports\/cohort-status$/,
    limit: 10,
    windowMs: MINUTE,
  },
];

@Injectable()
export class AbuseRateLimitMiddleware implements NestMiddleware {
  private cleanupCounter = 0;

  constructor(private readonly prisma: PrismaService) {}

  private digest(value: string): string {
    const secret = process.env.LOGIN_EVENT_HASH_SECRET;
    if (!secret || secret.length < 32) {
      throw new Error('LOGIN_EVENT_HASH_SECRET must be configured.');
    }
    return crypto
      .createHmac('sha256', secret)
      .update(value)
      .digest('hex')
      .slice(0, 32);
  }

  private ruleFor(path: string): RateRule | undefined {
    return RULES.find((rule) => rule.pattern.test(path));
  }

  async use(req: Request, res: Response, next: NextFunction): Promise<void> {
    const rule = this.ruleFor(req.path || '');
    if (!rule) {
      next();
      return;
    }

    // Middleware runs before guards, so req.user is not populated yet. Verify
    // the bearer token with the same pinned parameters as JwtStrategy purely
    // to bucket authenticated requests; an invalid token stays anonymous and
    // is still limited by IP. This value is never used for authorization.
    let actor = 'anon';
    const authorization = req.headers['authorization'];
    const bearer =
      typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : undefined;
    if (bearer && process.env.JWT_SECRET) {
      try {
        const payload = jwt.verify(bearer, process.env.JWT_SECRET, {
          algorithms: [JWT_ALGORITHM],
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
        }) as jwt.JwtPayload;
        if (typeof payload.sub === 'string') actor = payload.sub;
      } catch {
        // Unverified tokens receive the anonymous bucket.
      }
    }
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${rule.name}:${this.digest(`${ip}:${actor}`)}`;
    const now = Date.now();
    const windowStart = new Date(now - rule.windowMs);

    try {
      const rows = await this.prisma.$queryRaw<Array<{ count: bigint | number }>>`
        INSERT INTO rate_limit_counters (counter_key, window_start, hit_count, updated_at)
        VALUES (${key}, ${windowStart}, 1, now())
        ON CONFLICT (counter_key) DO UPDATE
        SET hit_count = CASE
              WHEN rate_limit_counters.window_start < ${windowStart} THEN 1
              ELSE rate_limit_counters.hit_count + 1
            END,
            window_start = CASE
              WHEN rate_limit_counters.window_start < ${windowStart} THEN ${windowStart}
              ELSE rate_limit_counters.window_start
            END,
            updated_at = now()
        RETURNING hit_count AS count`;

      if (++this.cleanupCounter % 1000 === 0) {
        await this.prisma.$executeRaw`
          DELETE FROM rate_limit_counters
          WHERE updated_at < now() - interval '2 days'`;
      }

      const count = Number(rows[0]?.count ?? 0);
      // The counter is incremented before this check, so the Nth request is
      // allowed and request N+1 is rejected.
      if (count > rule.limit) {
        res.setHeader('Retry-After', String(Math.ceil(rule.windowMs / 1000)));
        res.status(429).json({
          statusCode: 429,
          message: `تجاوزت حد الطلبات المسموح به لـ ${rule.name}. حاول لاحقاً.`,
        });
        return;
      }
      next();
    } catch {
      next(
        new ServiceUnavailableException(
          'خدمة الحد من الطلبات غير متاحة حالياً.',
        ),
      );
    }
  }
}
