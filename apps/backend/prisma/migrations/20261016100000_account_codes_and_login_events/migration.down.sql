-- Rollback for 20261016100000_account_codes_and_login_events.
-- Safe only when the feature has no persisted records. Never delete registered public codes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "account_codes") THEN
    RAISE EXCEPTION 'Rollback blocked: account_codes contains permanent codes; preserve them and roll forward instead.';
  END IF;
  IF EXISTS (SELECT 1 FROM "login_events") THEN
    RAISE EXCEPTION 'Rollback blocked: login_events contains records; archive/retain them before rollback.';
  END IF;
END $$;

DROP TABLE "login_events";
DROP TRIGGER "users_disable_account_code_trigger" ON "users";
DROP FUNCTION "jeasr_disable_account_code_on_user_change"();
DROP TRIGGER "account_codes_immutable_code_trigger" ON "account_codes";
DROP FUNCTION "jeasr_reject_account_code_mutation"();
DROP TABLE "account_codes";
ALTER TABLE "users" DROP COLUMN "must_change_password";
