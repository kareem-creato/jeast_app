# JEASR — Actual Application State

Audit date: 2026-12-04  
Repository: `C:\jeasr_App\jeasr`  
Mission: JEASR-PRA-001, independent pre-release assessment

## Executive decision

**Overall verdict: `NOT_READY_FOR_PRODUCTION`.** The repository contains substantial product flows and the current backend Jest suite passes, but this is not evidence of an operational production system. A confirmed concurrency gap remains in lecture rescheduling; active Flutter verification is incomplete for FC-02; database migration/runtime state, external delivery, storage, backups, capacity, and deployment have not been verified. The repository contains static CI, but no production deployment definition or documented rollback/restore runbook was identified in the inspected files.

This report does not reopen R11–R22, R24, R25, or FC-01. FC-02 remains PARTIAL. R23 remains separate; its authorized additive migration exists but was not applied. No secrets or `.env` values were inspected or printed.

## JEASR — ACTUAL APPLICATION STATE

1. **Is the application actually working?** Some source-level and mock-tested paths are present; this audit did not start the system against a database or provider. Therefore a complete operational answer is **not verifiable**.
2. **Which journeys have positive execution evidence?** The current backend Jest suite passed 505 tests. Prior task reports record focused R24/R25/FC-01 checks and backend builds; FC-01’s two Flutter tests and analyzer were reported passed by the user. These remain bounded test evidence, not device or production behavior.
3. **Which are partial?** Most of the 72 baseline functions have source paths but lack complete runtime/database/provider/device acceptance. The row-level accounting is in the companion matrix.
4. **What is broken or inaccessible?** No numbered row is classified as wholly broken from serial-use source alone. A confirmed race affects rescheduling: concurrent requests may both pass a pre-write conflict check. Three numbered functions are inaccessible in the active experience; eight are backend-only; four are explicitly not implemented in the 72-row baseline; 49 source-traced journeys remain NOT_VERIFIABLE because feature-specific execution evidence is absent. Additional approved requirements remain absent, including room/hall management, durable offline attendance, Graph attendance reconciliation, and durable uploaded-file byte lifecycle.
5. **What is missing?** Production operations and evidence: database migration state, isolated PostgreSQL integration/concurrency checks, provider acceptance, object storage lifecycle, restore/rollback, observability, load/soak, mobile verification across active apps, and signed production configuration review.
6. **What security issues block deployment?** One confirmed High-severity data-integrity defect is listed in the release register (concurrent schedule reschedule). No open Critical/High security vulnerability was confirmed in the bounded source paths inspected here; that is not a clean security certification. Tenant isolation, IDOR, secret deployment, dependency CVEs, ingress policy, and database behavior are not exhaustively verified.
7. **What database/provider behavior is unverified?** PostgreSQL schema/migration state and isolation; real email/OTP delivery and retry; OmniRoute live calls; Google Console/OAuth configuration; Teams/Graph; storage ACL, durability and deletion; backup restore and load.
8. **Can we deploy today?** **No.** There is a known concurrency integrity gap and no evidence for mandatory operational prerequisites.
9. **Exact reason for the decision:** known schedule race plus unverified production database, deployment, provider, backup, monitoring, capacity, and Flutter FC-02 checks. Passing Jest and schema validation do not close these gaps.
10. **Next five priorities:** (1) make schedule rescheduling concurrency-safe and prove it against isolated PostgreSQL; (2) complete an approved migration/schema and tenant-isolation acceptance run; (3) run Flutter focused test/analyzer in an approved normal-integrity environment and complete required app regression; (4) execute non-production provider/storage acceptance; (5) establish deployment, secrets, backup/restore, monitoring, rollback and load acceptance.

## Executive scorecard

| Dimension | Score | Evidence | Status |
|---|---:|---|---|
| Functional completeness | NOT_VERIFIABLE | 72-row baseline plus 35 overlapping approved-requirement entries; approved product denominator and acceptance ownership are incomplete; more gaps exist outside the numbered baseline. | NOT_VERIFIABLE |
| Functional reliability | NOT_VERIFIABLE | Backend Jest 505 passed / 37 skipped; tests are not a defined set of end-to-end critical journeys and 37 were skipped. | NOT_VERIFIABLE |
| Security readiness | NOT_VERIFIABLE | One confirmed high data-integrity release blocker; no exhaustive endpoint/IDOR review, live DB isolation, dependency scan, or production config review. | NOT_VERIFIABLE |
| Test verification | NOT_VERIFIABLE | Current backend unit/mock suite and Prisma validation executed; Flutter FC-02, build, DB integration, device, provider, load and deployment categories remain incomplete. Required-category denominator is not defined. | NOT_VERIFIABLE |
| Deployment readiness | NOT_VERIFIABLE | No deployment, migration state, restore, provider, ingress, monitoring, or capacity acceptance. No deployment manifests were found in the bounded repository scan. | NOT_VERIFIABLE |
| Overall release decision | — | Known schedule race and multiple mandatory operational checks remain. | **NOT_READY_FOR_PRODUCTION** |

