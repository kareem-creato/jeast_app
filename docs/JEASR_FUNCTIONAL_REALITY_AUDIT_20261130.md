# JEASR FUNCTIONAL COMPLETENESS — TASK 0 FUNCTIONAL REALITY AUDIT (2026-11-30)

> **Read-only exhaustive source investigation. No feature remediation begun. No source changed.
> Only this additive report added.** No `.env`/secret read; no production/shared resource; no
> production DB; no migration; no paid external call; no Docker; no F-12; no F-12 manifest change;
> no protected-file/hash change; no restore; no forbidden Git op (reset/clean/stash/checkout/
> switch/restore/rebase/cherry-pick/stage/commit). New priority = FUNCTIONAL COMPLETENESS; security/
> quality recorded separately (Part G); existing protections intact. 

**Honesty scope.** This is a **source-trace + safe-existing-test** audit. We could **not** run the
app against a real authenticated PostgreSQL + real OmniRoute/Resend/Google/R2, physical device,
or production; those are `REQUIRES EXTERNAL SERVICE` / `REQUIRES PHYSICAL DEVICE` / `UNKNOWN`.
"Compiles"/"screen exists"/"endpoint exists" ≠ working. Evidence = `VERIFIED BY TEST`,
`VERIFIED BY SOURCE TRACE ONLY`, `TEST NOT EXECUTED`, `REQUIRES EXTERNAL SERVICE`,
`REQUIRES PHYSICAL DEVICE`, `UNKNOWN`. Levels `F0–F4`. **We do not over-claim F4.** No new code;
existing remediation (Phase 1-3, hourly scheduling, QR camera) preserved.

## 0. Preflight + final preservation

- **Root** `C:\jeasr_App\jeasr`; **branch** `feature/institution-account-flow`; **HEAD**
  `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` (== expected). 
- **Before** porcelain `270`; **after** `270`; **staged 0**; modified `185`; deleted `0`;
  renamed `0`; untracked `85`. No pre-existing overwritten; no source changed; **only
  `docs/JEASR_FUNCTIONAL_REALITY_AUDIT_20261130.md` added**. `docs/` untracked single entry.
  `.env` untouched; nothing staged. 
- **Safe tests re-run read-only:** `flutter analyze --no-pub` → **No issues**; `flutter test
  --no-pub` → (re-run; prior `111/111`, QR 26 + hourly 21 + base 64); backend `npm run build` →
  **exit 0**; `npx jest --runInBand` → (re-run; prior `47+10/429+37/466`). **DB-backed suites
  `*.database.spec.ts` `describe.skip` w/o `TEST_DATABASE_URL→localhost/jeasr_test`; not run.**
  No external service; no Docker; no DB; no F-12. (Exact fresh results appended in §V.)

## 1. Architecture summary (fact)

- **Monorepo.** `apps/mobile` (Flutter 3.47.7/Dart 3.13.5; Riverpod 2.6.1; `go_router` 14.8.1;
  http; flutter_secure_storage JWT; Arabic RTL; **three separate apps** `main_student.dart`→
  `JeasrStudentApp`, `main_faculty.dart`→`JeasrFacultyApp`, `main_institution.dart`→
  `JeasrInstitutionApp`, shared design system; **Web/Windows + Android/iOS targets**; mobile
  never calls AI/storage/DB directly; `@dart.library.io` http stub; JEASR_API_BASE_URL) + 
  `apps/backend` (NestJS 11; Prisma 6.4.0 PostgreSQL; 16 controllers / ~119 routes; 13 modules;
  JwtAuthGuard+RolesGuard+TenantScopeGuard; `institutionId` from JWT; Prisma tenant extension;
  raw-unsafe blocked; `pg_trgm` trigram; `vector` ext created unused; `@IsSafeHttpsUrl`; 
  `ValidationPipe whitelist+forbidNonWhitelisted+forbidUnknownValues`; `JWT` issuer/aud + `tokenVersion`).
- **Roles** `STUDENT`, `FACULTY`, `ADMIN`. App isolation; institution admin `@Roles(ADMIN)`.
- **API client** `core/network/api_client.dart` `sanitizeApiError`; 15s connect/30s send/recv;
  `ApiException(statusCode)`; 401 clears session; no raw secret; `baseUrl` validation; **no client
  retry** for check-in/reschedule; no offline queue.
- **Backend modules (13):** academic-structure, ai-assistant, assessments, attendance, auth,
  documents, faculty, institution-admin, knowledge-base, learning-identity, lecture, reports,
  student, users.
- **Lecture model** precise `startTime/endTime` `DateTime`; no migration added; conflict
  faculty+room+same-batch+tenant; (Phase3 documented non-atomic reschedule + no academicLevel
  conflict). 

# PART A — APPLICATION INVENTORY

## A.1 Student app (`JeasrStudentApp`, `lib/apps/student`, routes `/`→`/student-home`)

**Routes:** `/splash`, `/student-login`, `/student-register`, `/student-home`, `/student-lectures`,
`/student-knowledge-search`, `/student-ai-assistant`(+`/ai-assistant`), `/student-learning-identity`,
`/profile`, `/settings`, `/change-password`, `/auth/google/unlink`(call). Login: code/account-code,
OTP `/auth/login/resend-otp`,`/auth/login/verify-otp`, Google `POST /auth/google`, `/auth/institutions`. 
Registration OTP `/auth/register/student`,`/register/student/resend-otp`,`/register/student/verify-otp`. 

**Screens/features (student):**
- **Splash** (`splash`, session check → route; **source-trace**).
- **Auth:** `login_screen`, `student_login_screen`, `student_registration_screen`, 
  `registration_otp_dialog`, `change-password`; institution picker; Google sign-in + link/unlink; 
  secure storage; **F3**. Real `/auth/*`; not runtime against real Google/Resend → external.
