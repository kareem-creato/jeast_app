import {
  AccountCodeCreateData,
  createAccountCodeWithRetry,
  generateAccountCode,
} from './account-code';
import { Role } from '@prisma/client';

type Candidate = { id: string; institutionId: string; role: Role };
type MigrationClient = {
  user: { findMany(args: unknown): Promise<Candidate[]> };
  accountCode: { findMany(args: unknown): Promise<Array<{ code: string }>> };
  $transaction<T>(
    callback: (tx: MigrationClient & { $queryRaw: any }) => Promise<T>,
    options?: unknown,
  ): Promise<T>;
  $queryRaw?: any;
};

async function findCandidates(client: MigrationClient): Promise<Candidate[]> {
  return client.user.findMany({
    where: {
      role: { in: [Role.STUDENT, Role.FACULTY] },
      accountCodeRecords: { none: {} },
    },
    select: { id: true, institutionId: true, role: true },
    orderBy: { id: 'asc' },
  });
}

export async function previewMissingAccountCodes(
  client: MigrationClient,
  generate: () => string = generateAccountCode,
) {
  const [candidates, existing] = await Promise.all([
    findCandidates(client),
    client.accountCode.findMany({ select: { code: true } }),
  ]);
  const reserved = new Set(existing.map(({ code }) => code.toLowerCase()));
  const proposed: Array<{
    accountId: string;
    accountType: string;
    code: string;
  }> = [];
  for (const account of candidates) {
    let code: string | undefined;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generate();
      if (!reserved.has(candidate.toLowerCase())) {
        code = candidate;
        reserved.add(candidate.toLowerCase());
        break;
      }
    }
    if (!code)
      throw new Error(
        'Could not preview a unique account code after 5 attempts.',
      );
    proposed.push({
      accountId: account.id,
      accountType: account.role === Role.STUDENT ? 'student' : 'faculty',
      code,
    });
  }
  return proposed;
}

export async function migrateMissingAccountCodes(
  client: MigrationClient,
  options: { dryRun: true; generate?: () => string } | { dryRun: false },
) {
  if (options.dryRun) {
    return {
      dryRun: true,
      proposed: await previewMissingAccountCodes(client, options.generate),
    };
  }
  return client.$transaction(
    async (tx) => {
      const candidates = await findCandidates(tx);
      const created: Array<{
        accountId: string;
        accountType: string;
        code: string;
      }> = [];
      for (const account of candidates) {
        const data: AccountCodeCreateData = {
          accountType: account.role === Role.STUDENT ? 'student' : 'faculty',
          accountId: account.id,
          institutionId: account.institutionId,
          createdBy: null,
        };
        const inserted = await createAccountCodeWithRetry(tx, data);
        created.push({ ...data, accountId: account.id, code: inserted.code });
      }
      return { dryRun: false, proposed: created };
    },
    { isolationLevel: 'Serializable' },
  );
}
