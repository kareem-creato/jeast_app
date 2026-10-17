BEGIN;
LOCK TABLE "users" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT lower("email")
    FROM "users"
    WHERE "role" = 'ADMIN'
    GROUP BY lower("email")
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Contract blocked: duplicate case-insensitive admin emails exist; no schema changes were applied.';
  END IF;
END $$;

DROP INDEX "users_email_key";
-- "users_email_idx" is the existing ordinary index represented by @@index([email]).
CREATE UNIQUE INDEX "users_admin_email_lower_key"
  ON "users" (lower("email"))
  WHERE "role" = 'ADMIN';

COMMIT;