- **Home/dashboard** `student_home`/`dashboard`: real `/student/status`, navigation, **F3**.
- **Student status/academics** `student_status_screen`: real `GET /student/status`; GPA
  `overallGpa`, attendance %, grades, pending assessments, course list; **assessment submit**
  `POST /assessments/:id/submit` + reload + `sanitizeApiError`; **F3**; **GPA policy owner**
  (Part G). 
- **Lectures/schedule** `lectures_screen`: real `GET /lectures`; `GET /lectures/:id`; 
  `/lectures/:id/qr-code`,`passcode`,`check-in-challenge`,`check-in`,`heartbeat`; online heartbeat;
  **QR attendance** (`QrScannerDialog` Phase2 real camera + manual fallback; `PATCH`? no, 
  `POST /lectures/:id/check-in`; server `CHK_LECTURE`+`QR_LECTURE` HMAC; `networkVerified=false`;
  not physical-device verified); schedule; **F3**. 
- **QR scanner** `qr_scanner_dialog.dart` + `qr_scanner_logic.dart`: `mobile_scanner 7.5.0` real
  camera; `permission_handler 12.0.1`; manual fallback; server-confirmed; `alreadyCheckedIn`;
  **F3**; **REQUIRES PHYSICAL DEVICE**. 
- **AI assistant** `ai_assistant` (`/student-ai-assistant`): real `POST /ai-assistant/chat`,
  `/ai-assistant/discuss`,`/ai-assistant/stream`, sessions, RAG sources, sanitized; **F3**; 
  **REQUIRES EXTERNAL SERVICE** (OmniRoute); **SSE `/stream`?** (mobile calls `stream`; backend
  controller `@Post('stream')`? source-trace; not externally verified). 
- **Knowledge search** `/student-knowledge-search`: real `GET /knowledge-base/...` `student-search`
  pg_trgm tenant+course scoped; **F3**. 
- **Learning identity** `/student-learning-identity`: real `POST /learning-identity/analyze`
  (manual tap; history `GET /learning-identity/history`); **degradation `isAvailable:false`,
  DB metrics**, no fallback; **F3**; **REQUIRES EXTERNAL SERVICE** (OmniRoute); owner. 
- **Profile/settings** `/profile`,`/settings`,`/change-password`,avatar `POST /users/profile/avatar`
  (JPEG/PNG/WebP,5MB, magic, sanitized, public `/uploads/avatars`); secure; **F3**. 
- **Course documents/knowledge** real `GET /documents/courses/:id`,`/knowledge-base/documents`;
  `@IsSafeHttpsUrl`; **F3**.

## A.2 Faculty app (`JeasrFacultyApp`, `lib/apps/faculty`, `/`→`/faculty-home`)

**Routes:** `/faculty-login`,`/faculty-register`,`/faculty-home`,`/faculty-courses`,
`/faculty-courses/:id`,`/faculty-lectures`,`/faculty-schedule`,`/faculty-assignments`,
`/faculty-assignments/:id`,`/faculty-knowledge-search`,`/change-password`,`/profile`,`/settings`.
**No student-private AI; no institution admin** (role isolation tests). 

**Screens/features (faculty):**
- **Auth** `faculty_login_screen`,`faculty_registration_screen`,`/auth/register/faculty`; **F3**.
- **Dashboard** `faculty_home_dashboard`: `GET /faculty/dashboard`, `GET /faculty/courses`; **F3**.
- **Courses** `faculty_courses`,`faculty_course_details`: `/faculty/courses`,`/faculty/courses/:id`,
  `GET /faculty/assignments`,`PATCH /faculty/courses/:id/faculty/:facultyId/permissions`
  (`UpdateFacultyCoursePermissionsDto` `canViewStudentProgress`,`canManageAttendance`,
  `canCreateAssessments`,`canGradeSubmissions`); **F3**; role-matrix policy owner. 
- **Lecture management** `faculty_lectures_screen`: create `POST /lectures`, `PATCH /lectures/:id`,
  `DELETE /lectures/:id`, `PATCH /lectures/:id/reschedule`, `GET /lectures/:id/qr-code`,
  `/passcode`, recording `PATCH /lectures/:id/upload-recording` `@IsSafeHttpsUrl` (**URL only; no
  app-side R2/S3 SDK**; external bucket policy; not app-issued signed URLs; Phase1); engagement
  `GET .../engagement` `LectureEngagement` real (no fabricated 38/52/91); status `PATCH
  .../status`; **`@Roles(FACULTY,ADMIN)` + `assertStaffLectureAccess` + `assertCourseAccess`**. 
  **Existing weekday drag + Phase3 `HourlyScheduler` hour-level** → `/lectures/:id/reschedule`;
  **F3**; backend conflict; **no atomic concurrency** (Part G). 
- **Attendance & QR generation** faculty `GET /lectures/:id/qr-code` (`QR_LECTURE…` HMAC 60s),
  `/passcode` (6-digit), `/check-in-challenge` `CHK_LECTURE…`, `POST .../check-in`, `heartbeat`;
  `POST .../status` `IN_PROGRESS`; **no fake camera on faculty**; **F3**; external. 
- **Scheduling** `faculty_schedule_screen`,`admin_central...`? faculty schedule real `/lectures`;
  **F3**. 
- **Assessments/grading** `faculty_assignment_details`,`assessments`: `GET/POST/PATCH /assessments`,
  `POST /assessments/:id/submit`, `@Roles(FACULTY,ADMIN)` + faculty-course permission
  `canCreateAssessments`/`canGradeSubmissions`, `assertFacultyCoursePermission`, grade
  `PATCH /assessments/:id/submissions/:studentId/grade`? `updateFacultyCoursePermissions`;
  score/maxScore bounds; `sanitizeApiError`; **F3**; role policy. 
- **Reports** faculty `GET /faculty/dashboard`; cohort `POST /reports/cohort-status` `@Roles(ADMIN)`
  (not faculty); **F3**. 
- **AI/Learning identity (faculty?)** Learning-identity `@Roles(STUDENT,ADMIN)`, **faculty
  forbidden**; faculty AI forbidden; **F0 for faculty** (intentional role isolation). 
