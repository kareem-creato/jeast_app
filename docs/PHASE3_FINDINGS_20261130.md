# JEASR — PHASE 3 FINDINGS: Hour-Level Drag Scheduling (2026-11-30)

> Produced **before** implementation, per Phase-3 requirement §2. Investigation-only snapshot;
> no source changed to produce this. No `.env`/secrets read; no protected/F-12/`.env`/manifest
> changes; no DB/migration/production access; no stage/commit/reset/clean/stash/checkout/restore/
> rebase/cherry-pick.

## 0. Preflight baseline (read-only)

- Root `C:/jeasr_App/jeasr`; branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- Git porcelain `267` total; **staged `0`**; modified `185`; untracked `82`. All pre-existing user work preserved; nothing overwritten; no forbidden Git op. (`267` = `259` pre-Phase-1 + Phase-1 docs + Phase-2 additions; verified intact.)
- `apps/backend/.env` **not** read/printed/modified; `apps/backend/scripts/f12-protected-manifest.json` not modified; `auth.service.ts`/`users.controller.ts` not modified. **F-12 not started.**
- Existing modifications/untracked captured; only additive changes in Phase 3.

## 1. Trace of complete scheduling flow

**Flutter**
- `apps/mobile/lib/features/admin/presentation/admin_central_scheduling_screen.dart` — `AdminCentralSchedulingScreen` ("الجدولة المركزية"). 5-step `Stepper` → `POST /lectures/generate-schedule` (`timeSlots`, **`dayOfWeek`, `startTime`, `endTime` `HH:mm`**) → table `DataTable` → `_saveGeneratedScheduleToBackend` `POST /lectures/batch`. **No hourly timeline; no drag-rescheduling here.** `_dateForSlot`/`_endForSlot` build **local** `DateTime`, `toIso8601String()`. `_scheduleWeekStart` next Sunday; `_dayIndex`. `_endForSlot` adds 1 day if `end<=start`.
- `apps/mobile/lib/features/admin/presentation/faculty_lectures_screen.dart` — `FacultyLecturesScreen`. **Existing drag-and-drop**: `LongPressDraggable<String>(data: lecture.id)` + `DragTarget<String>` `_buildRescheduleDropTargets`, **weekday-only** targets (`_nextWeekdayAt(original, weekday)`, keeps local `hour/minute`, `DateTime.local`, no UTC normalization at this site). `_nextWeekdayAt(original, weekday)`. `_weekStart`. Calls `AdminLectureNotifier.rescheduleLectureDragDrop`. **No hour-level; no resizing; no scroll-preserving drag; no explicit invalid-drop feedback; no in-flight lock.**
- `apps/mobile/lib/features/admin/providers/admin_lecture_provider.dart` — `rescheduleLectureDragDrop`: `GET /lectures/:id`, `DateTime.tryParse`, `duration = end-start`, `PATCH /lectures/:id/reschedule {startTime: newDate.toUtc().toIso8601String(), endTime: (newDate+duration).toUtc().toIso8601String()}`, then `lectureProvider.fetchLectures()`; `isProcessing`; `sanitizeApiError`. **No explicit local rollback call;** nothing optimistically mutates `lectureProvider`, so on error original remains (not re-fetched). **No concurrent-submission guard;** `isProcessing` set but not checked to reject re-entry. `lectureProvider` separate.
- Schedule models/serialization: `LectureModel` (`startTime`,`endTime` strings; `DateTime.parse`; no `academicLevelId`/`departmentId`/`academicYearId`; `type`,`locationName`,`facultyId`,`courseId`,`institutionId`). `ScheduledSlot` (central scheduler: `day`,`dayOfWeek`,`timeSlot`,`startTime`,`endTime` `HH:mm`,`hasConflict`). Backend returns `startTime`/`endTime`.

