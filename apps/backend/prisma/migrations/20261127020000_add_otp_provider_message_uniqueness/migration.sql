-- F-13: scope provider message identity collisions to the configured provider account.
-- PostgreSQL permits multiple NULL values in a unique index, so attempts without
-- a provider message ID remain unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS "otp_send_attempts_provider_account_message_uq"
  ON "otp_send_attempts" ("provider_account_id", "provider_message_id");
