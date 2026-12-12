import {
  FacultyNotificationEvent,
  NotificationOutboxStatus,
} from '@prisma/client';
import { NotificationOutboxService } from './notification-outbox.service';

describe('R25 notification outbox worker', () => {
  const candidate: any = {
    id: 'notice-1',
    institutionId: 'institution-1',
    targetAccountId: 'faculty-1',
    eventType: FacultyNotificationEvent.REJECTION,
    destination: 'faculty@example.test',
    payload: {
      facultyName: 'Faculty',
      institutionName: 'Institution',
      reason: 'Missing documents',
    },
    idempotencyKey: 'faculty:request-1:REJECTION',
    status: NotificationOutboxStatus.PENDING,
    attemptCount: 0,
    nextAttemptAt: new Date(0),
    createdAt: new Date(0),
  };

  function createHarness(claimCount = 1, sendResult: any = { outcome: 'ACCEPTED' }) {
    const updateMany = jest.fn().mockResolvedValue({ count: claimCount });
    const emailService = {
      sendFacultyLifecycleNotification: jest.fn().mockResolvedValue(sendResult),
    };
    const prisma: any = {
      notificationOutbox: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([candidate])
          .mockResolvedValueOnce([
            {
              ...candidate,
              status: NotificationOutboxStatus.PROCESSING,
              leaseExpiresAt: new Date(0),
            },
          ]),
        updateMany,
        findUnique: jest.fn().mockImplementation(() => ({
          ...candidate,
          status: NotificationOutboxStatus.PROCESSING,
          attemptCount: 1,
          leaseOwner: updateMany.mock.calls[0]?.[0]?.data?.leaseOwner,
          institution: { name: 'Institution' },
        })),
      },
    };
    return {
      prisma,
      emailService,
      service: new NotificationOutboxService(prisma, emailService as any),
    };
  }

  it('claims with a lease and records successful provider acceptance', async () => {
    const { prisma, emailService, service } = createHarness(1, {
      outcome: 'ACCEPTED',
      providerMessageId: 'provider-message-1',
    });

    await expect(service.processDueBatch()).resolves.toBe(1);

    expect(prisma.notificationOutbox.updateMany.mock.calls[0][0]).toMatchObject({
      where: expect.objectContaining({
        id: candidate.id,
        institutionId: candidate.institutionId,
        OR: expect.any(Array),
      }),
      data: expect.objectContaining({
        status: NotificationOutboxStatus.PROCESSING,
        attemptCount: { increment: 1 },
        leaseOwner: expect.any(String),
        leaseExpiresAt: expect.any(Date),
      }),
    });
    expect(emailService.sendFacultyLifecycleNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        to: candidate.destination,
        eventType: FacultyNotificationEvent.REJECTION,
        reason: 'Missing documents',
        idempotencyKey: candidate.idempotencyKey,
      }),
    );
    expect(prisma.notificationOutbox.updateMany.mock.calls[1][0].data).toMatchObject({
      status: NotificationOutboxStatus.SENT,
      providerMessageId: 'provider-message-1',
      sentAt: expect.any(Date),
    });
  });

  it('records failure and schedules exponential retry without exposing error text', async () => {
    const { prisma, service } = createHarness(1, {
      outcome: 'FAILED',
      failureType: 'RATE_LIMIT',
    });

    await service.processDueBatch();

    expect(prisma.notificationOutbox.updateMany.mock.calls[1][0].data).toMatchObject({
      status: NotificationOutboxStatus.RETRYING,
      lastError: 'RATE_LIMIT',
      nextAttemptAt: expect.any(Date),
      leaseOwner: null,
      leaseExpiresAt: null,
    });
    expect(prisma.notificationOutbox.updateMany.mock.calls[1][0].data.lastError).not.toContain(
      candidate.destination,
    );
  });

  it('does not send when another worker wins the conditional claim', async () => {
    const { prisma, emailService, service } = createHarness(0);

    await expect(service.processDueBatch()).resolves.toBe(0);

    expect(emailService.sendFacultyLifecycleNotification).not.toHaveBeenCalled();
    expect(prisma.notificationOutbox.findUnique).not.toHaveBeenCalled();
  });

  it('reuses the same key after provider acceptance when recording SENT fails', async () => {
    const updateMany = jest
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockRejectedValueOnce(new Error('database update failed'))
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    const emailService = {
      sendFacultyLifecycleNotification: jest
        .fn()
        .mockResolvedValue({ outcome: 'ACCEPTED', providerMessageId: 'provider-1' }),
    };
    const prisma: any = {
      notificationOutbox: {
        findMany: jest.fn().mockResolvedValue([candidate]),
        updateMany,
        findUnique: jest.fn().mockImplementation(() => {
          const claims = updateMany.mock.calls.filter(
            (call: any[]) =>
              call[0].data?.status === NotificationOutboxStatus.PROCESSING,
          );
          const claim = claims[claims.length - 1][0];
          return {
            ...candidate,
            status: NotificationOutboxStatus.PROCESSING,
            attemptCount: claims.length,
            leaseOwner: claim.data.leaseOwner,
            institution: { name: 'Institution' },
          };
        }),
      },
    };
    const service = new NotificationOutboxService(prisma, emailService as any);

    await expect(service.processDueBatch()).rejects.toThrow('database update failed');
    await expect(service.processDueBatch()).resolves.toBe(1);

    expect(emailService.sendFacultyLifecycleNotification).toHaveBeenCalledTimes(2);
    expect(prisma.notificationOutbox.findMany.mock.calls[1][0].where.OR).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          status: NotificationOutboxStatus.PROCESSING,
          leaseExpiresAt: { lte: expect.any(Date) },
        }),
      ]),
    );
    expect(
      emailService.sendFacultyLifecycleNotification.mock.calls.map(
        ([message]) => message.idempotencyKey,
      ),
    ).toEqual([candidate.idempotencyKey, candidate.idempotencyKey]);
    expect(updateMany.mock.calls[3][0]).toMatchObject({
      where: expect.objectContaining({ leaseOwner: expect.any(String) }),
      data: expect.objectContaining({ status: NotificationOutboxStatus.SENT }),
    });
  });
});
