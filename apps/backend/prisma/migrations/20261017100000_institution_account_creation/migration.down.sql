-- Rollback only before any account-creation audit record has been committed.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "account_audit_logs") THEN
    RAISE EXCEPTION 'Rollback blocked: account creation audit records must be retained.';
  END IF;
END $$;

DROP TABLE "account_audit_logs";
ALTER TABLE "users" DROP COLUMN "academic_title";
