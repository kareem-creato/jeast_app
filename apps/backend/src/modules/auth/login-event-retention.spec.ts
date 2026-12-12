import {
  pruneLoginEvents,
  subtractCalendarMonths,
} from './login-event-retention';

describe('login event retention', () => {
  it('subtracts calendar months safely at month ends', () => {
    expect(
      subtractCalendarMonths(
        new Date('2026-03-31T12:00:00.000Z'),
        1,
      ).toISOString(),
    ).toBe('2026-02-28T12:00:00.000Z');
  });

  it('deletes only events older than the configured cutoff', async () => {
    const now = new Date('2026-10-17T00:00:00.000Z');
    const rows = [
      new Date('2025-10-16T23:59:59.999Z'),
      new Date('2025-10-17T00:00:00.000Z'),
      now,
    ];
    const prisma = {
      loginEvent: {
        deleteMany: jest.fn(async ({ where }) => {
          const old = rows.filter((date) => date < where.createdAt.lt);
          return { count: old.length };
        }),
      },
    };
    const result = await pruneLoginEvents(prisma, now, 12);
    expect(result.deletedCount).toBe(1);
    expect(prisma.loginEvent.deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: new Date('2025-10-17T00:00:00.000Z') } },
    });
    expect(rows.filter((date) => date >= result.cutoff)).toHaveLength(2);
  });
});
