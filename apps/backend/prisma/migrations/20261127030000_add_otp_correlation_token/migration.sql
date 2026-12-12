-- F-13 Correlation Amendment: durable, opaque per-attempt Resend tag token.
-- Additive only. Existing rows remain valid with NULL correlation tokens and
-- are never backfilled, inferred, or heuristically correlated.

ALTER TABLE "otp_send_attempts"
  ADD COLUMN IF NOT EXISTS "correlation_token" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'otp_send_attempts_correlation_token_format_ck'
  ) THEN
    ALTER TABLE "otp_send_attempts"
      ADD CONSTRAINT "otp_send_attempts_correlation_token_format_ck"
      CHECK (
        "correlation_token" IS NULL
        OR "correlation_token" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      );
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "otp_send_attempts_correlation_token_uq"
  ON "otp_send_attempts" ("correlation_token")
  WHERE "correlation_token" IS NOT NULL;

COMMENT ON COLUMN "otp_send_attempts"."correlation_token" IS
  'Opaque backend-generated UUIDv4 emitted as the Resend jeasr_attempt tag; NULL only for attempts created before this amendment.';
