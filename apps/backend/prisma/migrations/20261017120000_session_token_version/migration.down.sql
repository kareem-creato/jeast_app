-- Roll back only the session-version mechanism introduced by this migration.
ALTER TABLE "users" DROP COLUMN "email_verified",
  DROP COLUMN "token_version";
