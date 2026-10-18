-- Safe rollback: refuse before making changes if rollback would discard rows that
-- depend on the reconciled schema. Keep a pg_dump before running this file.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "assessments" WHERE "studentId" IS NULL) THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: assessments.studentId contains NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM "users") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: users contains rows with potentially retained email OTP data';
  END IF;
  IF EXISTS (SELECT 1 FROM "assessments") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: assessments contains rows whose reconciled fields would be discarded';
  END IF;
  IF EXISTS (SELECT 1 FROM "lectures") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: lectures contains rows whose reconciled fields would be discarded';
  END IF;
  IF EXISTS (SELECT 1 FROM "courses") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: courses contains rows using academicYearId';
  END IF;
  IF EXISTS (SELECT 1 FROM "attendance_records") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: attendance_records contains rows using lecture/status fields';
  END IF;
  IF EXISTS (SELECT 1 FROM "faculty_join_requests") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: faculty_join_requests contains rows using academicYearId';
  END IF;
  IF EXISTS (SELECT 1 FROM "academic_years") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: academic_years contains rows';
  END IF;
  IF EXISTS (SELECT 1 FROM "submissions") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: submissions contains rows';
  END IF;
  IF EXISTS (SELECT 1 FROM "course_documents") THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: course_documents contains rows';
  END IF;
  IF EXISTS (SELECT 1 FROM "attendance_records" WHERE "status"::text = 'EXCUSED') THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: attendance status EXCUSED is in use';
  END IF;
  IF EXISTS (SELECT 1 FROM "knowledge_documents" WHERE "fileType"::text IN ('MP4', 'OTHER')) THEN
    RAISE EXCEPTION 'Cannot roll back schema reconciliation: document type MP4/OTHER is in use';
  END IF;
END $$;

ALTER TABLE "course_documents" DROP CONSTRAINT IF EXISTS "course_documents_facultyId_fkey";
ALTER TABLE "course_documents" DROP CONSTRAINT IF EXISTS "course_documents_academicLevelId_fkey";
ALTER TABLE "course_documents" DROP CONSTRAINT IF EXISTS "course_documents_departmentId_fkey";
ALTER TABLE "course_documents" DROP CONSTRAINT IF EXISTS "course_documents_academicYearId_fkey";
ALTER TABLE "course_documents" DROP CONSTRAINT IF EXISTS "course_documents_institutionId_fkey";
ALTER TABLE "course_documents" DROP CONSTRAINT IF EXISTS "course_documents_courseId_fkey";
ALTER TABLE "lectures" DROP CONSTRAINT IF EXISTS "lectures_academicYearId_fkey";
ALTER TABLE "lectures" DROP CONSTRAINT IF EXISTS "lectures_academicLevelId_fkey";
ALTER TABLE "lectures" DROP CONSTRAINT IF EXISTS "lectures_departmentId_fkey";
ALTER TABLE "lectures" DROP CONSTRAINT IF EXISTS "lectures_facultyId_fkey";
ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_institutionId_fkey";
ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_studentId_fkey";
ALTER TABLE "submissions" DROP CONSTRAINT IF EXISTS "submissions_assessmentId_fkey";
ALTER TABLE "attendance_records" DROP CONSTRAINT IF EXISTS "attendance_records_lectureId_fkey";
ALTER TABLE "faculty_join_requests" DROP CONSTRAINT IF EXISTS "faculty_join_requests_academicYearId_fkey";
ALTER TABLE "courses" DROP CONSTRAINT IF EXISTS "courses_academicYearId_fkey";
ALTER TABLE "assessments" DROP CONSTRAINT IF EXISTS "assessments_academicYearId_fkey";
ALTER TABLE "assessments" DROP CONSTRAINT IF EXISTS "assessments_facultyId_fkey";
ALTER TABLE "assessments" DROP CONSTRAINT IF EXISTS "assessments_studentId_fkey";
ALTER TABLE "academic_years" DROP CONSTRAINT IF EXISTS "academic_years_institutionId_fkey";

DROP TABLE IF EXISTS "course_documents";
DROP TABLE IF EXISTS "submissions";
DROP TABLE IF EXISTS "academic_years";

ALTER TABLE "users" DROP COLUMN IF EXISTS "emailOtpHash";
ALTER TABLE "users" DROP COLUMN IF EXISTS "emailOtpExpires";
ALTER TABLE "assessments" DROP COLUMN IF EXISTS "description";
ALTER TABLE "assessments" DROP COLUMN IF EXISTS "maxScore";
ALTER TABLE "assessments" DROP COLUMN IF EXISTS "facultyId";
ALTER TABLE "assessments" DROP COLUMN IF EXISTS "academicYearId";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "description";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "status";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "meetingProvider";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "recordingProvider";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "recordingUrl";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "recordingStorageKey";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "departmentId";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "academicLevelId";
ALTER TABLE "lectures" DROP COLUMN IF EXISTS "academicYearId";
ALTER TABLE "courses" DROP COLUMN IF EXISTS "academicYearId";
ALTER TABLE "attendance_records" DROP COLUMN IF EXISTS "lectureId";
ALTER TABLE "faculty_join_requests" DROP COLUMN IF EXISTS "academicYearId";

ALTER TABLE "assessments" ALTER COLUMN "studentId" SET NOT NULL;
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX IF NOT EXISTS "assessments_studentId_idx" ON "assessments"("studentId");
ALTER TABLE "credential_email_jobs" ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

-- PostgreSQL has no DROP VALUE operation. Rebuild the two enums only after checking
-- above that no row uses a value this migration introduced.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
             WHERE t.typname = 'AttendanceStatus' AND e.enumlabel = 'EXCUSED') THEN
    CREATE TYPE "AttendanceStatus__rollback" AS ENUM ('PRESENT', 'ABSENT', 'LATE');
    ALTER TABLE "attendance_records" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "attendance_records" ALTER COLUMN "status" TYPE "AttendanceStatus__rollback"
      USING ("status"::text::"AttendanceStatus__rollback");
    ALTER TABLE "attendance_records" ALTER COLUMN "status" SET DEFAULT 'PRESENT'::"AttendanceStatus__rollback";
    DROP TYPE "AttendanceStatus";
    ALTER TYPE "AttendanceStatus__rollback" RENAME TO "AttendanceStatus";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
             WHERE t.typname = 'DocumentFileType' AND e.enumlabel IN ('MP4', 'OTHER')) THEN
    CREATE TYPE "DocumentFileType__rollback" AS ENUM ('PDF', 'DOCX', 'PPTX');
    ALTER TABLE "knowledge_documents" ALTER COLUMN "fileType" DROP DEFAULT;
    ALTER TABLE "knowledge_documents" ALTER COLUMN "fileType" TYPE "DocumentFileType__rollback"
      USING ("fileType"::text::"DocumentFileType__rollback");
    ALTER TABLE "knowledge_documents" ALTER COLUMN "fileType" SET DEFAULT 'PDF'::"DocumentFileType__rollback";
    DROP TYPE "DocumentFileType";
    ALTER TYPE "DocumentFileType__rollback" RENAME TO "DocumentFileType";
  END IF;
END $$;

DROP TYPE IF EXISTS "SubmissionStatus";
DROP TYPE IF EXISTS "RecordingProvider";
DROP TYPE IF EXISTS "MeetingProvider";
DROP TYPE IF EXISTS "LectureStatus";
