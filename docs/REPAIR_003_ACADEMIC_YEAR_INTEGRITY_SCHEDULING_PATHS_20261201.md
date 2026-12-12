# JEASR REPAIR-003 — ACADEMIC YEAR INTEGRITY ACROSS SCHEDULING PATHS (2026-12-01)

> **Standing owner authorization.** No QR change; no REPAIR-002 change; no hourly snapping/duration/
> resizing/conflict/scheduling-algorithm change; no concurrency/atomicity; no academic-level conflict;
> no timezone/DST change; no F-12; no manifest/protected; no protected-file hash; no `.env`/secret;
> no production DB/real-user data/migration/deploy/infra; no external/paid; no destructive Git
> (reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/stage/commit/history); no overwrite.

## 1. Fresh Git baseline + final

- **Root** `C:\jeasr_App\jeasr`; **branch** `feature/institution-account-flow`; **HEAD**
  `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 
- **Before** porcelain `272`; **after** `272` (normal `git status --porcelain`; `docs/` `?? docs/`;
  **+1 report inside untracked `docs/`**; `--untracked-files=all` +1); **staged `0`**; no
  pre-existing overwritten; no deletion/rename; **REPAIR-001 + REPAIR-002 preserved**; `.env` not
  read. 

## 2. COMPLETE SCHEDULING-PATH INVENTORY (read-only trace; then minimal fix)

Trace: UI screen/selection → provider/state → API client + DTO → backend controller → service →
tenant check → Prisma write → response → UI refresh. **Distinguish lecture CREATION vs RESCHEDULING
vs read-only.** 

| Path | Screen | Creation/reschedule | Academic-year source + ID | API + DTO | Tenant | Prisma `academicYearId` | Refresh | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **A. Central scheduling `/central-scheduling`** `AdminCentralSchedulingScreen._saveGeneratedScheduleToBackend` | step1 `_selectedAcademicYearId` (REPAIR-001 real `AcademicYear.id` from `GET /academic-years`, `isCurrent` default, name separate) | **CREATION (batch)** | **sends `academicYearId`** (`applyAcademicYearId`, omitted only null) | `POST /lectures/batch` `BatchCreateLecturesDto` `@Roles(ADMIN)`, `BatchCreateLectureItemDto.academicYearId?` | `batchCreateLectures` `academicYear.findFirst({id,institutionId})` + `@IsNotEmpty` + `@MaxLength128` | `academicYearId: item.academicYearId` | re-post→snackbar; `_conflictsList` gate | **OK (REPAIR-001)**; not modified |
| **B. Hourly scheduling** `faculty_lectures_screen` `HourlyScheduler` + `hourly_*` `_hourlyItems` | reuses existing `LectureModel` (no year picker; `_weekStart`) | **RESCHEDULING (not creation)** | existing persisted `academicYearId`; **not changed**; no label/ID re-sent | **`PATCH /lectures/:id/reschedule`** `RescheduleLectureDto` (`startTime`,`endTime`,`locationName?`; **no `academicYearId`; no `forbidNonWhitelisted` issue**) | `rescheduleLecture` `institutionId` JWT + `assertStaff`+`assertCourse` + `excludeLectureId` + conflict | `update` **only** `startTime/endTime/locationName`; **`academicYearId` PRESERVED; not omitted; not nulled** | `fetchLectures` on success + `fetchLectures` rollback; `_rescheduling` no-duplicate | **Not a broken `POST /lectures/batch`; hourly `PATCH`. Not modified.** (`conflictingIds` empty.) |
| **B2. Weekday drag** `faculty_lectures_screen._buildRescheduleDropTargets` | `_nextWeekdayAt` | RESCHEDULING | preserves `academicYearId` | `PATCH .../reschedule` | as B | preserved | `fetchLectures` | OK; not modified |
| **C. Hourly-adjacent `POST /lectures/batch`** | `POST /lectures/batch` consumers | CREATION(batch) | only **A** uses it in mobile | see A | see A | see A | see A | **only A**; not hourly |
| **D. Single lecture `POST /lectures`** `faculty_lectures_screen._showCreateLectureDialog` → `AdminLectureNotifier.createLecture` | dialog (title/course/type/location/start/end; **no year picker**) | **CREATION (single)** | no UI selection; `academicYearId` optional | `POST /lectures` **`CreateLectureDto`** `@Roles(FACULTY,ADMIN)`,`@IsOptional...` (now `academicYearId?`) | `assertCourseAccess` + **`academicYear.findFirst({id,institutionId})`** | `academicYearId` set when provided; else null | `fetchLectures`+`loadEngagements` | **`createLecture` had NO `academicYearId`. NOW supported+persisted (REPAIR-003).** |
| **E. `PATCH /lectures/:id` / `:id/meeting` / `:id/status` / `:id/upload-recording` / `:id/recording`** | `faculty_lectures_screen` | UPDATE/RESCHEDULE | no year field | no `academicYearId` | tenant+staff | not changed | `fetchLectures` | not creation; year preserved; not modified |
| **F. `POST /lectures/generate-schedule`** `admin_central_scheduling` → then **A** | `_selectedAcademicYear` (not sent to generate) | generates proposed slots only; **persistence via A `POST /lectures/batch`** which sends `academicYearId` | `GenerateScheduleDto` no year; proposal `dayOfWeek/HH:mm`; `SCHEDULE_REFERENCE_SUNDAY` | no direct write | n/a | applied at **A** | **A** | `_selectedAcademicYear` not passed to generate (not needed; selected id used at save). not modified |
| **G. `PATCH /lectures/:id/reschedule` (`RescheduleLectureDto`)** hourly/weekday | B | RESCHEDULING | no `academicYearId` | `RescheduleLectureDto`; no `forbidNonWhitelisted` addition | `institutionId` | `update` start/end/location only | fetch + rollback | **not adding year change; not scheduling algorithm**; not modified |
| **H. Backend `createLecture` `POST /lectures`** | D | CREATION | `dto.academicYearId?` | `CreateLectureDto` | `institutionId`+`academicYear` | now persisted | `lectureEngagement.create` + return | **fixed D** |

**Other relevant paths checked:** `faculty_lectures_screen` `POST`/`PATCH`/`DELETE`; `admin_central`
`/lectures`,`/lectures/generate-schedule`,`/lectures/batch`; no other `POST /lectures/batch`; no
`faculty` separate batch; `hourly` `PATCH`; `admin_lecture_provider`. 

## 3. Root-cause verification (findings)

- **`POST /lectures/batch` (`BatchCreateLectureItemDto`):** supports optional `academicYearId`;
  tenant re-validate; persisted. **Central `A` omits→now sends (REPAIR-001).** **`academicYearId`
  optional; nullable `Lecture.academicYearId`; existing records may legitimately be null.** 
- **Known finding corrected:** **hourly scheduling does NOT `POST /lectures/batch`.** It is
  `PATCH /lectures/:id/reschedule`. Therefore hourly `POST /lectures/batch` omission (reported in
  REPAIR-001/Task-0 text) **does not exist in current code.** Hourly rescheduling **preserves**
  `academicYearId`. **No hourly change made (also strict boundary).** 
- **Confirmed remaining defect fixed (REPAIR-003): single lecture creation `POST /lectures`.**
  `CreateLectureDto` had no `academicYearId`; `createLecture` didn't validate/persist; with
  `ValidationPipe.forbidNonWhitelisted`, a client `academicYearId` would be **rejected**; lecture
  created with null year. **Add optional `academicYearId`, tenant-validate, persist.** No schema
  change (`Lecture.academicYearId` already `String?`). 
- **`academicYearId` is NOT sent as label/name; no hardcoded years/IDs; no silent default year.**
  `_selectedAcademicYearName` separate. `isCurrent` only chooses default in central (existing
  pattern); still sends `id`. `_scheduleWeekStart` separate from year. `_selectedAcademicYearId`
  retained through generate→save (not reset). 
- **Tenant:** backend `institutionId` from JWT; `academicYear.findFirst institutionId`; no client
  trust; `@forbidNonWhitelisted`; `@IsNotEmpty`. `BatchCreateLectureItemDto` + `CreateLectureDto`.
  No auth weakened. 
- **Optional:** `academicYearId` optional on `POST /lectures/batch`, `POST /lectures`,
  `PATCH /lectures`; `PATCH reschedule` doesn't require; `BatchCreateLectureItemDto` `@IsOptional`;
  `Lecture.academicYearId?`. No workflow invents a year. **Faculty single-create has no year
  selection → optional, documented; not a fabricated selection.** 

## 4. Files changed + reason

| File | Change |
| --- | --- |
| `apps/backend/src/modules/lecture/dto/lecture.dto.ts` | `CreateLectureDto.academicYearId?` `@IsOptional @IsString @IsNotEmpty @MaxLength128` |
| `apps/backend/src/modules/lecture/lecture.service.ts` | `createLecture`: validate `academicYear.findFirst({id,institutionId})` + `BadRequest`, persist `academicYearId` when provided; no scheduling-algorithm/conflict change |
| `apps/backend/src/modules/lecture/lecture.service.spec.ts` | **+3** `POST /lectures` `academicYearId` tests |
| `apps/mobile/lib/features/admin/providers/admin_lecture_provider.dart` | `createLecture(..., academicYearId?)`; `'academicYearId': ?academicYearId` in `POST /lectures` (optional; not label; not hourly) |
| `docs/REPAIR_003_ACADEMIC_YEAR_INTEGRITY_SCHEDULING_PATHS_20261201.md` | **new** report |

**Not changed:** `admin_central_scheduling_screen.dart`, `hourly_scheduling.dart`,
`hourly_scheduler.dart`, `faculty_lectures_screen.dart`, `PATCH /lectures/:id/reschedule`,
`RescheduleLectureDto`, `BatchCreateLectureItemDto`, `POST /lectures/generate-schedule`, `POST
/lectures/batch` impl, `batchCreateLectures`, `schema.prisma`, QR, REPAIR-001, REPAIR-002,
`email.service.ts`, `auth.service.ts`, `users.controller.ts`, F-12, `.env`. 

## 5. Tests added + results (executed; not claiming unexecuted)

**+3 `lecture.service.spec.ts`:** `POST /lectures` persists tenant-valid `academicYearId` +
`academicYear.findFirst`; rejects invalid/cross-tenant `academicYearId` + `lecture.create` not
called; omitted→not called/null. 
**Actual request payload + backend tested** (provider adds field; backend validates+persists).
**Existing `applyAcademicYearId` (REPAIR-001) + `hourly_*` tests unchanged + passing.** 

### Executed + passed
```
apps/backend: npx jest --runInBand src/modules/lecture/lecture.service.spec.ts   # 18/18 (15+3)
apps/backend: npx jest --runInBand                                              # 48+10 / 441+37 = 478 (475+3)
apps/backend: npm run build                                                     # build_exit=0
apps/mobile:  flutter analyze --no-pub                                          # No issues found!
apps/mobile:  flutter test --no-pub                                             # 115/115 passed
```
**Focused scheduling existing:** `lecture.service.spec` (conflict faculty/room/same-batch/tenant,
reschedule, batch, REPAIR-001 +3); mobile `hourly_scheduling_test`,`repair_001_academic_year_test`,
`mobile_remediation`. 

### Skipped
- backend `*.database.spec.ts` `describe.skip` w/o `TEST_DATABASE_URL→localhost/jeasr_test`;
  `10` skipped suites/`37` skipped. Not run; not passing. 

### Not executed
- no live DB; no disposable PostgreSQL; no migration; no production; no external; no paid; no F-12;
  no `.env`. Real `AcademicYear` runtime + `forbidNonWhitelisted` integration not run on live DB
  (mocked + source + `npm run build`). 

## 6. Paths intentionally left optional + why

- **`academicYearId` optional everywhere** (`POST /lectures/batch`,`POST /lectures`,`PATCH...`;
  `Lecture.academicYearId?`; schema). Omitted → `null`, no fabricated default; backend backward
  compatible; callers without academic-year context still work. 
- **`PATCH /lectures/:id/reschedule` does not accept/change `academicYearId`.** Rescheduling ≠
  creation; preserves existing year; no year reassignment in scope. 
- **Faculty single-create (`POST /lectures`) has no academic-year picker by design**; `academicYearId`
  optional + `createLecture(..., academicYearId?)` ready; no invented selection. 
- **`POST /lectures/generate-schedule` doesn't carry year**; selected id applied at `POST
  /lectures/batch`. 

## 7. Remaining limitations

- No real-DB runtime; tenant + persistence proven source + mocked Prisma + `npm run build`. 
- **No hourly `POST /lectures/batch`** exists; premise corrected. Hourly unchanged. 
- Central scheduling academic-year = selected year id; **not** independently syncing week-start; no
  timezone/DST change. `_selectedAcademicYearName` display. 
- **Not addressed (out of scope):** concurrency/atomicity, academicLevel conflict, timezone, hourly
  snapping/duration/resize, scheduling algorithm, `PATCH reschedule` atomicity. 
- F-12 drift unchanged; protected untouched; `email.service` etc. untouched. 

## 8. Preservation

Branch + HEAD unchanged; **staged 0**; `.env` not read; no protected/manifest; no forbidden Git; no
overwrite; no production/DB/migration; no external/paid; **REPAIR-001 + REPAIR-002 intact; QR intact;
hourly intact.** `git status --porcelain` **272→272 (normal; `docs/` `?? docs/`; +1 report inside untracked `docs/`)**; `--untracked-files=all` +1. 

## STOP

REPAIR-003 complete. Not starting another repair. 
