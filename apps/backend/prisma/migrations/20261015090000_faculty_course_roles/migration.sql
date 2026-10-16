ALTER TABLE "faculty_courses"
ADD COLUMN "isCourseLead" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "canViewStudentProgress" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "canManageAttendance" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "canCreateAssessments" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "canGradeSubmissions" BOOLEAN NOT NULL DEFAULT true;

-- Preserve existing course teams and give their longest-serving assignment
-- ownership of the course so permission management has a clear authority.
WITH ranked_assignments AS (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY "courseId"
    ORDER BY "createdAt" ASC, "id" ASC
  ) AS position
  FROM "faculty_courses"
)
UPDATE "faculty_courses" AS assignments
SET "isCourseLead" = true
FROM ranked_assignments
WHERE assignments."id" = ranked_assignments."id"
  AND ranked_assignments.position = 1;
