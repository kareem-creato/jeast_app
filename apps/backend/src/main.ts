import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { json, urlencoded } from 'express';

function nodeEnvValue(): string {
  return process.env.NODE_ENV ?? 'development';
}

function loadEnvironmentFile() {
  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) return;

  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/,
    );
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    process.env[match[1]] = value;
  }
}

async function bootstrap() {
  loadEnvironmentFile();
  const loginEventHashSecret = process.env.LOGIN_EVENT_HASH_SECRET;
  if (
    !loginEventHashSecret ||
    loginEventHashSecret.length < 32 ||
    loginEventHashSecret.startsWith('replace-')
  ) {
    throw new Error(
      'LOGIN_EVENT_HASH_SECRET must be configured with a private value of at least 32 characters.',
    );
  }
  const { validateOmniRouteModels } =
    await import('./core/ai/omniroute.client.js');
  validateOmniRouteModels();
  // Fail fast on missing production security configuration instead of
  // silently defaulting to an unsafe posture.
  if (nodeEnvValue() === 'production') {
    const jwtSecret = process.env.JWT_SECRET ?? '';
    if (jwtSecret.length < 32 || jwtSecret.startsWith('replace-')) {
      throw new Error(
        'JWT_SECRET must be a private value of at least 32 characters in production.',
      );
    }
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL must be configured in production.');
    }
    if (process.env.TRUST_PROXY_HOPS === undefined) {
      throw new Error(
        'TRUST_PROXY_HOPS must be set explicitly in production (use 0 only when no proxy is in front of the app).',
      );
    }
    if (
      !/^[a-fA-F0-9]{64}$/.test(
        process.env.CREDENTIAL_EMAIL_ENCRYPTION_KEY ?? '',
      )
    ) {
      throw new Error(
        'CREDENTIAL_EMAIL_ENCRYPTION_KEY must be configured as 32-byte hex in production.',
      );
    }
  }

  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // JSON/URL-encoded bodies are bounded explicitly; multipart uploads use
    // their own stream limits in the upload interceptors.
    bodyParser: false,
  });
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      transform: true,
    }),
  );
  app.disable('x-powered-by');

  const nodeEnv = nodeEnvValue();
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (nodeEnv === 'production') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }
    next();
  });

  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }
  app.set('trust proxy', trustProxyHops);

  const corsOrigins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (!corsOrigins.length && nodeEnv === 'production') {
    throw new Error(
      'CORS_ORIGINS must contain an explicit comma-separated allowlist in production.',
    );
  }
  app.enableCors({
    origin: corsOrigins.length
      ? corsOrigins
      : ['http://localhost:3000', 'http://127.0.0.1:3000'],
    credentials: true,
  });

  // Only the generated avatar directory is publicly addressable. Other files
  // that may appear under uploads/ must not become web-accessible by accident.
  app.useStaticAssets(join(process.cwd(), 'uploads', 'avatars'), {
    prefix: '/uploads/avatars/',
  });

  // Swagger is never mounted in production: the documentation endpoint is
  // unauthenticated and would expose the full route/contract surface.
  if (nodeEnv === 'production' && process.env.SWAGGER_ENABLED === 'true') {
    console.warn(
      'SWAGGER_ENABLED is ignored in production; API docs are not mounted.',
    );
  }
  if (nodeEnv !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('Jeasr Educational Platform REST API')
      .setDescription(
        'API documentation for Jeasr Educational Platform with JWT-enforced multi-tenancy and trigram document search',
      )
      .setVersion('1.0')
      .addTag('Institutions')
      .addTag('Users')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`🚀 Jeasr Backend API running on http://localhost:${port}`);
}

bootstrap();
