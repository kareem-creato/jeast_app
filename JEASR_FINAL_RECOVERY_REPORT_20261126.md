# JEASR Final Recovery, Security Remediation and Production-Engineering Report

Date: 2026-11-26  
Repository: `C:\jeasr_App\jeasr`  
Branch: `feature/institution-account-flow`  
HEAD: `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`  
Mode: read-only baseline, targeted source remediation, safe regression gates, no commit/push/deployment.

---

## 0. Evidence boundary and authoritative interpretation

- The referenced `SEC-001`–`SEC-064` audit report is **not present in the workspace**. Only `SEC-001`–`SEC-006` exist verbatim in `PROJECT_TECHNICAL_AUDIT.md` §11. No verbatim `SEC-007`–`SEC-064` identifiers or wording were found anywhere in the repository.
- Therefore `SEC-001`–`SEC-006` are closed against their recorded wording. `SEC-007`–`SEC-064` are given **one separate row each** with an explicit evidence gap (`R5`) and are mapped by code evidence to reconstructed themes T1–T8. This is **not** a claim that a reconstructed theme is the historical finding text.
- New issues discovered during this mission start at `SEC-065` and are recorded with their own root cause, fix, test and residual risk.
- No finding IDs are merged. Shared test-code references mean shared code paths, not merged findings.

### Reconstructed themes used only for `SEC-007`–`SEC-064`

| Theme | Code-evidence bucket |
|---|---|
| T1 | JWT lifecycle, default-deny guards, explicit `@Public()`, RBAC, role refresh, app-role isolation |
| T2 | DB-derived tenant context, tenant-aware Prisma, write guards, cross-tenant rejection, cohort scoping |
| T3 | Student privacy, least privilege, AI payload minimization, pseudonymous governance reports |
| T4 | Lecture/QR/passcode integrity, check-in, heartbeat, collision checks, server-authoritative reschedule |
| T5 | Removal of production demo/mock paths and replacement with real backend calls |
| T6 | Strict DTO validation, bounded bodies, distributed abuse limiting, upload content validation |
| T7 | Exact OmniRoute model identifiers, no model fallback, clean degradation, quota accuracy |
| T8 | Registration/OTP boundaries, CORS/Swagger/static uploads, health probes, production env fail-fast |

### Regression evidence codes

| Code | Evidence |
|---|---|
| E0 | Full backend gate: `npm test -- --runInBand` — **36 suites passed, 10 skipped, 46 total; 208 tests passed, 37 skipped, 245 total** |
| E1 | `apps/backend/src/core/tenancy/tenant-enforcement.spec.ts` |
| E2 | `apps/backend/src/modules/auth/auth-stage3b.spec.ts` |
| E3 | `apps/backend/src/modules/lecture/lecture.service.spec.ts` |
| E4 | `apps/backend/src/core/security/abuse-rate-limit.hardening.spec.ts` |
| E5 | `apps/backend/src/modules/auth/dto/input-validation.hardening.spec.ts` |
| E6 | `apps/backend/src/modules/academic-structure/academic-structure-hardening.spec.ts` |
| E7 | `apps/backend/src/modules/assessments/assessment-hardening.spec.ts` |
| E8 | `apps/backend/src/modules/documents/documents-hardening.spec.ts` |
| E9 | `apps/backend/src/modules/institution-admin/enrollment-tenant-hardening.spec.ts` |
| E10 | `apps/backend/src/modules/knowledge-base/student-search-hardening.spec.ts` |
| E11 | `apps/backend/src/modules/attendance/attendance.service.spec.ts` |
| E12 | `apps/backend/src/modules/student/student.service.spec.ts` |
| E13 | `flutter analyze` clean + `flutter test` **57/57 passed**, including `apps/mobile/test/mobile_remediation_flows_test.dart` |
| E14 | `apps/backend/src/app.controller.spec.ts` |
| E15 | `apps/backend/src/core/ai/omniroute.client.spec.ts` |
| E16 | `apps/backend/src/modules/auth/student-registration-otp.spec.ts` |
| E17 | `apps/backend/src/modules/users/users.spec.ts` |
| E18 | `apps/backend/src/modules/learning-identity/learning-identity.spec.ts` |
| E19 | `apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts` |
| E20 | `apps/backend/src/modules/reports/reports-privacy.hardening.spec.ts` |
| E21 | `apps/backend/src/modules/auth/registration-metadata.hardening.spec.ts` |
| E22 | `apps/backend/src/main.hardening.spec.ts` |

### Residual-risk codes

| Code | Residual risk |
|---|---|
| R1 | No live PostgreSQL/test database was used; DB-dependent suites remain intentionally skipped. |
| R2 | Migrations were authored but not applied to any database; migration ledger/state remains owner-side. |
| R3 | No started-server HTTP/e2e route enumeration, SMTP, OmniRoute, Google OAuth or load test was run. |
| R4 | No real-device QR camera, secure-storage, signing or platform build matrix was executed. |
| R5 | Original wording/severity for `SEC-007`–`SEC-064` is unavailable; exact historical-ID closure is not defensible. |
| R6 | Secret rotation, file permissions and production secret-manager usage remain owner-side. |
| R7 | Dependency/vulnerability scans were not run. |
| R8 | No operational evidence supports a 20,000-user capacity claim. |