**Backend** (`apps/backend`, NestJS + Prisma PostgreSQL)
- `lecture.controller.ts`: `@Patch(':id/reschedule')` `@Roles(FACULTY,ADMIN)` `RescheduleLectureDto`; `@Post('batch')` `@Roles(ADMIN)` `BatchCreateLecturesDto`; `@Post('generate-schedule')`; `@Post('check-in')`; `GET /lectures`. 
- `dto/schedule-generation.dto.ts`: `RescheduleLectureDto` (`@IsDateString` `startTime?`,`endTime?`,`locationName?` `MaxLength 200`); `BatchCreateLectureItemDto` (`@IsDateString` `startTime`,`endTime`, `title`,`courseId`,`facultyId`,`facultyName`,`type`,`locationName?`,`meetingUrl?@IsSafeHttpsUrl`,`departmentId?`,`academicLevelId?`,`academicYearId?`); `BatchCreateLecturesDto` `@ArrayMinSize(1)@ArrayMaxSize(200)@ValidateNested`. `ScheduleGenerationTimeSlotDto` `dayOfWeek`,`HH:mm` `startTime`/`endTime`. 
- `dto/lecture.dto.ts`: `CreateLectureDto` `@IsDateString startTime/endTime`, etc.
- `lecture.service.ts` `rescheduleLecture`: tenant `institutionId` from JWT (not client); `assertStaffLectureAccess`; `assertCourseAccess`; reject no-change; `new Date(dto...)`, reject NaN, **`end <= start` reject** (no zero-duration; no explicit min duration); `locationName`; `assertNoScheduleConflicts(... excludeLectureId)`; `prisma.lecture.update`. **NOT wrapped in `$transaction`; no `pg_advisory_xact_lock`; no optimistic version/ETag; no concurrent re-check.** 
- `batchCreateLectures`: tenant ref checks (course/faculty/department/academicLevel/academicYear `institutionId`); **`$transaction`**; per-row `assertNoScheduleConflicts(... client: tx)` incl earlier rows in same transaction (`batch-pending-N`); `end` ordering via `assertNoScheduleConflicts`. **No serializable isolation; no advisory lock.** 
- `assertNoScheduleConflicts` + `scheduleConflictReason`: `rangesOverlap` `start < candidateEnd && end > candidateStart`; reject `end<=start`; `ScheduleConflictCandidate` {id,label,facultyId,facultyName,type,start,end,locationName}; **conflicts = same `facultyId` OR (`IN_PERSON` + same `locationName`)**. `loadPersistedConflictCandidates` tenant `institutionId`, `facultyId in`, room `IN_PERSON`+`locationName`, `excludeLectureId`. `scheduleConflictReason` skips same id. `generateSchedule` uses same validator + `persistedCandidateInReferenceWeek`. 
- `slotToReferenceDate` `SCHEDULE_REFERENCE_SUNDAY='2026-01-04T00:00:00.000Z'`, `setUTCHours`, validates `HH`0-23 `MM`0-59. 

**Database** `prisma/schema.prisma` `model Lecture`: `startTime DateTime`, `endTime DateTime`, `locationName?`, `courseId`,`facultyId`,`type`,`status`,`departmentId?`,`academicLevelId?`,`academicYearId?`,`institutionId`, `@@index([institutionId,startTime,endTime])`. **No `version`, no `updatedAt` optimistic token used for scheduling, no DB exclusion constraint on overlap**, no batch-cohort overlap constraint. No migration added. 

## 2. Does the data model support precise start/end times or only dates/periods?

**Precise `DateTime` start + end.** `Lecture.startTime/endTime` are Prisma `DateTime`; DTOs `@IsDateString`; reschedule computes `new Date(...)`, validates `end>start`, no arbitrary duration cap. The **only** "period" concept is `ScheduleGenerationTimeSlotDto` (`dayOfWeek`+`HH:mm` range, default 2h) for `generate-schedule`, and mobile `ScheduledSlot`. Visual hourly slots are UI-level; backend persists **exact** `startTime`/`endTime`, not just hours/dates. Existing drag preserves `duration`; it does not currently snap to hours. **No arbitrary interval/duration limit exists in business rules** (only `end>start`, `@IsDateString`, no max duration; `BatchCreateLectureItemDto` no duration bound). Therefore Phase-3 hour-level snapping is a UI/precision choice on top of an already-precise model; it does not require a schema/API change.

## 3. Conflict & integrity rules (current)

