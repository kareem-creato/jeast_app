import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { OtpRecoveryPrismaClient } from './otp-recovery-proof.service';

export const OTP_PROOF_INGEST_DATABASE_URL = 'OTP_PROOF_INGEST_DATABASE_URL';
export const OTP_RECOVERY_EXECUTION_DATABASE_URL =
  'OTP_RECOVERY_EXECUTION_DATABASE_URL';

/**
 * Reads a dedicated connection setting without falling back to DATABASE_URL.
 * Only the setting name is used in errors; values are never logged or echoed.
 */
export function requireDedicatedDatabaseUrl(envName: string): string {
  const value = process.env[envName];
  if (!value || value.trim() === '') {
    throw new Error(`${envName} must be configured.`);
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${envName} must be a valid PostgreSQL connection URL.`);
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(`${envName} must use the postgres or postgresql scheme.`);
  }
  if (!parsed.hostname) {
    throw new Error(`${envName} must include a database host.`);
  }
  if (!parsed.pathname || parsed.pathname === '/') {
    throw new Error(`${envName} must include a database name.`);
  }

  return value;
}

function createDedicatedClient(envName: string): PrismaClient {
  return new PrismaClient({
    datasources: {
      db: { url: requireDedicatedDatabaseUrl(envName) },
    },
  });
}

/**
 * Narrowly scoped client for authenticated OTP evidence ingestion only.
 *
 * The login identity behind this connection must be provisioned separately as
 * a member of jeasr_otp_proof_ingestor. No membership is granted to the normal
 * application identity, and this client is intentionally not exported from
 * AuthModule.
 */
@Injectable()
export class OtpProofIngestionPrismaService
  implements OtpRecoveryPrismaClient, OnModuleInit, OnModuleDestroy
{
  private readonly client = createDedicatedClient(
    OTP_PROOF_INGEST_DATABASE_URL,
  );

  $queryRaw<T = unknown>(
    strings: TemplateStringsArray,
    ...values: any[]
  ): Promise<T> {
    return this.client.$queryRaw<T>(strings, ...values);
  }

  $executeRaw(
    strings: TemplateStringsArray,
    ...values: any[]
  ): Promise<number> {
    return this.client.$executeRaw(strings, ...values);
  }

  $transaction<T>(
    callback: (client: OtpRecoveryPrismaClient) => Promise<T>,
  ): Promise<T> {
    return this.client.$transaction<T>((tx) =>
      callback(tx as unknown as OtpRecoveryPrismaClient),
    );
  }

  async onModuleInit(): Promise<void> {
    await this.client.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}

/**
 * Narrowly scoped client for OTP recovery execution only.
 *
 * The login identity behind this connection must be provisioned separately as
 * a member of jeasr_otp_recovery_operator. No membership is granted to the
 * normal application identity, and this client is intentionally not exported
 * from AuthModule.
 */
@Injectable()
export class OtpRecoveryExecutionPrismaService
  implements OtpRecoveryPrismaClient, OnModuleInit, OnModuleDestroy
{
  private readonly client = createDedicatedClient(
    OTP_RECOVERY_EXECUTION_DATABASE_URL,
  );

  $queryRaw<T = unknown>(
    strings: TemplateStringsArray,
    ...values: any[]
  ): Promise<T> {
    return this.client.$queryRaw<T>(strings, ...values);
  }

  $executeRaw(
    strings: TemplateStringsArray,
    ...values: any[]
  ): Promise<number> {
    return this.client.$executeRaw(strings, ...values);
  }

  $transaction<T>(
    callback: (client: OtpRecoveryPrismaClient) => Promise<T>,
  ): Promise<T> {
    return this.client.$transaction<T>((tx) =>
      callback(tx as unknown as OtpRecoveryPrismaClient),
    );
  }

  async onModuleInit(): Promise<void> {
    await this.client.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
