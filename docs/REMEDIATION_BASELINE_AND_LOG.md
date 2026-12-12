# JEASR Recovery / Remediation Baseline and Change Log

Created before any remediation edit in this mission. This file is new and does not replace or modify any pre-existing user artifact.

## 1. Baseline repository state

- Repository: `C:\jeasr_App\jeasr`
- Branch: `feature/institution-account-flow`
- HEAD: `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`
- `git status --porcelain=v1`: 125 entries
- Modified tracked files: 110
- Untracked entries: 15
- Diff stat at baseline: `110 files changed, 7225 insertions(+), 1902 deletions(-)`

## 2. Pre-existing untracked artifacts (must be preserved)

- `JEASR_CLEAN_RECOVERY_PREFLIGHT.md`
- `JEASR_MAIN_TEST_FORENSIC_DIAGNOSIS.md`
- `JEASR_MIGRATION_FORENSIC_REPORT.md`
- `JEASR_RUNTIME_TRIAGE_REPORT.md`
- `PROJECT_TECHNICAL_AUDIT.md`
- `apps/backend/JEASR_DATABASE_DIAGNOSIS.md`
- `apps/backend/JEASR_DATABASE_RECOVERY_PLAN.md`
- `apps/backend/check-db.cjs`
- `apps/backend/check-db.sql`
- `apps/backend/prisma/migrations/20261021170000_student_document_search/`
- `apps/backend/scripts/normalize-knowledge-chunks.ts`
- `apps/backend/src/modules/knowledge-base/student-search.database.spec.ts`
- `docs/` (contained `REPORT_2026-10-19.md` at baseline)
- `r_Appjeasr`
- `utput \`n========== IGNORE CHECK ==========`

## 3. Observed pre-existing work relevant to remediation

The 110 modified files are predominantly prior formatting/normalization work plus feature work already in progress. Relevant examples observed before this mission:

- `package.json`: added `maintenance:normalize-knowledge-chunks` script.
- `knowledge-base.controller.ts` / `knowledge-base.service.ts`: student document search endpoint, scope validation, grouped result parsing were already added.
- `student.service.ts`: still contains demo fallback and hardcoded academic values; only formatting changed.
- `lecture.controller.ts` / `lecture.service.ts`: mostly formatting; the known QR/passcode/delete/check-in defects remain.
- `jwt-auth.guard.ts`: `Public()` still does not set metadata.
- `tenancy.middleware.ts`: unverified decode/header/default tenant path remains; only formatting changed.
- `.env.example` contains `SELF_REGISTRATION_ENABLED` but no `GOOGLE_CLIENT_ID`, `NODE_ENV`, or distributed-rate-limit variables.

No file was reset, discarded, or replaced during baseline inspection.

## 4. Environment facts

- Node: v26.5.0
- npm: 12.2.3
- Flutter: available
- Docker: available (not used)
- No relevant `DATABASE_URL`, `TEST_DATABASE_URL`, `JWT_SECRET`, `OMNIROUTE_*`, SMTP, or similar environment variables were present in the shell environment at baseline. Values were not printed.

## 5. Ownership / change discipline

- Pre-existing tracked modifications: preserved.
- Pre-existing untracked files/directories: preserved.
- New files created by this mission will be listed in section 7.
- Edits by this mission will be targeted (`edit` tool) and justified against a specific finding.
- No Git commit, push, stash, rebase, merge, clean, reset, restore, or destructive database operation is permitted.

## 6. Phase 0 conclusion

The historical baseline from the forensic audit is still accurate. Remediation may proceed without discarding or overwriting preserved work.

## 7. Mission changes (append-only)

### 2026-11-26 — Phase 1/2 identity, validation, tenancy, deployment controls

- `apps/backend/src/modules/auth/jwt-auth.guard.ts`
  - `Public()` now calls `SetMetadata(IS_PUBLIC_KEY, true)`.
  - Successful authentication binds the request tenant scope to the verified user via `TenantContextService.setActor()`.
