-- Reconcile objects added to schema.prisma outside the original migration history.
-- This migration is additive except for the explicitly documented assessment FK/index
-- and updated_at default adjustments below. Every object creation is guarded so it can
-- run against both a fresh migration history and a database where db push created them.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'LectureStatus' AND typnamespace = current_schema()::regnamespace) THEN
    CREATE TYPE "LectureStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MeetingProvider' AND typnamespace = current_schema()::regnamespace) THEN
    CREATE TYPE "MeetingProvider" AS ENUM ('CUSTOM', 'ZOOM', 'TEAMS', 'MEET');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RecordingProvider' AND typnamespace = current_schema()::regnamespace) THEN
    CREATE TYPE "RecordingProvider" AS ENUM ('LOCAL_STORAGE', 'CUSTOM', 'EXTERNAL');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubmissionStatus' AND typnamespace = current_schema()::regnamespace) THEN
    CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'GRADED', 'LATE');
  END IF;
END $$;

ALTER TYPE "AttendanceStatus" ADD VALUE IF NOT EXISTS 'EXCUSED';
ALTER TYPE "DocumentFileType" ADD VALUE IF NOT EXISTS 'MP4';
ALTER TYPE "DocumentFileType" ADD VALUE IF NOT EXISTS 'OTHER';

CREATE TABLE IF NOT EXISTS "academic_years" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isCurrent" BOOLEAN NOT NULL DEFAULT true,
  "institutionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "academic_years_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "submissions" (
  "id" TEXT NOT NULL,
  "assessmentId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "fileUrl" TEXT,
  "submissionText" TEXT,
  "score" DOUBLE PRECISION,
  "feedback" TEXT,
  "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "institutionId" TEXT NOT NULL,
  CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "course_documents" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "fileUrl" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "fileType" "DocumentFileType" NOT NULL DEFAULT 'PDF',
  "fileSize" INTEGER NOT NULL DEFAULT 0,
  "uploadedBy" TEXT NOT NULL DEFAULT 'Faculty',
  "courseId" TEXT NOT NULL,
  "facultyId" TEXT,
  "academicYearId" TEXT,
  "departmentId" TEXT,
  "academicLevelId" TEXT,
  "institutionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "course_documents_pkey" PRIMARY KEY ("id")
);

-- Repair partial legacy tables too; existing columns and rows are preserved.
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "endDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "isCurrent" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "institutionId" TEXT;
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "academic_years" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "assessmentId" TEXT;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "studentId" TEXT;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "fileUrl" TEXT;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "submissionText" TEXT;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "score" DOUBLE PRECISION;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "feedback" TEXT;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED';
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);
ALTER TABLE "submissions" ADD COLUMN IF NOT EXISTS "institutionId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "fileUrl" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "storageKey" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "fileType" "DocumentFileType" NOT NULL DEFAULT 'PDF';
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "fileSize" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "uploadedBy" TEXT NOT NULL DEFAULT 'Faculty';
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "courseId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "facultyId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "academicYearId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "academicLevelId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "institutionId" TEXT;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "course_documents" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3);
UPDATE "academic_years" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "updatedAt" IS NULL;
ALTER TABLE "academic_years" ALTER COLUMN "updatedAt" SET NOT NULL;
ALTER TABLE "academic_years" ALTER COLUMN "updatedAt" DROP DEFAULT;
UPDATE "submissions" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "updatedAt" IS NULL;
ALTER TABLE "submissions" ALTER COLUMN "updatedAt" SET NOT NULL;
ALTER TABLE "submissions" ALTER COLUMN "updatedAt" DROP DEFAULT;
UPDATE "course_documents" SET "updatedAt" = CURRENT_TIMESTAMP WHERE "updatedAt" IS NULL;
ALTER TABLE "course_documents" ALTER COLUMN "updatedAt" SET NOT NULL;
ALTER TABLE "course_documents" ALTER COLUMN "updatedAt" DROP DEFAULT;

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "emailOtpHash" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "emailOtpExpires" TIMESTAMP(3);
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "maxScore" DOUBLE PRECISION DEFAULT 100;
UPDATE "assessments" SET "maxScore" = 100 WHERE "maxScore" IS NULL;
ALTER TABLE "assessments" ALTER COLUMN "maxScore" SET DEFAULT 100;
ALTER TABLE "assessments" ALTER COLUMN "maxScore" SET NOT NULL;
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "facultyId" TEXT;
ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "academicYearId" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "status" "LectureStatus" NOT NULL DEFAULT 'SCHEDULED';
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "meetingProvider" "MeetingProvider" NOT NULL DEFAULT 'CUSTOM';
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "recordingProvider" "RecordingProvider" NOT NULL DEFAULT 'LOCAL_STORAGE';
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "recordingUrl" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "recordingStorageKey" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "academicLevelId" TEXT;
ALTER TABLE "lectures" ADD COLUMN IF NOT EXISTS "academicYearId" TEXT;
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "academicYearId" TEXT;
ALTER TABLE "attendance_records" ADD COLUMN IF NOT EXISTS "lectureId" TEXT;
ALTER TABLE "faculty_join_requests" ADD COLUMN IF NOT EXISTS "academicYearId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "academic_years_institutionId_name_key" ON "academic_years"("institutionId", "name");
CREATE INDEX IF NOT EXISTS "academic_years_institutionId_idx" ON "academic_years"("institutionId");
CREATE UNIQUE INDEX IF NOT EXISTS "submissions_assessmentId_studentId_key" ON "submissions"("assessmentId", "studentId");
CREATE INDEX IF NOT EXISTS "submissions_institutionId_idx" ON "submissions"("institutionId");
CREATE INDEX IF NOT EXISTS "submissions_studentId_idx" ON "submissions"("studentId");
CREATE INDEX IF NOT EXISTS "submissions_assessmentId_idx" ON "submissions"("assessmentId");
CREATE INDEX IF NOT EXISTS "course_documents_institutionId_idx" ON "course_documents"("institutionId");
CREATE INDEX IF NOT EXISTS "course_documents_courseId_idx" ON "course_documents"("courseId");