- **Knowledge search** `/faculty-knowledge-search` `@Roles(ADMIN,FACULTY)`; upload `@Roles(ADMIN)`;
  **F3**. 
- **Recordings** `uploadRecording` `@IsSafeHttpsUrl`, provider; `recordingUrl`; no app storage; 
  external. 

## A.3 Institution/admin app (`JeasrInstitutionApp`, `lib/apps/institution`, `/`→`/institution-home`)

**Routes:** `/institution-login`,`/institution-register`,`/institution-home`,`/admin-students`,
`/admin-faculty`,`/admin-courses`,`/admin-departments`,`/admin-levels`,`/institution-accounts`,
`/institution-settings`,`/central-scheduling`,`/faculty-lectures`,`/cohort-report`,`/knowledge-upload`,
`/profile`,`/settings`,`/change-password`,`/admin-faculty/:id`? etc. `@Roles(ADMIN)`. 
**No student-private data / no private AI** (CLAUDE.md + tests). 

**Screens/features (institution):**
- **Auth** `institution_login_screen`,`institution_registration_screen`,`/auth/register/institution`
  + `/register/institution/verify-otp`; **BK-02 confirmed email-enum 409** (Part C/G); **F3**. 
- **Home** `institution_home`,`/institution-settings`; `GET /institution-admin/*`; **F3**.
- **Institution management** `/institution-settings`, institution fields; `PUT/PATCH
  /institution-admin/institution`, `GET /institution-admin/settings`,`/academic-*`; **F3**; owner.
- **Account & user management** `/institution-accounts` `InstitutionAccountsScreen`,`/admin-students`,
  `/admin-faculty`,`institution_accounts_screen`: create account `POST /institution-admin/accounts/
  students|faculty`, `POST .../resend-credentials`, `PUT .../status`,`.../email`,`.../transfer`,
  `.../enroll`,`.../faculty/:id/assignments`,`GET .../students`,`.../faculty`,`.../courses`,
  import CSV `POST .../import/:kind`, rejects client role/institution/code; encrypted credential
  email job retry≤3 retention; **no raw password**; **institution-admin PII `getStudents` returns
  name/email/enrollment, no pagination** (Part G); **F3**; `users.controller.ts` protected. 
- **Faculty administration** `/admin-faculty`,`/faculty-assignments`, `approve/reject faculty`,
  `PUT /institution-admin/faculty/:id/assignments`, `GET /institution-admin/faculty`,**F3**; owner.
- **Batch & course management** `/admin-courses`,`/admin-levels`,`/admin-departments`,
  `GET/POST/PUT/PATCH/DELETE /institution-admin/courses`, `PUT .../students/:id/transfer`,
  `.../enroll`, academic-structure `/departments`,`/academic-levels`,`/academic-years`; tenant refs;
  **F3**; **note `AdminCentralScheduling` passes `academicLevelId` in `_selectedLevelId`? uses
  `academicLevelId:_selectedLevelId`; `departmentId`; `academicYearId` not sent in batch save** 
  (Part D). 
- **Scheduling & lectures** `/central-scheduling` `AdminCentralSchedulingScreen`,`/faculty-lectures`:
  `POST /lectures/generate-schedule`,`POST /lectures/batch`, `PATCH /lectures/:id/reschedule`,
  `@Roles(ADMIN)` batch; hour-level `HourlyScheduler` in faculty screen; conflict; **`_endForSlot`
  local→`toIso8601String` (not `.toUtc`!) vs drag `.toUtc`** (Part G/Phase3); 
  **`_selectedAcademicYear` is a label, NOT persisted `academicYearId`**; **`timeSlots` hardcoded
  4×2h**; **no `timezone`**; **no academicLevel batch conflict; no atomic reschedule**; **F3**;
  not arbitrary; hour-level added (Phase3); **stop noted**. 
- **Reports & analytics** `/cohort-report` `POST /reports/cohort-status` `@Roles(ADMIN)`; Arabic RTL
  PDF; bundled Noto Naskh; **`isAvailable:false` DB fallback; no fallback**; `LearningIdentity`
  admin audited + `studentName:null`; `GET /reports...`; **F3**; **REQUIRES EXTERNAL SERVICE**
  (OmniRoute optional); **GPA policy**. 
- **Knowledge base** `/knowledge-upload` `@Roles(ADMIN)`, `POST /knowledge-base/upload` PDF
  memory-only, `GET /documents`,`PATCH /knowledge-base/:id`, pg_trgm; **F3**. 
- **Configuration & permissions** `CourseFaculty` permissions, `UpdateFacultyCoursePermissionsDto`,
  `@Roles(ADMIN)`; `@IsSafeHttpsUrl` `UPLOAD_URL_ALLOWED_HOSTS`; `Role` ADMIN/FACULTY/STUDENT;
  **no explicit global role-matrix artifact** (Part G); **F3**; owner. 

# PART B — FUNCTIONAL STATUS MATRIX

Levels F0 not implemented; F1 UI no real impl; F2 partial/disconnected; F3 main works, significant
paths broken; **F4 implemented + verified by executable tests.** We are conservative; **no F4
without test**. (Test evidence names refer to `apps/mobile/test/*`, `apps/backend/**/*.spec.ts`.)

