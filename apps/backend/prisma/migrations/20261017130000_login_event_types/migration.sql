ALTER TABLE "login_events"
  DROP CONSTRAINT "login_events_type_check";

ALTER TABLE "login_events"
  ADD CONSTRAINT "login_events_type_check"
  CHECK ("login_type" IN ('code', 'admin_email', 'google', 'password_change'));