---

## 1. Closure matrix — SEC-001 to SEC-080

Paths are relative to `apps/` unless an absolute root file is named.

| Finding ID | Severity | Root cause | Files | Changes | Regression tests | Verification | Status | Remaining risk |
|---|---|---|---|---|---|---|---|---|
| SEC-001 | HIGH (P1) | Tenant auto-filter existed but was not used by the common injected Prisma pattern | `backend/core/tenancy/tenant.extension.ts`; `backend/core/database/prisma.service.ts` | Mandatory tenant-aware client; filter/count/aggregate scoping; write guards; cross-tenant rejection; `prisma.system` gated in production | E1, E19, E0 | E0 + local Prisma validate/generate | Source-remediated; runtime pending | R1, R2, R3 |
| SEC-002 | HIGH (P1) | Local `.env` with secrets/config on disk; safe for dev only if isolated | `backend/.env` (never edited); `backend/.env.example`; `.gitignore` | Values not printed or modified; required env names documented; rotation/secret-manager responsibility documented | E0 | Git status shows `.env` ignored and untouched | Operational control; owner action | R6 |
| SEC-003 | MEDIUM (P2) | Open-by-default CORS, optional Swagger, static upload assumptions, proxy env | `backend/src/main.ts` | Explicit production CORS allowlist, Swagger opt-in, security headers/HSTS, bounded bodies, avatars-only static prefix, trusted-proxy validation | E22, E0 | E0 + source-guard test | Source-remediated; deployment pending | R3, R6 |
| SEC-004 | MEDIUM (P2) | JWT controls present but unverified; middleware fallback tenant could mask failures | `backend/modules/auth/jwt-auth.guard.ts`; `jwt.strategy.ts`; `jwt-config.ts`; `core/tenancy/tenancy.middleware.ts` | Real `@Public()`, default-deny guard, pinned HS256/issuer/audience, DB revalidation of role/tenant/status/token version, header spoofing removed | E2, E19, E0 | E0 | Source-remediated; runtime pending | R1, R3 |
| SEC-005 | LOW (P3) | Mobile transport relied on HTTP defaults for local development | `mobile/lib/core/network/api_client.dart` | Release builds require HTTPS base URL; cleartext limited to debug defaults; 15s/30s/30s timeouts | E13, E0 | `flutter analyze` clean; `flutter test` 57/57 | Source-remediated | R4 |
| SEC-006 | INFO (P4) | Positive control: startup secret/model validation and secure storage already present | `backend/src/main.ts`; `core/ai/omniroute.client.ts`; `mobile/lib/core/storage/secure_storage_service.dart` | Maintained and extended with JWT/DATABASE_URL production fail-fast and exact model validation | E15, E22, E0 | E0 + Prisma validate | Positive control verified | R4, R6 |
| SEC-007 | Unknown (R5) | R5; T1 mapped from code evidence: unauthenticated route boundary unclear | `backend/modules/auth/auth.controller.ts`; `app.controller.ts` | Explicit `@Public()` only on intended auth/health routes | E2, E14, E0 | E0 | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-008 | Unknown (R5) | R5; T1 mapped from code evidence: JWT algorithm/issuer/audience not pinned | `backend/modules/auth/jwt-config.ts`; `jwt.strategy.ts`; `auth.module.ts` | HS256/issuer/audience pinned for issue and verify | E2, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-009 | Unknown (R5) | R5; T1 mapped from code evidence: role/tenant claims could become stale | `backend/modules/auth/jwt.strategy.ts`; `mobile/lib/features/auth/providers/auth_provider.dart` | Claims re-read from DB; client refreshes role from `/auth/me` | E2, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-010 | Unknown (R5) | R5; T1 mapped from code evidence: cross-app role isolation not enforced | `mobile/lib/apps/*/student_router.dart`; `faculty_router.dart`; `institution_router.dart` | Student/Faculty/Institution apps reject wrong roles instead of rendering another app's data | E13 | `flutter test` 57/57 | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-011 | Unknown (R5) | R5; T1 mapped from code evidence: assessment course listing lacked role guard | `backend/modules/assessments/assessments.controller.ts` | `RolesGuard` applied to student course listing | E7, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-012 | Unknown (R5) | R5; T1 mapped from code evidence: institution-admin role boundary needed proof | `backend/modules/institution-admin/institution-admin.controller.ts` | Admin-only guard behavior retained and regression-tested | E9, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-013 | Unknown (R5) | R5; T1 mapped from code evidence: OTP/auth route exposure ambiguous | `backend/modules/auth/auth.controller.ts`; `otp-login.service.ts` | OTP routes explicitly public or protected; verification required before session | E16, E2, E0 | E0 | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-014 | Unknown (R5) | R5; T1 mapped from code evidence: client role supplied to Google login DTO | `backend/modules/auth/dto/auth-expansion.dto.ts` | `@IsEnum(Role)` added to `GoogleAuthDto.role` | E5, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-015 | Unknown (R5) | R5; T2 mapped from code evidence: tenant taken from client header/unverified token | `backend/core/tenancy/tenancy.middleware.ts` | `x-institution-id`, unverified decode and `inst_default_1001` fallback removed | E1, E19, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-016 | Unknown (R5) | R5; T2 mapped from code evidence: Prisma extension did not scope common reads | `backend/core/tenancy/tenant.extension.ts` | `findMany/findFirst/count/aggregate/groupBy` tenant-scoped | E1, E0 | E0 | Source-hardened; ID match unverifiable | R5, R1 |
| SEC-017 | Unknown (R5) | R5; T2 mapped from code evidence: writes could omit tenant | `backend/core/tenancy/tenant.extension.ts` | `create`/`createMany` inject authenticated tenant; mismatches rejected | E1, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-018 | Unknown (R5) | R5; T2 mapped from code evidence: update/upsert could cross tenants | `backend/core/tenancy/tenant.extension.ts` | Forced tenant on `update`/`updateMany`/`upsert`; cross-tenant unique reads rejected | E1, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-019 | Unknown (R5) | R5; T2 mapped from code evidence: admin course arrays unbounded/tenant-unverified | `backend/modules/institution-admin/dto/institution-admin.dto.ts`; service | Non-empty bounded arrays; every course verified in authenticated tenant | E9, E5, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-020 | Unknown (R5) | R5; T2 mapped from code evidence: enrollment lookup used unscoped compound `findUnique` | `backend/modules/institution-accounts/institution-accounts.service.ts`; `attendance.service.ts` | Tenant-scoped `findFirst` and enrollment verification | E9, E11, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-021 | Unknown (R5) | R5; T2 mapped from code evidence: student KB retrieval could cross cohort | `backend/modules/knowledge-base/knowledge-base.service.ts` | Student search scoped to enrolled courses/cohort; faculty path remains privileged | E10, E0 | E0 | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-022 | Unknown (R5) | R5; T2 mapped from code evidence: lecture ownership could fail open | `backend/modules/lecture/lecture.service.ts` | Faculty/admin ownership rechecked server-side; missing owner fails closed | E3, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-023 | Unknown (R5) | R5; T2 mapped from code evidence: shared rate-counter table conflicts with tenant validator | `backend/core/tenancy/tenant.extension.ts`; `prisma/schema.prisma` | `RateLimitCounter` explicitly exempt from tenant scoping | E4, E1, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-024 | Unknown (R5) | R5; T2 mapped from code evidence: system Prisma escape could be used in production silently | `backend/core/database/prisma.service.ts` | `prisma.system` throws in production unless `ALLOW_SYSTEM_PRISMA=true` | E1, E0 | E0 | Source-hardened; ID match unverifiable | R5, R6 |
| SEC-025 | Unknown (R5) | R5; T3 mapped from code evidence: student status could return another student's data | `backend/modules/student/student.service.ts`; controller | `STUDENT`-only; identity from `req.user.userId`; no demo fallback | E12, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-026 | Unknown (R5) | R5; T3 mapped from code evidence: learning-identity AI payload included chat titles | `backend/modules/learning-identity/learning-identity.service.ts` | Chat titles removed; only exact configured model used | E18, E15, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-027 | Unknown (R5) | R5; T3 mapped from code evidence: admin-triggered identity analysis exposed student name | `backend/modules/learning-identity/learning-identity.service.ts` | `studentName: null`; audit `LEARNING_IDENTITY_ANALYZED` | E18, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-028 | Unknown (R5) | R5; T3 mapped from code evidence: cohort report exported personal identifiers | `backend/modules/reports/reports.service.ts`; `mobile/lib/features/admin/presentation/cohort_status_report_screen.dart` | Pseudonymous `studentLabel`; `studentId/name/accountCode` removed from rows | E20, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5 |
| SEC-029 | Unknown (R5) | R5; T3 mapped from code evidence: AI assistant privacy boundary not enforced centrally | `backend/modules/ai-assistant/ai-assistant-privacy.guard.ts`; service | Student-private context restricted before AI call | E0, E13 | E0 | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-030 | Unknown (R5) | R5; T3 mapped from code evidence: faculty dashboards needed tenant/faculty scoping | `backend/modules/faculty/faculty-dashboard.service.ts` | Aggregate reads restricted to authenticated tenant and faculty | E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-031 | Unknown (R5) | R5; T3 mapped from code evidence: faculty document upload not tied to assignment | `backend/modules/documents/documents.service.ts` | Faculty upload requires assignment to target course | E8, E9, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-032 | Unknown (R5) | R5; T3 mapped from code evidence: attendance personal summary too broadly readable | `backend/modules/attendance/attendance.service.ts` | Summary limited to student or assigned faculty; not institution admins | E11, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-033 | Unknown (R5) | R5; T4 mapped from code evidence: QR token guessable/static | `backend/modules/lecture/lecture.service.ts` | HMAC-derived token, 60s bucket with ±1 tolerance, constant-time compare | E3, E0 | E0 | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-034 | Unknown (R5) | R5; T4 mapped from code evidence: passcode default `123456` in schema | `backend/prisma/schema.prisma`; migration `20261126010000_harden_lecture_attendance/` | Default dropped; legacy value backfilled; no static fallback | E3, Prisma validate | Prisma validate/generate passed | Source-hardened; ID match unverifiable | R5, R2 |
| SEC-035 | Unknown (R5) | R5; T4 mapped from code evidence: check-in accepted fabricated token/course | `backend/modules/lecture/lecture.service.ts` | Requires in-progress lecture, exact enrollment and real DB-derived token | E3, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-036 | Unknown (R5) | R5; T4 mapped from code evidence: heartbeat unbounded and not tied to check-in | `backend/modules/lecture/lecture.service.ts`; `dto/lecture.dto.ts` | Prior check-in required; 1–3600s bound; capped persisted duration | E3, E5, E4, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-037 | Unknown (R5) | R5; T4 mapped from code evidence: drag/drop reschedule was a client-side no-op | `backend/modules/lecture/lecture.service.ts`; controller; `dto/lecture.dto.ts` | Server-authoritative `PATCH /lectures/:id/reschedule` with tenant/ownership/conflict checks | E3, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-038 | Unknown (R5) | R5; T4 mapped from code evidence: roster save overwrote QR `PRESENT` | `backend/modules/attendance/attendance.service.ts` | `upsert` preserves QR check-in and engagement duration | E11, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-039 | Unknown (R5) | R5; T4 mapped from code evidence: scheduling conflicts needed server proof | `backend/modules/lecture/lecture.service.ts` | Hourly and location collision checks before writes/reschedule | E3, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-040 | Unknown (R5) | R5; T4 mapped from code evidence: lecture detail leaked secrets/raw attendance | `backend/modules/lecture/lecture.service.ts` | No `qrSecret`, `currentPasscode`, raw attendance rows or `_count`; aggregate only | E3, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-041 | Unknown (R5) | R5; T5 mapped from code evidence: student status used demo fallback | `mobile/lib/features/student/providers/student_status_provider.dart`; model | Real `GET /student/status`; errors surfaced, no fabricated state | E12, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-042 | Unknown (R5) | R5; T5 mapped from code evidence: lectures/check-in/heartbeat were simulated | `mobile/lib/features/lecture/providers/lecture_provider.dart`; `qr_scanner_dialog.dart` | Real lectures/check-in/heartbeat; real token format validation | E3, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-043 | Unknown (R5) | R5; T5 mapped from code evidence: admin lecture CRUD/engagements were fake | `mobile/lib/features/admin/providers/admin_lecture_provider.dart` | Real backend CRUD and engagement reads | E13, E3, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-044 | Unknown (R5) | R5; T5 mapped from code evidence: AI assistant faked SSE token streaming | `mobile/lib/features/ai_assistant/providers/ai_assistant_provider.dart` | Real backend chat; no synthetic token-by-token output | E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-045 | Unknown (R5) | R5; T5 mapped from code evidence: KB search used local/sample results | `mobile/lib/features/knowledge_base/providers/knowledge_base_provider.dart` | Real `POST /knowledge-base/student-search` / privileged faculty route | E10, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5 |
| SEC-046 | Unknown (R5) | R5; T5 mapped from code evidence: fake campus SSIDs implied network proof | `mobile/lib/core/network/network_info_service.dart` | Empty SSID; `isAvailable: false`; only server verdict shown | E13 | Flutter suite | Source-hardened; ID match unverifiable | R5, R4 |
| SEC-047 | Unknown (R5) | R5; T5 mapped from code evidence: registration screens hardcoded demo institution | `mobile/lib/apps/*/student_registration_screen.dart`; `faculty_registration_screen.dart`; `institution_registration_screen.dart`; auth service | Minimal public slug metadata replaces unauthenticated academic-structure access | E21, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-048 | Unknown (R5) | R5; T6 mapped from code evidence: validation pipe not globally enforced | `backend/src/app.module.ts` | Global `ValidationPipe({whitelist:true, forbidNonWhitelisted:true, transform:true})` | E5, E2, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-049 | Unknown (R5) | R5; T6 mapped from code evidence: DTOs lacked length/range limits | Multiple `backend/modules/*/dto/*.ts` | Bounded strings, arrays and numeric ranges across academic, lecture, AI, document and auth DTOs | E5, E6, E7, E8, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-050 | Unknown (R5) | R5; T6 mapped from code evidence: rate limiter bucketed on unverified client identity | `backend/core/security/abuse-rate-limit.middleware.ts` | Verified bearer JWT used for bucketing only; invalid tokens anonymous | E4, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-051 | Unknown (R5) | R5; T6 mapped from code evidence: heartbeat had no dedicated abuse rule | `backend/core/security/abuse-rate-limit.middleware.ts` | Heartbeat rule added; fail-closed on counter backend error | E4, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-052 | Unknown (R5) | R5; T6 mapped from code evidence: JSON/URL-encoded bodies unbounded | `backend/src/main.ts` | Explicit 1 MB body limit; multipart retains its own stream caps | E22, E0 | E0 + source-guard test | Source-hardened; ID match unverifiable | R5 |
| SEC-053 | Unknown (R5) | R5; T6 mapped from code evidence: avatar upload trusted declared MIME/extension | `backend/modules/users/users.service.ts` | Magic-byte validation enforces JPG/PNG/WEBP content matches extension | E17, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-054 | Unknown (R5) | R5; T6 mapped from code evidence: validation controls lacked direct regression tests | `backend/modules/auth/dto/input-validation.hardening.spec.ts` and module hardening specs | Dedicated DTO/rule tests added | E5, E6, E7, E8, E9, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-055 | Unknown (R5) | R5; T7 mapped from code evidence: AI model identifiers could drift or be inferred | `backend/core/ai/omniroute.client.ts` | Only exact `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY` accepted | E15, E0 | E0 | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-056 | Unknown (R5) | R5; T7 mapped from code evidence: AI failure paths could call fallback models | `omniroute.client.ts`; `learning-identity.service.ts`; `reports.service.ts` | No fallback models; clean `isAvailable:false` with database-authoritative statistics | E15, E18, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-057 | Unknown (R5) | R5; T7 mapped from code evidence: failed AI usage rows consumed daily quota | `backend/modules/ai-assistant/ai-quota.service.ts` | Failed calls finalize/resolve reservation without consuming quota | E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-058 | Unknown (R5) | R5; T7 mapped from code evidence: gateway URL/key could silently default | `backend/core/ai/omniroute.client.ts` | Production requires explicit HTTPS non-localhost URL and API key | E15, E0 | E0 | Source-hardened; ID match unverifiable | R5, R6 |
| SEC-059 | Unknown (R5) | R5; T7 mapped from code evidence: AI prompts/messages unbounded | `backend/modules/ai-assistant/dto/ai-assistant.dto.ts` | Prompt/message length and array bounds added | E5, E0 | E0 | Source-hardened; ID match unverifiable | R5 |
| SEC-060 | Unknown (R5) | R5; T8 mapped from code evidence: CORS was open by default | `backend/src/main.ts` | Production CORS allowlist required; credentialed CORS only for explicit origins | E22, E0 | E0 + source-guard test | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-061 | Unknown (R5) | R5; T8 mapped from code evidence: Swagger could be exposed in production | `backend/src/main.ts` | Swagger disabled by default in production; opt-in `SWAGGER_ENABLED=true` | E22, E0 | E0 + source-guard test | Source-hardened; ID match unverifiable | R5 |
| SEC-062 | Unknown (R5) | R5; T8 mapped from code evidence: no trustworthy liveness/readiness distinction | `backend/src/app.controller.ts`; `app.controller.spec.ts` | `/health/live` and `/health/ready` with real `SELECT 1` probe | E14, E0 | E0 | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-063 | Unknown (R5) | R5; T8 mapped from code evidence: all files under `uploads/` were web-served | `backend/src/main.ts`; `users.service.ts` | Static prefix narrowed to generated avatars directory | E22, E17, E0 | E0 + source-guard test | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-064 | Unknown (R5) | R5; T8 mapped from code evidence: self-registration could bypass institutional control/OTP | `backend/modules/auth/auth.service.ts`; mobile registration screens | Flag-gated registration; email OTP before JWT/session | E16, E13, E0 | E0 + Flutter suite | Source-hardened; ID match unverifiable | R5, R3 |
| SEC-065 | P1 | Google `tokeninfo` fallback trusted unverified identity data | `backend/modules/auth/auth.service.ts`; `.env.example` | `GOOGLE_CLIENT_ID` required; `aud`/`iss` verified via `OAuth2Client`; no fetch fallback | E2, E15, E0 | E0 | Source-remediated; runtime pending | R3, R6 |
| SEC-066 | P1 | Student self-registration signed a JWT before email verification | `backend/modules/auth/auth.service.ts`; `auth.controller.ts`; mobile registration | No token while unverified; public resend/verify OTP routes; `registrationOtpPending` client state | E16, E13, E0 | E0 + Flutter suite | Source-remediated; runtime pending | R3, R4 |
| SEC-067 | P2 | Duplicate per-process student-search limiter could diverge across replicas | `backend/modules/knowledge-base/knowledge-base.service.ts` | Local limiter removed; PostgreSQL-backed middleware is authoritative | E10, E4, E0 | E0 | Closed in source | R1, R3 |
| SEC-068 | P1 | AI gateway URL/key could silently default to unsafe values | `backend/core/ai/omniroute.client.ts`; `.env.example` | Explicit HTTPS non-localhost gateway and API key required in production | E15, E0 | E0 | Source-remediated; runtime pending | R3, R6 |
| SEC-069 | P2 | Calendar drag/drop implied persistence but performed no server write | `backend/modules/lecture/lecture.service.ts`; controller; DTO; mobile admin provider | Server-authoritative reschedule with tenant, ownership and conflict checks | E3, E13, E0 | E0 + Flutter suite | Source-remediated; runtime pending | R3 |
| SEC-070 | P2 | Registration screens needed academic options but no safe public contract existed | `backend/modules/auth/auth.controller.ts`; `auth.service.ts`; mobile registration screens | Minimal public `GET /auth/registration-metadata/:institutionSlug` returning institution/department/level lists only | E21, E13, E0 | E0 + source-guard test | Source-remediated; runtime pending | R3 |
| SEC-071 | P2 | Cohort report returned student identifiers and best-student name | `backend/modules/reports/reports.service.ts`; `cohort_status_report_screen.dart` | Pseudonymous report rows and best-student label; AI payload aggregate-only | E20, E13, E0 | E0 + Flutter suite | Source-remediated | R3 |
| SEC-072 | P2 | Avatar upload trusted client MIME/extension and static server exposed the whole uploads tree | `backend/modules/users/users.service.ts`; `backend/src/main.ts` | Magic-byte validation, 1 MB JSON/URL body limits, avatars-only static prefix | E17, E22, E0 | E0 + source-guard test | Source-remediated | R3, R4 |
| SEC-073 | P2 | Liveness/readiness were indistinguishable and production env gaps failed late | `backend/src/app.controller.ts`; `backend/src/main.ts` | Real readiness DB probe; production `JWT_SECRET` and `DATABASE_URL` fail-fast | E14, E22, E0 | E0 | Source-remediated | R3, R6 |
| SEC-074 | P1 | `GoogleAuthDto.role` accepted arbitrary role values | `backend/modules/auth/dto/auth-expansion.dto.ts` | `@IsEnum(Role)` added; valid-fixture test corrected | E5, E0 | E0 | Closed in source | R5 |
| SEC-075 | P2 | Rate limiter actor and heartbeat rules needed verified bucketing and fail-closed behavior | `backend/core/security/abuse-rate-limit.middleware.ts` | JWT used only as bucketing identity; heartbeat rule added; invalid tokens anonymous; counter errors fail closed | E4, E0 | E0 | Source-remediated | R1, R3 |
| SEC-076 | P2 | Failed AI calls reserved cost/quota that was never consumed | `backend/modules/ai-assistant/ai-quota.service.ts` | Failed usage finalized without consuming daily quota | E0 | E0 | Source-remediated | R3 |
| SEC-077 | P1 | Student knowledge search could retrieve documents outside the student's cohort/enrollment | `backend/modules/knowledge-base/knowledge-base.service.ts` | Student retrieval constrained to enrolled cohort/course scope | E10, E0 | E0 | Source-remediated | R3 |
| SEC-078 | P2 | Attendance roster save could overwrite QR check-in and engagement duration | `backend/modules/attendance/attendance.service.ts` | `upsert` preserves `PRESENT` and `durationMinutes` evidence | E11, E0 | E0 | Source-remediated | R3 |
| SEC-079 | P2 | Assessment course listing lacked a role guard | `backend/modules/assessments/assessments.controller.ts` | `RolesGuard` applied and regression-tested | E7, E0 | E0 | Closed in source | R3 |
| SEC-080 | P1 | Student status provider returned fabricated demo data on failure | `mobile/lib/features/student/providers/student_status_provider.dart`; model | Real `/student/status`; errors surfaced; `StudentStatusModel.demo()` removed | E12, E13, E0 | E0 + Flutter suite | Source-remediated | R4 |