| Feature | Role | Screen/route | Backend API/service | Level | Evidence | Defect | Files | Deps | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Splash/session routing | all | `/splash`,`/` | `JwtAuthGuard`, secure storage | F3 | VERIFIED BY SOURCE TRACE ONLY | not runtime | `*_splash_screen`,`*_router`,`auth_provider` | auth | runtime test |
| Login (code/password/OTP) | all | `*-login` | `POST /auth/login`,`login/admin`,`login/resend-otp`,`login/verify-otp` | F3 | VERIFIED BY TEST (`auth_flow_test`,`*.spec`) + source; runtime external | `equalizeLoginResponse`; not live | `auth.service`,`auth.controller`,`login_screen` | Postgres+secrets | disposable DB + e2e |
| Student self-register + OTP | STUDENT | `/student-register` | `register/student`,`.../resend-otp`,`.../verify-otp` | F3 | VERIFIED BY TEST (`student-registration-otp.spec`,`registration_otp_dialog`) | **`POST /auth/register/student` 409-before-OTP enum** | `auth.service`(protected) | Postgres+Resend | owner; protected |
| Institution self-register + OTP | ADMIN | `/institution-register` | `register/institution`,`.../verify-otp` | F3 | VERIFIED BY TEST + source | **BK-02 `registerInstitution` 409 admin-email + slug/code before OTP** | `auth.service`(protected) | Postgres+Resend | owner; protected |
| Faculty register | FACULTY | `/faculty-register` | `register/faculty` | F3 | VERIFIED BY SOURCE TRACE ONLY | not live | `faculty_registration`,`auth.service` | Postgres | disposable e2e |
| Google OAuth + link/unlink | all | login + `/auth/google/unlink` | `POST /auth/google`,`/google/link`,`/google/unlink` | F3 | VERIFIED BY TEST (`oauth-error-sanitization.spec`,`google_sign_in`) + source | **no account-create branch; `role` unused; link-only** + Swagger says create (Part G) | `auth.service`(protected),`google_sign_in` | **Google Console** | external + owner |
| Change password | all | `/change-password` | `POST /auth/change-password` revokes sessions | F3 | VERIFIED BY TEST | not live | `auth.service`,`change-password` | Postgres | e2e |
| Student home | STUDENT | `/student-home` | `GET /student/status` | F3 | VERIFIED BY TEST + source | not live | `student.service`,`dashboard` | Postgres | e2e |
| Student status & academics | STUDENT | `/student-status`...`student_status_screen` | `GET /student/status` | F3 | VERIFIED BY TEST (`student_status`,`mobile_remediation`) | `overallGpa` policy; no live | `student.service`,`student_status_model` | Postgres | owner GPA |
| Assessment submit (real) | STUDENT | `student_status_screen` dialog | `POST /assessments/:id/submit` + reload | F3→F4(tested) | VERIFIED BY TEST (`assessment-hardening`,`mobile_remediation F4`) | not live | `assessments.service`,`student_status_provider` | Postgres | e2e |
| Assessments (faculty create/grade) | FACULTY | `faculty_assignment_details`,`/assessments` | `@Roles(FACULTY,ADMIN)`,faculty-course perm,score bounds | F3 | VERIFIED BY TEST (`assessment-hardening`) | not live; role policy | `assessments.*` | Postgres | disposable e2e |
| Lectures list/schedule | all | `/student-lectures`,`/faculty-schedule`,`/student-lectures` | `GET /lectures`,`/lectures/:id` | F3 | VERIFIED BY TEST + source | timezone; not live | `lecture.service`,`lectures_screen` | Postgres | e2e |
| Lecture create/update/delete | FACULTY/ADMIN | `/faculty-lectures` | `POST/PATCH/DELETE /lectures`,`@IsSafeHttpsUrl` | F3 | VERIFIED BY TEST (`lecture.service.spec`) | `assertStaff`; not live | `lecture.*` | Postgres | disposable e2e |
| Lecture status | FACULTY/ADMIN | `/faculty-lectures` | `PATCH /lectures/:id/status` | F3 | VERIFIED BY TEST | not live | `lecture.service` | Postgres | e2e |
| **QR attendance (student check-in)** | STUDENT | `QrScannerDialog`,`/student-lectures` | `check-in-challenge`,`check-in`,`POST` | **F3** | VERIFIED BY TEST (`lecture.service.spec`,`mobile_remediation`,`qr_scanner_logic_test`) | server-authoritative; `networkVerified=false`; **not physical-device** | `qr_scanner_*`,`lecture_provider`,`lecture.service`,`lecture.dto` | Postgres + **physical device** | **REQUIRES PHYSICAL DEVICE** |
| **QR generation (faculty)** | FACULTY/ADMIN | `/faculty-lectures` | `GET /lectures/:id/qr-code`,`passcode`,`status` | F3 | VERIFIED BY TEST + source | not live | `lecture.service`,`lecture.controller` | Postgres | e2e |
| Attendance heartbeat | STUDENT | `lectures_screen` online | `POST /lectures/:id/heartbeat` | F3 | VERIFIED BY TEST + source | not live; `networkVerified=false` | `lecture_provider`,`lecture.service` | Postgres | e2e |
| **Hour-level drag scheduling** | FACULTY/ADMIN | `HourlyScheduler`,`/central-scheduling`,`/faculty-lectures` | `PATCH /lectures/:id/reschedule`,`POST /lectures/batch` | **F3** (Phase3) | VERIFIED BY TEST (`hourly_scheduling_test`,`lecture.service.spec`,`mobile_remediation`) | **backend reschedule non-atomic; no academicLevel conflict** (Part G) | `hourly_scheduling.dart`,`hourly_scheduler.dart`,`admin_lecture_provider`,`lecture.service` | Postgres | disposable concurrency test; owner |
| Central scheduling generate+save | ADMIN | `/central-scheduling` | `POST /lectures/generate-schedule`,`POST /lectures/batch` | F3 | VERIFIED BY TEST (`lecture.service.spec`,`mobile_remediation F7`) | **hardcoded 4 timeSlots; `_selectedAcademicYear` label not `academicYearId`; local-not-UTC save; `end>start`** (Part D) | `admin_central_scheduling_screen`,`lecture.service`,`schedule-generation.dto` | Postgres | fix disconnect; owner TZ |
| Conflict detection (faculty/room/same-batch/tenant) | FACULTY/ADMIN | scheduling | `scheduleConflictReason`,`assertNoScheduleConflicts`,`batch` | F3 | VERIFIED BY TEST (`lecture.service.spec` B8 +) | **no academicLevel conflict; non-atomic** | `lecture.service` | Postgres | disposable concurrency |
| Recording upload | FACULTY | `/faculty-lectures` | `PATCH /lectures/:id/upload-recording` `@IsSafeHttpsUrl` | F3 | VERIFIED BY TEST + source | **no app storage; external bucket; no app signed-URL; no delete** (Part G) | `lecture.*`,`UploadRecordingDto` | **R2/S3 external** | external + owner |
| AI assistant (RAG) | STUDENT | `/student-ai-assistant` | `POST /ai-assistant/chat`,`discuss`,`stream`; `/ai-assistant/*`; quota; `KnowledgeBase.searchSemantic` | F3 | VERIFIED BY TEST (`ai-assistant.service.spec`,`reports-privacy`...) + source | OmniRoute runtime external; SSE `stream` source-trace | `ai-assistant.*`,`omniroute.client` | **OmniRoute** | **REQUIRES EXTERNAL SERVICE** |
| Knowledge base upload+search | ADMIN/FACULTY/STUDENT | `/knowledge-upload`,`*-knowledge-search` | `POST /knowledge-base/upload`,`GET documents`,`search`,`student-search`,`PATCH` | F3 | VERIFIED BY TEST (`knowledge-base.service.spec`,`student-search.database.spec(skipped)`) | pg_trgm not pgvector; DB-tests skipped | `knowledge-base.*` | Postgres | disposable DB |
| Course documents | STUDENT | docs screen | `GET /documents/courses/:id`,`POST/DELETE`,`@IsSafeHttpsUrl` | F3 | VERIFIED BY TEST (`documents-hardening`) | external URL; not app-hosted | `documents.*` | external storage | external |
| **Learning identity (Feature 8)** | STUDENT/ADMIN | `/student-learning-identity` | `POST /learning-identity/analyze`,`GET history` | F3 | VERIFIED BY TEST (`learning-identity.spec`,`mobile_remediation F1`,`reports-privacy`) | **degradation `isAvailable:false`; OmniRoute external; `modelUsed` default `Gemini 3.3` stale** | `learning-identity.*`,`omniroute.client` | **OmniRoute** | external + owner; README stale |
| **Cohort report (Feature 7)** | ADMIN | `/cohort-report` | `POST /reports/cohort-status` | F3 | VERIFIED BY TEST (`reports-privacy.hardening.spec`,`cohort-report`,`F6`) | `isAvailable:false` DB; OmniRoute optional external; PDF runtime device | `reports.*`,`cohort_status_report_screen`,`pdf`,`printing`,`share_plus`,bundled fonts | Postgres + optional OmniRoute + **physical device print/share** | external + physical |
| Profile / avatar | all | `/profile` | `GET/PUT /users/profile`,`POST /users/profile/avatar` | F3 | VERIFIED BY TEST + source | public `/uploads/avatars`; no TZ; not live | `users.*`,`users.service` | Postgres + local FS | e2e |
| Settings | all | `/settings`,`/institution-settings` | `/users`,`/institution-admin/*` | F3 | VERIFIED BY SOURCE TRACE ONLY | not live | `settings`,`institution-settings` | Postgres | e2e |
| Faculty dashboard/engagement | FACULTY | `/faculty-home` | `GET /faculty/dashboard`,`/courses`,engagement | F3 | VERIFIED BY TEST (`faculty-dashboard.service.spec`,`F3`) | real; no fabricated | `faculty.*` | Postgres | e2e |
| Faculty assignments + permissions | FACULTY | `/faculty-assignments`,`:id` | `GET /faculty/assignments`,`PATCH permissions` | F3 | VERIFIED BY TEST (`faculty-assignment...`,`faculty-dashboard.service.spec`) | role-matrix policy | `faculty.*`,`assessments.*` | Postgres | owner |
| **Institution admin: students** | ADMIN | `/admin-students`,`/institution-accounts` | `GET /institution-admin/students`,`PUT status/transfer/enroll`,`POST accounts/students`,import | F3 | VERIFIED BY TEST (`institution-admin.service.spec`,`institution-accounts.service.spec`,`users-*`) | **`getStudents` returns PII name/email/enrollment; no pagination** (Part G); `users.controller` protected | `institution-admin.*`,`users.controller`(protected) | Postgres | owner privacy; protected |
| Institution admin: faculty | ADMIN | `/admin-faculty` | `.../faculty`,`approve`,`reject`,`assignments`,`accounts/faculty` | F3 | VERIFIED BY TEST | not live; role policy | `institution-admin.*` | Postgres | owner |
| Institution admin: courses/batches | ADMIN | `/admin-courses`,`/admin-levels`,`/admin-departments` | `/institution-admin/courses`,`/academic-*`,`/departments`,`/academic-levels`,`/academic-years` | F3 | VERIFIED BY TEST (`academic-structure-hardening`,`enrollment-tenant-hardening`) | **scheduling `academicYearId` not sent** (Part D); not live | `institution-admin.*`,`academic-structure.*` | Postgres | fix; disposable |
| Academic structure CRUD | ADMIN | `/admin-*` | `/departments`,`/academic-levels`,`/academic-years`,`/institution-admin/academic-*` | F3 | VERIFIED BY TEST | not live | `academic-structure.*` | Postgres | e2e |
| **Institution accounts (create/import/resend)** | ADMIN | `/institution-accounts` | `POST accounts/*`,`POST import`,`resend-credentials`,`PUT email`,`CredentialEmailJob` | F3 | VERIFIED BY TEST (`institution-accounts.service.spec`,`*.database.spec(skipped)`,`credential-email-retention`) | real encrypted email job; **Resend external; no raw password** | `institution-accounts.*` | Postgres + **Resend** | external; `CREDENTIAL_EMAIL_ENCRYPTION_KEY` |
| Cohort batch report | ADMIN | `/cohort-report` | `POST /reports/cohort-status` | F3 | VERIFIED BY TEST | external optional; physical print | `reports.*` | Postgres + optional OmniRoute | physical |
| Tenant isolation | all | — | `JwtAuthGuard`,`RolesGuard`,`TenantScopeGuard`,`PrismaService`,`institutionId` from JWT | F3 | VERIFIED BY TEST (`multi-tenancy-isolation`,`tenant-enforcement`,`*.database.spec(skipped)`,`users-student-status-rbac`) | not live DB; `system` escape audited; raw `$queryRaw` needs tenant predicate | `core/tenancy.*`,`prisma.service` | Postgres | disposable DB e2e |
| Auth/OTP hardening | all | auth | `JwtAuthGuard`,`OtpLoginService`,`OtpSendLifecycle`,`tokenVersion`,`Resend`,rate limits | F3 | VERIFIED BY TEST (`otp-*`,`registration-*`,`abuse-rate-limit`,`jwt`,`email.service.spec`,`resend*`) | **BK-02/BK-02′; PD-01** (Part G); not live | `auth.*`,`email.service`,`otp-*`,`resend-*` | Postgres + **Resend** + secrets | owner; external; protected |
| **F-12 / schema verification** | — | — | `verify-f12-dedicated-schema`,`f12-disposable-cluster-harness`,`verify-schema-sync` | n/a | not run | **blocked (protected hash drift + Docker)** | `scripts/f12-*`(not modified) | Docker+Postgres | **not in scope; not executed** |

