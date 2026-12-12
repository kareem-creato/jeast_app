import { AiQuotaService } from './ai-quota.service';

describe('AiQuotaService state transitions', () => {
  type AiQuotaPrismaMock = {
    aiUsageRecord: {
      findFirst: jest.Mock;
      updateMany: jest.Mock;
      aggregate: jest.Mock;
    };
    aiQuotaPolicy: { findFirst: jest.Mock };
  };
  let prisma: AiQuotaPrismaMock;
  let service: AiQuotaService;

  beforeEach(() => {
    prisma = {
      aiUsageRecord: {
        findFirst: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        aggregate: jest.fn().mockResolvedValue({ _sum: {} }),
      },
      aiQuotaPolicy: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    service = new AiQuotaService(
      prisma as unknown as ConstructorParameters<typeof AiQuotaService>[0],
    );
  });

  it('settles only an active reservation', async () => {
    prisma.aiUsageRecord.findFirst.mockResolvedValue({
      institutionId: 'tenant-a',
    });

    await service.settle('usage-1', {
      inputTokens: 100,
      outputTokens: 20,
    });

    expect(prisma.aiUsageRecord.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'usage-1', state: 'reserved' },
        data: expect.objectContaining({ state: 'complete' }),
      }),
    );
  });

  it('refuses to settle a completed or missing reservation', async () => {
    prisma.aiUsageRecord.findFirst.mockResolvedValue(null);

    await expect(service.settle('usage-1', {})).rejects.toThrow(
      /not active for settlement/,
    );
    expect(prisma.aiUsageRecord.updateMany).not.toHaveBeenCalled();
  });

  it('cannot overwrite a completed record with a late failure', async () => {
    await service.fail('usage-1');

    expect(prisma.aiUsageRecord.updateMany).toHaveBeenCalledWith({
      where: { id: 'usage-1', state: 'reserved' },
      data: { reservedCostUsd: 0, state: 'failed' },
    });
  });
});