- `apps/backend/src/modules/auth/jwt-config.ts` (new): pinned `HS256`, issuer `jeasr-backend`, audience `jeasr-clients` for issuance and verification.
- `apps/backend/src/modules/auth/jwt.strategy.ts`: verification enforces algorithm/issuer/audience and re-reads role, institution, status, and token version from PostgreSQL; token role/tenant claims no longer trusted.
- `apps/backend/src/modules/auth/auth.controller.ts`: explicit `@Public()` on intentional unauthenticated routes; new public institution-registration OTP verification route; all intended protected auth routes remain guarded.
- `apps/backend/src/modules/auth/auth.service.ts`: institution registration is flag-gated, validates slug/code/password, requires email OTP activation, records audit events, and only issues a full JWT after verification.
- `apps/backend/src/modules/auth/dto/registration.dto.ts`: added `VerifyInstitutionRegistrationDto` with email/6-digit code validation.
- `apps/backend/src/modules/auth/auth.module.ts`: JWT signing uses pinned algorithm/issuer/audience.
- `apps/backend/src/app.module.ts`: global `JwtAuthGuard` (default deny), global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`, and shared abuse-rate-limit middleware.
- `apps/backend/src/app.controller.ts`: public root and `/health` endpoints.
- `apps/backend/src/main.ts`: production CORS allowlist required via `CORS_ORIGINS`, credentialed CORS, Swagger disabled in production unless `SWAGGER_ENABLED=true`, removed misleading `x-institution-id` API-key documentation, added shutdown hooks.
- `apps/backend/src/core/tenancy/tenancy.middleware.ts`: removed unverified JWT decode, `x-institution-id` header, and `inst_default_1001` fallback; request starts with an empty tenant scope.
- `apps/backend/src/core/tenancy/tenant-context.service.ts`: added `setActor()` for verified identities.
- `apps/backend/src/core/tenancy/tenant-scope.guard.ts`: binds scope from verified `req.user` before requiring tenant match.
- `apps/backend/src/core/tenancy/tenant.extension.ts`: tenant-aware Prisma extension now scopes filter/count/aggregate operations, injects tenant on create/createMany, and rejects cross-tenant results for unique reads/updates/deletes/upserts.
- `apps/backend/src/core/database/prisma.service.ts`: injected consumers now use the tenant-aware client by default; `prisma.system` remains an explicit escape for public/system flows.
- `apps/backend/src/core/security/abuse-rate-limit.middleware.ts` (new) and `apps/backend/prisma/migrations/20261126000000_add_rate_limit_counters/migration.sql` (new): shared DB-backed abuse counters for login, registration, OTP, attendance, search, AI, identity analysis, and reports.
- `apps/backend/tsconfig.build.json`: `rootDir: ./src`, `include: src/**/*.ts`, `incremental: false`, restoring `dist/main.js` for `start:prod`.
- `apps/backend/package.json`: added `postinstall: prisma generate`.
- `apps/backend/.env.example`: documented `NODE_ENV`, `CORS_ORIGINS`, `SWAGGER_ENABLED`, `TEST_DATABASE_URL` names. No `.env` file was read for values or modified.
- New/updated regression tests: `auth-stage3b.spec.ts` (authoritative role/tenant, `@Public()` metadata), `auth-account.spec.ts` and `self-registration-flag.spec.ts` (institution flag), `core/tenancy/tenant-enforcement.spec.ts` (filter injection, cross-tenant rejection, header spoofing ignored).

**Verification evidence (safe scope only):**
- `npm run build` — passed; `dist/main.js` confirmed present.
- `npm test -- --runInBand` — 22 suites passed, 10 DB/live-network suites skipped by existing gates; 147 passed, 37 skipped, 0 failed.
- No DB, server, HTTP, SMTP, OmniRoute, Flutter build, or load test was run.

### 2026-11-26 — Phase 3 lecture, student-status, and attendance hardening

- `apps/backend/src/modules/lecture/lecture.service.ts`
  - All lecture reads, writes, status changes, meeting/recording updates, and deletion are tenant-scoped and faculty ownership is rechecked server-side.
  - Lecture details no longer return `qrSecret`, `currentPasscode`, raw attendance rows, or `_count`; they return an aggregate `attendanceCount` only.
  - QR and 6-digit passcode tokens are HMAC-derived from the per-lecture database `qrSecret`, use a 60-second bucket with ±1 bucket tolerance, and are compared in constant time. Guessing a static `123456` value is no longer possible.
  - QR/passcode generation routes are restricted to `FACULTY`/`ADMIN` for the owning lecture; check-in/heartbeat routes are `STUDENT`-only.
  - Check-in requires the lecture to be in progress, an enrollment in that exact tenant/course, and a valid DB-derived token. It is idempotent per student/lecture and never falls back to a demo `courseId`.
  - Client-supplied `wifiSsid`/`deviceIp` are treated as untrusted metadata; `networkVerified` is always `false`.
  - Heartbeats require a prior check-in and persist bounded duration into `attendanceRecords.durationMinutes` rather than returning a fake success.
- `apps/backend/src/modules/lecture/dto/lecture.dto.ts`: strict QR/passcode formats, heartbeat bounds (1–3600s), recording provider enum, and metadata length caps.
- `apps/backend/src/modules/student/student.service.ts` and `student.controller.ts`: removed the demo fallback and all tenant-less queries; student status is `STUDENT`-only and derives identity/tenant from the authenticated session. Empty real databases now produce empty results, not fabricated values.
- `apps/backend/src/modules/attendance/attendance.service.ts` and `dto/attendance.dto.ts`: roster size/depth validation, duplicate rejection, tenant-scoped enrollment verification for every roster student, scoped `createMany`, student-personal-summary restricted to the student or an assigned faculty member (not institution admins), and enrollment lookup changed from an unscoped compound `findUnique` to a tenant-scoped `findFirst`.
- `apps/backend/prisma/schema.prisma`: removed the static passcode default, added the attendance `(lectureId, studentId)` unique constraint declaration, and declared `RateLimitCounter` so migration history and schema datamodel remain reconcilable.
- `apps/backend/prisma/migrations/20261126010000_harden_lecture_attendance/migration.sql` (new): drops the passcode default, backfills the known static value, and adds the lecture/student uniqueness guard. It refuses to apply if historical duplicates exist instead of deleting rows.
- New/updated regression tests: `lecture.service.spec.ts`, `student.service.spec.ts`, `attendance.service.spec.ts`.

**Verification evidence (safe scope only):**
- Targeted Jest: 3 suites passed, 11 tests passed, 0 failed.
- `npx prisma@6.4.0 validate` — passed.
- `npx prisma@6.4.0 generate` — passed (client regenerated locally only).
- No migration was applied to any database; no runtime data was inspected.

### 2026-11-26 — Phase 9 production hardening additions

- `apps/backend/src/main.ts`: disabled `X-Powered-By`, added `X-Content-Type-Options=nosniff`, `X-Frame-Options=DENY`, `Referrer-Policy=no-referrer`, `Cache-Control=no-store`, and production-only HSTS. CORS allowlist and opt-in Swagger controls from Phase 1/2 remain in place.
- `apps/backend/src/core/tenancy/tenant.extension.ts`: `RateLimitCounter` added to the explicit global-model exemption so the schema tenancy validator does not reject the intentionally shared abuse-limit table.
- `apps/backend/prisma/schema.prisma`: `RateLimitCounter` model added to match the already-created counter table, and the attendance unique constraint declaration added to match the new migration. Lecture creation now writes a non-static stored passcode because the schema default was removed; check-in still uses only the DB-secret-derived live value.

### 2026-11-26 — New findings SEC-065..SEC-068 and browser/OAuth hardening

- SEC-065 (Google audience fallback): `auth.service.ts` now requires `GOOGLE_CLIENT_ID`, removes the unauthenticated Google `tokeninfo` fallback, and verifies `aud`/`iss` through `OAuth2Client`. `.env.example` documents the required variable. Regression: `auth-stage3b.spec.ts` asserts no `fetch` fallback occurs when the client ID is missing.
- SEC-066 (self-registered student JWT): `registerStudent()` no longer signs a token while `emailVerified=false`. It stores an email OTP, sends it before persisting the account, and returns `requiresEmailVerification: true` with no `accessToken`. New public endpoints `POST /auth/register/student/resend-otp` and `POST /auth/register/student/verify-otp` complete verification and issue the full JWT only after a correct code. Failed attempts are audited and capped; the shared rate limiter covers both routes. Regression: new `student-registration-otp.spec.ts`.
- SEC-067 (per-process search limiter): handled in the knowledge-base workstream; the DB-backed middleware remains the authoritative shared control.
- SEC-068 (AI gateway default/key): `omniroute.client.ts` now requires an explicit HTTPS, non-localhost `AI_GATEWAY_URL` and `OMNIROUTE_API_KEY` in production (no silent internal default, no auth omission). `.env.example` updated. Regression: `omniroute.client.spec.ts` covers production startup validation.
- SEC-001 residual hardening: `prisma.system` now throws in production unless `ALLOW_SYSTEM_PRISMA=true` is explicitly configured. `.env.example` documents the narrow escape hatch. Regression: `tenant-enforcement.spec.ts`.
- No `.env` values were read or changed.

**Verification evidence (safe scope only):**
- Targeted Jest: `auth-stage3b.spec.ts`, `student-registration-otp.spec.ts`, `omniroute.client.spec.ts` — 3 suites, 24 tests passed.
- Targeted Jest: `tenant-enforcement.spec.ts` — 1 suite, 7 tests passed.

### 2026-11-26 — Backend module hardening and final safe verification

- `academic-structure`: department/level deletion now checks dependent students, courses, lectures, documents, assessments, and teaching assignments; `academic-years` enforces `startDate <= endDate`; DTO length/range validation added.
- `institution-admin`: course-id arrays are non-empty and bounded; course registration verifies every course belongs to the authenticated tenant; student-record reads verify student identity and tenant first.
- `assessments`: max-score upper bound, non-negative scores, text length limits; students only see assessments for courses they are enrolled in; empty submissions and negative scores are rejected.
- `documents`: title/URL/description/file-size bounds; `FACULTY` uploads require an assignment to the target course.
- `knowledge-base`: removed the duplicate per-process student-search limiter; the shared PostgreSQL `AbuseRateLimitMiddleware` is now the sole authoritative limiter for that route.
- `attendance`: roster writes no longer convert an existing QR `PRESENT` record to `ABSENT`, and `durationMinutes` is treated as engagement evidence that roster saves never reset. The test double was corrected to the actual `updateMany`/`upsert` transaction shape.
- `student`: with no enrollments the service now skips all course-scoped reads instead of issuing `in: []` queries; empty real databases still return empty arrays.
- `lecture`: heartbeat regression fixture now supplies lecture times; the capped one-minute-per-heartbeat increment and bounded `updateMany` predicate are asserted explicitly.

**Verification evidence (safe scope only):**
- `npm run build` — passed after all backend edits; `dist/main.js` layout intact.
- `npm test -- --runInBand` — 31 suites passed, 10 DB/live-network suites intentionally skipped by existing gates; 189 tests passed, 37 skipped, 0 failed.
- `npx prisma@6.4.0 validate` — passed.
- `npx prisma@6.4.0 generate` — passed locally.
- No migration was applied; no DB rows, HTTP routes, SMTP, OmniRoute, Flutter device, or load test was exercised.

### 2026-11-26 — Final backend verification and integrity evidence

- HEAD remained `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; no commit, reset, clean, stash, rebase, merge, cherry-pick, or push was performed.
- All 15 pre-existing untracked artifacts listed in section 2 are still present, including `r_Appjeasr`, `utput \`n========== IGNORE CHECK ==========`, `check-db.cjs`, `check-db.sql`, and migration `20261021170000_student_document_search`.
- Final full safe test run: `npm test -- --runInBand` — 31 suites passed, 10 DB/live-network suites skipped by existing gates; 189 passed, 37 skipped, 0 failed.
- Final build: `npm run build` — passed.
- Final Prisma checks: `npx prisma@6.4.0 validate` and `npx prisma@6.4.0 generate` — passed. No connection to a production database was made and no `.env` values were printed.