-- Deliberate Prisma alignment: this removes an undeclared lookup index only (no rows).
DROP INDEX IF EXISTS "assessments_studentId_idx";
CREATE INDEX IF NOT EXISTS "assessments_courseId_idx" ON "assessments"("courseId");
CREATE INDEX IF NOT EXISTS "attendance_records_lectureId_idx" ON "attendance_records"("lectureId");
CREATE INDEX IF NOT EXISTS "courses_academicYearId_idx" ON "courses"("academicYearId");
CREATE INDEX IF NOT EXISTS "lectures_facultyId_idx" ON "lectures"("facultyId");

ALTER TABLE "assessments" ALTER COLUMN "studentId" DROP NOT NULL;
ALTER TABLE "credential_email_jobs" ALTER COLUMN "updated_at" DROP DEFAULT;
ALTER TABLE "assessments" DROP CONSTRAINT IF EXISTS "assessments_studentId_fkey";
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'academic_years_institutionId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "academic_years" ADD CONSTRAINT "academic_years_institutionId_fkey"
      FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'courses_academicYearId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "courses" ADD CONSTRAINT "courses_academicYearId_fkey"
      FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'faculty_join_requests_academicYearId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "faculty_join_requests" ADD CONSTRAINT "faculty_join_requests_academicYearId_fkey"
      FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'attendance_records_lectureId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_lectureId_fkey"
      FOREIGN KEY ("lectureId") REFERENCES "lectures"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assessments_facultyId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "assessments" ADD CONSTRAINT "assessments_facultyId_fkey"
      FOREIGN KEY ("facultyId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assessments_academicYearId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "assessments" ADD CONSTRAINT "assessments_academicYearId_fkey"
      FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submissions_assessmentId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "submissions" ADD CONSTRAINT "submissions_assessmentId_fkey"
      FOREIGN KEY ("assessmentId") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submissions_studentId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "submissions" ADD CONSTRAINT "submissions_studentId_fkey"
      FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'submissions_institutionId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "submissions" ADD CONSTRAINT "submissions_institutionId_fkey"
      FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lectures_facultyId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "lectures" ADD CONSTRAINT "lectures_facultyId_fkey"
      FOREIGN KEY ("facultyId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lectures_departmentId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "lectures" ADD CONSTRAINT "lectures_departmentId_fkey"
      FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lectures_academicLevelId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "lectures" ADD CONSTRAINT "lectures_academicLevelId_fkey"
      FOREIGN KEY ("academicLevelId") REFERENCES "academic_levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lectures_academicYearId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "lectures" ADD CONSTRAINT "lectures_academicYearId_fkey"
      FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_courseId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "course_documents" ADD CONSTRAINT "course_documents_courseId_fkey"
      FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_institutionId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "course_documents" ADD CONSTRAINT "course_documents_institutionId_fkey"
      FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_academicYearId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "course_documents" ADD CONSTRAINT "course_documents_academicYearId_fkey"
      FOREIGN KEY ("academicYearId") REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_departmentId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "course_documents" ADD CONSTRAINT "course_documents_departmentId_fkey"
      FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_academicLevelId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "course_documents" ADD CONSTRAINT "course_documents_academicLevelId_fkey"
      FOREIGN KEY ("academicLevelId") REFERENCES "academic_levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'course_documents_facultyId_fkey' AND connamespace = current_schema()::regnamespace) THEN
    ALTER TABLE "course_documents" ADD CONSTRAINT "course_documents_facultyId_fkey"
      FOREIGN KEY ("facultyId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
