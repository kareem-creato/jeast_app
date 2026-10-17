-- Incrementing this value revokes every previously issued JWT for the user.
ALTER TABLE "users"
  ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "email_verified" BOOLEAN NOT NULL DEFAULT FALSE;
