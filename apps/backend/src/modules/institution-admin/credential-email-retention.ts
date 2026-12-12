type CredentialJobMaintenanceClient = {
  credentialEmailJob: {
    updateMany(args: unknown): Promise<{ count: number }>;
    deleteMany(args: unknown): Promise<{ count: number }>;
  };
};

export function getCredentialEmailJobRetentionDays(
  value = process.env.CREDENTIAL_EMAIL_JOB_RETENTION_DAYS,
): number {
  if (value === undefined || value === '') return 30;
  if (!/^\d+$/.test(value))
    throw new Error(
      'CREDENTIAL_EMAIL_JOB_RETENTION_DAYS must be a positive integer.',
    );
  const days = Number(value);
  if (!Number.isSafeInteger(days) || days < 1 || days > 3650) {
    throw new Error(
      'CREDENTIAL_EMAIL_JOB_RETENTION_DAYS must be between 1 and 3650.',
    );
  }
  return days;
}

export async function pruneCredentialEmailJobs(
  prisma: CredentialJobMaintenanceClient,
  now = new Date(),
  retentionDays = getCredentialEmailJobRetentionDays(),
) {
  if (
    !Number.isSafeInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 3650
  ) {
    throw new Error(
      'Credential email job retention must be between 1 and 3650 days.',
    );
  }
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  const expired = await prisma.credentialEmailJob.updateMany({
    where: { status: 'pending', updatedAt: { lt: cutoff } },
    data: {
      status: 'failed',
      encryptedSecret: '',
      iv: '',
      authTag: '',
      lastError: 'delivery_expired',
    },
  });
  const deleted = await prisma.credentialEmailJob.deleteMany({
    where: { status: { in: ['sent', 'failed'] }, updatedAt: { lt: cutoff } },
  });
  return {
    cutoff,
    expiredPendingCount: expired.count,
    deletedCount: deleted.count,
  };
}
