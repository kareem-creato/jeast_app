-- Align the deployed test schema with the existing Prisma Google profile fields.
ALTER TABLE "users"
  ADD COLUMN "googleId" TEXT,
  ADD COLUMN "avatarUrl" TEXT;

CREATE UNIQUE INDEX "users_googleId_key" ON "users"("googleId");