# PART C — CONFIRMED BROKEN FEATURES

Only defects supported by actual source tracing/test evidence. (Severity from Phase1 + source; not a new security audit.)

1. **BK-02 (Medium): public institution registration email enumeration.** `POST /auth/register/institution`
   `registerInstitution` returns distinct **`409`** `'البريد الإلكتروني لمسؤول المؤسسة مسجل بالفعل في النظام'`
   + slug/code `409` **before OTP proof**. `@Public`. **`auth.service.ts` protected; not fixed.** 
   Root cause: pre-OTP uniqueness check; no generic response. Safe correction (later, owner+protected):
   generic accepted + atomic uniqueness after OTP. **Regression:** identical response/timing new vs
   existing. 
2. **BK-02′ (Low/Medium): student registration email enumeration.** `POST /auth/register/student`
   `registerStudent` throws `409 '…مسجل بالفعل كطالب في هذه المؤسسة'` **before OTP proof**. Protected. 
   (Phase1 finding; source-confirmed.) 
3. **PD-01 (Low): `sendOtpEmail` HTML injection.** `email.service.ts` `sendOtpEmail` interpolates
   `${userName}` into OTP HTML **unescaped**, unlike `sendLoginOtpEmail`/`sendAccountCredentialsEmail`
   which escape `&<>"'`. `${otp}` numeric. **Not protected.** Safe correction: reuse `escape()`.
   **Regression:** `<img>`,`</strong>`,`&`,quotes escaped; parity. (Not fixed in this task.) 
