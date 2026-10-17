CREATE TABLE "credential_email_jobs" (
  "id" TEXT NOT NULL,
  "account_id" TEXT NOT NULL,
  "institution_id" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "encrypted_secret" TEXT NOT NULL,
  "iv" VARCHAR(32) NOT NULL,
  "auth_tag" VARCHAR(32) NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'pending',
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "resend_count" INTEGER NOT NULL DEFAULT 0,
  "last_error" VARCHAR(64),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "credential_email_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "credential_email_jobs_status_check" CHECK ("status" IN ('pending', 'sent', 'failed')),
  CONSTRAINT "credential_email_jobs_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "credential_email_jobs_institution_id_fkey" FOREIGN KEY ("institution_id") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "credential_email_jobs_institution_id_status_updated_at_idx" ON "credential_email_jobs"("institution_id", "status", "updated_at");
CREATE INDEX "credential_email_jobs_account_id_updated_at_idx" ON "credential_email_jobs"("account_id", "updated_at");
ALTER TABLE "users" ADD COLUMN "username" TEXT;
CREATE UNIQUE INDEX "users_institutionId_username_key" ON "users"("institutionId", "username");
