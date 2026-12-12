# JEASR REPAIR-001 — CENTRAL SCHEDULING ACADEMIC YEAR INTEGRITY (2026-12-01)

> **Standing owner authorization.** Smallest correct end-to-end fix; no unrelated refactor; no QR
> change; no hourly-scheduling change; no PD-01; no F-12; no F-12 manifest/protected/hash change;
> no security-hardening; no production DB/real-user data/deploy/DNS/TLS/infra; no paid call; no
> `.env`/secret read; no production/shared resource; no destructive Git (reset/clean/stash/checkout/
> switch/restore/rebase/cherry-pick/stage/commit/history); no overwrite. 

## 1. Initial Git baseline

- **Root** `C:\jeasr_App\jeasr`. 
- **Branch** `feature/institution-account-flow`. 
- **HEAD** `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 
- Fresh `git status --porcelain` at start = **`270`**; **staged `0`**; no pre-existing file
  inspected-and-overwritten. (Not assuming prior audit counts.) `.env` not read. 

## 2. Investigation — complete trace + root cause

**Selected academic year in UI → … → persisted `Lecture.academicYearId`.**

Before change, `apps/mobile/lib/features/admin/presentation/admin_central_scheduling_screen.dart`
`AdminCentralSchedulingScreen`:
- `String _selectedAcademicYear = '2026/2027 - الفصل الدراسي الأول'` (**display-only label**). 
- `final List<String> _academicYears = ['2026/2027 - الفصل الدراسي الأول','…الثاني','…الصيفي']`
  (**hardcoded labels**; no `id`; no `isCurrent`). 
- `_loadPrismaMetadata` `GET /departments`,`GET /academic-levels`,`GET /institution-admin/courses`,
  `GET /institution-admin/faculty`. **Did NOT `GET /academic-years`.** 
- Step 1 `DropdownButtonFormField<String>` `value==child==label`, `initialValue=_selectedAcademicYear`,
  `onChanged` set `_selectedAcademicYear`. **No `_selectedAcademicYearId`.** 
- `_saveGeneratedScheduleToBackend` `POST /lectures/batch` body `lecturesToBatch`: `title`,
  `courseId`,`facultyId`,`facultyName`,`type`,`startTime`,`endTime`,`locationName`,
  `departmentId`,`academicLevelId`. **`academicYearId` OMITTED.** 

**No provider/notifier in between** (screen calls `ref.read(apiClientProvider).post` directly;
`_generatedSchedule` local state; `_generateScheduleWithConflictSolver` `POST
/lectures/generate-schedule`, proposed slots only; `_scheduleWeekStart`; `_dateForSlot`/
`_endForSlot`; **`_scheduleWeekStart` NOT the academic year**; `_selectedAcademicYear` not passed
to generate either). 

**Backend contract (unchanged, already supports):** `apps/backend/src/modules/lecture/dto/
schedule-generation.dto.ts` `BatchCreateLectureItemDto.academicYearId?: string` `@IsOptional
@IsString @IsNotEmpty @MaxLength(128)`; `BatchCreateLecturesDto`; controller `@Post('batch')
@Roles(ADMIN)` `batchCreateLectures`. Service `batchCreateLectures`: 
`referenceChecks` includes `[item.academicYearId,'academicYear']`, filter `!!id`; 
`academicYear.findFirst({where:{id, institutionId}, select:{id:true}})` **tenant re-validation**;
`prisma.lecture.create data.academicYearId = item.academicYearId`. `apps/backend/prisma/schema.prisma`
`model Lecture { academicYearId String? … academicYear AcademicYear? @relation(fields:[academicYearId],
references:[id],onDelete:SetNull) }`; `model AcademicYear { id,name,startDate,endDate,isCurrent,
institutionId, … @@unique([institutionId,name]) }`. `GET /academic-years @JwtAuthGuard findAll(
institutionId)`. **`academicYearId` optional** (`null` when omitted). 

**Other scheduling workflows:** `PATCH /lectures/:id/reschedule` `RescheduleLectureDto`
(start/end/location only; doesn't change academicYearId; **not touched**); hourly `POST
/lectures/batch` adds `academicLevelId` but **not** `academicYearId` in `faculty_lectures_screen`
(**hourly scheduling NOT modified per boundary; noted as remaining limitation**); `faculty_lectures`
hourly `_hourlyItems`. `POST /lectures/generate-schedule` proposes `dayOfWeek/startTime/endTime`;
`_saveGeneratedScheduleToBackend` then `POST /lectures/batch`. 

**Classification: CONFIRMED DEFECT.** `academicYearId` omitted; `_selectedAcademicYear` display-only;
no real `AcademicYear.id` source in UI. `_selectedLevelId`→`academicLevelId`, `_selectedDepartmentId`
→`departmentId`, institution `institutionId` from JWT remain intact. **Not** "wrong year selected"
(selection couldn't choose a real year; no id); it was **not associated at all**. 

## 3. Fix (smallest correct end-to-end)

**Frontend `apps/mobile/lib/features/admin/presentation/admin_central_scheduling_screen.dart`:**
- Replace hardcoded `_selectedAcademicYear` label + `List<String> _academicYears` with real
  tenant-scoped `_academicYears` (`List<Map<String,dynamic>>`) from `GET /academic-years`; 
  `_selectedAcademicYearId` (actual `AcademicYear.id`) + `_selectedAcademicYearName`. 
- `_loadPrismaMetadata` fetches `/academic-years`, maps `id`/`name`/`isCurrent`, defaults
  `_selectedAcademicYearId` to `isCurrent==true` else first. 
- Step-1 dropdown `value=y['id']`, child `name`, `onChanged` sets id+name. 
- `_saveGeneratedScheduleToBackend` adds **`academicYearId: _selectedAcademicYearId`** (via pure
  `applyAcademicYearId`, **omitted only when null**); **not** display label; not client-only
  filtering; backend re-validates. 
- Pure `@visibleForTesting`-style top-level `applyAcademicYearId(lectures, academicYearId)`. 

**Backend:** **no change.** Existing `BatchCreateLectureItemDto.academicYearId` + `batchCreateLectures`
already validate `academicYear` tenant + persist `academicYearId`. **No schema/migration/API change.**
`@IsOptional` preserved → backward compatible when omitted. 

## 4. Files changed + reason

| File | Change | Reason |
| --- | --- | --- |
| `apps/mobile/.../admin_central_scheduling_screen.dart` | real `_academicYears` from `/academic-years`; `_selectedAcademicYearId`/`_selectedAcademicYearName`; dropdown id; `applyAcademicYearId`; `academicYearId` in `POST /lectures/batch`; `applyAcademicYearId` helper | fix omission; use real id not label; no backend contract change |
| `apps/mobile/test/repair_001_academic_year_test.dart` | **new** `applyAcademicYearId` tests | frontend regression |
| `apps/backend/src/modules/lecture/lecture.service.spec.ts` | **+3** `batchCreateLectures` `academicYearId` tests | backend regression |
| `docs/REPAIR_001_CENTRAL_SCHEDULING_ACADEMIC_YEAR_ID_20261201.md` | **new** report | deliverable |

**Not changed:** QR scanner, `qr_scanner_*`, `lecture_provider`, `hourly_*`, `faculty_lectures_screen`,
`admin_lecture_provider`, `PATCH /lectures/:id/reschedule`, `POST /lectures/generate-schedule`,
`BatchCreateLectureItemDto`, `lecture.service.ts`, `schema.prisma`, `auth.service.ts`,
`users.controller.ts`, F-12 manifest, protected, `.env`, backend `lecture.service.ts`. 

## 5. Tests added + results (executed)

**Frontend regression `apps/mobile/test/repair_001_academic_year_test.dart` (4):** injects actual
`academicYearId` into every item; preserves other fields; omits when null (backward compat); does
not mutate input. 
**Backend regression `lecture.service.spec.ts` (+3):** 
1. `batch persists a tenant-valid academicYearId` — `academicYear.findFirst({where:{id,institutionId:
   'tenant-a'},select:{id:true}})` + `lecture.create data.academicYearId==='ay-1'`; 
2. `batch rejects an invalid/cross-tenant academicYearId` — `academicYear.findFirst→null` →
   `BadRequestException`, `lecture.create` not called; 
3. `batch still works when academicYearId is omitted` — `academicYear.findFirst` not called; 
   `academicYearId` null/unset. 

### Executed + passed
```
apps/mobile: flutter analyze --no-pub                                 # No issues found!
apps/mobile: flutter test --no-pub test/repair_001_academic_year_test.dart  # 4/4
apps/mobile: flutter test --no-pub                                    # 115/115 passed (111+4)
apps/backend: npx jest --runInBand src/modules/lecture/lecture.service.spec.ts  # 15/15 (12+3)
apps/backend: npx jest --runInBand                                    # 47 passed+10 skipped suites; 432 passed+37 skipped=469 (466+3)
apps/backend: npm run build                                           # build_exit=0
```

### Skipped
- DB-backed `*.database.spec.ts` **`describe.skip`** without `TEST_DATABASE_URL→localhost/jeasr_test`;
  **10 skipped suites / 37 skipped tests** in backend full run. Not failures; not run. 

### Not executed
- **No live DB**; no disposable PostgreSQL; no migration; no `verify:schema-sync`; no F-12; no
  external provider; no production; no physical device; no paid call. `@IsOptional`+tenant check
  verified via **mocked Prisma**; real DB persistence **not run**. 

## 6. Remaining limitations

- **Not verified against a real database** (no disposable/prod; no migration); `AcademicYear`
  persisted relationship proven via source + mocked Prisma; real `GET /academic-years` runtime not
  hit; `isCurrent` default not runtime-verified. 
- `academicYearId` remains **`@IsOptional`**: if no tenant `AcademicYear` exists/selected, it's
  omitted/`null` (no new requirement introduced; no invented relationship; backend doesn't require). 
- **Hourly scheduling `faculty_lectures_screen` `POST /lectures/batch` still doesn't send
  `academicYearId`** — **not modified per strict boundary** ("do not modify hourly scheduling");
  separate later task if desired. 
- `_selectedAcademicYearId` uses `_scheduleWeekStart` (next Sunday) independently; year *selection*
  doesn't recompute week; no institution timezone added. 
- **Concurrency/atomicity** `PATCH reschedule` + `POST /lectures/batch`, no academicLevel conflict,
  timezone local-vs-UTC, etc. — **pre-existing; not in scope; not changed.** 
- **`academicYearId` tenant validation relies on backend; client value not trusted.** 
- PD-01 untouched; BK-02 untouched; F-12 untouched. 

## 7. Preservation

- **Before porcelain `270`; after `271`**; **staged `0`**; branch + HEAD unchanged
  (`feature/institution-account-flow` / `b7a94024…f36f0e3`). **No pre-existing file overwritten**;
  no user work lost; no deletion; no rename; `.env` not read/modified. **Only REPAIR-001 changes +
  this additive report.** No `git diff` against user work performed destructively. 
- **No forbidden Git op; no F-12; no protected; no manifest; no production/DB/migration; no external;
  no paid; no QR; no hourly change; no PD-01.** 

## STOP

REPAIR-001 complete. Not beginning next repair automatically. 
