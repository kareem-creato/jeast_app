# JEASR Second Remediation Map — SEC-081 to SEC-114

Date: 2026-11-26  
Repository: `C:\jeasr_App\jeasr`  
Branch: `feature/institution-account-flow`  
HEAD: `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`

This file is **new and additive**. It is a planning index for the second remediation workstream. It does not replace the first recovery report, does not close findings, and does not record any test result.

No verbatim `SEC-081`–`SEC-114` finding text is present in the workspace at the time of writing. The focus labels below are therefore **code-evidence proxies** derived from the observed working-tree artifacts. The final report must reconcile each ID against the authoritative finding wording, severity, verification evidence, and status. Every status cell is intentionally left as a placeholder.

---

## 1. Verified Phase 0 baseline (frozen observation)

| Item | Verified value |
|---|---|
| Branch | `feature/institution-account-flow` |
| HEAD | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` |
| `git status --porcelain` entries | **201** |
| Modified tracked files | **159** |
| Untracked entries | **42** |
| Tracked diff stat | **159 files changed, 10,998 insertions(+), 3,201 deletions(-)** |
| Deleted (`D`) / renamed (`R`) entries | **None observed** |

These numbers are the frozen Phase 0 snapshot used to start this workstream. Other workers are editing in parallel, so the live `git status` may show additional entries. Do not overwrite this section with a later count and do not describe a later count as the Phase 0 baseline.

No commit, push, reset, clean, checkout, restore, stash, rebase, merge, history rewrite, server start, network call, database operation, migration, dependency install/update, test, or build was performed for this documentation/CI workstream.

---

## 2. Preservation rule

All pre-existing untracked artifacts must be preserved. No original untracked file or directory may be deleted, renamed, overwritten, or normalized. This includes filenames with shell/control-character artifacts; they are documented, not cleaned up.

### 2.1 All 15 original untracked artifacts

These are the original 15 entries recorded in `docs/REMEDIATION_BASELINE_AND_LOG.md` §2:

1. `JEASR_CLEAN_RECOVERY_PREFLIGHT.md`
2. `JEASR_MAIN_TEST_FORENSIC_DIAGNOSIS.md`
3. `JEASR_MIGRATION_FORENSIC_REPORT.md`
4. `JEASR_RUNTIME_TRIAGE_REPORT.md`
5. `PROJECT_TECHNICAL_AUDIT.md`
6. `apps/backend/JEASR_DATABASE_DIAGNOSIS.md`
7. `apps/backend/JEASR_DATABASE_RECOVERY_PLAN.md`
8. `apps/backend/check-db.cjs`
9. `apps/backend/check-db.sql`
10. `apps/backend/prisma/migrations/20261021170000_student_document_search/`
11. `apps/backend/scripts/normalize-knowledge-chunks.ts`
12. `apps/backend/src/modules/knowledge-base/student-search.database.spec.ts`
13. `docs/` (contained `REPORT_2026-10-19.md` at baseline)
14. `r_Appjeasr`
15. `utput \`n========== IGNORE CHECK ==========`

### 2.2 Four later untracked additions that must also be preserved

These four artifacts were added after the original 15-artifact baseline and are evidence for this workstream:

1. `JEASR_RECOVERY_BASELINE_20261126.md`
2. `JEASR_BASELINE_BACKEND_TEST.txt`
3. `JEASR_BASELINE_FLUTTER_ANALYZE.txt`
4. `JEASR_FINAL_RECOVERY_REPORT_20261126.md`

### 2.3 Other later additions

Additional untracked hardening specs, migrations, mobile files, generated build metadata, and documentation files may be present from parallel workers. They are outside the ownership of this file. Do not delete, move, or rewrite them as part of SEC-081 or SEC-103.

---

## 3. File-level map — SEC-081 to SEC-114

Paths are repository-relative. “Verification strategy” describes a **planned** check only; no result is asserted here. DB-gated Jest suites remain skipped by their existing `TEST_DATABASE_URL` gates unless an owner explicitly configures an isolated test database.

