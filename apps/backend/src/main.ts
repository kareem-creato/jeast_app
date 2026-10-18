import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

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
  const { validateOmniRouteModels } = await import(
    './core/ai/omniroute.client.js'
  );
  validateOmniRouteModels();
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }
  app.set('trust proxy', trustProxyHops);

  app.enableCors();

  // Serve uploaded files (e.g. avatars) statically at /uploads/
  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/',
  });

  // Configure OpenAPI / Swagger documentation
  const config = new DocumentBuilder()
    .setTitle('Jeasr Educational Platform REST API')
    .setDescription(
      'API documentation for Jeasr Educational Platform with Multi-Tenancy & pgvector support',
    )
    .setVersion('1.0')
    .addTag('Institutions')
    .addTag('Users')
    .addApiKey(
      {
        type: 'apiKey',
        name: 'x-institution-id',
        in: 'header',
        description: 'Institution Tenant ID for Multi-Tenancy Data Isolation',
      },
      'x-institution-id',
    )
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`🚀 Jeasr Backend API running on http://localhost:${port}`);
  console.log(
    `📚 OpenAPI / Swagger documentation available at http://localhost:${port}/api/docs`,
  );
}

bootstrap();