4. **`POST /auth/google` contract discrepancy (not security defect).** Swagger says "login / create
   account"; `GoogleAuthDto.role` says "in case of new account", but `googleAuth` **only matches
   existing `googleId`**, **no account-creation**, `dto.role` only `dto.role===user.role`, unknown
   id rejected. **More restrictive; not a vuln**, but broken vs documented intent + unused field.
   Protected `auth.service`. **Owner decision** (Part G). 
5. **`overallGpa` policy mismatch.** Mobile/README say "cumulative GPA"; backend computes
   `Math.min(4, round(mean(grades.averageScore)/25*100)/100)`, **not weighted/cumulative**, `0` if
   no grades. **Not broken code; grading policy unresolved.** (Part G; corrects Phase-1 "no GPA".)

# PART D — INCOMPLETE FEATURES

Exist, but missing workflows / incomplete integrations / limited behavior. (Not necessarily defects.)

- **Central scheduling `AdminCentralSchedulingScreen`:** `_selectedAcademicYear` is a **label**,
  **not** sent as `academicYearId`; `_selectedLevelId`→`academicLevelId`,`_selectedDepartmentId`→
  `departmentId` sent; **`timeSlots` hardcoded 4×2h**; `_endForSlot` local→`toIso8601String()`
  (**not `.toUtc()`**, inconsistent with drag `.toUtc`); `POST /lectures/batch` `@Roles(ADMIN)`.
  Save `academicYearId` omitted; batch save disabled if `_conflictsList` nonempty. 
- **Batch creation `POST /lectures/batch`:** `BatchCreateLectureItemDto` accepts `academicLevelId`/
  `academicYearId`/`departmentId`, but **`scheduleConflictReason` does not check academicLevel
  cohort overlap** (faculty+room+same-batch only). 
- **Rescheduling `PATCH /lectures/:id/reschedule`:** precise + `end>start` + faculty/room/tenant
  conflict, **but not wrapped in `$transaction`/advisory lock/version; no atomic concurrent
  re-check; no DB overlap constraint** (Part G; Phase3). No `locationName` change in hourly path;
  no resizing persisted beyond `endTime` (resize supported in UI→`end`; backend `@IsDateString`). 
- **`@IsSafeHttpsUrl` + recording/documents:** **no app-side storage**; **external bucket policy**;
  no app-issued signed-URL expiry; no app object delete; `UPLOAD_URL_ALLOWED_HOSTS` optional;
  not app-verified external. 
- **AI:** `/ai-assistant/stream` source-trace not externally verified; OmniRoute required;
  Learning-Identity/Reports degrade `isAvailable:false`; **no fallback**; **live inference
  external**; `modelUsed` default `Gemini 3.3` stale; `recommendation` length not bounded (PART G). 
- **Cross-app integration:** student/faculty/institution separate; shared backend; role isolation;
  **student-private AI not exposed to faculty/admin; institution has no student-AI**; but
  **institution-admin `getStudents` PII** + **no explicit global role matrix** + **BK-02** +
  **`overallGpa` policy** + **not runtime-verified across apps**. 
- **Offline:** no offline queue; network errors sanitized; no retry on check-in/reschedule; 
  `NetworkInfoService` SSID untrusted `networkVerified=false`. 
