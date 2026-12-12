import { randomInt, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

/**
 * Public ID format: exactly five English letters and five digits in mixed
 * order, with at least one uppercase letter. The regex enforces the format;
 * the database separately enforces case-insensitive uniqueness.
 *
 * /^(?=(?:[^A-Za-z]*[A-Za-z]){5}[^A-Za-z]*$)(?=(?:[^0-9]*[0-9]){5}[^0-9]*$)(?=.*[A-Z])[A-Za-z0-9]{10}$/
 */
export const ACCOUNT_CODE_REGEX =
  /^(?=(?:[^A-Za-z]*[A-Za-z]){5}[^A-Za-z]*$)(?=(?:[^0-9]*[0-9]){5}[^0-9]*$)(?=.*[A-Z])[A-Za-z0-9]{10}$/;

export const ACCOUNT_CODE_MAX_ATTEMPTS = 5;

export function isValidAccountCode(value: unknown): value is string {
  return typeof value === 'string' && ACCOUNT_CODE_REGEX.test(value);
}

function shuffle<T>(items: T[]): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(0, index + 1);
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
  return items;
}

export function generateAccountCode(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const letters = Array.from({ length: 5 }, () => {
    const letter = alphabet[randomInt(0, alphabet.length)];
    return randomInt(0, 2) === 0 ? letter.toLowerCase() : letter;
  });

  if (!letters.some((letter) => letter >= 'A' && letter <= 'Z')) {
    const index = randomInt(0, letters.length);
    letters[index] = letters[index].toUpperCase();
  }

  const digits = Array.from({ length: 5 }, () => randomInt(0, 10).toString());
  const code = shuffle([...letters, ...digits]).join('');

  if (!isValidAccountCode(code)) {
    throw new Error('Account code generator produced an invalid code.');
  }
  return code;
}

export interface AccountCodeCreateData {
  accountType: 'student' | 'faculty';
  accountId: string | null;
  institutionId: string;
  status?: 'active' | 'disabled';
  createdBy?: string | null;
}

export type AccountCodeTransaction = Pick<
  Prisma.TransactionClient,
  '$queryRaw'
>;

export interface AccountCodeRetryOptions {
  maxAttempts?: number;
  generate?: () => string;
}

export class AccountCodeCollisionError extends Error {
  constructor(maxAttempts: number) {
    super(
      `Unable to allocate a unique account code after ${maxAttempts} attempts.`,
    );
    this.name = 'AccountCodeCollisionError';
  }
}

/**
 * Insert a code using the caller's Prisma transaction client. Call this only
 * inside the same $transaction callback that creates the account. ON CONFLICT
 * DO NOTHING lets PostgreSQL retry a lower(code) collision without aborting
 * the surrounding transaction; exhausting attempts rejects it so both rows
 * roll back together.
 */
export async function createAccountCodeWithRetry(
  tx: AccountCodeTransaction,
  data: AccountCodeCreateData,
  options: AccountCodeRetryOptions = {},
): Promise<{ id: string; code: string }> {
  const maxAttempts = options.maxAttempts ?? ACCOUNT_CODE_MAX_ATTEMPTS;
  const generate = options.generate ?? generateAccountCode;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError('maxAttempts must be a positive integer.');
  }

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const code = generate();
    const rows = await tx.$queryRaw<Array<{ id: string; code: string }>>`
      INSERT INTO "account_codes" (
        "id", "code", "account_type", "account_id", "institution_id", "status", "created_by"
      )
      VALUES (
        ${randomUUID()}, ${code}, ${data.accountType}, ${data.accountId},
        ${data.institutionId}, ${data.status ?? 'active'}, ${data.createdBy ?? null}
      )
      ON CONFLICT ((lower("code"))) DO NOTHING
      RETURNING "id", "code"
    `;
    if (rows.length > 0) return rows[0];
  }

  throw new AccountCodeCollisionError(maxAttempts);
}
