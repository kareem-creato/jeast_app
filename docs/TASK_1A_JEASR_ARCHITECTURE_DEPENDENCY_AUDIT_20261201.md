# TASK 1A — JEASR ARCHITECTURE & DEPENDENCY AUDIT (2026-12-01)

> **Read-only. No source changed. Only this additive report added.** No `.env`/secret read; no
> production/shared resource; no real Microsoft account; no paid call; no DB; no migration; no
> Docker; no F-12; no F-12 manifest/protected; no protected-file hash; no restore; no forbidden Git
> (reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/stage/commit/history). Preserves
> **REPAIR-001/002/003** + all user work + F-12-governance findings (not reopened).

## 1. ملخص تنفيذي (Executive summary)

JEASR = **monorepo**: `apps/mobile` Flutter 3.47.7/Dart 3.13.5 **three apps** (`JeasrStudentApp`,
`JeasrFacultyApp`,`JeasrInstitutionApp`; `main_student/faculty/institution.dart`; shared design
system; **never calls AI/storage/DB directly**) + `apps/backend` **NestJS 11 + Prisma 6.4.0
PostgreSQL** (`pg_trgm`, `vector` ext created **unused**; 16 controllers/~119 routes; 13 modules;
`JwtAuthGuard+RolesGuard+TenantScopeGuard`, `institutionId` from JWT, tenant Prisma extension,
raw-unsafe blocked, `ValidationPipe whitelist+forbidNonWhitelisted+forbidUnknownValues`, `@IsSafeHttpsUrl`).
**Roles only `STUDENT`,`FACULTY`,`ADMIN`.** 

**Mature (Existing + tested):** three-app scaffold + role isolation; auth (register student/institution/
faculty, OTP, resend, `tokenVersion`, Google link-only, `equalizeLoginResponse`, rate limits, secure
JWT); `REPAIR-001`+`REPAIR-002`+`REPAIR-003`; **QR attendance (Phase2 real camera + manual fallback;
server-authoritative `QR_LECTURE`+`CHK_LECTURE` HMAC; `networkVerified=false`; duplicate/replay)**;
**hourly scheduling + weekday drag + central batch + `academicYearId` integrity** + conflict
(faculty/room/same-batch/tenant); `academicYear` CRUD; `FacultyCourse` permissions; `isCurrent`;
Learning identity + `isAvailable`; cohort report + PDF; RAG trigram + assistant; tenancy; 
`overallGpa`. 

**Missing/Partial (not built):** **Microsoft Teams / Graph attendance NOT implemented** (`MeetingProvider.TEAMS`
label only; no `attendanceReport`, `joinDateTime`,`leaveDateTime`,`durationInSeconds`, no `UNVERIFIED/
VERIFIED/REVIEW_REQUIRED/NO_TEAMS_RECORD`, no `onlineMeeting`, no Entra/Application Access Policy,
no native embedding / ACS; no previous-question button `السؤال السابق`); **TeachingAssistant/Lecturer
role not separate** (`Role.FACULTY` + `FacultyCourse` perms + `isCourseLead`); **offline attendance
sync NOT implemented** (no durable local queue/sqflite; only `shared_preferences`; no `Pending/Synced/
Rejected/Review`; local≠confirmed); **CGPA not implemented** (`overallGpa` simple mean); **no GPA
configuration; no historical CGPA import; no per-session listing/cancel; `tokenVersion` revokes all;
no separate stable institutional email + personal email for student; admin email change limited;
no per-course `academicYear` scoping on enrollments; no `academicYearId` on reschedule; concurrency
non-atomic; academicLevel conflict not enforced; `BK-02`/`BK-02′`; `PD-01`(fixed); pgvector/`Gemini 3.3`
stale; `USING..."wrongYear"`.**

**Feature levels (F0-F4):** `F4` only where executable tests verify core (most `F3`; see matrices).
**No F1 fake screens; no empty `onPressed`; no `TODO/FIXME`; no fake success** after Phase1-3; remaining
gaps are specific. **No claim `F4` without test.**

## 2. Git baseline + final

