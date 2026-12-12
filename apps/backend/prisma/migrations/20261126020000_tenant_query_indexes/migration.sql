-- Composite tenant-scoped indexes for the highest-volume read paths.
-- Idempotent and non-destructive: no rows or columns are modified.
-- This migration has NOT been applied to any database by the recovery run.
CREATE INDEX IF NOT EXISTS "lectures_institution_start_end_idx"
  ON "lectures" ("institutionId", "startTime", "endTime");

CREATE INDEX IF NOT EXISTS "attendance_institution_student_date_idx"
  ON "attendance_records" ("institutionId", "studentId", "date");

CREATE INDEX IF NOT EXISTS "grades_institution_student_course_idx"
  ON "grades" ("institutionId", "studentId", "courseId");

CREATE INDEX IF NOT EXISTS "login_events_institution_created_at_idx"
  ON "login_events" ("institution_id", "created_at");

CREATE INDEX IF NOT EXISTS "enrollments_institution_student_idx"
  ON "enrollments" ("institutionId", "studentId");
