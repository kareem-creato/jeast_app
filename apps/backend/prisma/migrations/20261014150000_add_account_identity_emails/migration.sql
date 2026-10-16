ALTER TABLE "institutions"
ADD COLUMN "organizationEmail" TEXT,
ADD COLUMN "organizationEmailPending" TEXT,
ADD COLUMN "organizationEmailVerified" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "institutions"
ADD COLUMN "organizationEmailOtpHash" TEXT,
ADD COLUMN "organizationEmailOtpExpires" TIMESTAMP(3);

ALTER TABLE "users"
ADD COLUMN "accountCode" TEXT,
ADD COLUMN "institutionalEmail" TEXT,
ADD COLUMN "institutionalEmailPending" TEXT,
ADD COLUMN "institutionalEmailVerified" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "users"
ADD COLUMN "institutionalEmailOtpHash" TEXT,
ADD COLUMN "institutionalEmailOtpExpires" TIMESTAMP(3);

UPDATE "users"
SET "accountCode" = CASE
  WHEN "role" = 'STUDENT' THEN 'STU-' || REPLACE("id", '-', '')
  WHEN "role" = 'FACULTY' THEN 'FAC-' || REPLACE("id", '-', '')
  ELSE NULL
END
WHERE "role" IN ('STUDENT', 'FACULTY');

CREATE UNIQUE INDEX "institutions_organizationEmail_key" ON "institutions"("organizationEmail");
CREATE UNIQUE INDEX "users_accountCode_key" ON "users"("accountCode");
CREATE UNIQUE INDEX "users_institutionalEmail_key" ON "users"("institutionalEmail");
