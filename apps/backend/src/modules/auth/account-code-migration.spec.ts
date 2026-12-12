import {
  migrateMissingAccountCodes,
  previewMissingAccountCodes,
} from './account-code-migration';
import { Role } from '@prisma/client';

const users = [
  { id: 'student-1', institutionId: 'inst-1', role: Role.STUDENT },
  { id: 'faculty-1', institutionId: 'inst-1', role: Role.FACULTY },
];
const codes = new Set<string>();
const findManyUsers = jest.fn(async () =>
  users.filter((user) => !codes.has(user.id)),
);
const tx = {
  user: { findMany: findManyUsers },
  accountCode: {
    findMany: jest.fn(async () => [...codes].map((code) => ({ code }))),
  },
  $queryRaw: jest.fn(
    async (parts: TemplateStringsArray, ...values: unknown[]) => {
      const [id, code, accountType, accountId] = values as string[];
      if (codes.has(code.toLowerCase())) return [];
      codes.add(accountId);
      return [{ id, code }];
    },
  ),
};
const client = {
  ...tx,
  $transaction: jest.fn(
    async (callback: (value: typeof tx) => Promise<unknown>) => callback(tx),
  ),
};

describe('account code migration', () => {
  beforeEach(() => {
    codes.clear();
    jest.clearAllMocks();
  });

  it('dry-run proposes unique codes without starting a transaction or writing', async () => {
    const sequence = ['Abcde12345', 'Fghij67890'];
    const proposed = await previewMissingAccountCodes(client as any, () =>
      sequence.shift()!,
    );
    expect(proposed).toHaveLength(2);
    expect(proposed[0].code).not.toBe(proposed[1].code);
    expect(client.$transaction).not.toHaveBeenCalled();
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('is idempotent across repeated runs', async () => {
    const sequence = ['Abcde12345', 'Fghij67890'];
    const generate = jest.fn(() => sequence.shift()!);
    await migrateMissingAccountCodes(client as any, { dryRun: false });
    const firstSize = codes.size;
    await migrateMissingAccountCodes(client as any, { dryRun: false });
    expect(firstSize).toBe(2);
    expect(codes.size).toBe(firstSize);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(generate).not.toHaveBeenCalled();
  });

  it('rolls back all inserted rows when an insertion fails mid-transaction', async () => {
    const persisted = new Set<string>();
    const rollbackClient = {
      user: { findMany: jest.fn(async () => users) },
      accountCode: { findMany: jest.fn(async () => []) },
      $transaction: jest.fn(async (callback: any) => {
        const snapshot = new Set(persisted);
        const txClient = {
          user: {
            findMany: jest.fn(async () =>
              users.filter((user) => !persisted.has(user.id)),
            ),
          },
          $queryRaw: jest.fn(
            async (_parts: TemplateStringsArray, ...values: unknown[]) => {
              const [id, code, _type, accountId] = values as string[];
              if (accountId === 'faculty-1')
                throw new Error('simulated insert failure');
              persisted.add(accountId);
              return [{ id, code }];
            },
          ),
        };
        try {
          return await callback(txClient);
        } catch (error) {
          persisted.clear();
          snapshot.forEach((item) => persisted.add(item));
          throw error;
        }
      }),
    };
    await expect(
      migrateMissingAccountCodes(rollbackClient as any, { dryRun: false }),
    ).rejects.toThrow('simulated insert failure');
    expect(persisted.size).toBe(0);
  });
});
