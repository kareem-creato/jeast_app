CREATE TYPE "FacultyNotificationEvent" AS ENUM (
    'SUBMISSION',
    'APPROVAL',
    'REJECTION',
    'REAPPLICATION'
);

CREATE TYPE "NotificationOutboxStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'SENT',
    'FAILED',
    'RETRYING'
);

CREATE TABLE "notification_outbox" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "targetAccountId" TEXT NOT NULL,
    "eventType" "FacultyNotificationEvent" NOT NULL,
    "destination" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "NotificationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" VARCHAR(64),
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMPTZ(6),
    "providerMessageId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "sentAt" TIMESTAMPTZ(6),

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_outbox_institutionId_idempotencyKey_key"
ON "notification_outbox"("institutionId", "idempotencyKey");

CREATE INDEX "notification_outbox_status_nextAttemptAt_idx"
ON "notification_outbox"("status", "nextAttemptAt");

CREATE INDEX "notification_outbox_institutionId_createdAt_idx"
ON "notification_outbox"("institutionId", "createdAt");

CREATE INDEX "notification_outbox_targetAccountId_createdAt_idx"
ON "notification_outbox"("targetAccountId", "createdAt");

ALTER TABLE "notification_outbox"
ADD CONSTRAINT "notification_outbox_institutionId_fkey"
FOREIGN KEY ("institutionId") REFERENCES "institutions"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "notification_outbox"
ADD CONSTRAINT "notification_outbox_targetAccountId_fkey"
FOREIGN KEY ("targetAccountId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
