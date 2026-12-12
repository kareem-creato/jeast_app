-- Remove the guessable static lecture passcode default. Passcodes are now
-- derived per time bucket from the per-lecture HMAC secret.
ALTER TABLE "lectures" ALTER COLUMN "currentPasscode" DROP DEFAULT;
UPDATE "lectures"
SET "currentPasscode" = LPAD(FLOOR(random() * 1000000)::int::text, 6, '0')
WHERE "currentPasscode" = '123456';

-- One attendance record per student per lecture. PostgreSQL treats NULLs as
-- distinct, so legacy course-level records (lectureId IS NULL) remain valid.
-- Refuse to apply the unique index if historical duplicates exist rather than
-- silently deleting data; an operator must reconcile those rows first.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "attendance_records"
    WHERE "lectureId" IS NOT NULL
    GROUP BY "lectureId", "studentId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate attendance rows exist for a lecture/student pair; reconcile them before applying this migration.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "attendance_records_lecture_student_key"
  ON "attendance_records" ("lectureId", "studentId");
