import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { OAuth2Client } from 'google-auth-library';
import request from 'supertest';
import { PrismaService } from '../../core/database/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { OtpLoginService } from './otp-login.service';

const SAFE_MESSAGE = 'فشل التحقق من بيانات توكن Google OAuth';
const INVALID_CREDENTIALS = 'بيانات الدخول غير صحيحة';
const JWT =
  'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJnb29nbGUtMSJ9.c2lnbmF0dXJlLXZhbHVl';

describe('Google OAuth verification error sanitization', () => {
  const institution = { id: 'inst-a', slug: 'inst-a', name: 'Institution A' };
  let app: INestApplication | undefined;
  let auth: AuthService;
  let verifyIdToken: jest.SpyInstance;
  let prisma: any;

  const priorClientId = process.env.GOOGLE_CLIENT_ID;
  const priorHashSecret = process.env.LOGIN_EVENT_HASH_SECRET;
  const priorMinResponse = process.env.LOGIN_MIN_RESPONSE_MS;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GOOGLE_CLIENT_ID = 'jeasr-oauth-test-client';
    process.env.LOGIN_EVENT_HASH_SECRET = 'test-only-login-event-hash-key';
    process.env.LOGIN_MIN_RESPONSE_MS = '1';

    prisma = {
      $transaction: jest.fn(async (callback: any) => callback(prisma)),
      $queryRaw: jest.fn().mockResolvedValue([]),
      institution: { findUnique: jest.fn().mockResolvedValue(institution) },
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
      loginEvent: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({ id: 'event-a' }),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const jwt = { sign: jest.fn().mockReturnValue('short-lived-token') };
    const email = { sendOtpEmail: jest.fn().mockResolvedValue(true) };
    auth = new AuthService(
      prisma as PrismaService,
      jwt as unknown as JwtService,
      email as unknown as EmailService,
    );
    verifyIdToken = jest.spyOn(OAuth2Client.prototype, 'verifyIdToken');
  });

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
    jest.restoreAllMocks();

    if (priorClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = priorClientId;
    if (priorHashSecret === undefined)
      delete process.env.LOGIN_EVENT_HASH_SECRET;
    else process.env.LOGIN_EVENT_HASH_SECRET = priorHashSecret;
    if (priorMinResponse === undefined)
      delete process.env.LOGIN_MIN_RESPONSE_MS;
    else process.env.LOGIN_MIN_RESPONSE_MS = priorMinResponse;
  });

  it('sanitizes an invalid-signature provider error without echoing the JWT or diagnostic', async () => {
    verifyIdToken.mockRejectedValue(
      new Error(`Invalid token signature: ${JWT}`),
    );

    const error = await (auth as any)
      .verifyGoogleIdToken(JWT)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(error.message).toBe(SAFE_MESSAGE);
    expect(error.message).not.toContain(JWT);
    expect(error.message).not.toContain('Invalid token signature');
  });

  it('sanitizes an invalid-claims error containing serialized identity claims', async () => {
    const claims = {
      sub: 'google-private',
      email: 'private@example.test',
      name: 'Private Person',
      picture: 'https://images.example.test/private-avatar.png',
    };
    const payload = JSON.stringify(claims);
    verifyIdToken.mockRejectedValue(
      new Error(`Token used too late, 200 > 100: ${payload}`),
    );

    const error = await (auth as any)
      .verifyGoogleIdToken(JWT)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(error.message).toBe(SAFE_MESSAGE);
    for (const needle of [
      payload,
      JWT,
      claims.sub,
      claims.email,
      claims.name,
      claims.picture,
      'Token used too late',
    ]) {
      expect(error.message).not.toContain(needle);
    }
  });

  it('preserves an existing UnauthorizedException raised during verification', async () => {
    const existing = new UnauthorizedException('existing-safe-message');
    verifyIdToken.mockRejectedValue(existing);

    const error = await (auth as any)
      .verifyGoogleIdToken(JWT)
      .catch((thrown: unknown) => thrown);

    expect(error).toBe(existing);
    expect(error.message).toBe('existing-safe-message');
  });

  it('keeps googleAuth returning the generic INVALID_CREDENTIALS response on verification failure', async () => {
    verifyIdToken.mockRejectedValue(
      new Error(`Invalid token signature: ${JWT}`),
    );

    const error = await auth
      .googleAuth({ idToken: JWT, institutionSlug: institution.slug })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(error.message).toBe(INVALID_CREDENTIALS);
    expect(error.message).not.toContain(JWT);
    expect(error.message).not.toContain('Invalid token signature');
    expect(prisma.loginEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ failureReason: 'invalid_google_token' }),
      }),
    );
  });

  it('returns HTTP 401 with only the safe message from POST /auth/google/link', async () => {
    verifyIdToken.mockRejectedValue(
      new Error(`Invalid token signature: ${JWT}`),
    );

    const moduleRef = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: OtpLoginService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = { userId: 'user-a' };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const response = await request(app.getHttpServer())
      .post('/auth/google/link')
      .send({ idToken: JWT })
      .expect(401);

    expect(response.body).toEqual(
      expect.objectContaining({
        statusCode: 401,
        error: 'Unauthorized',
        message: SAFE_MESSAGE,
      }),
    );
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain(JWT);
    expect(serialized).not.toContain('Invalid token signature');
  });
});
