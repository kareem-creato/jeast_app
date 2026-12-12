-- Owned and fenced OTP send lifecycle.
-- Adds a monotonic fencing generation used by the canonical OTP send
-- coordinator. Existing rows retain generation 1. No existing constraint,
-- guard, F-14 identity, or purpose namespace is changed.

ALTER TABLE "otp_send_attempts"
  ADD COLUMN IF NOT EXISTS "fencing_generation" BIGINT NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION "otp_send_attempts_fencing_fn"()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."fencing_generation" IS NULL OR NEW."fencing_generation" < 1 THEN
    RAISE EXCEPTION 'OTP send fencing generation must be positive'
      USING ERRCODE = '23514';
  END IF;
  IF NEW."fencing_generation" < OLD."fencing_generation" THEN
    RAISE EXCEPTION 'OTP send fencing generation cannot decrease'
      USING ERRCODE = '23514';
  END IF;
  IF NEW."fencing_generation" > OLD."fencing_generation"
     AND NEW."fencing_generation" <> OLD."fencing_generation" + 1 THEN
    RAISE EXCEPTION 'OTP send fencing generation can only increase by one'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "otp_send_attempts_fencing_trg" ON "otp_send_attempts";
CREATE TRIGGER "otp_send_attempts_fencing_trg"
BEFORE UPDATE ON "otp_send_attempts"
FOR EACH ROW EXECUTE FUNCTION "otp_send_attempts_fencing_fn"();