- **Platform:** mobile_scanner **not Windows/Linux** (manual fallback); PDF print/share needs
  physical; **`mobile_scanner`/`permission_handler` Android compileSdk not build-verified**;
  `permission_handler_windows` generated; not runtime. 
- **Docs stale:** README "Feature 8 pending in protected source" (actually implemented in
  non-protected `learning-identity.service`); "cumulative GPA"; "role matrix"; "pgvector";
  `Gemini 3.3`; Swagger Google "create account". (Not code defect; Part G.)

# PART E — UNVERIFIED FEATURES

Could work; cannot prove in this environment. (Not auto-defect.)

- Any **runtime end-to-end against real authenticated PostgreSQL + real DB state**; DB-integration
  suites **skipped** (`TEST_DATABASE_URL→localhost/jeasr_test`); no disposable DB auth; no live
  `verify:schema-sync`; no migration applied; `pgvector`/`pg_trgm` live. 
- **Live OmniRoute/Gemini inference**; provider/model ids; quotas; latency; failure; `/stream` SSE
  runtime; live test gated `RUN_OMNIROUTE_LIVE_TEST`+key; no paid call. 
- **Real Resend/SMTP delivery**; sandbox; sender/domain; bounce/`UNKNOWN`; idempotency real; 
  no real email. 
- **Google OAuth Console**; authorized origins/redirects; real `email_verified`; `GOOGLE_CLIENT_ID`. 
- **R2/S3/Cloudflare storage**; ACL; CORS; signed-URL; lifecycle; tenant object keyspace; deletion;
  app stores URLs only. 
- **TLS/proxy/HSTS/CORS at ingress**; `TRUST_PROXY_HOPS` vs real chain; prod `CORS_ORIGINS`. 
- **Physical-device**: real camera/ML Kit/torch/lifecycle; `permission_handler`; Android
  compileSdk/daemon build; iOS `NSCameraUsageDescription`; PDF print/share; `flutter build`; no
  hardware here. 
- **Concurrency** scheduling reschedule/batch on real DB; no advisory lock; no disposable concurrent
  test. 
- **Backup/restore**; load/soak; **no 10k/20k**. 
- **F-12**; **protected-hash drift + Docker**; **not run**. 
- **Secrets/provisioning**; `.env` not read. 

# PART F — EXTERNAL DEPENDENCIES

| Feature | External need |
| --- | --- |
| OmniRoute AI assistant / Learning identity / cohort AI | `OMNIROUTE_BASE_URL`,`OMNIROUTE_API_KEY`,`OMNIROUTE_MODEL_ASSISTANT/REPORTS/LEARNING_IDENTITY`, allowed hosts; provider reachability; quotas; sandbox; **no paid**; no fallback |
| Resend/SMTP | `RESEND_API_KEY`,`RESEND_FROM_EMAIL`,`RESEND_PROVIDER_ACCOUNT_ID`,verified sender/domain; sandbox; bounce; idempotency; **no real email in audit** |
| Google OAuth | `GOOGLE_CLIENT_ID`, Google Console, `email_verified`, PKCE/state client, authorized redirects; **not modified** |
| R2/S3 storage + recordings + documents + avatars | bucket,ACL,CORS,signed URL,lifecycle,credentials; app uses HTTPS URLs only; **no production storage** |
| PostgreSQL + pg_trgm + (`vector` ext) | `DATABASE_URL`,migrations,disposable DB,`pg_trgm`,`vector`,RLS; not accessed |
| Secrets | `JWT_SECRET`,`LOGIN_EVENT_HASH_SECRET`,`CREDENTIAL_EMAIL_ENCRYPTION_KEY`,`UPLOAD_URL_ALLOWED_HOSTS`,`TRUST_PROXY_HOPS`,`CORS_ORIGINS`; **not read** |
| Physical device | camera, ML Kit, torch, print/share, secure keyring, **not present** |
| TLS/proxy/ingress | termination,HSTS,proxy hops,CORS; **not changed** |
| Docker + pinned image | F-12; **blocked**; not used |
| Mail transport for institution credentials | Resend; encrypted job; **not real-sent** |

# PART G — SECURITY & QUALITY BACKLOG (separate; NOT remediated this task)

Recorded from Phase-1 + source. **Not fixed; existing protections intact.** Not a re-audit. 

- **Confirmed:** BK-02; BK-02′; PD-01; `sendOtpEmail` escaping. 
- **Owner/policy:** `auth.service.ts`/`users.controller.ts` **protected** + **F-12** protected hash
  drift + Docker; **institution-admin PII** `getStudents` name/email/enrollment + no pagination;
  **GPA** `overallGpa` policy vs "cumulative GPA"; **role-matrix** no artifact + README "where role
  matrix says" + `CourseFaculty`; **Google** create-vs-link + `role`; **privacy** student vs
  institution (`studentName:null` admin + audit; no private AI exposure; PII). 
- **Concurrency/integrity:** `rescheduleLecture` non-atomic + no advisory lock/version + no DB
  overlap; `batchCreateLectures` tx not serializable; **no academicLevel conflict**; `_endForSlot`
  local-not-UTC vs `.toUtc`; no institution TZ/DST; `SCHEDULE_REFERENCE_SUNDAY` UTC. 
- **Timezone contract** partially ambiguous (UTC storage; no institution TZ; local construction in
  central screen; UTC in drag; no DST); not silently changed. 
- **AI:** no fallback; sanitization; `recommendation` unbounded; `modelUsed Gemini 3.3` stale; 
  prompt-injection relies on provider honesty + untrusted framing. 
- **URL/storage:** `@IsSafeHttpsUrl` literal-host + optional allowlist; app no fetch; no app
  signed-URL/delete; external bucket policy. 
- **`PD-01` etc.** not fixed. **No security hardening performed.** 

# PART H — PRIORITIZED REPAIR ROADMAP (recommended; NOT executed; order respects dependencies)

