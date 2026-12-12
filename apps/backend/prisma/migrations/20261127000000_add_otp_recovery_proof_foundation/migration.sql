-- Problem 01 foundation: durable OTP attempt identity, authenticated evidence
-- provenance, proof-to-attempt correlation, atomic recovery support, and
-- append-only recovery auditing. This migration does not change the six OTP
-- sending flows and does not claim SMTP provider fencing.

-- Dedicated non-login roles. These are deliberately not granted to the normal
-- application role by this migration; deployment must grant membership only to
-- the authenticated proof-ingestion and recovery execution identities.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_otp_proof_ingestor') THEN
    CREATE ROLE jeasr_otp_proof_ingestor NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_otp_recovery_operator') THEN
    CREATE ROLE jeasr_otp_recovery_operator NOLOGIN;
  END IF;
END
$$;

CREATE TABLE "otp_send_attempts" (
  "attempt_id" UUID PRIMARY KEY,
  "token_hash" TEXT NOT NULL UNIQUE CHECK ("token_hash" ~ '^[a-f0-9]{64}$'),
  "aggregate_key" TEXT NOT NULL,
  "purpose" TEXT NOT NULL CHECK (
    "purpose" IN (
      'email',
      'institutional-email',
      'organization-email',
      'student-registration',
      'institution-registration'
    )
  ),
  "subject_digest" TEXT NOT NULL CHECK ("subject_digest" ~ '^[a-f0-9]{48}$'),
  "recipient_hash" TEXT NOT NULL CHECK ("recipient_hash" ~ '^[a-f0-9]{64}$'),
  "provider_account_id" TEXT,
  "message_id" TEXT NOT NULL UNIQUE,
  "provider_message_id" TEXT,
  "reserved_by" TEXT NOT NULL,
  "owner_id" TEXT,
  "state" TEXT NOT NULL CHECK (
    "state" IN ('PENDING','SENDING','UNKNOWN','ACCEPTED','FAILED','ABANDONED','EXPIRED')
  ),
  "aggregate_window_start" TIMESTAMPTZ(6) NOT NULL,
  "cooldown_epoch" TIMESTAMPTZ(6) NOT NULL,
  "hit_count_snapshot" INTEGER NOT NULL DEFAULT 0,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

  CONSTRAINT "otp_send_attempts_owner_ck" CHECK (
    ("state" = 'PENDING' AND "owner_id" IS NULL)
    OR ("state" = 'EXPIRED' AND "owner_id" IS NULL)
    OR (
      "state" IN ('SENDING','UNKNOWN','ACCEPTED','FAILED','ABANDONED')
      AND "owner_id" IS NOT NULL
    )
  ),
  CONSTRAINT "otp_send_attempts_provider_message_ck" CHECK (
    "provider_message_id" IS NULL
    OR "state" IN ('SENDING','UNKNOWN','ACCEPTED','FAILED','ABANDONED')
  )
);

CREATE INDEX "otp_send_attempts_aggregate_state_idx"
  ON "otp_send_attempts" ("aggregate_key", "state");
CREATE INDEX "otp_send_attempts_subject_digest_idx"
  ON "otp_send_attempts" ("subject_digest");
CREATE UNIQUE INDEX "otp_send_attempts_aggregate_idempotency_key"
  ON "otp_send_attempts" ("aggregate_key", "idempotency_key");
CREATE UNIQUE INDEX "otp_send_attempts_active_per_aggregate_uq"
  ON "otp_send_attempts" ("aggregate_key")
  WHERE "state" IN ('PENDING','SENDING','UNKNOWN');

