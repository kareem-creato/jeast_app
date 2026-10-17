BEGIN;
LOCK TABLE "users" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT "email"
    FROM "users"
    GROUP BY "email"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Contract rollback blocked: duplicate email values exist; no accounts, rows, or indexes were changed.';
  END IF;
END $$;

DROP INDEX "users_admin_email_lower_key";
CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");

COMMIT;
