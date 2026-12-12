import {
  getCredentialEmailJobRetentionDays,
  pruneCredentialEmailJobs,
} from './credential-email-retention';

describe('credential email job retention', () => {
  it('uses a 30-day default and accepts a configured positive retention period', () => {
    expect(getCredentialEmailJobRetentionDays(undefined)).toBe(30);
    expect(getCredentialEmailJobRetentionDays('14')).toBe(14);
    expect(() => getCredentialEmailJobRetentionDays('0')).toThrow();
    expect(() => getCredentialEmailJobRetentionDays('30 days')).toThrow();
  });

  it('expires stale pending payloads and prunes expired terminal jobs at the configured cutoff', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    const deleteMany = jest.fn().mockResolvedValue({ count: 7 });
    const now = new Date('2026-10-17T12:00:00.000Z');
    const result = await pruneCredentialEmailJobs(
      { credentialEmailJob: { updateMany, deleteMany } },
      now,
      10,
    );
    const cutoff = new Date('2026-10-07T12:00:00.000Z');

    expect(result).toEqual({ cutoff, expiredPendingCount: 2, deletedCount: 7 });
    expect(updateMany).toHaveBeenCalledWith({
      where: { status: 'pending', updatedAt: { lt: cutoff } },
      data: {
        status: 'failed',
        encryptedSecret: '',
        iv: '',
        authTag: '',
        lastError: 'delivery_expired',
      },
    });
    expect(deleteMany).toHaveBeenCalledWith({
      where: { status: { in: ['sent', 'failed'] }, updatedAt: { lt: cutoff } },
    });
  });
});