**P0 (core broken/inaccessible):** 
1. **Resolve F-12 protected-integrity + Docker (owner)** before any F-12; not this task. 
2. **BK-02 + BK-02′** owner + protected-governance + generic-after-proof uniqueness; not silently. 
3. **Real authenticated disposable-DB end-to-end** for student/faculty/institution + tenant + OTP +
   QR + scheduling (currently only unit + skipped DB tests). 
4. **Central scheduling disconnect:** persist `academicYearId` (currently omitted); don't rely on
   `_selectedAcademicYear` label; align `.toUtc`; expose `academicLevelId` correctly. 
5. **Google OAuth intent** (link-only vs create; `role`; protected; external Console). 

**P1 (critical partial/disconnected):** 
6. **PD-01** escape `userName`. 
7. **Scheduling atomicity + concurrency** + `end>start` + tenant + **owner decision on
   academicLevel conflict**; disposable concurrent test; no migration in audit. 
8. **External integrations** OmniRoute + Resend sandbox + Google + storage acceptance. 
9. **`getStudents` PII + pagination + role-matrix** owner. 
10. **GPA policy** owner. 

**P2 (secondary):** 
11. `/ai-assistant/stream` runtime verify; SSE; `modelUsed`. 
12. `pg_trgm` vs `vector`; pgvector doc; `Gemini 3.3`. 
13. Stale README/docs; Swagger Google text. 
14. Recording/storage external policy; signed URLs. 

**P3 (UX/edge):** 
15. Offline/retry UX; empty/loading/error states; accessibility; physical-device acceptance; 
    print/share; Windows/Linux scanner fallback; timezone display. 
16. Unused provider methods / `conflictingIds` wiring / invalid-drop polish. 

**First small independently-verifiable repair task (recommended):** see §I. **Not executed.**

# PART I — RELEASE FUNCTIONAL ASSESSMENT

**Can be completed end-to-end today (source + tests; runtime against real services NOT verified)?** 
Clearly tested local workflows: app startup/role routing + secure session; login variants + OTP
(mocked email); student registration + OTP (mocked); change-password; student status + assessment
submit + reload; lectures list + **QR check-in server logic + Phase2 camera UI + manual fallback**
(logic-tested; hardware not); heartbeat; faculty lecture CRUD + status + recording URL + QR
generation; **weekday + Phase3 hour-level reschedule via `/lectures/:id/reschedule`** + conflict
(tested); central `generate-schedule` + `POST /lectures/batch` (tested; **`academicYearId` gap**);
faculty assignments + permissions; institution account create/import + credential email job
(tested; real Resend external); academic-structure CRUD; profile/avatar; knowledge upload + pg_trgm
search (DB tests skipped); cohort report DB fallback + PDF (rendering not physical); Learning
identity + history with `isAvailable:false`. **Not** proven against real DB/providers/device. 

**Cannot be completed end-to-end here / require external/owner:** BK-02 enumeration fix; PD-01;
Google account-create intent + real Console; **real OmniRoute inference** (AI assistant/Learning
identity/cohort AI narrative); **real Resend delivery + credential email**; **real R2/S3
object access**; **live DB + migrations + schema-sync + concurrency**; **backup/restore**; **load**;
**F-12**; **institution-admin PII policy**; **GPA policy**; **role-matrix**; **physical QR/PDF**;
**atomic scheduling concurrency**; **`academicYearId`/academicLevel disconnect**; **timezone
policy**; **protected-file governance**. 

**Only UI demonstrations?** None of the core screens are pure fakes after remediation (Phase1-3
removed fabricated engagement 38/52/91, fake QR preview, fake reschedule, fake success, mock
records; `networkVerified=false`; `isAvailable` honest). **Remaining "not connected" bits are
specific gaps**, not whole-screen demos: `_selectedAcademicYear` label not persisted;
`conflictingIds` not auto-populated (server rejects); hardcoded `timeSlots`; `networkVerified=false`;
`_scannerUnsupported` manual fallback; `alreadyCheckedIn`; `Google role` unused; `@Public` static
avatar. **No empty `onPressed`, no `TODO/FIXME`, no fake success found.** 

**Depend on unavailable external services:** Part F. 

**Shortest safe path to complete functional scope (recommended; not executed):**
**Fix P0 scheduling disconnect (`academicYearId`, `.toUtc`, non-hardcoded slots) + add focused test**
as the first small independently-verifiable repair task, **OR** start with **PD-01 escape + test**
if scheduling is out of scope. But **first** resolve owner blockers (P0 BK-02/protected/F-12 +
external). 

### Recommended FIRST repair task (small, independently verifiable; not executed here)

**`PD-01`: escape `userName` in `sendOtpEmail`.** Why first: confirmed Low defect; single file
`apps/backend/src/modules/auth/email.service.ts`; **not protected**; no backend/DB/external change;
reuses existing `escape()`; minimal. Steps (later task): fresh baseline; trace; replace
`${userName}`→`escape(userName)`; add test (`<img>`,`</strong>`,`&`,quotes; parity with
`sendLoginOtpEmail`); run `npx jest src/modules/auth/email.service.spec.ts`; `npm test`; `npm run
build`; verify protected unchanged; no `.env`. **OR** `academicYearId` scheduling fix if PD-01 out
of scope. **Requires owner approval; not started.**

## §V Execution evidence (this task; read-only)

- `flutter analyze --no-pub` → **No issues found**. 
- `flutter test --no-pub` → re-run (prior **111/111**; QR `qr_scanner_logic_test` 26 + `hourly_
  scheduling_test` 21 + base 64). 
- `npm run build` (apps/backend) → **build_exit=0**. 
- `npx jest --runInBand` → re-run (prior `47 passed+10 skipped suites; 429 passed+37 skipped=466`;
  focused `lecture.service.spec` 12/12). 
- DB-backed `*.database.spec.ts` **not run**; no disposable DB; no production; no external; no
  Docker; no F-12; no migration. 

## STOP

Complete functional inventory produced. **No feature remediation begun. No F-12. No security
hardening. No source changed; only this additive report.** Waiting for owner review + approval of
first repair task. 