- **Root** `C:\jeasr_App\jeasr`; **branch** `feature/institution-account-flow`; **HEAD**
  `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 
- **Before porcelain `272`; after `272` (normal; `docs/` `?? docs/`; +1 report inside untracked
  `docs/`; `--untracked-files=all` +1); staged `0`**; no modified/deleted/renamed added; no
  overwrite; `.env` not read. **`git status --short` captured.** 
- **Not run:** F-12, migrations, DB, external, production, `git` mutation. 

## 3. خريطة المعمارية الحالية

**UI→...→DB:** Flutter screen → widget/action → Riverpod provider/notifier → `apiClientProvider`
→ `ApiClient` (`core/network/api_client.dart`, `sanitizeApiError`,`ApiException`,15s/30s,401 clear,
no client retry) → HTTP `/…` → NestJS controller `@JwtAuthGuard@RolesGuard@TenantScopeGuard@Roles`
→ service → `PrismaService` (tenant inject + anti-tamper + `system` audited; `$queryRaw` parameterized;
raw-unsafe blocked) → PostgreSQL → JSON response → `LectureModel`/`StudentStatusModel`/etc mapping
→ UI. **Server authoritative; no client-only persistence.** 

**Three apps** shared backend; role/tenant isolation. **`apps/mobile/lib/apps/{student,faculty,
institution}`** routers + `features/{lecture,admin,student,faculty,institution,auth,knowledge_base,
ai_assistant,profile,settings,dashboard}`. 

**Auth:** `auth.service`(protected),`jwt`,`OtpLoginService`,`OtpSendLifecycle`,`resend`,`google-auth-library`,
`email.service`,`abuse-rate-limit`,`LoginEvent`,`AccountCode`,`tokenVersion`,`emailVerified`,
`institutionalEmail*`. **`@Public` register/login; `@Roles` for rest.** 

**Academic model relations:** `Institution` 1—n `AcademicYear`/`Department`/`AcademicLevel`/`Course`/
`FacultyCourse`/`FacultyJoinRequest`/`User`/`Lecture`. `Course`→`AcademicYear`,`Department`,
`AcademicLevel`. `Enrollment`↔`Student`,`Course`. `Lecture`→`Course`,`Faculty`,`Institution`,
`Department`,`AcademicLevel`,`AcademicYear`,`attendance`,`engagement`. `FacultyCourse`→`Faculty`,`Course`.
**No `Cohort`/`Batch` separate model**; "batch"=`academicLevel`/submitted `POST /lectures/batch`;
"Cohort"=`academicLevel`. `AcademicLevel`→`Department`. 

**Scheduling:** `Lecture` precise `startTime/endTime`; `RescheduleLectureDto`; `BatchCreateLectureItemDto`
+`academicYearId`; `CreateLectureDto`+`academicYearId`(REPAIR-003); `GenerateScheduleDto`; `scheduleConflict
Reason` faculty+room+same-batch+tenant; **no room model** (`locationName` string; no `Room` table; no
capacity/building/floor/equipment); `SCHEDULE_REFERENCE_SUNDAY` UTC; no institution TZ; `MeetingProvider`.
**Hourly** `hourly_scheduling.dart`,`hourly_scheduler.dart`,`PATCH reschedule`,`POST batch`. 

**Attendance:** `AttendanceRecord` + `LectureEngagement`; `QrScannerDialog` + `qr_scanner_logic`;
`check-in*`,`heartbeat`,`qr-code`,`passcode`; `networkInfoService`. **No offline store/sync.** 

**Teams:** `MeetingProvider.TEAMS` + `meetingUrl` + `updateMeetingDetails`. **No Graph.** 

**Files/Knowledge:** `CourseDocument`,`KnowledgeDocument`,`DocumentChunk`,`@IsSafeHttpsUrl`,memory PDF,
`pg_trgm`, avatars local public; **no app-side R2/S3**; external bucket; no app signed-URL/delete.
**Grades:** `Grade`,`Assessment`,`Submission`,`student.service overallGpa`. 

**AI:** `ai-assistant`,`learning-identity`,`reports`,`omniroute.client`,`ai-quota`; no fallback;
`isAvailable`. 

## 4. Per-package tables (Existing / Partial / Broken / Missing / Unverified)

Legend **E**=Existing+source+tests, **P**=Partial, **B**=Broken, **M**=Missing, **U**=Unverified(may work).
Feature levels `F0–F4`. Evidence tiers separated in §11. 

### 4.1 P0 الهوية والحسابات والتسجيل

| Feature | Status | Level | Evidence + files | API/DB | Defect / dependency | Next |
| --- | --- | --- | --- | --- | --- | --- |
| Three-app scaffold + role isolation | **E** | F4 | `main_*`,`apps/*`,`role` tests | Role `STUDENT/FACULTY/ADMIN` | not runtime all | e2e |
| **Student register + OTP** | **E** + **B** | F3 | `register/student`,`.../resend-otp`,`.../verify-otp`,`registerStudent`,`student-registration-otp.spec`,`registration_otp_dialog` | `@Public`,`RegisterStudentDto`,`User.emailVerified`,`OtpSendAttempt` | **BK-02′ 409-before-OTP enum**; partial `P2002`; no post-proof uniqueness | owner; **not** PD-01; external Resend |
| **Institution register + OTP** | **E** + **B** | F3 | `register/institution`,`.../verify-otp`,`registerInstitution`,`protected auth.service` | `@Public`,institution+admin create in `begin.persist`,`OtpSendAttempt`,`withRegistrationLock` | **BK-02 `registerInstitution` 409 admin-email + slug/code before OTP** + slug/code conflict; `assertSelfRegistrationEnabled` | owner+protected |
| **Faculty register + approve** | **E** + **P** | F3 | `register/faculty`,`FacultyJoinRequest`,`institution-admin.approve/reject`,`@Roles` | `JoinRequestStatus PENDING/...`,`requested*`,`academicYearId`,`institutionId` | not live; role-matrix policy | disposable e2e |
| **OTP verify + expiry + retry** | **E** | F3→F4(tested) | `OtpSendLifecycle`,`OtpLoginService`,`VerifyRegistrationOtp`,10-min,attempts cap,`crypto.randomInt`,`bcrypt`,`@Matches ^\d{6}$`, rate limits `email-otp`/`student-registration-otp`/`registration` | `otp_send_attempts`,`emailOtp*`,`institutionalEmailOtp*`,`accountAuditLog`,`login_events`,`rate_limit_counters` | not live; **UNKNOWN retained**; no reclaim; registration `emailDelivery` partial | disposable DB + Resend sandbox |
| **OTP resend + cooldown + network retry** | **E** + **P** | F3 | `.../resend-otp`,`register/student/resend-otp`,`auth-limits`,cooldown,`LIMIT`,durable fencing | no raw OTP persisted; idempotency; **no provider auto-retry; no client retry; no offline queue** | **`UNKNOWN`/`UNKNOWN`; `emailDelivery failed`; not offline** | external; not claim |
| **Partial registration / failure rollback** | **E** + **P** | F3 | `begin.persist` in `$transaction`,`withRegistrationLock`,OTP `persist`,`P2002`,`finalize`,`onDefinitiveFailure`,`tokenVersion`,`status` | conditional transitions; `UNKNOWN` leaves OTP intact | `emailDelivery=failed/rate_limited` account retained + `requiresEmailVerification`; no full prod verify | disposable DB concurrency |
| **Concurrency / duplicates** | **E** + **P** | F3 | `withRegistrationLock` advisory,`P2002`,`reserveOwnedSend`,`fencing_generation`,provider-message uniqueness,`equalizeLoginResponse`,DB rate limits | no duplicate `googleId`,`accountCode`,`email`,`institution.slug/code` unique | **no full registration concurrency on live DB; no generic anti-enum** | disposable concurrent test |
| **BK-02 / BK-02′** | **B** | (F2) | `registerInstitution` L687-698; `registerStudent`; protected `auth.service` | distinct `409` before OTP proof | **confirmed; protected; not fixed; owner** | owner+protected |
| **Login (code/password/OTP/Google)** | **E** | F3→F4(tested) | `/auth/login`,`/login/admin`,`/login/resend-otp`,`/login/verify-otp`,`/auth/google`,`auth_flow_test`,`oauth-error-sanitization` | `JwtAuthGuard`,`RolesGuard`,`JWT` iss/aud,`tokenVersion`,`equalizeLoginResponse`,rate limits | `auth.service` protected; not live | disposable e2e |
| **Google OAuth + link/unlink** | **E** + **P** | F3 | `/auth/google`,`/google/link`,`/google/unlink`,`OAuth2Client.verifyIdToken`,`GOOGLE_CLIENT_ID`,`email_verified`,`aud`,sanitized; `google_sign_in` | `googleId unique`; linked email match; no create | **link-only; `GoogleAuthDto.role` unused; Swagger says create; no `state/nonce` server (client/IdP); no tokeninfo fallback**; protected | **Google Console external**; owner |
| **Change password** | **E** | F3→F4 | `/auth/change-password`,`tokenVersion`,revoke sessions | `bcrypt`,`isStrongPassword` | not live | e2e |
| **`PD-01` `sendOtpEmail`** | **B→fixed (REPAIR-002)** | — | `escapeHtml`; `email-otp-html-escaping.spec` | not protected `email.service` | **fixed; F-12-manifest-listed but not edited; no real email** | — |
| **BK-02 protected `auth.service`** | **U/B** | — | protected hash `a80760cb…`; `MANIFEST…eb78f4da…`; F-12 drift | not modified | **protected governance** | F-12 owner (not started) |

#### P0 specifics required

- **Institutional base email not modified by renaming institution:** `Institution.name` + `slug` +
  `code` + `institutionId`; **`User.institutionalEmail` separate; `@unique`; `@IsNotEmpty`; not
  derived from institution name; not auto-changed on rename.** But **no single stable "institution
  primary email" field on `Institution`**; institutional email is on `User`. `slug` stable. **P**. 
- **Student personal email changed by admin only:** `PUT /institution-admin/accounts/:id/email`
  `UpdateAccountEmailDto`,`@Roles(ADMIN)`,`assertEmailOwnership`,`institutionalEmail*`,`accountAuditLog`.
  `registerStudent` `email`; admin creates. **No self-change personal email endpoint for student;
  profile `PUT /users/profile` `UpdateProfileDto`** name/...**? `update-profile.dto`**; email not
  generally self-updated; admin-only change; **`users.controller` protected.** **P**. 
- **Audit `account_audit_logs`** `AccountAuditLog` `actorId`,`targetAccountId`,`action`,`time`,
  no email body/password; actions incl `LEARNING_IDENTITY_ANALYZED`, email change, `OTP...`. **E**. 
- **No data loss changing email:** `email` update doesn't delete user/enrollment/grades; `userId`
  stable; `googleId` separate; `tokenVersion` bump; **not re-linking google by email auto.** **P**. 
- **Multiple concurrent admin sessions + cancel:** `JwtAuthGuard` stateless; `tokenVersion`; no
  single-session-only; **no `Session` model; no per-session list; no per-session revoke; password
  change `revokeAll`; no `GET/DELETE /auth/sessions`.** `OtpLoginService` trusted devices separate.
  **P/M**. 
- **Not assume single institution admin:** `@Roles(ADMIN)` multiple; `POST /register/institution`
  first admin; `POST /institution-admin/accounts/faculty`+`accounts/students`; `institution-accounts`;
  multiple admins `email` check role `ADMIN`. **`BK-02` checks `role:ADMIN` email exists.** **E**. 
- **Not assume admin email changed blocks...** `existingAdmin` `role:ADMIN`; `institutionalEmail`;
  `update-account-email`. **P**. 

### 4.2 P1 الهيكل الأكاديمي

| Relation/entity | Status | DB (`schema.prisma`) | Notes / FK / constraints / tenant |
| --- | --- | --- | --- |
| **Institution** | E | `Institution { id,name,slug unique,code unique,institutionId self?,createdAt... }`,`institutionId` everywhere | `@unique slug/code`; `institutionId` from JWT; `department/academicLevel/academicYear/course/...` `onDelete Cascade`; **no institution email** |
| **AcademicYear** | E | `AcademicYear { id,name,startDate,endDate,isCurrent,institutionId,... @@unique(institutionId,name),@@index }`,`Lecture.academicYearId?`,`Course.academicYearId`,`FacultyJoinRequest.academicYearId?` | `@JwtAuthGuard`,`@Roles(ADMIN)`,`/academic-years`; `isCurrent`; tenant; **REPAIR-001/003 `academicYearId`**; `academicYear.findFirst institutionId`; `onDelete SetNull` |
| **Cohort / Batch** | **P/M** | no `Cohort`/`Batch`; **`academicLevel`** = batch/level; `POST /lectures/batch` submitted batch | no `Batch` model; no batch conflict (`scheduleConflictReason` faculty+room only); `academicLevelId?`; `transfer student` |
| **Academic Level** | E | `AcademicLevel { id,name,departmentId,institutionId,... }`,`User.academicLevelId?`,`Lecture.academicLevelId?`,`Course.academicLevelId`,`FacultyJoinRequest` | `/academic-levels`,`@Roles(ADMIN)`,`institution-admin.transfer`,`@IsNotEmpty`; **`@MaxLength(128)` id**; not `academicLevel` conflict |
| **Course / Subject** | E | `Course { id,name,code,courseType,departmentId,academicLevelId,academicYearId,facultyId,institutionId,... }`,`CourseFaculty`,`FacultyCourse` | `/institution-admin/courses`,`/faculty/courses`,tenant,`@IsSafeHttpsUrl`; `@@unique(institutionId,code)`; not student-conflict |
| **Student** | E | `User(role=STUDENT)`,`email`,`institutionalEmail`,`accountCode`,`academicLevelId?`,`departmentId?`,`status`,`tokenVersion`,`emailVerified`,`googleId`,`institutionId` | `@Roles`,tenant; **`@unique email`,`institutionalEmail`; `accountCode`; no `GPA` stored field** |
| **Enrollment** | E | `Enrollment { id,studentId,courseId,institutionId,enrolledAt,...@@unique(studentId,courseId) }`,`/institution-admin/.../enroll`,`student-search` uses `enrollments` | tenant; `knowledge` uses enrolled `courseIds`; **no `academicYearId`/`academicLevelId` on enrollment; no historical move tracking except `accountAuditLog`+`transfer`**; student conflict uses `enrollment` |
| **Faculty** | E | `User(role=FACULTY)`,`FacultyCourse`,`FacultyJoinRequest`,`academicTitle`,`institutionId` | `@Roles(FACULTY,ADMIN)`,`assertStaff`,`assertCourseAccess`,`facultyId=user`,`facultyName` |
| **Teaching Assistant** | **M/P** | no `TEACHING_ASSISTANT` Role; no separate `lecturer`/`assistant` per-course role | **`Role.FACULTY` + `FacultyCourse` `canManageAttendance/canCreateAssessments/canGradeSubmissions/canViewStudentProgress/isCourseLead`**; "assistants" via granting perms; cannot change `Role` later w/o admin `PUT status`? `@Roles(ADMIN)`. **Not `Lecturer` vs `TeachingAssistant`.** |
| **Lecture** | E | `Lecture{ id,courseId,facultyId,...,startTime,endTime,academicYearId?,academicLevelId?,departmentId?,institutionId,...}` | precise `DateTime`; `POST/PATCH`; `academicYearId` REPAIR-001/003; `PATCH reschedule`; `@IsSafeHttpsUrl`; `qrSecret`; `currentPasscode`; `meeting*`; `recording*`; `@onDelete SetNull` year/level/dept; `institution Cascade` |
| **Room** | **M** | no `Room` table; `locationName` string; no capacity/building/floor/equipment | conflict only `locationName` `IN_PERSON`; no room management; no capacity check; `@MaxLength200` |

#### P1 operations
- `/academic-years`,`/academic-levels`,`/departments`,`/academic-years`; `AcademicYearsService`; 
  `AcademicStructureModule`. 
- **Create/manage years; batch; enrollment; transfer; progression; historical effect:** year CRUD;
  batch via academicLevel + `academicYearId`; `Enrollment`; `transfer`; `onDelete SetNull`; **no
  `academicYearId` on enrollment; no snapshot; old lectures keep `academicYearId`; changing student
  level doesn't rewrite old; no automatic `isCurrent` rollover; `academicYearId` optional.** **P**. 

### 4.3 P2 Faculty + Teaching Assistant

| Capability | Status | Evidence | Defect |
| --- | --- | --- | --- |
| Approve `Role.FACULTY` | **E** | `FacultyJoinRequest`,`institution-admin approve/reject`,`@Roles(ADMIN)`,`User.role=FACULTY`,`PENDING→...`,`academicTitle`,`accountAuditLog` | `JoinRequestStatus`; not live; no separate TA approval |
| `Lecturer`/`TeachingAssistant` distinct | **M** | `Role.FACULTY`; `isCourseLead`; perms | no role |
| Course→lecturer(s)+assistants | **P** | `FacultyCourse` multi faculty per course `@@unique(facultyId,courseId)`,`isCourseLead`,`@Roles` + perms,`UpdateFacultyCoursePermissionsDto`,`PATCH /faculty/courses/:id/faculty/:facultyId/permissions` | **can add multiple faculty; not `Lecturer` vs `TA`; no per-course `Role`; no `lead lecturer` separate flag beyond `isCourseLead`; assistant=granted perms** |
| Assistant permissions | **P** | `canViewStudentProgress`,`canManageAttendance`,`canCreateAssessments`,`canGradeSubmissions`,`assertFacultyCoursePermission`,`assertStaffLectureAccess` | granular 4 perms; **`isCourseLead`; no `schedule`-only assistant perm; no `PATCH` for `isCourseLead` via permissions DTO? `isCourseLead` internal; no role change history except `accountAuditLog`+`PUT status`; not full history** |
| Change role later | **P** | `@Roles(ADMIN) PUT /institution-admin/students/:id/status`,`PUT faculty...`,`@Roles(FACULTY,ADMIN)`,`assertCourseAccess`,`updateCourseFacultyPermissions`; `@Roles` JWT re-check each req | `PATCH permissions`; `role` not changed on perms; admin `PUT status`; **not `FACULTY→ADMIN` self; protected**; no recreate needed for perm change; **`tokenVersion` not bumped on `updateCourseFacultyPermissions`? not verified; JWT `role` separate from per-course perms re-read DB `FacultyCourse`** |
| Operation audit `who/when` | **P** | `accountAuditLog` actor/action/time; `LoginEvent`; `accountAuditLog` for email/OTP/LEARNING; `updateCourseFacultyPermissions` **no audit insert shown** | `AccountAuditLog`; **`updateCourseFacultyPermissions` audit not proven**; `LEARNING_IDENTITY_ANALYZED` for admin; no full append-only everywhere (F-12 has append-only audit for `resend_webhook` only) |

### 4.4 P3 الجدولة والقاعات

**All paths (REPAIR-001/003 verified; no hourly `POST /lectures/batch`; central `POST` only):**
Central `/central-scheduling`→`POST generate-schedule`→`applyAcademicYearId`→`POST /lectures/batch`;
Hourly `HourlyScheduler`→`PATCH reschedule`; weekday drag; `POST /lectures`; `PATCH :id/meeting`;
`PATCH :id/status`; `PATCH reschedule`; `POST batch`. 

| Requirement | Status | Evidence | Defect / note |
| --- | --- | --- | --- |
| REPAIR-001 `academicYearId` central | **E** | `_selectedAcademicYearId`,`GET /academic-years`,`applyAcademicYearId`,`academicYear.findFirst`,`+3 tests` | not reopened |
| REPAIR-003 `academicYearId` single | **E** | `CreateLectureDto`,`createLecture`,`adminLectureProvider`,`+3` | hourly `PATCH` not; not hourly change |
| REPAIR-003 no hourly `POST /lectures/batch` | **E** | only `admin_central` posts `/lectures/batch`; hourly `PATCH`; premise corrected | hourly `academicYearId` preserved |
| Hourly timeline/snap/duration/resize/rollback/no-dup/scroll | **E** (Phase3) | `hourly_scheduling.dart`,`hourly_scheduler.dart`,`apply`,`_submitting`,`fetch`,`_rescheduling`,`hourlySnapInterval`,`move*`,`resize*`,`applyAcademicYearId`? hourly no year | **resizing persisted via `endTime` `@IsDateString`; no snapping backend; no hourly snap change**; `conflictingIds` empty |
| Weekly periods per day admin-defined | **M/P** | `ScheduleGenerationTimeSlotDto` `dayOfWeek+HH:mm`; `timeSlots`; **`admin_central` hardcodes 4×2h `timeSlots`**; backend `slotToReferenceDate` | no admin-defined weekly periods model; no multiple/day persisted template; no `SchedulingPeriod` table |
| >1 period/day | **M** | hourly + generated slots; no period entity | hourly allows; no admin-defined multi-period |
| Editable templates | **M** | no template model | not persisted |
| Manual time / TimePicker | **P** | generated table; `HH:mm` `slotToReferenceDate`; hourly 1h; no mobile `TimePicker`? faculty `_showCreateLectureDialog` start/end fixed `now+2h/+4h`! | **`POST /lectures` `_showCreateLectureDialog` `startTime=now+2h,endTime=now+4h`! no time picker; no `_selectedAcademicYear` faculty; no `facultyId` `@IsOptional`? `CreateLectureDto` `facultyId` not; `facultyId=user`** |
| Rooms mgmt capacity building floor equipment | **M** | no `Room`,`locationName` only,no capacity | — |
| Online + in-person | **E** | `LectureType.IN_PERSON/ONLINE`,`@IsEnum`,`meeting*`,`@IsSafeHttpsUrl` | conflict room only `IN_PERSON` |
| Room fit expected students | **M** | no capacity; no `expectedStudents`; no room | `Enrollment` count available but not used |
| Faculty + assistants conflict | **P** | `scheduleConflictReason` `facultyId` only **not other `FacultyCourse` members**! `loadPersistedConflictCandidates facultyIds=[candidate.facultyId]`; `createLecture` `facultyId=user`; `batch` checks `facultyId`; **assistants not checked** | **`scheduleConflictReason` checks `item.facultyId===candidate.facultyId`, NOT `FacultyCourse` additional members; no assistant conflict; no `FacultyCourse` in `ScheduleConflictCandidate`.** **not `REPAIR-003`.** |
| Student conflict per actual enrollment | **P** | no student-schedule check in `scheduleConflictReason`; `Enrollment` not loaded; no student app schedule write | **`scheduleConflictReason` faculty+room only; no student conflict.** |
| Room conflict | **E** | `IN_PERSON` + `locationName`,`@MaxLength200`,`rangesOverlap`,`exclude` | string; no `Room`; case-sensitive; no trim norm |
| Capacity | **M** | no | no |
| Conflict reason | **E** | `scheduleConflictReason` strings; `sanitizeApiError`; `LectureConflictCheckResult`; disabled save | safe; `_conflictsList`; not full |
| Conflict rules where | **P** | **Flutter preview `apply` + `_conflictsList` non-authoritative**; **backend `assertNoScheduleConflicts` authoritative**; **no DB exclusion constraint** | no DB constraint; **no advisory lock; `reschedule` non-atomic; `batch` tx not serializable; no version** (not fixed); academicLevel no; assistant no; student no |
| Concurrency | **P** | `end>start`,`P2002`(attendance),`batch` tx,`@forbidNonWhitelisted`, `PATCH` re-check, `_rescheduling` client | **no concurrent scheduling guarantee; `PATCH` check+update not `$transaction`/lock; not tested live** |

### 4.5 P4 Microsoft Teams + Online

| Aspect | Status | Evidence | Note |
| --- | --- | --- | --- |
| Current online platform | **P** | `Lecture.type ONLINE`,`meetingProvider`,`meetingUrl`,`@IsSafeHttpsUrl`,`@Patch :id/meeting`,`updateMeetingDetails`,`RecordingProvider`,`recordingUrl`; `MeetingProvider.CUSTOM/ZOOM/TEAMS/MEET`; `LECTURE_RECORDING`... | manual URL; no provider integration |
| Teams currently used? | **M** | only enum `TEAMS` + summary `(Zoom/Teams/Meet/Custom)`; `_buildFacultyTeamSection`=faculty team | no Microsoft |
| Config per year/batch | **M** | no per-year `meetingProvider` config; no `TeamsMeetingSettings` | no |
| Link↔correct lecture | **P** | `meetingUrl` on `Lecture`; tenant; `@IsSafeHttpsUrl`; `@Patch` `assertStaff` | no generated Teams meeting; manual; no app verify membership; link not server-generated |
| Join button registered students | **P** | mobile `meetingUrl`,`@Roles(STUDENT)`,enrollment for check-in not `meetingUrl`! `GET /lectures`,`isActiveNow`; no `@Roles` `meetingUrl` filter! `withoutSecrets` removes secrets not `meetingUrl`. | `meetingUrl` returned; **no server-side `meetingUrl` restriction to enrolled! `@IsSafeHttpsUrl`; no per-tenant link signing.** **`meetingUrl` + `recordingUrl` exposure to returned users**; Part G. **no `enrollment` check for join** |
| Link protected from outside institution/dftp | **M** | `@IsSafeHttpsUrl` prevents unsafe schemes/hosts; tenant lecture; **but external URL can't be access-controlled by JEASR; anyone with `meetingUrl` can join Teams externally; no signed `meetingUrl`; no enrollment check; `GET /lectures` `@JwtAuthGuard` `institutionId`** | **`@IsSafeHttpsUrl` is input validation NOT access control.** external link itself not protected; owner. |
| **"زر تسجيل السؤال السابق طلبه" / previous-question button** | **M/F0** | **no `السؤال السابق`,`previousQuestion`,`askPrevious`; no such definition/impl anywhere; not `ai-assistant`** | **not found; not implemented; needs owner definition + design** |

#### Microsoft Graph Teams attendance (REQUIRED TARGET — not implemented)

**Currently NOT present.** No `microsoft-graph-client`, no `@azure/identity`, no `graph.microsoft`,
no `onlineMeeting`, `attendanceReport`, `joinDateTime`,`leaveDateTime`,`durationInSeconds`, no
`UNVERIFIED/VERIFIED/REVIEW_REQUIRED/NO_TEAMS_RECORD`, no reconciliation, no matching `teams`↔`userId`,
no retry-until-available. **Microsoft Graph `OnlineMeeting.attendanceReport`** target per task must be
**added later.** 

Required target mapping (to implement later; NOT now):
1. link JEASR lecture↔Teams meeting (store `teamsMeetingId`/`onlineMeetingId` + `organizerId`).
2. retrieve `attendanceReports` after end. 3. extract **all** `attendanceRecords` per participant.
4. `joinDateTime`,`leaveDateTime`,`durationInSeconds`. 5. repeated join/leave. 6. match Teams identity
↔JEASR `userId`. 7. server compute actual seconds. 8. keep JEASR + Teams records + source per value.
9. reconcile + document source. 10. retry until report available. States `UNVERIFIED/VERIFIED/
REVIEW_REQUIRED/NO_TEAMS_RECORD`. `NO_TEAMS_RECORD`≠auto absent. 

**Graph permissions & constraints to verify externally (NOT used; no real Microsoft account):** 
- `OnlineMeetingArtifact.Read.All` (application) to read `attendanceReport` for meetings organized by
  any user in org; `OnlineMeetingArtifact.Read.All` + `OnlineMeeting.Read.All`; meeting **not**
  private-scheduled; meeting **not** `channelMeeting`; `roles` not limited for Teams Premium live
  events; **organizer-only** for ad-hoc (`meetingAttendees` `teamsAppId` organizer) if not org-wide;
  admin **Application Access Policy** (`New-CsApplicationAccessPolicy` + `Grant-CsApplicationAccessPolicy`)
  scoping `applicationId`→`policyScope=Organizer`; **`Group.Read.All`**? actually artifact read;
  **Microsoft Entra app registration `Application` vs `Delegated`; admin consent `Organizer`; `webhook`
  subscription `/users/{id}/onlineMeetings`...; `TenantID/ClientID/ClientSecret` (not read);
  `attendanceReports` requires `query$expand=attendanceRecords`.** Exact current perms **external/
  owner-verify**; not assumed. 

#### Teams embedding study (separate; not assumed)

- **Native full Teams meeting embedded in Flutter:** no official Flutter Teams SDK; embedding Teams
  meeting app **≠** embedding meeting; `iframe`/webview Teams embedded has **no camera/mic/full
  meeting**, restricted; cannot assert. 
- **Microsoft Teams `meeting apps`** (`meetingExtension`,`sidePanel`,`standalone`,`TeamsFx`) are apps
  *inside* Teams, not embedding meeting in Flutter. 
- **Microsoft `Azure Communication Services`** official `flutter_acs`? ACS calling SDK for native
  in-app meeting; **not in repo**; `Teams` interop `TeamsMeetingJoinToken`,`teamsUserAadToken`,
  `rooms`; not current. **Full in-JEASR meeting = ACS/custom, not free `meetingUrl`.** 
- Current `meetingUrl` opens external Teams. **not claim.** 

### 4.6 P5 QR + Offline Attendance

**QR current (Phase2; not modified):** `QrScannerDialog` real `mobile_scanner 7.5.0`,`permission_handler
12.0.1`, `CAMERA`,`NSCameraUsageDescription`, `BarcodeFormat.qrCode`,`DetectionSpeed.noDuplicates`,dedup,
`_submitting`, manual fallback; **not fake**; server. `POST check-in-challenge` `CHK_LECTURE…`; `POST
check-in` `qrToken QR_LECTURE…`,`wifiSsid`,`@Roles(STUDENT)`,`@Matches`, institution+enrollment+`IN_
PROGRESS`,HMAC `qrSecret`,`safeHexEqual`,`|bucket diff|≤1`,`alreadyCheckedIn`,`P2002`,`networkVerified=
false`,rate limit. 

**Offline target NOT implemented (P5):** no durable local store (`sqflite`/`drift`/`hive`); only
`shared_preferences` (not attendance queue); no `SyncQueue`; no `Pending/Synced/Rejected/Review`; no
`Idempotency` client token + server `@unique` `attendanceRecord` `P2002` `alreadyCheckedIn` reused but
no offline idempotency-key DTO; no QR+sig+student+institution+dftp+lecture+expiry offline verify
(client can't verify HMAC `qrSecret` server-only! offline QR can't validate signature without server);
**no `QR...` offline expiry handling; no retry-on-reconnect; no conflict/rejected handling; `networkVerified=
false`.** 

**Critical offline finding:** backend `qrHash` uses server `qrSecret`; **student can't verify QR
signature offline**; `check-in` requires `check-in-challenge` (server!) + `POST /check-in` server; 
**offline check-in cannot be server-confirmed until sync; currently no queue; local≠confirmed.** 

**Admin sees unsynced attendance:** no; no sync state; **limit:** devices offline can't share until
one syncs; server-only; no inter-device sync; no `UNVERIFIED/PENDING` offline report; **not claimed.** 

### 4.7 P6 Files + Knowledge

| Aspect | Status | Evidence | Note |
| --- | --- | --- | --- |
| Upload files/docs | **E** | `@IsSafeHttpsUrl`,`@Roles(ADMIN)`,knowledge `memoryStorage`,`CourseDocument`,`KnowledgeDocument`,`DocumentChunk`,avatar `@Multipart`+`MIME`+`ext`+`magic`+5MB,sanitized,`PdfUploadInterceptor`,`KB_MAX_UPLOAD_BYTES` | no app-hosting except avatars |
| Recordings | **P** | `uploadRecording` `recordingUrl`,`@IsSafeHttpsUrl`,`@Patch`,`RecordingProvider`,`@Roles`; `recordingStorageKey` | **no app storage; external; no app-issued signed-URL; no app delete; `recordingStorageKey` not app-set; `@IsSafeHttpsUrl` not access control** |
| Storage where | **P/M** | PostgreSQL metadata + **external HTTPS object storage**; **no R2/S3 SDK**; avatar local `uploads/avatars`; knowledge PDF **not persisted** (memory→text) | no `R2/S3`; `.env` not read; `UPLOAD_URL_ALLOWED_HOSTS`; **no app `putObject`/`getSignedUrl`** |
| metadata + relations | **E** | `CourseDocument`,`KnowledgeDocument`,`DocumentChunk`,`Lecture`,`recording*`,`CourseDocument`,`@relation`,`institutionId`,`@IsSafeHttpsUrl` | `CourseDocument`,`KnowledgeDocument`; not full Room/Teams |
| Access/download | **P** | `@JwtAuthGuard@Roles`,tenant,enrollment `getCourseDocuments`,`@IsSafeHttpsUrl`,public `/uploads/avatars`; `@Roles(ADMIN)` knowledge; `@IsSafeHttpsUrl` input not object ACL | external URL can't be ACL'd by JEASR; `@IsSafeHttpsUrl` not authorization; `meetingUrl`/`recordingUrl` exposure; external bucket policy; not app signed-URL |
| Link file↔institution/course/lecture/student/faculty | **P** | `CourseDocument.institutionId+courseId`,`KnowledgeDocument.institutionId+...`,`Lecture.recording*`,`institutionId`; not `student`/`faculty` link on `CourseDocument`? `CourseDocument` no `facultyId`; `uploadedBy`? **`CourseDocument` fields**; `KnowledgeDocument.uploadedBy`? `LEARNING...`; need `CourseDocument` schema** | `CourseDocument` tenant+course; `KnowledgeDocument` tenant; `Lecture`; not all `student/faculty` links; no `Teams`/Room |
| Versions/dates/uploader | **P** | `createdAt/updatedAt`,`uploadedAt`,`uploadedBy`,`@IsOptional`,`@Roles`,`accountAuditLog`; no versioning | no immutable versioning; no `CourseDocument` `uploadedBy`? **not fully verified** |
| Institution admin sees own files | **E** | `@Roles(ADMIN)`,`institutionId`,tenant; `knowledge-base`,`CourseDocument` | not production-verified; PII admin |
| Knowledge base includes docs+recordings | **P** | `KnowledgeDocument`,`DocumentChunk`,PDF; **recordings NOT auto-indexed into knowledge**; `Lecture.recordingUrl` separate | `POST /knowledge-base/upload` PDF only; no `@IsSafeHttpsUrl` recording→knowledge; no Teams artifact→knowledge |

### 4.8 P7 GPA + CGPA

| Requirement | Status | Evidence | Note |
| --- | --- | --- | --- |
| `GPA` current year | **P** | `student.service overallGpa`,`Grade`,`grades`,`getStudentStatus`,`overallGpa` mobile,`README` | `overallGpa` **not year-scoped!** `grades` `where studentId...` not `academicYearId`; simple mean `averageScore/25`,cap4,round2. **not GPA policy**; no `GPA` scale config. |
| `CGPA` cumulative | **M** | no `CGPA`,`cgpa`,`cumulative`,`historicalGpa`,`priorGpa`. only `overallGpa`. | **not implemented.** |
| Institution grading config first-run | **M** | no `GradingScale` model/endpoint; no `GradeScale`,`GradePolicy`,`creditWeight`,`passing`,`pointsPerGrade`; `Assessment.score/maxScore`,`Grade.averageScore`,`weight`,`AcademicYear`; `UpdateFacultyCoursePermissionsDto`. | **must not invent formula; owner decision.** |
| Historical CGPA import previous-student | **M** | no `historicalGpa`,`priorCgpa`,`importedGpa`,`cumulative...`,`CourseGrade` history; `CourseDocument`,`AcademicYear`,`Grade` only current; `Enrollment`. | **not implemented; need owner.** |
| Cumulative auto after use + documented base | **M/P** | `overallGpa` computed each call from `Grade`; no base + accumulate; no `historicalCgpa`. | no base; not cumulative. |
| If no specific year all available + policy | **P** | `overallGpa` all grades; no year filter; no `academicYearId`; policy unset. | needs owner policy. |
| Historical imported value documented + reviewable | **M** | no. | needs `historicalGpa`+`source`+`approvedBy`+`importedAt`. |

### 4.9 P-extra App completeness (3 apps) + F-12 carryover + security/quality backlog

**App completeness:** no F1 fake; no empty `onPressed`; no `TODO/FIXME`; no fake success; no local-only
persisted; `sanitizeApiError`. But **`POST /lectures` `_showCreateLectureDialog` `startTime=now+2h,endTime
=now+4h` no time picker; no `facultyId`; no `academicYearId` UI**; **`_selectedAcademicYearName`
display vs id**; **`PATCH :id/meeting`**; **`meetingUrl/recordingUrl` exposed**; **`getStudents` PII**;
**`admin_central hardcoded timeSlots`; `_selectedAcademicYear` no longer label (REPAIR-001)**; 
**`_scheduleWeekStart` not year**; **`hourly conflictingIds` empty**; **`faculty scheduling no year
picker`**. **`@Roles` re-check; `forbidNonWhitelisted`.** **Not reopened closed fixes.** 

**F-12 / protected:** **NOT started.** `auth.service.ts` protected `a80760cb…` vs manifest `eb78f4da…`;
`users.controller.ts` `363ec066…` vs `a77f1529…`; **20 `protected hash drift`; manifest `9825f5cb…`
but untracked; `MANIFEST_SHA256`; no F-12; not fixed; separate.** BK-02/BK-02′ on protected `auth`. 
**`email.service.ts` REPAIR-002 modifies F-12-manifest-listed but not edited manifest.** 

**Security/quality backlog (separate; not remediated):** BK-02/BK-02′; `@IsSafeHttpsUrl` not object
ACL; external `meetingUrl`/`recordingUrl`; no app storage; `meetingUrl` no enrollment check; 
`getStudents` PII; no global role matrix; `academicLevelId` MaxLength; concurrency non-atomic; no
academicLevel conflict; no assistant conflict; no student conflict; no room capacity; timezone local-
vs-UTC; no institution TZ/DST; `Gemini 3.3`; pgvector created unused; `pg_trgm`; `networkVerified=false`;
no per-session revoke; `tokenVersion` revokes all; no `role` on Google create; `email.service`; F-12.
**Not security-hardening task.**

## 5. Feature-level summary + evidence tiers (§11)

`F4` tested core: 3-app scaffold, auth basics, OTP lifecycle (unit), QR logic, hourly logic, 
`academicYearId`, `applyAcademicYearId`, `escapeHtml`, conflict, tenancy unit, `learning-identity`,
reports privacy. Most `F3`. `F2`: scheduling partial (hardcoded/no room/assistant/student conflict;
no offline; Teams label; GPA). `F1`: none. `F0/M`: Teams Graph, previous-question, offline sync,
`Lecturer`/`TA`, `Room`, `CGPA`, grading config, historical CGPA, `SchedulingPeriod`, per-session,
stable institution email field. 

### Evidence tiers (not conflated)
1. **في الكود** (source). 2. **يعمل وفق اختبارات آلية** `flutter test`/`npm test`. 3. **تم التحقق
   على قاعدة بيانات فعلية** `*.database.spec` **`describe.skip` NOT run; no disposable; no production**.
4. **تم اختبار على جهاز حقيقي** **not run**. 5. **تم التحقق مع خدمة خارجية حقيقية** **not run**
   (OmniRoute/Resend/Google/R2/Teams/Microsoft Graph/`npm audit`). **`TEST NOT EXECUTED`** ≠ working. 

## 6. الاعتماديات بين المهام

1. **Protected/F-12 governance FIRST** before any `auth.service`/`users.controller`/manifest change;
   **REPAIR-002 not blocked on F-12; BK-02/BK-02′ are.** 
2. **Academic model** `AcademicYear`+`AcademicLevel`+`Department`+`Course`+`Enrollment`+`FacultyCourse`
   +tenant **before** scheduling completeness; **REPAIR-001/003 done; don't reopen.** 
3. **Scheduling conflict atomicity + room + assistant + student + academicLevel** after model;
   **not done.** 
4. **Rooms model** before capacity + room-fit + room management. 
5. **SchedulingPeriod/template** after weekly periods; before hardcoded `timeSlots` removal. 
6. **Teams/Microsoft Entra/Graph** after external owner + sandbox; **`MeetingProvider.TEAMS` link
   first; attendance separate; embedding separate; `meetingUrl` access-control separate.** 
7. **Offline attendance** after **durable local store + sync queue + idempotency + offline QR policy**
   + server `check-in`/`check-in-challenge` semantics; **local≠confirmed; no claim.** 
8. **`qrSecret` server-only** prevents offline signature verify; reconcile design. 
9. **GPA/CGPA** after **grading scale policy + `academicYearId` scoping + historical base + credit
   weighting + import**; **no invented formula.** 
10. **TeachingAssistant/Lecturer** after `Role`/`FacultyCourse` policy; **no auth weaken.** 
11. **External services** (Resend/Google/OmniRoute/R2/Teams/Microsoft) after credentials/sandbox
    owner; **not contacted.** 
12. **Real DB / migration / disposable** after F-12 governance + no production; **not run.** 
13. **REPAIR-001/002/003 not reopened.** 

## 7. المخاطر لتجنب إعادة العمل

- **Re-doing scheduling** if `academicYearId`/`@IsNotEmpty`/`forbidNonWhitelisted`/`BatchCreate`/
  `CreateLectureDto` changed blindly; **REPAIR-001/003 + tests intact.** 
- **Re-doing QR** if `qr_secret`,`check-in-challenge`,`networkVerified`,`alreadyCheckedIn`,`@Matches`,
  `@IsSafeHttpsUrl`,Phase2 changed; **QR not modified.** 
- **Re-doing hourly** if `RescheduleLectureDto`/`hourly`/snapping/resize/conflict/`_rescheduling`
  changed; **not.** 
- **Re-doing PD-01** `escapeHtml`. **not.** 
- **F-12 drift** if manifest edited-to-pass / restore protected; **not.** 
- **Inventing** Teams/Graph, `Lecturer`/`TA`, `Room`, `SchedulingPeriod`, `CGPA`, grading scale,
  `previousQuestion`, offline sync, `meetingUrl` ACL, app storage. **not.** 
- **Silently choosing** GPA/CGPA policy, PII, role matrix, `academicYearId` optional→required, 
  `meetingUrl` access, `NO_TEAMS_RECORD`=absent. **not.** 
- **Production/migration/secrets/F-12** before authorization. **not.** 

## 8. قائمة مهام تنفيذية مرقمة (dependency order; NOT executed)

**P0** 1. **F-12 protected governance + Docker** (owner; separate; not started). 
2. **BK-02/BK-02′** anti-enum after protected + owner. 
3. **Disposable real-DB e2e** 3 apps + OTP + concurrency + tenant (not production). 
4. **Fix `POST /lectures` `_showCreateLectureDialog`** add **time picker + `academicYearId`** + 
  `facultyId` selection (no time picker currently; `startTime=now+2h`; `facultyId=user`). 
  *Dependencies: model; conflict.* 
5. **External OTP/Google/OmniRoute/Resend** sandbox acceptance. 

**P1** 6. **Scheduling atomicity** `$transaction`+advisory lock+recheck+version + **`end>start`**; 
  **concurrent test.** 7. **`scheduleConflictReason` assistant (`FacultyCourse`) + student
  (`Enrollment`) + `academicLevelId` + `Room`** conflict. 8. **`SchedulingPeriod`/template** + remove
  hardcoded `timeSlots` + `_selectedAcademicYear` not relevant + `_scheduleWeekStart` align. 
9. **`academicYearId` on `PATCH reschedule`?** decide; currently preserved. 

**P2** 10. **`Lecturer`/`TeachingAssistant` role** + per-course role + history + authorization + 
  `isCourseLead`. 11. **Role-matrix + audit** `updateCourseFacultyPermissions`. 

**P3** 12. **Microsoft Teams `MeetingProvider.TEAMS` + Graph attendance** `OnlineMeetingAttendance`
  + `attendanceReport` + `attendanceRecords` + join/leave + seconds + identity + reconciliation +
  `UNVERIFIED/VERIFIED/REVIEW_REQUIRED/NO_TEAMS_RECORD` + retry + Entra/Application Access Policy
  (external; separate). 13. **`meetingUrl` access** (enrollment + no external auto + signing +
  `@IsSafeHttpsUrl` not ACL). 14. **Native Teams embedding vs ACS** study + implement if chosen. 
15. **"السؤال السابق"** define + implement (F0). 

**P4** 16. **Offline attendance**: durable local + `SyncQueue` + `Pending/Synced/Rejected/Review` +
  idempotency + `P2002`/`alreadyCheckedIn` + retry + conflict + reconciliation + `UNVERIFIED` +
  no local confirmed + app restart/device + admin unsynced (no inter-device). 

**P5** 17. **File/Recording durability**: app/R2/S3 + signed URLs + ACL + tenant + delete + version +
  `uploadedBy` + `recordingStorageKey` + knowledge indexing. 

**P6** 18. **CGPA + grading**: owner policy + `GradingScale` + year-scope `overallGpa`→`GPA`+`CGPA`
  + historical import + credit + documented base. 

**P7** 19. **Per-session** list + revoke + `tokenVersion` policy. 20. **Stable institutional email +
  separate personal** + admin-only + audit + protected. 

### Acceptance criteria per task (generic; required)
- Root cause + source trace (UI→...→DB→UI). 
- Smallest fix; no unrelated; preserve existing + REPAIR-001/002/003 + F-12. 
- Backend authoritative; `@IsSafeHttpsUrl` not bypassed; tenant `institutionId` JWT; `@Roles`; 
  `@IsNotEmpty`; `@forbidNonWhitelisted`; no `.env`; no fake success; no client-only. 
- `@IsOptional` preserved where compatible. 
- Regression tests (focused + broader + backend + `flutter analyze`+`flutter test`+`npm test`+`npm
  run build`); passed/skipped/not-executed separated. 
- `academicYearId` actual `AcademicYear.id`,tenant,not label,optional,no invented. 
- **Teams/Graph not assume; no real Microsoft; no paid; external `REQUIRES EXTERNAL`.** 
- **Offline not claim without physical test.** 
- **GPA no invented.** 
- **No production; no migration; no F-12; no forbidden Git.** 

## 9. Owner decisions required before execution

1. **F-12 protected governance + Docker** + protected `auth.service`/`users.controller` + `BK-02/
   BK-02′`. 
2. **`academicYearId` requiredness** (currently optional; no invented) + `academicYear` on
   `PATCH`/`Enrollment` + `isCurrent` policy. 
3. **"Batch" semantics** (`academicLevel` vs `POST/lectures/batch` vs new `Cohort`) + academicLevel
   conflict. 
4. **`Lecturer` vs `TeachingAssistant`** `Role` + per-course + `isCourseLead` + assistant scope +
   audit. 
5. **Concurrency** atomic + `PATCH reschedule` + no DB constraint. 
6. **Rooms** model + capacity + `expectedStudents` + building/floor/equipment. 
7. **Scheduling periods/templates** admin-defined weekly + manual `TimePicker` + hardcoded `timeSlots`
   removal + `_showCreateLectureDialog` times + `academicYear`. 
8. **`meetingUrl`/`recordingUrl` access** + `@IsSafeHttpsUrl` vs ACL + `meetingProvider`. 
9. **Microsoft Teams + Graph** Entra + `ApplicationAccessPolicy` + permissions + `meetingAttendees` +
   `NO_TEAMS_RECORD` + retry + `NO_TEAMS_RECORD`≠absent + `academicYear/dftp` config. 
10. **Teams embedding** (native vs `meeting apps` vs `ACS` vs external). 
11. **"السؤال السابق"** semantics + UI. 
12. **Offline attendance** local policy + idempotency + conflict + `UNVERIFIED` + `qrSecret` offline
    + no local confirmed + inter-device. 
13. **File/Recording durability** R2/S3 + signed-URL + ACL + `recordingStorageKey` + `CourseDocument`
    `faculty/student` + knowledge indexing. 
14. **GPA/CGPA** scale + weighting + credit + passing + rounding + `overallGpa`→`GPA`/`CGPA` + 
    historical import + base + `README`. 
15. **Institutional/personal email** stable institution email + admin-only + protected + `BK-02`. 
16. **Per-session**. 17. **Stale docs**. 

## 10. توصية بأول مهمة تنفيذية بعد التدقيق

Given **REPAIR-001/002/003 done** and **F-12 already separate**, recommend **NOT** reopening. 

**Recommended first implementation task:** 
**`POST /lectures` single-create UX integrity`** — `faculty_lectures_screen._showCreateLectureDialog`
+ `AdminLectureNotifier.createLecture` + `CreateLectureDto`. **Currently `startTime=now+2h,endTime=
now+4h` no `TimePicker`, `academicYearId` optional but no UI, `facultyId=user`, no `department/level`.**
**Smallest independently verifiable**: add **manual `TimePicker`/editable start+end** + **`academicYearId`
(actual id from `GET /academic-years`)** (REPAIR-003 backend ready), pass through provider; `end>start`;
tenant; conflict; test **actual payload** + `flutter test`+`npm test`+`npm run build`. 
**OR**, if scheduling completeness prioritized: **atomic concurrency** (`$transaction`+lock) **OR**
**`scheduleConflictReason` assistant+student+academicLevel**. 
**OR** (if P0 identity): **BK-02/BK-02′ after F-12+protected.** 

**Do NOT** start Microsoft Teams/Graph, offline sync, CGPA, `Lecturer/TA`, Rooms, or F-12 as "first"
without owner decisions + external sandbox. **No reopening closed repairs.** 

## 11. Closure / preservation

- **Only `docs/TASK_1A_JEASR_ARCHITECTURE_DEPENDENCY_AUDIT_20261201.md` added. No source changed.**
- Branch `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status --porcelain` 
  **272→272 normal / +1 `untracked-files=all`; staged 0.** `.env` not read. 
- **No external service; no real Microsoft; no paid; no DB; no migration; no Docker; no F-12; no
  protected; no manifest; no history op; no overwrite.** 
- **REPAIR-001/002/003 + QR + hourly + `academicYearId` + `PD-01` + `email.service` + F-12 findings
  preserved.** 
- Facts (source) vs tested vs live-DB vs physical vs external separated. **`TEST NOT EXECUTED`**
  not claimed. 

## STOP
Additive report only. **Do not begin TASK 1B.** Waiting owner review + first repair approval. 
