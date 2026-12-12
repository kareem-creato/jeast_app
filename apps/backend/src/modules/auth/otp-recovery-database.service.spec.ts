import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  OtpProofIngestionPrismaService,
  OtpRecoveryExecutionPrismaService,
  OTP_PROOF_INGEST_DATABASE_URL,
  OTP_RECOVERY_EXECUTION_DATABASE_URL,
  requireDedicatedDatabaseUrl,
} from './otp-recovery-database.service';

/**
 * Repository-level unit tests with mocked/fake clients only. These tests do
 * not connect to PostgreSQL and do not prove role membership, trigger
 * behaviour, or effective database privileges.
 */
describe('OTP dedicated database configuration (unit)', () => {
  const originalIngest = process.env[OTP_PROOF_INGEST_DATABASE_URL];
  const originalRecovery = process.env[OTP_RECOVERY_EXECUTION_DATABASE_URL];

  beforeEach(() => {
    delete process.env[OTP_PROOF_INGEST_DATABASE_URL];
    delete process.env[OTP_RECOVERY_EXECUTION_DATABASE_URL];
  });

  afterAll(() => {
    if (originalIngest === undefined)
      delete process.env[OTP_PROOF_INGEST_DATABASE_URL];
    else process.env[OTP_PROOF_INGEST_DATABASE_URL] = originalIngest;
    if (originalRecovery === undefined)
      delete process.env[OTP_RECOVERY_EXECUTION_DATABASE_URL];
    else process.env[OTP_RECOVERY_EXECUTION_DATABASE_URL] = originalRecovery;
  });

  it.each([
    OTP_PROOF_INGEST_DATABASE_URL,
    OTP_RECOVERY_EXECUTION_DATABASE_URL,
  ])('fails closed when %s is missing', (envName) => {
    expect(() => requireDedicatedDatabaseUrl(envName)).toThrow(
      `${envName} must be configured.`,
    );
  });

  it.each([
    OTP_PROOF_INGEST_DATABASE_URL,
    OTP_RECOVERY_EXECUTION_DATABASE_URL,
  ])('fails closed when %s is blank', (envName) => {
    process.env[envName] = '   ';
    expect(() => requireDedicatedDatabaseUrl(envName)).toThrow(
      `${envName} must be configured.`,
    );
  });

  it.each([
    ['not a url', 'must be a valid PostgreSQL connection URL'],
    ['mysql://localhost:3306/jeasr_test', 'must use the postgres or postgresql scheme'],
    ['postgresql:///jeasr_test', 'must include a database host'],
    ['postgresql://localhost:5432/', 'must include a database name'],
  ])('fails closed for malformed setting %s', (value, message) => {
    process.env[OTP_PROOF_INGEST_DATABASE_URL] = value;
    expect(() =>
      requireDedicatedDatabaseUrl(OTP_PROOF_INGEST_DATABASE_URL),
    ).toThrow(message);
  });

  it('accepts a credential-free PostgreSQL URL without connecting', () => {
    process.env[OTP_RECOVERY_EXECUTION_DATABASE_URL] =
      'postgresql://localhost:5432/jeasr_test?schema=public';
    expect(() =>
      requireDedicatedDatabaseUrl(OTP_RECOVERY_EXECUTION_DATABASE_URL),
    ).not.toThrow();
  });

  it('does not reference DATABASE_URL as a fallback (source-text assertion)', () => {
    const source = readFileSync(
      join(__dirname, 'otp-recovery-database.service.ts'),
      'utf8',
    );
    expect(source).not.toContain('process.env.DATABASE_URL');
    expect(source).not.toContain('process.env["DATABASE_URL"]');
    expect(source).toContain(OTP_PROOF_INGEST_DATABASE_URL);
    expect(source).toContain(OTP_RECOVERY_EXECUTION_DATABASE_URL);
  });

  it.each([
    OtpProofIngestionPrismaService,
    OtpRecoveryExecutionPrismaService,
  ])('exposes only the narrow client surface (%p)', (clientClass) => {
    expect(Object.getOwnPropertyNames(clientClass.prototype).sort()).toEqual(
      [
        '$executeRaw',
        '$queryRaw',
        '$transaction',
        'constructor',
        'onModuleDestroy',
        'onModuleInit',
      ].sort(),
    );
  });
});
