export function subtractCalendarMonths(date: Date, months: number): Date {
  if (!Number.isInteger(months) || months < 1)
    throw new RangeError('months must be a positive integer.');
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export async function pruneLoginEvents(
  prisma: {
    loginEvent: {
      deleteMany(args: {
        where: { createdAt: { lt: Date } };
      }): Promise<{ count: number }>;
    };
  },
  now = new Date(),
  retentionMonths = 12,
): Promise<{ cutoff: Date; deletedCount: number }> {
  const cutoff = subtractCalendarMonths(now, retentionMonths);
  const result = await prisma.loginEvent.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return { cutoff, deletedCount: result.count };
}
