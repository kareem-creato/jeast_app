DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "login_events"
    WHERE "login_type" NOT IN ('code', 'admin_email')
  ) THEN
    RAISE EXCEPTION 'Cannot rollback login event types while google/password_change events exist.';
  END IF;
END $$;

ALTER TABLE "login_events"
  DROP CONSTRAINT "login_events_type_check";

ALTER TABLE "login_events"
  ADD CONSTRAINT "login_events_type_check"
  CHECK ("login_type" IN ('code', 'admin_email'));