| ID | Provisional focus (code-evidence proxy) | Implementation location | Dependency | Verification strategy (planned) | Status |
|---|---|---|---|---|---|
| SEC-081 | Second-remediation baseline map and additive production-baseline notes | `docs/SECOND_REMEDIATION_MAP.md`; `README.md` §37 | Frozen Phase 0 facts and preservation lists in §1–2 | Review the file for additive-only content, exact branch/HEAD/diffstat, and absence of test-pass claims | `[PENDING_FINAL_REPORT]` |
| SEC-082 | Bootstrap hardening: bounded bodies, avatars-only static prefix, production fail-fast | `apps/backend/src/main.ts`; `apps/backend/src/main.hardening.spec.ts` | `TRUST_PROXY_HOPS`, `CORS_ORIGINS`, `NODE_ENV`, `JWT_SECRET`, `DATABASE_URL` | Run `npm run build` and `npm test -- --runInBand`; inspect `main.hardening.spec.ts` assertions | `[PENDING_FINAL_REPORT]` |
| SEC-083 | Tenant-aware Prisma read/write scoping and cross-tenant rejection | `apps/backend/src/core/tenancy/tenant.extension.ts`; `apps/backend/src/core/tenancy/tenant-enforcement.spec.ts` | Authenticated tenant context from JWT/`AsyncLocalStorage` | Run tenant-enforcement and multi-tenancy isolation specs in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-084 | Tenant derivation without client header or default-tenant fallback | `apps/backend/src/core/tenancy/tenancy.middleware.ts`; `apps/backend/src/core/tenancy/tenant-context.service.ts` | Verified JWT; tenant extension | Run tenancy specs; confirm `x-institution-id` and fallback values are ignored | `[PENDING_FINAL_REPORT]` |
| SEC-085 | Raw `prisma.system` escape hatch gated in production | `apps/backend/src/core/database/prisma.service.ts` | `ALLOW_SYSTEM_PRISMA` | Run `tenant-enforcement.spec.ts`; confirm production default throws | `[PENDING_FINAL_REPORT]` |
| SEC-086 | Shared abuse-counter schema and migration | `apps/backend/prisma/schema.prisma`; `apps/backend/prisma/migrations/20261126000000_add_rate_limit_counters/migration.sql` | Prisma 6.4 CLI; isolated DB only for any migration execution | Run `npx prisma@6.4.0 validate` and `npx prisma@6.4.0 generate`; `migrate deploy` only against explicitly isolated DB | `[PENDING_FINAL_REPORT]` |
| SEC-087 | Rate-limit bucketing on verified bearer identity | `apps/backend/src/core/security/abuse-rate-limit.middleware.ts`; `apps/backend/src/core/security/abuse-rate-limit.hardening.spec.ts` | JWT verification; shared counter model | Run `abuse-rate-limit.hardening.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-088 | Heartbeat abuse rule and fail-closed counter behavior | `apps/backend/src/core/security/abuse-rate-limit.middleware.ts`; `apps/backend/src/core/security/abuse-rate-limit.hardening.spec.ts` | Shared counter backend | Run the hardening spec; confirm forged/expired tokens remain anonymous | `[PENDING_FINAL_REPORT]` |
| SEC-089 | JWT algorithm/issuer/audience pinning and DB-backed claim revalidation | `apps/backend/src/modules/auth/jwt-config.ts`; `apps/backend/src/modules/auth/jwt.strategy.ts` | `JWT_SECRET`, `JWT_EXPIRES_IN`, user/role persistence | Run auth-stage3b and JWT config specs in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-090 | Default-deny guards and explicit public-route metadata | `apps/backend/src/modules/auth/jwt-auth.guard.ts`; `apps/backend/src/modules/auth/auth.controller.ts`; `apps/backend/src/app.controller.ts` | Roles guard and JWT strategy | Run guard/controller specs; enumerate intended public routes without starting a server in this workstream | `[PENDING_FINAL_REPORT]` |
| SEC-091 | Student registration OTP before JWT issuance | `apps/backend/src/modules/auth/auth.service.ts`; `apps/backend/src/modules/auth/student-registration-otp.spec.ts` | OTP delivery config, rate limits, self-registration flag | Run `student-registration-otp.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-092 | Registration verification-state handoff to the mobile client | `apps/backend/src/modules/auth/email-verification-state.ts`; `apps/mobile/lib/features/auth/presentation/registration_otp_dialog.dart` | Backend OTP endpoints and client auth provider | Review contract alignment; run backend auth specs and `flutter test --no-pub` in separately owned gates | `[PENDING_FINAL_REPORT]` |
| SEC-093 | Minimal public registration-metadata route | `apps/backend/src/modules/auth/auth.controller.ts`; `apps/backend/src/modules/auth/auth.service.ts`; `apps/backend/src/modules/auth/registration-metadata.hardening.spec.ts` | Institution slug and academic-structure reads | Run `registration-metadata.hardening.spec.ts`; verify only identity/option lists are returned | `[PENDING_FINAL_REPORT]` |
| SEC-094 | Strict auth DTO validation and role enum enforcement | `apps/backend/src/modules/auth/dto/*`; `apps/backend/src/modules/auth/dto/input-validation.hardening.spec.ts` | Global `ValidationPipe` | Run `input-validation.hardening.spec.ts` and auth DTO specs | `[PENDING_FINAL_REPORT]` |
| SEC-095 | Academic-structure tenant, date-order, and dependency validation | `apps/backend/src/modules/academic-structure/*`; `apps/backend/src/modules/academic-structure/academic-structure-hardening.spec.ts` | Tenant extension and related course/level records | Run `academic-structure-hardening.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-096 | Assessment enrollment enforcement and bounded grade input | `apps/backend/src/modules/assessments/*`; `apps/backend/src/modules/assessments/assessment-hardening.spec.ts` | Enrollment records and DTO validation | Run `assessment-hardening.spec.ts`; DB-gated suites remain skipped by gate | `[PENDING_FINAL_REPORT]` |
| SEC-097 | Attendance tenant/enrollment checks and QR-preservation behavior | `apps/backend/src/modules/attendance/attendance.service.ts`; `apps/backend/src/modules/attendance/attendance.service.spec.ts` | Enrollment and lecture/attendance records | Run `attendance.service.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-098 | Student status uses real scoped data with no demo fallback | `apps/backend/src/modules/student/student.service.ts`; `apps/backend/src/modules/student/student.service.spec.ts`; `apps/mobile/lib/features/student/providers/student_status_provider.dart` | Authenticated student ID from `req.user.userId` | Run `student.service.spec.ts` plus the mobile analysis/test gate | `[PENDING_FINAL_REPORT]` |
| SEC-099 | QR HMAC integrity, no demo course ID, and enrollment-bound check-in | `apps/backend/src/modules/lecture/lecture.service.ts`; `apps/backend/src/modules/lecture/lecture.service.spec.ts` | QR secret, enrollment records, tenant context | Run `lecture.service.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-100 | Heartbeat binding, ownership, and server-authoritative reschedule conflicts | `apps/backend/src/modules/lecture/lecture.service.ts`; `apps/backend/src/modules/lecture/lecture.controller.ts`; `apps/backend/src/modules/lecture/dto/lecture.dto.ts` | Lecture ownership, tenant scope, hourly/location collision checks | Run `lecture.service.spec.ts`; review reschedule DTO bounds | `[PENDING_FINAL_REPORT]` |
| SEC-101 | Static passcode default removal in schema/migration | `apps/backend/prisma/schema.prisma`; `apps/backend/prisma/migrations/20261126010000_harden_lecture_attendance/migration.sql` | Prisma 6.4 CLI; isolated DB only for any migration execution | Run `npx prisma@6.4.0 validate`; review migration SQL; deploy only against explicitly isolated DB | `[PENDING_FINAL_REPORT]` |
| SEC-102 | Tenant query indexes for hot multi-tenant paths | `apps/backend/prisma/schema.prisma`; `apps/backend/prisma/migrations/20261126020000_tenant_query_indexes/migration.sql` | Prisma 6.4 CLI; isolated DB only for any migration execution | Run schema validation/generation; review migration SQL before controlled deployment | `[PENDING_FINAL_REPORT]` |
| SEC-103 | Static-check CI workflow without production secrets | `.github/workflows/ci.yml` | `apps/backend/package.json`, `apps/backend/package-lock.json`, `apps/mobile/pubspec.yaml`, `apps/mobile/pubspec.lock` | Run the workflow after commit/review in GitHub Actions; newly created and **unexecuted** | `[PENDING_FINAL_REPORT]` |
| SEC-104 | Environment contract documentation without values | `apps/backend/.env.example`; `README.md` §37.2 | Secret manager/owner-side provisioning | Review that names are documented and values are never committed or printed | `[PENDING_FINAL_REPORT]` |
| SEC-105 | Production CORS/Swagger/proxy runtime configuration | `apps/backend/src/main.ts`; `apps/backend/.env.example`; `README.md` §37.4 | `CORS_ORIGINS`, `SWAGGER_ENABLED`, `TRUST_PROXY_HOPS` | Run `main.hardening.spec.ts`; review deployment config with owner | `[PENDING_FINAL_REPORT]` |
| SEC-106 | Liveness/readiness separation with real DB probe | `apps/backend/src/app.controller.ts`; `apps/backend/src/app.controller.spec.ts` | Prisma connectivity in a controlled environment | Run `app.controller.spec.ts`; DB readiness against isolated DB remains owner-side | `[PENDING_FINAL_REPORT]` |
| SEC-107 | Student knowledge search scoped to enrolled cohort/course | `apps/backend/src/modules/knowledge-base/knowledge-base.service.ts`; `apps/backend/src/modules/knowledge-base/student-search-hardening.spec.ts` | Enrollment and document/chunk records; tenant context | Run `student-search-hardening.spec.ts`; DB-gated search spec remains skipped unless explicitly enabled | `[PENDING_FINAL_REPORT]` |
| SEC-108 | No duplicate per-process student-search limiter | `apps/backend/src/modules/knowledge-base/knowledge-base.service.ts`; `apps/backend/src/modules/knowledge-base/student-search-hardening.spec.ts` | Shared middleware rate limiter from SEC-087/088 | Run `student-search-hardening.spec.ts` and abuse-limit specs | `[PENDING_FINAL_REPORT]` |
| SEC-109 | Cohort report pseudonymization and AI payload minimization | `apps/backend/src/modules/reports/reports.service.ts`; `apps/backend/src/modules/reports/reports-privacy.hardening.spec.ts`; `apps/mobile/lib/features/admin/presentation/cohort_status_report_screen.dart` | Exact `OMNIROUTE_MODEL_REPORTS`; database-authoritative statistics | Run `reports-privacy.hardening.spec.ts` and mobile gate | `[PENDING_FINAL_REPORT]` |
| SEC-110 | Course-document upload assignment and size validation | `apps/backend/src/modules/documents/documents.service.ts`; `apps/backend/src/modules/documents/documents-hardening.spec.ts` | Faculty-course assignment and tenant context | Run `documents-hardening.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-111 | Institution-admin enrollment writes verified inside the tenant | `apps/backend/src/modules/institution-admin/institution-accounts.service.ts`; `apps/backend/src/modules/institution-admin/enrollment-tenant-hardening.spec.ts` | Course IDs from authenticated institution; DTO validation | Run `enrollment-tenant-hardening.spec.ts` in the controlled Jest gate | `[PENDING_FINAL_REPORT]` |
| SEC-112 | Avatar upload content validation and restricted static exposure | `apps/backend/src/modules/users/users.service.ts`; `apps/backend/src/main.ts`; `apps/backend/src/modules/users/users.spec.ts` | Magic-byte checks and generated-avatar directory | Run `users.spec.ts` and `main.hardening.spec.ts` | `[PENDING_FINAL_REPORT]` |
| SEC-113 | Exact OmniRoute model identifiers, no fallback, quota accuracy | `apps/backend/src/core/ai/omniroute.client.ts`; `apps/backend/src/modules/ai-assistant/*`; `apps/backend/src/modules/learning-identity/*` | `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY`, `AI_GATEWAY_URL`, `OMNIROUTE_API_KEY` | Run AI client/quota/learning-identity specs; verify no fallback strings and `isAvailable: false` degradation | `[PENDING_FINAL_REPORT]` |
| SEC-114 | Mobile remediation flows, HTTPS API requirement, and no production URLs | `apps/mobile/lib/core/network/api_client.dart`; `apps/mobile/test/mobile_remediation_flows_test.dart`; `apps/mobile/lib/apps/*` | Release base URL supplied by owner; three independent app targets | Run `flutter analyze --no-pub` and `flutter test --no-pub` in the controlled Flutter gate | `[PENDING_FINAL_REPORT]` |

---

## 4. Notes for the final report

- Replace every `[PENDING_FINAL_REPORT]` value with the actual verification outcome, evidence reference, and residual risk.
- Keep ID rows separate even where several IDs share one spec file; shared test code is shared coverage, not finding closure.
- Do not convert “planned verification” into “passed” without executed evidence.
- Record deployment, migration, secret rotation, and runtime connectivity as owner-side items unless evidence exists.
