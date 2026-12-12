-- Additive durable institution audit history.
-- Development migration file only; not applied to production/live databases.

CREATE TABLE "institution_audit_logs" (
    "id" TEXT NOT NULL,
    "institution_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "previous_value" TEXT,
    "new_value" TEXT,
    "result" VARCHAR(32) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "institution_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "institution_audit_logs_institution_id_created_at_idx"
ON "institution_audit_logs"("institution_id", "created_at");

CREATE INDEX "institution_audit_logs_actor_id_created_at_idx"
ON "institution_audit_logs"("actor_id", "created_at");

CREATE INDEX "institution_audit_logs_action_created_at_idx"
ON "institution_audit_logs"("action", "created_at");

ALTER TABLE "institution_audit_logs"
ADD CONSTRAINT "institution_audit_logs_institution_id_fkey"
FOREIGN KEY ("institution_id") REFERENCES "institutions"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve existing `organizationEmail @unique`, and enforce case-insensitive
-- uniqueness for concurrent case-variant updates at the database boundary.
-- Normalized trim/lowercase writes in AuthService; no identity change.
CREATE UNIQUE INDEX "institutions_organization_email_lower_key"
ON "institutions"(lower("organizationEmail"))
WHERE "organizationEmail" IS NOT NULL;