### 2026-11-26 — Flutter integration hardening (final)

- Replaced fabricated client-side success paths with protected backend calls: student status uses `GET /student/status`; lectures use `GET /lectures`, `POST /lectures/:id/check-in`, and `POST /lectures/:id/heartbeat`.
- KB student search uses `POST /knowledge-base/student-search` with only `{query,page,pageSize}`; faculty uses the privileged `/knowledge-base/search` route.
- Removed hardcoded `jeasr-demo` tenant/session defaults and demo institution lists; login/registration institution lists come from `GET /auth/institutions`.
- Removed fake QR generation and fake Wi-Fi proof; SSID is untrusted metadata and only the server-verdict `networkVerified` is displayed.
- AI remains backend-only; `isAvailable:false` and `503` render a clean unavailable state with no gateway URL, model key, or raw server text.
- JWT remains exclusively in `SecureStorageService`; new `registrationOtpPending` state stores no session and requires public OTP verification before authentication.
- Student registration handles the changed contract (`requiresEmailVerification:true`, no `accessToken`, `emailVerified:false`) and calls `/auth/register/student/verify-otp`; institution registration follows the same OTP principle.
- Added RTL `Directionality` at all three app roots and removed the unsupported local drag-and-drop persistence claim; rescheduling is re-resolved through the protected backend solver.
- `ApiClient` requires an HTTPS `JEASR_API_BASE_URL` in release mode, applies 15s/30s/30s timeouts, sanitizes tokens/URLs/stack text before UI display, and clears the session on authenticated `401`.

**Verification evidence (safe scope only):**
- `flutter analyze --no-pub` — No issues found.
- `flutter test --no-pub` — 57/57 tests passed.
- New `apps/mobile/test/mobile_remediation_flows_test.dart` covers real-endpoint routing, no-demo behavior, sanitized errors, and OTP-pending registration.
- Unverified: live backend integration, camera/QR device runtime, and real-device secure-storage behavior.

## 8. SEC closure summary — superseded

The consolidated, one-row-per-ID closure matrix for `SEC-001`–`SEC-080` is in `JEASR_FINAL_RECOVERY_REPORT_20261126.md` §1. That report also contains Reports A–J, the exact regression-gate results, the Git-status comparison and the single final verdict. The earlier range-level summary in this change log must not be used as an ID-by-ID closure record.

## 9. Final verdict — recorded once

The single final verdict is recorded in `JEASR_FINAL_RECOVERY_REPORT_20261126.md` §3. This change log intentionally does not repeat it.

