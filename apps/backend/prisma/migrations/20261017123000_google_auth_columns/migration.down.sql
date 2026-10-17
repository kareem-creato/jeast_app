DROP INDEX "users_googleId_key";
ALTER TABLE "users"
  DROP COLUMN "avatarUrl",
  DROP COLUMN "googleId";