No percentage is fabricated: the 72 baseline inventory and 35 requirements overlap, omit owner-approved acceptance boundaries, and do not define a denominator for reliable completeness/reliability/security/deployment scores.

## Repository and architecture state

- Expected branch and HEAD are unchanged at the final checkpoint: `feature/institution-account-flow` / `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- The repository has distinct student, faculty, and institution Flutter app entry points and active role routers under `apps/mobile/lib/apps/{student,faculty,institution}`. A legacy shared dashboard/router remains; its links are not interchangeable with active routers.
- Backend modules are separated under `apps/backend/src/modules` (auth, users, student, faculty, institution-admin, academic structure, lecture, attendance, assessments, documents, knowledge, AI, learning identity, reports).
- `.github/workflows/ci.yml` is a static CI workflow. It installs packages, builds/tests the backend, runs Flutter analyze/tests, and resolves the checked-in Flutter lockfile. It has no deployment, production migration, backup, or rollback job. The CI Flutter path was not run in this audit.
- No Dockerfile, Compose, hosting, reverse-proxy, Terraform, Kubernetes, or deployment manifest was identified in the bounded file scan. This is not evidence that no external infrastructure exists.
- Backend `main.ts` requires production security variables and explicit CORS/proxy configuration, disables Swagger in production, and enables shutdown hooks. `/health`, `/health/live`, and DB-backed `/health/ready` are present. These source controls do not verify production provisioning or supervision.
- Three mobile apps are separate entry points within the mobile workspace; this audit did not establish independent release artifacts/signing or execute their builds.

## Functional inventory summary

The companion [`JEASR_COMPLETE_FUNCTIONAL_STATUS_MATRIX_20261204.md`](JEASR_COMPLETE_FUNCTIONAL_STATUS_MATRIX_20261204.md) contains the 72 numbered baseline rows, source traces, current conservative status, and evidence limits.

| Current status, 72 numbered rows only | Count |
|---|---:|
| WORKING | 0 |
| WORKING_WITH_LIMITATIONS | 0 |
| PARTIALLY_WORKING | 8 |
| BROKEN | 0 |
| INACCESSIBLE | 3 |
| BACKEND_ONLY | 8 |
| FRONTEND_ONLY | 0 |
| NOT_IMPLEMENTED | 4 |
| NOT_VERIFIABLE | 49 |
| **TOTAL** | **72** |

The zero `BROKEN` count means no numbered journey was proven wholly unusable in this bounded pass. The schedule race remains a confirmed failure mode under concurrent reschedule, affecting a partially verified row. The 49 NOT_VERIFIABLE rows have source traces but no adequate feature-specific execution proof; source presence was not promoted to functionality. These counts do not absorb additional approved requirements outside the 72 baseline. The prior inventory records 35 approved-requirement entries with historical states 6 IMPLEMENTED_SOURCE, 15 PARTIALLY_IMPLEMENTED, 13 NOT_IMPLEMENTED and 1 NOT_VERIFIABLE; those overlapping states were not independently recounted during this audit.

## Source and automated verification

Current checks performed in this audit:

| Command | Working directory | Result |
|---|---|---|
| `npm test -- --runInBand` | `apps/backend` | **TEST_EXECUTED_PASS**; exit 0; 55 suites passed, 10 skipped; 505 tests passed, 37 skipped, 542 total; Jest time 129.345 s. The DB-gated suites were skipped; no live provider acceptance is claimed. |
| `node_modules/.bin/prisma.cmd validate --schema prisma/schema.prisma` | `apps/backend` | Exit 0; schema valid; 8.239 s. Prisma reported that environment variables were loaded from `.env`; no values were displayed. Validation did not connect to or inspect a database. |

The backend production build was **not rerun**. An ignored `apps/backend/dist` existed before this audit with a prior timestamp; running the normal build would overwrite that existing generated directory, and no clean isolated output configuration was established. Prior FC-02/R25 reports record **BUILD_VERIFIED** passes at their respective checkpoints; those are historical, not a build of the exact audit-time tree.

Flutter was not invoked. The current execution context has a recorded Low Mandatory Level and cannot acquire SDK A’s existing `flutter.bat.lock`; no bypass, permission change, lock manipulation, or alternate SDK was attempted. FC-01’s final SDK A focused test (**TEST_EXECUTED_PASS**, 2 tests) and analyzer pass are user-reported historical evidence. FC-02 test/analyzer remain **NOT_VERIFIABLE**. The backend CI workflow’s Flutter job is configuration evidence only.

No test/build/analyzer was run against a production database/provider/device; no migration was applied. Evidence labels not established by this audit are `RUNTIME_VERIFIED`, `DATABASE_VERIFIED`, `DEVICE_VERIFIED`, `PROVIDER_VERIFIED`, and `DEPLOYMENT_VERIFIED`; all remain **NOT_VERIFIABLE**. Test-source presence (`TEST_SOURCE_EXISTS`) is not counted as execution evidence.

## Findings and release blockers

See [`JEASR_SECURITY_AND_RELEASE_BLOCKERS_20261204.md`](JEASR_SECURITY_AND_RELEASE_BLOCKERS_20261204.md). The confirmed technical release blocker is the non-atomic schedule conflict-check/write path (`lecture.service.ts:782-839`). Other blockers are verification/operations gaps rather than asserted source vulnerabilities: live schema/tenant acceptance, Flutter FC-02, provider/storage acceptance, backup/restore, capacity, production configuration, and deployment/rollback procedures.

Historical code findings BK-02 registration email enumeration and PD-01 OTP email HTML interpolation were rechecked in current source: the institution registration path now uses a generic pre-proof response (`auth.service.ts:702-721`), and `sendOtpEmail` applies `escapeHtml(userName)` (`email.service.ts:25-37, 98-112`). Student email remains non-unique (`schema.prisma:219-281`, `@@index([email])`); shared personal-email behavior is preserved. This does not establish every registration timing or API-contract property.

## Six readiness dimensions and next work

All five quantitative readiness scores are `NOT_VERIFIABLE` because the accepted capability denominator or verification-category denominator is undefined/incomplete. This is deliberately not converted into a percentage. The overall release decision is `NOT_READY_FOR_PRODUCTION`.

Prioritized work, dependencies, acceptance criteria and effort ranges are in [`JEASR_REMAINING_WORK_AND_RELEASE_PLAN_20261204.md`](JEASR_REMAINING_WORK_AND_RELEASE_PLAN_20261204.md). No remediation was performed as part of this audit.

## Final counts and evidence totals

- Features inspected for this matrix: 72 baseline function rows; plus 35 overlapping approved-requirement entries reviewed from the prior audit. This does not claim every source path was independently traced end to end in this pass.
- Working: 0; partially working: 8; broken numbered rows: 0; inaccessible: 3; backend-only: 8; not implemented: 4; not verifiable: 49. The confirmed concurrency defect is a conditional failure mode within a partially verified scheduling path.
- Unified findings register: 0 Critical, 1 High (confirmed schedule integrity defect), 7 Medium (release/assurance blockers), 1 Low (registration recovery-contract concern). Medium entries include verification gaps, not seven proven security vulnerabilities.
- Tests actually executed: 55 passed suites / 10 skipped suites; 505 passed tests / 37 skipped; 0 test failures.
- Builds executed in this audit: 0. Prisma schema validation is not a build.
- Database checks: Prisma schema syntax validation only; 0 DB integration, migration-state, concurrency, backup/restore checks.
- Provider checks: 0 live email, AI, Google, Teams/Graph or storage checks.
- Device/load/deployment checks: 0.

## Repository integrity checkpoint

Before this audit’s four documents: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 352 porcelain rows (190 tracked worktree rows, 162 untracked, 0 staged), and `apps/mobile/pubspec.lock` SHA-256 `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`.

After the four requested documents: same branch/HEAD; expected 356 status rows (190 tracked, 166 untracked, 0 staged); same lockfile hash. No source, test, schema, migration, dependency, configuration or protected file was changed. No staging, commit, reset, clean, stash, checkout, restore, rebase, cherry-pick, database, migration, provider, deployment, ACL or security-setting operation was performed. The only intentional additions are the four requested audit documents.
