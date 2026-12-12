import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  FacultyNotificationEvent,
  NotificationOutboxStatus,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service';
import { TenantContextService } from '../../core/tenancy/tenant-context.service';
import { EmailService } from '../auth/email.service';

const CLAIM_BATCH_SIZE = 20;
const MAX_ATTEMPTS = 8;
const LEASE_MS = 90_000;

type NotificationPayload = {
  facultyName: string;
  institutionName: string;
  reason?: string;
};

@Injectable()
export class NotificationOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationOutboxService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      void this.processDueBatch().catch(() =>
        this.logger.error('Notification outbox batch failed.'),
      );
    }, 15_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async processDueBatch(limit = CLAIM_BATCH_SIZE): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await TenantContextService.runAsSystem(async () => {
        const now = new Date();
        const candidates = await this.prisma.notificationOutbox.findMany({
          where: {
            attemptCount: { lt: MAX_ATTEMPTS },
            OR: [
              {
                status: {
                  in: [
                    NotificationOutboxStatus.PENDING,
                    NotificationOutboxStatus.RETRYING,
                    NotificationOutboxStatus.FAILED,
                  ],
                },
                nextAttemptAt: { lte: now },
              },
              {
                status: NotificationOutboxStatus.PROCESSING,
                leaseExpiresAt: { lte: now },
              },
            ],
          },
          orderBy: [{ nextAttemptAt: 'asc' }, { createdAt: 'asc' }],
          take: Math.max(1, Math.min(limit, CLAIM_BATCH_SIZE)),
        });

        let processed = 0;
        for (const candidate of candidates) {
          const leaseOwner = randomUUID();
          const claimed = await this.prisma.notificationOutbox.updateMany({
            where: {
              id: candidate.id,
              institutionId: candidate.institutionId,
              attemptCount: { lt: MAX_ATTEMPTS },
              OR: [
                {
                  status: {
                    in: [
                      NotificationOutboxStatus.PENDING,
                      NotificationOutboxStatus.RETRYING,
                      NotificationOutboxStatus.FAILED,
                    ],
                  },
                  nextAttemptAt: { lte: now },
                },
                {
                  status: NotificationOutboxStatus.PROCESSING,
                  leaseExpiresAt: { lte: now },
                },
              ],
            },
            data: {
              status: NotificationOutboxStatus.PROCESSING,
              leaseOwner,
              leaseExpiresAt: new Date(now.getTime() + LEASE_MS),
              attemptCount: { increment: 1 },
            },
          });
          if (claimed.count !== 1) continue;

          const message = await this.prisma.notificationOutbox.findUnique({
            where: { id: candidate.id },
            include: { institution: { select: { name: true } } },
          });
          if (!message || message.leaseOwner !== leaseOwner) continue;
          processed += 1;
          await this.deliver(message, leaseOwner);
        }
        return processed;
      });
    } finally {
      this.running = false;
    }
  }

  private async deliver(
    message: Prisma.NotificationOutboxGetPayload<{
      include: { institution: { select: { name: true } } };
    }>,
    leaseOwner: string,
  ): Promise<void> {
    const payload = message.payload as unknown as NotificationPayload;
    let result:
      | Awaited<ReturnType<EmailService['sendFacultyLifecycleNotification']>>
      | undefined;
    try {
      result = await this.emailService.sendFacultyLifecycleNotification({
        to: message.destination,
        eventType: message.eventType,
        facultyName: payload.facultyName,
        institutionName: payload.institutionName || message.institution.name,
        reason: payload.reason,
        idempotencyKey: message.idempotencyKey,
      });
    } catch {
      // Never persist raw exception text; it can contain recipients or payloads.
    }

    const now = new Date();
    const accepted = result?.outcome === 'ACCEPTED';
    const exhausted = message.attemptCount >= MAX_ATTEMPTS;
    const delayMs = Math.min(
      6 * 60 * 60 * 1000,
      30_000 * 2 ** Math.max(0, message.attemptCount - 1),
    );
    await this.prisma.notificationOutbox.updateMany({
      where: {
        id: message.id,
        institutionId: message.institutionId,
        status: NotificationOutboxStatus.PROCESSING,
        leaseOwner,
      },
      data: accepted
        ? {
            status: NotificationOutboxStatus.SENT,
            sentAt: now,
            providerMessageId: result?.providerMessageId,
            lastError: null,
            leaseOwner: null,
            leaseExpiresAt: null,
          }
        : {
            status: exhausted
              ? NotificationOutboxStatus.FAILED
              : NotificationOutboxStatus.RETRYING,
            nextAttemptAt: new Date(now.getTime() + delayMs),
            lastError: result?.failureType ?? 'UNKNOWN',
            leaseOwner: null,
            leaseExpiresAt: null,
          },
    });
  }
}