---

## 2. Reports A–J

### Report A — Baseline, Git integrity and dirty-tree preservation

- Baseline: `JEASR_RECOVERY_BASELINE_20261126.md`; branch/HEAD as stated above; baseline test artifacts `JEASR_BASELINE_BACKEND_TEST.txt` and `JEASR_BASELINE_FLUTTER_ANALYZE.txt` retained.
- Parsed baseline porcelain entries: **134**. Final porcelain entries: **201**. Added paths: **67**. Removed paths: **0**.
- Final tracked diff stat: **159 files changed, 10,998 insertions(+), 3,201 deletions(-)**.
- No `git reset --hard`, `git clean`, `git checkout -- .`, `git restore .`, stash, rebase, merge, cherry-pick, commit, push or upload was performed.
- All pre-existing untracked artifacts remain, including `PROJECT_TECHNICAL_AUDIT.md`, `apps/backend/check-db.cjs`, `apps/backend/check-db.sql`, the `20261021170000_student_document_search` migration, `r_Appjeasr`, and ``utput `n========== IGNORE CHECK ==========``. The last two are shell-artifact filenames with control characters; they were documented, not deleted or renamed.
- Added paths relative to baseline:

```text
apps/backend/src/app.controller.spec.ts
apps/backend/src/core/ai/omniroute.client.spec.ts
apps/backend/src/main.hardening.spec.ts
apps/backend/src/core/security/abuse-rate-limit.hardening.spec.ts
apps/backend/src/modules/academic-structure/academic-structure-hardening.spec.ts
apps/backend/src/modules/assessments/assessment-hardening.spec.ts
apps/backend/src/modules/attendance/attendance.service.spec.ts
apps/backend/src/modules/auth/dto/input-validation.hardening.spec.ts
apps/backend/src/modules/auth/registration-metadata.hardening.spec.ts
apps/backend/src/modules/auth/student-registration-otp.spec.ts
apps/backend/src/modules/documents/documents-hardening.spec.ts
apps/backend/src/modules/institution-admin/enrollment-tenant-hardening.spec.ts
apps/backend/src/modules/knowledge-base/student-search-hardening.spec.ts
apps/backend/src/modules/lecture/lecture.service.spec.ts
apps/backend/src/modules/reports/reports-privacy.hardening.spec.ts
apps/backend/src/modules/student/student.service.spec.ts
apps/backend/prisma/migrations/20261126010000_harden_lecture_attendance/
apps/backend/prisma/migrations/20261126020000_tenant_query_indexes/
apps/mobile/lib/features/auth/presentation/registration_otp_dialog.dart
apps/mobile/test/mobile_remediation_flows_test.dart
apps/mobile/test/auth_flow_test.dart
apps/mobile/test/student_search_chat_flow_test.dart
apps/mobile/lib/apps/faculty/faculty_app.dart
apps/mobile/lib/apps/faculty/faculty_login_screen.dart
apps/mobile/lib/apps/faculty/faculty_registration_screen.dart
apps/mobile/lib/apps/faculty/faculty_router.dart
apps/mobile/lib/apps/faculty/faculty_splash_screen.dart
apps/mobile/lib/apps/institution/institution_app.dart
apps/mobile/lib/apps/institution/institution_login_screen.dart
apps/mobile/lib/apps/institution/institution_registration_screen.dart
apps/mobile/lib/apps/institution/institution_router.dart
apps/mobile/lib/apps/institution/institution_splash_screen.dart
apps/mobile/lib/apps/student/student_app.dart
apps/mobile/lib/apps/student/student_login_screen.dart
apps/mobile/lib/apps/student/student_registration_screen.dart
apps/mobile/lib/apps/student/student_router.dart
apps/mobile/lib/apps/student/student_splash_screen.dart
apps/mobile/lib/core/network/api_client.dart
apps/mobile/lib/core/network/network_info_service.dart
apps/mobile/lib/core/router/navigation_service.dart
apps/mobile/lib/core/tenancy/tenancy_provider.dart
apps/mobile/lib/features/admin/presentation/cohort_status_report_screen.dart
apps/mobile/lib/features/admin/presentation/faculty_lectures_screen.dart
apps/mobile/lib/features/admin/providers/admin_lecture_provider.dart
apps/mobile/lib/features/ai_assistant/presentation/ai_assistant_screen.dart
apps/mobile/lib/features/ai_assistant/providers/ai_assistant_provider.dart
apps/mobile/lib/features/auth/domain/auth_validation.dart
apps/mobile/lib/features/auth/presentation/login_screen.dart
apps/mobile/lib/features/auth/providers/auth_provider.dart
apps/mobile/lib/features/dashboard/presentation/dashboard_screen.dart
apps/mobile/lib/features/faculty/presentation/faculty_home_dashboard_screen.dart
apps/mobile/lib/features/knowledge_base/domain/knowledge_base_model.dart
apps/mobile/lib/features/knowledge_base/presentation/student_knowledge_search_screen.dart
apps/mobile/lib/features/knowledge_base/providers/knowledge_base_provider.dart
apps/mobile/lib/features/lecture/domain/lecture_model.dart
apps/mobile/lib/features/lecture/presentation/lectures_screen.dart
apps/mobile/lib/features/lecture/presentation/widgets/otp_passcode_dialog.dart
apps/mobile/lib/features/lecture/presentation/widgets/qr_scanner_dialog.dart
apps/mobile/lib/features/lecture/providers/lecture_provider.dart
apps/mobile/lib/features/student/domain/student_status_model.dart
apps/mobile/lib/features/student/presentation/learning_identity_screen.dart
apps/mobile/lib/features/student/providers/student_status_provider.dart
apps/mobile/lib/main.dart
JEASR_BASELINE_BACKEND_TEST.txt
JEASR_BASELINE_FLUTTER_ANALYZE.txt
JEASR_RECOVERY_BASELINE_20261126.md
JEASR_FINAL_RECOVERY_REPORT_20261126.md
```

### Report B — Identity, authentication and RBAC

- JWT signing/verification is pinned to `HS256`, issuer `jeasr-backend`, audience `jeasr-clients`; auth claims are revalidated against PostgreSQL on each request.
- `JwtAuthGuard` is global/default-deny; `Public()` writes real metadata; explicit `ValidationPipe` rejects unknown properties.
- Roles are validated on every protected route; student/faculty/admin applications reject sessions belonging to another application role.
- Google login requires `GOOGLE_CLIENT_ID`, verifies `aud`/`iss`, and no longer uses the unauthenticated `tokeninfo` fallback. `GoogleAuthDto.role` is enum-constrained.
- Self-registration never issues a JWT before email OTP verification; resend/verify routes are bounded and audited.
- Evidence: E2, E5, E13, E16, E19, E0.

### Report C — Tenant isolation and least privilege

- Every injected consumer receives the tenant-aware Prisma client; `prisma.system` is an explicit, production-gated escape.
- Tenant comes only from the verified JWT/DB identity. Client headers, unverified token decoding and `inst_default_1001` fallback were removed.
- Read filters, `count`/`aggregate` operations, creates, updates and upserts are tenant-scoped; cross-tenant unique reads/writes fail closed.
- Institution-admin course arrays, enrollment lookups, attendance rosters, student KB search and lecture ownership are tenant/cohort-scoped.
- Evidence: E1, E3, E9, E10, E11, E19, E0. No live multi-tenant HTTP proof was run (R1, R3).

### Report D — Lecture, QR, attendance and scheduling integrity

- Lecture details no longer expose `qrSecret`, `currentPasscode`, raw attendance or `_count`; only aggregate `attendanceCount` remains.
- QR/passcode values are HMAC-derived from the database secret with 60-second buckets and ±1 tolerance, compared in constant time; the static `123456` default was removed at schema and migration level.
- Check-in requires an in-progress lecture, a real scanned token and enrollment in that exact tenant/course. Client Wi-Fi/device metadata is untrusted and `networkVerified` is always `false`.
- Heartbeats require prior check-in and bounded durations; roster upserts preserve QR `PRESENT` records and engagement duration.
- Rescheduling is server-authoritative through `PATCH /lectures/:id/reschedule` with tenant, ownership and hourly/location conflict checks.
- Evidence: E3, E11, E13, E0. Real camera/device behavior remains unverified (R4).

### Report E — Client integration, demo removal and application separation

- No production demo/mock paths remain in Flutter: no `hash_simulated_ok`, `StudentStatusModel.demo()`, `inst_default_1001`, fake campus SSIDs, hardcoded `jeasr-demo`, `demoLectures`, `simulatedToken`, or fake admin CRUD.
- Lecture, student status, KB search, AI chat and admin lecture screens call real backend endpoints. The QR dialog accepts a real token string matching `^QR_LECTURE:[^:]+:\d{1,12}:[a-f0-9]{10}$`.
- Registration screens consume the minimal public slug metadata endpoint; wrong-role sessions are rejected by each application router.
- Evidence: E13, E21, E0. Platform builds/devices were not run (R4).

### Report F — Privacy, AI governance and reporting

- Flutter never calls OmniRoute; all AI flows pass through NestJS. Only exact configured model identifiers are accepted: `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY`.
- Failure paths return database-authoritative data with `isAvailable:false`; no fallback model is introduced.
- Learning-identity payloads omit chat titles; admin-triggered analysis sends `studentName:null` and writes `LEARNING_IDENTITY_ANALYZED`.
- Failed AI usage rows no longer consume daily quota; prompt/message bounds were added.
- Cohort reports are aggregate governance artifacts with pseudonymous student rows and an aggregate-only AI payload.
- Evidence: E15, E18, E20, E13, E0. Live gateway behavior is unverified (R3).

### Report G — Abuse control, validation and uploads

- Shared PostgreSQL-backed rate-limit counters cover login, registration, OTP, attendance, search, AI, identity analysis, reports and heartbeat. Verified JWT identity is used only as a bucket key; invalid tokens are anonymous and counter errors fail closed.
- Global `ValidationPipe` plus targeted DTO bounds cover strings, arrays, numbers, roles, QR/token formats and heartbeat ranges.
- JSON and URL-encoded bodies are capped at 1 MB; multipart retains stream limits.
- Avatar uploads now require MIME, extension, size and magic-byte agreement (`JPEG`, `PNG`, `WEBP`). Static serving is restricted to the generated `uploads/avatars` directory.
- Evidence: E4, E5, E17, E22, E0.

### Report H — Data model, migrations and indexes

- `prisma validate` passed and Prisma Client was regenerated locally with `./node_modules/.bin/prisma`.
- Declared hardening: removal of static passcode default, attendance `(lectureId, studentId)` uniqueness, `RateLimitCounter` model, and composite tenant indexes for lectures, attendance, grades, login events and enrollments.
- New migrations authored: `20261126000000_add_rate_limit_counters`, `20261126010000_harden_lecture_attendance`, `20261126020000_tenant_query_indexes`. The lecture/attendance migration refuses to apply if duplicate historical attendance rows exist rather than deleting data.
- No migration was applied and no database connection was made for data operations (R1, R2).

### Report I — Production engineering, deployment and observability

- Production fail-fast now requires a private `JWT_SECRET`, `DATABASE_URL`, explicit `CORS_ORIGINS`, valid `TRUST_PROXY_HOPS`, `LOGIN_EVENT_HASH_SECRET`, valid OmniRoute model configuration, and (for AI/gateway features) explicit HTTPS gateway URL plus API key.
- Swagger is disabled in production unless explicitly enabled; security headers and production HSTS are set; `X-Powered-By` is disabled; shutdown hooks are enabled.
- `/health/live` and `/health/ready` distinguish process liveness from database readiness via `SELECT 1`.
- `npm run build` passed and `dist/main.js` layout is intact with `rootDir: ./src`.
- Not verified: actual deployment cwd/env, reverse-proxy/TLS chain, SMTP, Google OAuth tenant configuration, OmniRoute availability, upload ACLs on object storage, dependency scans, backup/restore and load behavior (R3, R6, R7, R8).

### Report J — Regression evidence and final gate summary

| Gate | Command | Result |
|---|---|---|
| Backend build | `npm run build` | Passed |
| Backend tests | `npm test -- --runInBand` | **36 passed suites, 10 skipped, 46 total; 208 passed tests, 37 skipped, 245 total** |
| Prisma schema | `.\node_modules\.bin\prisma validate` | Passed |
| Prisma client | `.\node_modules\.bin\prisma generate` | Passed locally |
| Flutter static analysis | `flutter analyze` | `No issues found! (ran in 7.8s)` |
| Flutter tests | `flutter test` | **57/57 passed; All tests passed!** |
| Demo-token scan | Grep over `apps/mobile/lib` for known fake markers | No matches |
| Git integrity | `git status --porcelain=v1` vs baseline | 0 baseline paths removed; no commit/push/reset/clean |

The 10 skipped backend suites are DB/live-network gated. They were not executed because no verified safe `TEST_DATABASE_URL` was available and no production data may be touched.

No production readiness claim is made: runtime database state, migration ledger, external integrations, real-device behavior, dependency vulnerabilities and capacity evidence remain owner-side.

---

## 3. Final verdict

`SECURITY CLEAN WITHIN VERIFIED SCOPE`
