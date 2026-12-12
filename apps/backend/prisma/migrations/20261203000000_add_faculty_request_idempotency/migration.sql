-- Optional for historical requests; required by the public API for all new submissions.
ALTER TABLE "faculty_join_requests"
ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "faculty_join_requests_institutionId_idempotencyKey_key"
ON "faculty_join_requests"("institutionId", "idempotencyKey");