CREATE TABLE "otp_recovery_proofs" (
  "proof_id" UUID PRIMARY KEY,
  "attempt_id" UUID NOT NULL REFERENCES "otp_send_attempts" ("attempt_id") ON DELETE RESTRICT,
  "token_hash" TEXT NOT NULL CHECK ("token_hash" ~ '^[a-f0-9]{64}$'),
  "aggregate_key" TEXT NOT NULL,
  "purpose" TEXT NOT NULL CHECK (
    "purpose" IN (
      'email',
      'institutional-email',
      'organization-email',
      'student-registration',
      'institution-registration'
    )
  ),
  "subject_digest" TEXT NOT NULL CHECK ("subject_digest" ~ '^[a-f0-9]{48}$'),
  "message_id" TEXT NOT NULL,
  "provider_message_id" TEXT NOT NULL,
  "recipient_hash" TEXT NOT NULL CHECK ("recipient_hash" ~ '^[a-f0-9]{64}$'),
  "provider_account_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL CHECK (
    "event_type" IN (
      'PROVIDER_LOG_ACCEPTED',
      'PROVIDER_LOG_REJECTED',
      'PROVIDER_LOG_NON_ACCEPTANCE',
      'PROVIDER_API_CANCELLED',
      'PROVIDER_API_FENCED'
    )
  ),
  "observed_state" TEXT NOT NULL CHECK (
    "observed_state" IN (
      'SMTP_ACCEPTED',
      'SMTP_REJECTED_BEFORE_DATA',
      'SMTP_NON_ACCEPTANCE_CONFIRMED',
      'SMTP_CANCELLED',
      'SMTP_FENCED'
    )
  ),
  "source_identity" TEXT NOT NULL,
  "source_reference" TEXT NOT NULL,
  "canonical_evidence_hash" TEXT NOT NULL UNIQUE CHECK ("canonical_evidence_hash" ~ '^[a-f0-9]{64}$'),
  "raw_evidence_hash" TEXT NOT NULL CHECK ("raw_evidence_hash" ~ '^[a-f0-9]{64}$'),
  "raw_evidence_ref" TEXT NOT NULL,
  "source_authentication_method" TEXT NOT NULL CHECK (
    "source_authentication_method" IN (
      'PROVIDER_SIGNED_WEBHOOK',
      'PROVIDER_API_RESPONSE',
      'CONTROLLED_EXPORT_MANIFEST'
    )
  ),
  "source_authentication_reference" TEXT NOT NULL,
  "captured_at" TIMESTAMPTZ(6) NOT NULL,
  "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "retained_until" TIMESTAMPTZ(6) NOT NULL,
  "recorded_by" TEXT NOT NULL,
  "consumed_at" TIMESTAMPTZ(6),
  "consumed_by" TEXT,
  "consumed_action" TEXT CHECK (
    "consumed_action" IS NULL
    OR "consumed_action" IN ('CONFIRM_ACCEPT','CONFIRM_REJECT','ABANDON')
  ),

  CONSTRAINT "otp_recovery_proofs_retention_ck" CHECK ("retained_until" > "received_at"),
  CONSTRAINT "otp_recovery_proofs_consumption_ck" CHECK (
    ("consumed_at" IS NULL AND "consumed_by" IS NULL AND "consumed_action" IS NULL)
    OR ("consumed_at" IS NOT NULL AND "consumed_by" IS NOT NULL AND "consumed_action" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX "otp_recovery_proofs_source_reference_key"
  ON "otp_recovery_proofs" ("source_identity", "source_reference");
CREATE UNIQUE INDEX "otp_recovery_proofs_attempt_event_provider_key"
  ON "otp_recovery_proofs" ("attempt_id", "event_type", "provider_message_id");
CREATE INDEX "otp_recovery_proofs_attempt_id_idx"
  ON "otp_recovery_proofs" ("attempt_id");
CREATE INDEX "otp_recovery_proofs_consumed_at_idx"
  ON "otp_recovery_proofs" ("consumed_at");

CREATE TABLE "otp_recovery_audits" (
  "audit_id" UUID PRIMARY KEY,
  "attempt_id" UUID NOT NULL REFERENCES "otp_send_attempts" ("attempt_id") ON DELETE RESTRICT,
  "proof_id" UUID NOT NULL UNIQUE REFERENCES "otp_recovery_proofs" ("proof_id") ON DELETE RESTRICT,
  "previous_state" TEXT NOT NULL CHECK (
    "previous_state" IN ('PENDING','SENDING','UNKNOWN','ACCEPTED','FAILED','ABANDONED','EXPIRED')
  ),
  "new_state" TEXT NOT NULL CHECK (
    "new_state" IN ('PENDING','SENDING','UNKNOWN','ACCEPTED','FAILED','ABANDONED','EXPIRED')
  ),
  "action" TEXT NOT NULL CHECK (
    "action" IN ('CONFIRM_ACCEPT','CONFIRM_REJECT','ABANDON')
  ),
  "source_identity" TEXT NOT NULL,
  "source_reference" TEXT NOT NULL,
  "operator_identity" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "canonical_evidence_hash" TEXT NOT NULL CHECK ("canonical_evidence_hash" ~ '^[a-f0-9]{64}$'),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE INDEX "otp_recovery_audits_attempt_id_idx"
  ON "otp_recovery_audits" ("attempt_id");

-- Attempt identity fields are immutable after creation.
CREATE OR REPLACE FUNCTION "otp_send_attempts_identity_immutable_fn"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."attempt_id" IS DISTINCT FROM OLD."attempt_id"
     OR NEW."token_hash" IS DISTINCT FROM OLD."token_hash"
     OR NEW."aggregate_key" IS DISTINCT FROM OLD."aggregate_key"
     OR NEW."purpose" IS DISTINCT FROM OLD."purpose"
     OR NEW."subject_digest" IS DISTINCT FROM OLD."subject_digest"
     OR NEW."recipient_hash" IS DISTINCT FROM OLD."recipient_hash"
     OR NEW."reserved_by" IS DISTINCT FROM OLD."reserved_by"
     OR NEW."provider_account_id" IS DISTINCT FROM OLD."provider_account_id"
     OR NEW."message_id" IS DISTINCT FROM OLD."message_id"
     OR NEW."aggregate_window_start" IS DISTINCT FROM OLD."aggregate_window_start"
     OR NEW."cooldown_epoch" IS DISTINCT FROM OLD."cooldown_epoch"
     OR NEW."hit_count_snapshot" IS DISTINCT FROM OLD."hit_count_snapshot"
     OR NEW."idempotency_key" IS DISTINCT FROM OLD."idempotency_key"
     OR NEW."created_at" IS DISTINCT FROM OLD."created_at" THEN
    RAISE EXCEPTION 'OTP send attempt identity fields are immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "otp_send_attempts_identity_immutable_trg" ON "otp_send_attempts";
CREATE TRIGGER "otp_send_attempts_identity_immutable_trg"
BEFORE UPDATE ON "otp_send_attempts"
FOR EACH ROW EXECUTE FUNCTION "otp_send_attempts_identity_immutable_fn"();

-- Proof rows may only be inserted through the authenticated ingestion boundary.
CREATE OR REPLACE FUNCTION "otp_recovery_proofs_ingest_guard_fn"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RETURN NEW;
  END IF;
  IF COALESCE(current_setting('jeasr.otp_proof_ingest_authorization', true), '') <> 'authorized'
     OR NOT pg_has_role(current_user, 'jeasr_otp_proof_ingestor', 'MEMBER') THEN
    RAISE EXCEPTION 'OTP recovery proof ingestion is not authorized'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "otp_recovery_proofs_ingest_guard_trg" ON "otp_recovery_proofs";
CREATE TRIGGER "otp_recovery_proofs_ingest_guard_trg"
BEFORE INSERT ON "otp_recovery_proofs"
FOR EACH ROW EXECUTE FUNCTION "otp_recovery_proofs_ingest_guard_fn"();

-- Proof identity is immutable; only single-use consumption fields may change,
-- and only through the authorized recovery boundary.
CREATE OR REPLACE FUNCTION "otp_recovery_proofs_identity_immutable_fn"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF NEW."proof_id" IS DISTINCT FROM OLD."proof_id"
     OR NEW."attempt_id" IS DISTINCT FROM OLD."attempt_id"
     OR NEW."token_hash" IS DISTINCT FROM OLD."token_hash"
     OR NEW."aggregate_key" IS DISTINCT FROM OLD."aggregate_key"
     OR NEW."purpose" IS DISTINCT FROM OLD."purpose"
     OR NEW."subject_digest" IS DISTINCT FROM OLD."subject_digest"
     OR NEW."message_id" IS DISTINCT FROM OLD."message_id"
     OR NEW."provider_message_id" IS DISTINCT FROM OLD."provider_message_id"
     OR NEW."recipient_hash" IS DISTINCT FROM OLD."recipient_hash"
     OR NEW."provider_account_id" IS DISTINCT FROM OLD."provider_account_id"
     OR NEW."event_type" IS DISTINCT FROM OLD."event_type"
     OR NEW."observed_state" IS DISTINCT FROM OLD."observed_state"
     OR NEW."source_identity" IS DISTINCT FROM OLD."source_identity"
     OR NEW."source_reference" IS DISTINCT FROM OLD."source_reference"
     OR NEW."canonical_evidence_hash" IS DISTINCT FROM OLD."canonical_evidence_hash"
     OR NEW."raw_evidence_hash" IS DISTINCT FROM OLD."raw_evidence_hash"
     OR NEW."raw_evidence_ref" IS DISTINCT FROM OLD."raw_evidence_ref"
     OR NEW."source_authentication_method" IS DISTINCT FROM OLD."source_authentication_method"
     OR NEW."source_authentication_reference" IS DISTINCT FROM OLD."source_authentication_reference"
     OR NEW."captured_at" IS DISTINCT FROM OLD."captured_at"
     OR NEW."received_at" IS DISTINCT FROM OLD."received_at"
     OR NEW."retained_until" IS DISTINCT FROM OLD."retained_until"
     OR NEW."recorded_by" IS DISTINCT FROM OLD."recorded_by" THEN
    RAISE EXCEPTION 'OTP recovery proof identity fields are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD."consumed_at" IS NOT NULL AND (
       NEW."consumed_at" IS DISTINCT FROM OLD."consumed_at"
       OR NEW."consumed_by" IS DISTINCT FROM OLD."consumed_by"
       OR NEW."consumed_action" IS DISTINCT FROM OLD."consumed_action"
     ) THEN
    RAISE EXCEPTION 'OTP recovery proof can only be consumed once'
      USING ERRCODE = '23514';
  END IF;

  IF COALESCE(current_setting('jeasr.otp_recovery_authorization', true), '') <> 'authorized'
     OR NOT pg_has_role(current_user, 'jeasr_otp_recovery_operator', 'MEMBER') THEN
    RAISE EXCEPTION 'OTP recovery proof consumption is not authorized'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "otp_recovery_proofs_identity_immutable_trg" ON "otp_recovery_proofs";
CREATE TRIGGER "otp_recovery_proofs_identity_immutable_trg"
BEFORE UPDATE ON "otp_recovery_proofs"
FOR EACH ROW EXECUTE FUNCTION "otp_recovery_proofs_identity_immutable_fn"();

CREATE OR REPLACE FUNCTION "otp_recovery_proofs_no_delete_fn"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'OTP recovery proofs are append-only'
    USING ERRCODE = '0A000';
END;
$$;

DROP TRIGGER IF EXISTS "otp_recovery_proofs_no_delete_trg" ON "otp_recovery_proofs";
CREATE TRIGGER "otp_recovery_proofs_no_delete_trg"
BEFORE DELETE ON "otp_recovery_proofs"
FOR EACH ROW EXECUTE FUNCTION "otp_recovery_proofs_no_delete_fn"();

-- Recovery audit rows are append-only and may only be created by the
-- authorized recovery path.
CREATE OR REPLACE FUNCTION "otp_recovery_audits_append_only_fn"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(current_setting('jeasr.otp_recovery_authorization', true), '') <> 'authorized'
       OR NOT pg_has_role(current_user, 'jeasr_otp_recovery_operator', 'MEMBER') THEN
      RAISE EXCEPTION 'OTP recovery audit insertion is not authorized'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'OTP recovery audit is append-only'
    USING ERRCODE = '0A000';
END;
$$;

DROP TRIGGER IF EXISTS "otp_recovery_audits_append_only_trg" ON "otp_recovery_audits";
CREATE TRIGGER "otp_recovery_audits_append_only_trg"
BEFORE INSERT OR UPDATE OR DELETE ON "otp_recovery_audits"
FOR EACH ROW EXECUTE FUNCTION "otp_recovery_audits_append_only_fn"();

-- Best-effort privilege hardening. The migration role must still provision the
-- dedicated application/recovery roles for the target environment.
REVOKE INSERT, UPDATE, DELETE ON "otp_recovery_proofs", "otp_recovery_audits" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'jeasr_app_role') THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE ON "otp_recovery_proofs", "otp_recovery_audits" FROM jeasr_app_role';
    EXECUTE 'GRANT SELECT ON "otp_recovery_proofs", "otp_recovery_audits" TO jeasr_app_role';
  END IF;
END $$;
