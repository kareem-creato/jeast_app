-- Phase 3A: institution-managed account creation and immutable audit records.
ALTER TABLE "users"
  ADD COLUMN "academic_title" TEXT;

CREATE TABLE "account_audit_logs" (
  "id" TEXT NOT NULL,
  "institution_id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "target_account_id" TEXT NOT NULL,
  "action" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "account_audit_logs_institution_id_created_at_idx"
  ON "account_audit_logs" ("institution_id", "created_at");
CREATE INDEX "account_audit_logs_actor_id_created_at_idx"
  ON "account_audit_logs" ("actor_id", "created_at");
CREATE INDEX "account_audit_logs_target_account_id_created_at_idx"
  ON "account_audit_logs" ("target_account_id", "created_at");
