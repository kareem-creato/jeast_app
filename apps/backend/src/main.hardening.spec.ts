import { readFileSync } from 'fs';
import { join } from 'path';

/** Source-level guard for bootstrap controls that cannot be unit-tested without listening on a port. */
describe('Bootstrap hardening', () => {
  const source = readFileSync(join(process.cwd(), 'src/main.ts'), 'utf8');

  it('bounds JSON and URL-encoded request bodies', () => {
    expect(source).toContain("json({ limit: '1mb' })");
    expect(source).toContain("urlencoded({ extended: true, limit: '1mb' })");
  });

  it('publishes only the generated avatar directory', () => {
    expect(source).toContain("join(process.cwd(), 'uploads', 'avatars')");
    expect(source).toContain("prefix: '/uploads/avatars/'");
    expect(source).not.toContain("prefix: '/uploads/'");
  });

  it('fails fast on missing production secrets and database configuration', () => {
    expect(source).toContain('JWT_SECRET must be a private value');
    expect(source).toContain('DATABASE_URL must be configured in production');
  });

  it('requires explicit proxy and credential-encryption configuration in production', () => {
    expect(source).toContain(
      'TRUST_PROXY_HOPS must be set explicitly in production',
    );
    expect(source).toContain(
      'CREDENTIAL_EMAIL_ENCRYPTION_KEY must be configured as 32-byte hex in production',
    );
  });

  it('never mounts Swagger in production', () => {
    const swaggerBlock = source.slice(source.indexOf('// Swagger is never mounted'));
    expect(swaggerBlock).toContain("if (nodeEnv !== 'production')");
    expect(swaggerBlock).not.toContain(
      "process.env.SWAGGER_ENABLED === 'true' || nodeEnv !== 'production'",
    );
  });
});
