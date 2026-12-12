import * as jwt from 'jsonwebtoken';
import { AbuseRateLimitMiddleware } from './abuse-rate-limit.middleware';
import {
  JWT_ALGORITHM,
  JWT_AUDIENCE,
  JWT_ISSUER,
} from '../../modules/auth/jwt-config';

describe('AbuseRateLimitMiddleware hardening', () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalHashSecret = process.env.LOGIN_EVENT_HASH_SECRET;
  let prisma: any;
  let middleware: AbuseRateLimitMiddleware;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-32-chars';
    process.env.LOGIN_EVENT_HASH_SECRET =
      'test-hash-secret-with-at-least-32-chars';
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ count: 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    middleware = new AbuseRateLimitMiddleware(prisma);
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    if (originalHashSecret === undefined) delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = originalHashSecret;
  });

  const requestFor = (path: string, authorization?: string) => ({
    path,
    ip: '203.0.113.10',
    socket: { remoteAddress: '203.0.113.10' },
    headers: authorization ? { authorization } : {},
  });

  it('includes heartbeat in the lecture attendance rate-limit rule', async () => {
    const response: any = { setHeader: jest.fn(), status: jest.fn() };
    response.status.mockReturnValue(response);
    response.json = jest.fn();
    const next = jest.fn();

    prisma.$queryRaw.mockResolvedValue([{ count: 61 }]);
    await middleware.use(
      requestFor('/lectures/lecture-1/heartbeat') as any,
      response,
      next,
    );

    expect(response.status).toHaveBeenCalledWith(429);
    expect(next).not.toHaveBeenCalled();
  });

  it('buckets verified bearer subjects separately from anonymous callers', async () => {
    const token = jwt.sign({ sub: 'student-1' }, process.env.JWT_SECRET!, {
      algorithm: JWT_ALGORITHM as jwt.Algorithm,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    const next = jest.fn();
    const response: any = { setHeader: jest.fn(), status: jest.fn(), json: jest.fn() };

    await middleware.use(
      requestFor('/auth/email/send-otp', `Bearer ${token}`) as any,
      response,
      next,
    );
    await middleware.use(
      requestFor('/auth/email/send-otp') as any,
      response,
      next,
    );

    const keyFor = (callIndex: number) => {
      const parts = prisma.$queryRaw.mock.calls[callIndex];
      return String(parts[1]);
    };
    expect(keyFor(0)).not.toEqual(keyFor(1));
    expect(keyFor(0)).toContain('email-otp:');
    expect(keyFor(1)).toContain('email-otp:');
  });

  it('keeps forged or expired tokens in the anonymous bucket', async () => {
    const next = jest.fn();
    const response: any = { setHeader: jest.fn(), status: jest.fn(), json: jest.fn() };
    const forged = jwt.sign({ sub: 'attacker' }, 'wrong-secret', {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    await middleware.use(
      requestFor('/auth/email/send-otp', `Bearer ${forged}`) as any,
      response,
      next,
    );
    await middleware.use(
      requestFor('/auth/email/send-otp') as any,
      response,
      next,
    );

    expect(prisma.$queryRaw.mock.calls[0][1]).toEqual(
      prisma.$queryRaw.mock.calls[1][1],
    );
  });

  it('writes the shared counter table with parameterized keys only', async () => {
    const next = jest.fn();
    const response: any = {
      setHeader: jest.fn(),
      status: jest.fn(),
      json: jest.fn(),
    };

    await middleware.use(requestFor('/auth/login') as any, response, next);

    const call = prisma.$queryRaw.mock.calls[0] as any[];
    const sql = call[0].join('?');
    expect(sql).toContain('INSERT INTO rate_limit_counters');
    expect(sql).not.toContain('203.0.113.10');
    expect(String(call[1])).toMatch(/^login:/);
    expect(next).toHaveBeenCalled();
  });

  it('cleans only expired rows from the shared counter table', async () => {
    (middleware as any).cleanupCounter = 999;
    const next = jest.fn();
    const response: any = {
      setHeader: jest.fn(),
      status: jest.fn(),
      json: jest.fn(),
    };

    await middleware.use(requestFor('/auth/login') as any, response, next);

    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const call = prisma.$executeRaw.mock.calls[0] as any[];
    const sql = call[0].join('?');
    expect(sql).toContain('DELETE FROM rate_limit_counters');
    expect(sql).not.toContain('203.0.113.10');
    expect(next).toHaveBeenCalled();
  });

  it('fails closed when the distributed counter is unavailable', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('database down'));
    const next = jest.fn();
    await middleware.use(
      requestFor('/auth/login') as any,
      { setHeader: jest.fn(), status: jest.fn(), json: jest.fn() } as any,
      next,
    );
    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });
});