| Rule | Backend status | Evidence |
| --- | --- | --- |
| Faculty no overlap | **ENFORCED** (server-authoritative, tenant-scoped) | `scheduleConflictReason` `item.facultyId===candidate.facultyId` + `rangesOverlap` |
| Room no overlap | **ENFORCED** for `IN_PERSON` + equal `locationName` | `scheduleConflictReason`; online/no-location exempt |
| Same-batch within one submitted batch | **ENFORCED** for `POST /lectures/batch` (each row checked incl. earlier in tx) | `batchCreateLectures` `batch-pending-N` |
| Persisted conflicts server-side | **ENFORCED** `loadPersistedConflictCandidates` | `institutionId`, exclude self |
| Institution isolation | **ENFORCED** `institutionId` from JWT; tenant refs re-validated | `rescheduleLecture`,`batchCreateLectures`,`assertCourseAccess`,`assertStaffLectureAccess`; `PrismaService` tenant extension |
| Faculty authorization | `@Roles(FACULTY,ADMIN)` + `assertStaffLectureAccess` + `assertCourseAccess` | controller + service |
| Lecture constraints | `end>start`, not-NaN, not-no-change, `IN_PROGRESS`/status for attendance not scheduling | service |
| **Batch/cohort (academicLevel) no overlap** | **NOT currently enforced** in `scheduleConflictReason`; `ScheduleConflictCandidate` has no batch field; no DB constraint | source |
| **Concurrent updates** | `rescheduleLecture` **non-atomic**; `batchCreateLectures` tx but **not serializable** + no advisory lock; no version; two concurrent reschedules can both pass then both write → possible silent overwrite | source; no DB concurrency test run |
| Client conflict indicator | Phase-3 client preview only; **not** a security boundary | requirement §4 |

## 4. Timezone / date-time contract (current; do not silently change)

- **Storage `@db` timestamp Prisma `DateTime`, serialized ISO-8601.** Backend `new Date(iso)`, returns `toISOString()`. 
- **Flutter `DateTime.tryParse`; `toUtc().toIso8601String()`** on reschedule; `toIso8601String()` (local) on batch; `DateTime.parse`. 
- **No institution timezone field** in `Institution`; **no DST handling**; backend conflict projection uses **UTC** (`getUTCDay/getUTCHours`, `setUTCHours`, `SCHEDULE_REFERENCE_SUNDAY` UTC) and reference-week recurring comparison; persisted absolute `DateTime` compared in `rangesOverlap`. 
- Central scheduler builds **local** `DateTime`, saves `toIso8601String()` (no `.toUtc()`!). Weekday drag `_nextWeekdayAt` local then `toUtc`. **Inconsistent local vs UTC across two save paths.** 
- **Midnight / cross-day:** `end>start`; central `_endForSlot` +1 day if `end<=start`; `persistedCandidateInReferenceWeek` +1 day; cross-day allowed; no zero-duration. 
- **Contract is partially ambiguous** (no explicit institution TZ; UTC storage; local construction in central screen; UTC in drag). Phase 3 must **not silently change** it; hour-level implementation preserves the existing contract (`DateTime`→UTC ISO to `@IsDateString`, `end>start`, no TZ change). Ambiguity noted for owner.

## 5. Known limitations carried into Phase 3

- Existing drag = **weekday only**; needs hour-level. 
- No hourly timeline rendering; no resizing. 
- No explicit invalid-drop target feedback; `onWillAcceptWithDetails` always `true`. 
- No in-flight lock; no explicit rollback call; no duplicate-submission guard. 
- No scroll-state preservation guarantee. 
- **Batch-cohort conflict not enforced**; **reschedule not atomic/concurrency-safe** (not introducing DB changes in Phase 3; no migration; reporting gap + not silently changing contract; backend remains authoritative for what it does check). 
- No institution timezone; UTC vs local inconsistency. 
- `mobile` `LectureModel` lacks batch fields.

## 6. Phase-3 implementation plan (non-breaking)

Build hour-level **on top of existing** `PATCH /lectures/:id/reschedule` + `POST /lectures/batch`; **no backend schema/API change**; preserve `DateTime`→UTC ISO; `end>start`; no arbitrary duration cap (snap UI to 1h; preserve duration; optional resize snapped to 1h, `end>start`; no zero-duration); no institution TZ change. Add pure `HourlyScheduling` + `HourlyRescheduleController`; `HourlyScheduler` widget; reuse `rescheduleLectureDragDrop` (enhance with in-flight lock + rollback + re-fetch). Keep existing weekday drag. Backend authoritative. Client conflict preview non-authoritative. **Faculty/room/same-batch/tenant** rely on backend. **Batch-cohort + concurrency** documented gap; not silently changed; **no migration**. 

Stop: findings reported; proceeding with non-breaking hour-level implementation only.
