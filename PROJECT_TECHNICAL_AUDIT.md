# PROJECT_TECHNICAL_AUDIT.md

## 1. Executive Summary

- **Overall project condition:** **Unstable / not release-ready.** The repository is a large NestJS + Prisma/PostgreSQL backend and Flutter multi-target client monorepo with substantial implemented functionality, but it is currently in a **dirty, partially-migrated, in-progress state** with evidence of database drift, pending schema/migration work, severe static-quality failures in backend linting, and platform/runtime gaps that prevent confident cross-device execution.
- **General technical assessment:** Backend compiles (`npm run build`, `npx tsc -p tsconfig.build.json --noEmit` succeeded) and Flutter static checks/tests passed in this environment (`flutter analyze`: no issues; `flutter test`: 51/51 passed). However, **`prisma migrate status` reports 7 unapplied migrations on the configured database**, `npm run lint` reports **1812 problems (1611 errors, 201 warnings)**, and the working tree contains both modified core files and untracked migration/diagnostic artifacts. Documentation (`README.md`, `CLAUDE.md`, `WORK_LOG.md`) is extensive but not fully consistent with observed repository/environment state.
- **Main reasons the application does not work (as evidenced):**
  1. **Database/schema synchronization is broken for the configured environment:** `DATABASE_URL` points to `jeasr_db` (localhost), and Prisma reports 16 migrations found with 7 unapplied (`20261017130000...` through `20261021170000_student_document_search`). New schema/search changes are also present in modified/untracked files, so runtime behavior against the current DB is likely to fail or diverge.
  2. **Build/configuration and environment prerequisites are fragile/incomplete:** backend bootstrap requires `LOGIN_EVENT_HASH_SECRET` and all three `OMNIROUTE_MODEL_*` vars; `.env.example` defines many additional required/operational variables (e.g. `CREDENTIAL_EMAIL_ENCRYPTION_KEY`, SMTP, quotas/limits/rate settings) that are not present in `.env` or are environment-dependent. `uploads/` static directory is served but not present.
  3. **Cross-device mobile runtime is not verified and has concrete compatibility risks:** Flutter app defaults to `http://127.0.0.1:3000` / `http://10.0.2.2:3000` (cleartext HTTP), Android manifest has `INTERNET` but no cleartext/network-security config, iOS has no ATS exception, and platform branding/config still uses generic names/ids in places. Only static/test verification was possible here; no Android/iOS/Windows/web runtime execution against a live backend was performed.
  4. **Architecture/quality and contract risks:** tenant auto-filter extension exists but services predominantly use the base `PrismaService` client (no `tenantClient` usage found), creating a serious isolation-enforcement concern that requires verification against actual query paths. Lint health is extremely poor, indicating widespread typing/maintainability issues and potential hidden defects.
- **Most important discoveries:**
  - Repository is **not clean**: 11 modified tracked files and multiple untracked files including `apps/backend/prisma/migrations/20261021170000_student_document_search/`, `student-search.database.spec.ts`, DB diagnosis/recovery docs, scripts, and `docs/`.
  - **Actual toolchain differs from docs:** Flutter `3.47.7` / Dart `3.13.5` observed (`flutter --version`), not `3.41.7` / `3.11.5` claimed in README.
  - **Backend lint is failing massively** while build/typecheck pass, suggesting permissive build settings and high technical debt.
  - **No Dockerfiles, docker-compose, or CI workflows** found in repo (excluding dependency/vendor directories).
  - Existing Flutter and backend unit/widget/integration-style tests present, but **backend Jest/e2e suites were not executed** in this audit (not verified against current dirty DB/config state).

**Scope note:** Analysis-only audit performed from repository inspection and safe local diagnostics. No application source/config files were modified, deleted, renamed, reformatted, or dependency-updated. This report file (`PROJECT_TECHNICAL_AUDIT.md`) is the only created artifact.

---

## 2. Project Architecture

### 2.1 Technology stack (observed)

| Layer | Technology / Package | Evidence | Notes |
|---|---|---|---|
| Monorepo | Git repo, apps split into `apps/backend`, `apps/mobile` | root listing, `git status` | Root also contains `.next/`, `node_modules/`, `docs/`, `WORK_LOG.md`, `CLAUDE.md` |
| Backend runtime/framework | Node.js `v26.5.0`, npm `12.2.3`, NestJS `^11.0.1`, TypeScript `^5.7.3` | `node -v`, `npm -v`, `apps/backend/package.json` | Nest CLI build succeeds |
| Backend ORM/DB | Prisma `^6.4.0`, PostgreSQL datasource, `pgvector` extension (+ `pg_trgm` added in modified schema/migration) | `package.json`, `prisma/schema.prisma`, migration SQL | `@prisma/client` in deps |
| Backend auth/security libs | `@nestjs/jwt`, `@nestjs/passport`, `passport-jwt`, `bcryptjs`, `class-validator`, `class-transformer` | `package.json`, auth modules/guards/strategy | Google auth lib present (`google-auth-library`) |
| Backend API/docs | REST controllers, Swagger (`@nestjs/swagger`) | `src/main.ts`, controllers | Swagger served at `/api/docs` |
| Backend mail/AI integrations | `nodemailer`, custom OmniRoute HTTP client | `package.json`, `email.service.ts` refs, `core/ai/omniroute.client.ts`, AI modules | AI gateway URL/model env-driven |
| Mobile framework | Flutter `3.47.7`, Dart `3.13.5` | `flutter --version`, `dart --version` | README claims different versions |
| Mobile state/routing/network/storage | `flutter_riverpod`, `go_router`, `http`, `flutter_secure_storage`, `shared_preferences` | `apps/mobile/pubspec.yaml`, source imports | PDF/share/image/file/google_sign_in also included |
| Testing tools | Jest/ts-jest/Supertest (backend), `flutter_test` (mobile) | `package.json`, `flutter test` run | Backend Jest not executed in audit |
| Database engine target | PostgreSQL 16 (+ extensions) implied by docs/config | `.env.example`, docs, schema extensions | Actual local DB name in `.env`: `jeasr_db` (migrate status) |

### 2.2 Directory structure (high-level)

```text
/ (git repo)
├─ apps/
│  ├─ backend/                 # NestJS API, Prisma schema/migrations, tests, scripts, dist, node_modules
│  │  ├─ prisma/               # schema.prisma, migrations (tracked + 1 untracked in-progress), migration_lock
│  │  ├─ src/                  # app/bootstrap, core (ai/database/tenancy/security), modules
│  │  ├─ test/                 # e2e config/spec, setup, tenancy spec
│  │  ├─ scripts/              # maintenance/migration/load/verify scripts
│  │  ├─ dist/                 # compiled output present
│  │  └─ .env, .env.example    # local env present (ignored), example tracked/modified
│  └─ mobile/                  # Flutter app (multi-target), android/ios/web/windows/linux/macos, lib, test, build artifacts
│     ├─ lib/
│     │  ├─ main*.dart         # launcher + student/faculty/institution entrypoints
│     │  ├─ apps/{student,faculty,institution}/
│     │  ├─ core/               # l10n/network/router/storage/tenancy/theme
│     │  ├─ features/          # role/domain features (auth, student, admin, faculty, knowledge_base, ai_assistant, etc.)
│     │  └─ packages/design_system/
│     └─ assets/brand/
├─ docs/                       # untracked (contains REPORT_2026-10-19.md)
├─ .next/                      # Next.js build/cache artifacts present at root (unexpected for stated stack)
├─ node_modules/               # root node_modules present
├─ README.md, CLAUDE.md, WORK_LOG.md, tsconfig.json, package-lock.json (root)
└─ PROJECT_TECHNICAL_AUDIT.md  # this report (created)
```

### 2.3 Application architecture (observed)

- **Backend:** Modular NestJS application (`AppModule`) importing domain modules (auth, users, student, lecture, knowledge-base, ai-assistant, academic-structure, institution-admin, reports, learning-identity, faculty, documents, attendance, assessments). Global tenancy middleware applied to all routes in module config. Prisma service manages DB connection and exposes an extended tenant-aware client instance alongside base client. Bootstrap (`main.ts`) loads `.env`, enforces `LOGIN_EVENT_HASH_SECRET`, validates OmniRoute model env vars, configures trust proxy/CORS/static uploads, sets up Swagger, and listens on `PORT`/3000.
- **Security/tenancy design intent:** JWT-derived identity/tenant context, guards/decorators for auth and roles, AsyncLocalStorage tenant context, and Prisma query extension intended to inject `institutionId` filters/writes for non-global models.
- **Mobile:** Single Flutter codebase with three role-specific app entrypoints/routers plus a launcher `main.dart` selector. Riverpod for state, GoRouter for navigation, `ApiClient` over HTTP to Nest backend, secure storage for session/token/device state, localized RTL/LTR UI assets.
- **Frontend/backend relationship:** Mobile clients communicate with backend REST API (`ApiClient.baseUrl` env/default localhost/emulator bridge). No evidence of direct AI-provider calls from Flutter in inspected networking/storage paths; AI features are represented by backend modules/endpoints.
- **Platform targets:** Flutter platform directories exist for Android, iOS, Web, Windows, macOS, Linux. Actual runtime validation in this audit was **not performed** on devices/emulators/build targets beyond static inspection and Flutter analyze/test.

---

## 3. Platform Compatibility Matrix

| Platform | Build Status | Runtime Status | Issues | Evidence |
|---|---|---|---|---|
| Backend API (NestJS, Node.js on Windows host) | **PARTIALLY VERIFIED (compile/build OK, lint failed, tests not run)** | **NOT VERIFIED** | 7 unapplied DB migrations on configured `jeasr_db`; lint 1812 problems; required env completeness uncertain (`.env` missing many example vars); dirty/untracked in-progress files; e2e/Jest not executed; `uploads/` dir absent | `npm run build` exit success; `npx tsc -p tsconfig.build.json --noEmit` success; `npm run lint` failed (1811 errors, 201 warnings); `npx prisma migrate status` shows unapplied migrations; `main.ts`, `.env/.env.example` inspection |
| Android (Flutter) | **NOT VERIFIED** | **NOT VERIFIED** | Cleartext HTTP defaults to backend (`127.0.0.1`/`10.0.2.2`) with no `usesCleartextTraffic`/network security config; generic app label/id/signing TODO; no device/emulator build run | `AndroidManifest.xml` (main/debug/profile), `build.gradle.kts`, `settings.gradle.kts`, `api_client.dart` baseUrl logic; no build command executed |
| iOS (Flutter) | **NOT VERIFIED** | **NOT VERIFIED** | No ATS exception for HTTP backend; generic display/name; CocoaPods/Xcode build not verifiable on Windows; no runtime test | `ios/Runner/Info.plist`, project files present; host is Windows |
| Web (Flutter) | **NOT VERIFIED** | **NOT VERIFIED** | Generic manifest/title/description; backend CORS enabled but no runtime integration test; base href placeholder standard | `web/index.html`, `web/manifest.json`, `flutter analyze/test` passed (not web runtime) |
| Windows desktop (Flutter) | **NOT VERIFIED** | **NOT VERIFIED** | Generic binary/app naming (`mobile`), no runtime verification; localhost backend assumption may require running backend | `windows/CMakeLists.txt`, `windows/runner/*` present |
| macOS desktop (Flutter) | **NOT VERIFIED** | **NOT VERIFIED** | Project files present but cannot build/verify on Windows host | `macos/` directory present |
| Linux desktop (Flutter) | **NOT VERIFIED** | **NOT VERIFIED** | Project files present but runtime/build not verified in this environment | `linux/` directory present |

---

## 4. Critical Issues — P0

### AUD-001 — Database migrations not applied to configured backend database (schema/runtime drift)
- **Severity:** CRITICAL (P0)
- **Affected files:** `apps/backend/.env`, `apps/backend/prisma/schema.prisma`, `apps/backend/prisma/migrations/*` (especially unapplied set), `apps/backend/prisma/migrations/20261021170000_student_document_search/` (untracked), runtime DB `postgresql://.../jeasr_db`
- **Exact location:** `npx prisma migrate status` output from `apps/backend`: "16 migrations found... Following migrations have not yet been applied: 20261017130000_login_event_types, 20261017150000_user_personal_email_contract, 20261017170000_credential_email_queue, 20261018110000_reconcile_prisma_schema, 20261018130000_login_otp_trusted_devices, 20261020120000_ai_quota_costing, 20261021170000_student_document_search". `.env` contains `DATABASE_URL=<SET_REDACTED>` (redacted in audit read) but migrate status resolved to datasource `jeasr_db` at `localhost:5432`.
- **Technical explanation:** The backend is configured to use a local PostgreSQL database that is behind the migration history expected by the repository. Additionally, schema and migration artifacts for student document search are currently modified/untracked in the working tree, indicating ongoing change not synchronized with a migrated state.
- **Root cause:** Incomplete migration deployment/state management for the active environment combined with in-progress schema work not finalized/applied.
- **Impact:** Backend features depending on newer tables/columns/indexes/extensions/functions (login event types, credential email queue, reconciliation changes, OTP/trusted devices, AI quota/costing, student document search/pg_trgm/normalized content, etc.) can fail at runtime with SQL/Prisma errors, causing startup or request failures and blocking end-to-end app functionality.
- **Recommended solution:** Freeze/complete schema changes, ensure migration set is consistent (tracked and ordered), apply migrations to the correct target database in a controlled environment, regenerate Prisma client as needed, and re-run backend integration/e2e tests against a migrated test database. Do not apply to production without backup/approval.
- **Dependencies / affected components:** Auth/login events/OTP, credential emails, AI quota/costing, knowledge base/student search, reconciliation-dependent schema expectations, all modules using Prisma models/tables.

### AUD-002 — Repository is in a dirty/in-progress state with modified core backend files and untracked migration/diagnostic artifacts
- **Severity:** CRITICAL (P0)
- **Affected files:** Modified: `WORK_LOG.md`, `apps/backend/.env.example`, `apps/backend/package.json`, `apps/backend/prisma/schema.prisma`, `apps/backend/scripts/verify-schema-sync.js`, `apps/backend/src/modules/ai-assistant/ai-assistant.controller.ts`, `apps/backend/src/modules/ai-assistant/ai-assistant.service.ts`, `apps/backend/src/modules/knowledge-base/dto/knowledge-base.dto.ts`, `apps/backend/src/modules/knowledge-base/knowledge-base.controller.ts`, `apps/backend/src/modules/knowledge-base/knowledge-base.service.spec.ts`, `apps/backend/src/modules/knowledge-base/knowledge-base.service.ts`. Untracked: `apps/backend/JEASR_DATABASE_DIAGNOSIS.md`, `apps/backend/JEASR_DATABASE_RECOVERY_PLAN.md`, `apps/backend/check-db.cjs`, `apps/backend/check-db.sql`, `apps/backend/prisma/migrations/20261021170000_student_document_search/`, `apps/backend/scripts/normalize-knowledge-chunks.ts`, `apps/backend/src/modules/knowledge-base/student-search.database.spec.ts`, `docs/`.
- **Exact location:** `git status --short` output; `git diff --stat` shows 11 files changed, 330 insertions(+), 42 deletions(-).
- **Technical explanation:** Core schema, config, scripts, and feature modules (AI assistant, knowledge base/student search) are mid-change. A new migration exists only as an untracked directory, so the effective "source of truth" for DB evolution is not fully committed.
- **Root cause:** Ongoing development/debugging work left uncommitted and partially integrated.
- **Impact:** Reproducible builds/runs across machines are unreliable; behavior may differ from committed history and from deployed DBs; onboarding and CI (if added) cannot trust the checked-in state. High risk of "works on one machine" failures and accidental omission of required migration/code.
- **Recommended solution:** Triage and stabilize changes: complete or revert in-progress work, commit coherent units (including required migrations/tests/docs) or isolate in a branch/worktree, and verify against a clean environment and migrated database.
- **Dependencies / affected components:** Backend knowledge search, AI assistant, schema sync tooling, database deployment, all developers/environments consuming repo state.

### AUD-003 — Backend lint gate is severely broken (1812 problems), indicating high defect/maintenance risk despite successful build
- **Severity:** CRITICAL (P0) for engineering quality/release confidence (not a compile blocker in current config)
- **Affected files:** Widespread across `apps/backend/src/**` and `apps/backend/test/**` (lint output evidence), including core modules/services/controllers/specs.
- **Exact location:** `cd apps/backend; npm run lint` completed with `✖ 1812 problems (1611 errors, 201 warnings)`. Examples include extensive `@typescript-eslint/no-unsafe-*`, unused vars, async-without-await, and empty blocks across many modules (full output captured by shell).
- **Technical explanation:** ESLint rules fail across a large portion of the codebase. TypeScript build still succeeds (`tsc --noEmit`, `nest build`), implying either less strict compiler enforcement for these patterns or lint rules stricter than build config.
- **Root cause:** Accumulated type-safety debt (`any` usage/unsafe operations), inconsistent code quality standards, and/or lint configuration not enforced in CI/local workflow.
- **Impact:** Increased probability of runtime null/shape errors, auth/tenant/data-handling bugs, and regressions; difficult refactoring; unreliable automated quality signal. Teams cannot trust lint as a correctness gate.
- **Recommended solution:** Establish an enforceable lint baseline (fix errors incrementally or introduce scoped temporary suppressions with tracked debt), prioritize safety-critical modules (auth, tenancy, DB access, AI/search), and add CI gating once stabilized.
- **Dependencies / affected components:** Entire backend codebase, developer workflow, future CI/CD.

---

## 5. High Issues — P1

### AUD-004 — Tenancy auto-isolation extension may be ineffective for most data access paths (base Prisma client used instead of tenant-extended client)
- **Severity:** HIGH (P1)
- **Affected files:** `apps/backend/src/core/database/prisma.service.ts`, `apps/backend/src/core/tenancy/tenant.extension.ts`, `apps/backend/src/core/tenancy/tenancy.middleware.ts`, service files under `apps/backend/src/modules/**` (pattern)
- **Exact location:** `prisma.service.ts`: `public tenantClient = createTenantPrismaClient(this);` `tenant.extension.ts`: `createTenantPrismaClient` applies `$extends` to passed client and injects `institutionId` for selected operations when tenant context exists. Codebase search: no occurrences of `tenantClient` usage found; `this.prisma.` used broadly in services.
- **Technical explanation:** Prisma client extensions return an extended client; extension behavior applies to calls made through that extended client. Since services inject/use `PrismaService` (base client) and not `tenantClient`, automatic tenant filtering/injection provided by the extension may not execute for normal queries.
- **Root cause:** Architectural wiring gap between tenant-extension implementation and actual repository/service usage pattern.
- **Impact:** Potential cross-tenant data leakage or missed tenant scoping if any query path omits explicit `institutionId` constraints; undermines stated "automatic tenant filter" guarantee. Security impact depends on per-query guards/service logic (requires full path-by-path verification).
- **Recommended solution:** Audit all data-access paths and standardize on a single enforced access pattern (e.g., always use tenant-extended client for tenant-scoped models, or enforce scoping in repository layer with tests). Add/maintain automated multi-tenancy isolation tests covering real modules.
- **Dependencies / affected components:** All tenant-owned entities (most schema models except global exempt), authz/tenancy guarantees, compliance/privacy posture.

### AUD-005 — Backend environment configuration is incomplete/misaligned with example and feature requirements
- **Severity:** HIGH (P1)
- **Affected files:** `apps/backend/.env`, `apps/backend/.env.example` (modified), `apps/backend/src/main.ts`, `apps/backend/src/core/ai/omniroute.client.ts`, modules using SMTP/credential email/limits/AI settings
- **Exact location:** `.env` (present) contains set/redacted values for `DATABASE_URL`, `JWT_SECRET`, `AI_GATEWAY_URL`, `PORT`, `LOGIN_EVENT_HASH_SECRET`, and three `OMNIROUTE_MODEL_*` vars; it does **not** show many variables documented in `.env.example` (e.g. `CREDENTIAL_EMAIL_ENCRYPTION_KEY`, `CREDENTIAL_EMAIL_JOB_RETENTION_DAYS`, `LOGIN_URL`, `SMTP_*`, `OTP_*`, `TRUST_PROXY_HOPS`, `OMNIROUTE_API_KEY`, `SELF_REGISTRATION_ENABLED`, `MAX_*`, `STUDENT_SEARCH_RATE_LIMIT*`, AI pricing/quota vars, auth limit vars, `BCRYPT_ROUNDS`, `JWT_EXPIRES_IN`, retention vars). `main.ts` fails startup if `LOGIN_EVENT_HASH_SECRET` missing/weak or OmniRoute models invalid. `main.ts` serves static assets from `join(process.cwd(), 'uploads')`; `apps/backend/uploads/` directory not present.
- **Technical explanation:** Required bootstrap secrets/models appear configured locally, but broader operational configuration is sparse relative to the example and evolving features. Some features may rely on defaults; others (e.g. credential email encryption/delivery, SMTP OTP/notifications, search/rate/AI quota controls) may fail or behave unexpectedly if env-dependent code expects explicit values.
- **Root cause:** Environment drift, in-progress feature additions (modified `.env.example`), and lack of a validated environment contract/checklist per deployment target.
- **Impact:** Startup/runtime failures in specific flows (email/OTP/credential delivery, AI gateway calls if endpoint/key invalid, quotas/limits misconfiguration), inconsistent behavior across environments, and difficult diagnosis on other devices.
- **Recommended solution:** Define mandatory vs optional env vars with runtime validation per module, provide a complete non-secret `.env.example`, ensure required dirs/resources exist or are created, and document environment-specific values (dev/test/prod). Keep secrets out of repo.
- **Dependencies / affected components:** Auth/OTP/credential emails, AI assistant/reports/learning identity, knowledge upload/search, deployment/startup reliability.

### AUD-006 — Mobile cross-device backend connectivity relies on cleartext HTTP defaults and lacks verified network/security configuration for real devices
- **Severity:** HIGH (P1)
- **Affected files:** `apps/mobile/lib/core/network/api_client.dart`, `apps/mobile/android/app/src/main/AndroidManifest.xml`, `apps/mobile/android/app/src/debug/AndroidManifest.xml`, `apps/mobile/android/app/src/profile/AndroidManifest.xml`, `apps/mobile/ios/Runner/Info.plist`
- **Exact location:** `api_client.dart`: `baseUrl` uses `JEASR_API_BASE_URL` if provided, else Android -> `http://10.0.2.2:3000`, others -> `http://127.0.0.1:3000`. Main Android manifest declares `INTERNET` only (no `android:usesCleartextTraffic`, no `networkSecurityConfig`). iOS `Info.plist` contains no `NSAppTransportSecurity` exceptions.
- **Technical explanation:** Default configuration assumes a locally running backend reachable via loopback/emulator bridge over HTTP. Modern mobile platforms restrict cleartext traffic and device networking differs from emulator/desktop localhost; physical devices cannot reach `127.0.0.1`/`10.0.2.2` on the host without explicit host IP/tunneling and permitted transport policy.
- **Root cause:** Development-oriented defaults without platform-specific secure/network configuration and no verified per-device deployment settings.
- **Impact:** App may fail to login/load data on physical Android/iOS devices and in stricter network environments; "fails to run correctly across multiple devices" symptom is consistent with this configuration risk. (Runtime not executed here: **NOT VERIFIED**.)
- **Recommended solution:** Parameterize `JEASR_API_BASE_URL` per environment/device, use HTTPS for non-local deployments, add explicit Android cleartext/network security config only where justified, configure iOS ATS appropriately, and validate on emulator and physical devices.
- **Dependencies / affected components:** All Flutter apps/features requiring backend API access.

### AUD-007 — Prisma migration history/state is inconsistent with tooling expectations (schema-sync/test DB guard, unapplied migrations, in-progress migration)
- **Severity:** HIGH (P1)
- **Affected files:** `apps/backend/scripts/verify-schema-sync.js`, `apps/backend/prisma/schema.prisma`, `apps/backend/prisma/migrations/*`, untracked `apps/backend/prisma/migrations/20261021170000_student_document_search/`, `docs/REPORT_2026-10-19.md` (untracked historical context)
- **Exact location:** `npm run verify:schema-sync` failed with `DATABASE_URL must point to the migrated jeasr_test database.`; `prisma migrate status` reported 7 unapplied migrations on configured DB; working tree includes schema and knowledge-base changes aligned with untracked student-search migration.
- **Technical explanation:** The repository includes a schema-sync verification script with a safety constraint (test DB naming/target), but the active local DB is not aligned. Migration artifacts for current code changes are not fully tracked/applied.
- **Root cause:** Multiple migration workflows/environments and unfinished migration integration.
- **Impact:** Cannot confidently validate schema parity; risk of deploying code incompatible with DB, or applying wrong migrations to wrong database. Automated schema verification cannot pass in current environment.
- **Recommended solution:** Standardize migration workflow (dev/test/prod DB targets), track/validate the in-progress migration, ensure `prisma migrate status` is clean on intended environments, and make schema-sync runnable in CI with safe test DB provisioning.
- **Dependencies / affected components:** Database reliability, CI validation, all backend modules.

---

## 6. Medium Issues — P2

### AUD-008 — Backend automated tests and e2e verification were not executed (coverage/status unconfirmed in current state)
- **Severity:** MEDIUM (P2)
- **Affected files:** `apps/backend/src/**/*.spec.ts` (31 files found), `apps/backend/test/app.e2e-spec.ts`, `apps/backend/test/jest-e2e.json`, `apps/backend/test/jest.setup.js`, `apps/backend/package.json`
- **Exact location:** Jest scripts configured (`test`, `test:e2e`, `test:cov`); backend test files exist broadly; no backend test commands executed during audit. E2E spec expects `GET /` -> `Hello World!` but app bootstrap requires DB/env validations.
- **Technical explanation:** Existing tests may pass in a prepared `jeasr_test` environment, but current dirty workspace, unapplied migrations, and environment constraints mean their present status is unknown.
- **Root cause:** Audit executed only safe/static diagnostics; environment not prepared/authorized for full DB-backed test run against correct test database.
- **Impact:** Regressions and integration breakages (especially from in-progress knowledge-base/search/auth/AI changes) may be undetected.
- **Recommended solution:** Run `npm test` and relevant DB-backed suites against a migrated, disposable `jeasr_test` database with required env vars; run e2e with controlled fixtures; capture results in CI.
- **Dependencies / affected components:** Release confidence, recently modified modules.

### AUD-009 — Documentation and observed project state are materially inconsistent
- **Severity:** MEDIUM (P2)
- **Affected files:** `README.md`, `CLAUDE.md`, `WORK_LOG.md`, `apps/backend/README.md`, `apps/mobile/README.md`, untracked `docs/REPORT_2026-10-19.md`
- **Exact location:** README claims Flutter `3.41.7` / Dart `3.11.5` and specific test badges/counts; observed environment is Flutter `3.47.7` / Dart `3.13.5`, mobile tests currently 51/51 passed, backend tests not run, and repo contains in-progress/unapplied migration work. Root `README.md` is very large (127k) and partially historical/speculative in tone.
- **Technical explanation:** Documentation mixes target-state/specification, historical reports, and operational instructions without clearly reflecting current branch/workspace reality.
- **Root cause:** Documentation not continuously reconciled with code/migration state; historical content retained inline.
- **Impact:** Misleading setup/expectations for developers and operators; incorrect assumptions during debugging.
- **Recommended solution:** Separate authoritative current-state runbook from historical/spec docs, update versions/prerequisites/DB steps/test status, and document known limitations and required env.
- **Dependencies / affected components:** Onboarding, operations, debugging accuracy.

### AUD-010 — Platform/app identity and deployment metadata remain generic/template-like in several targets
- **Severity:** MEDIUM (P2)
- **Affected files:** `apps/mobile/pubspec.yaml`, `apps/mobile/android/app/build.gradle.kts`, `apps/mobile/android/app/src/main/AndroidManifest.xml`, `apps/mobile/android/local.properties`, `apps/mobile/web/index.html`, `apps/mobile/web/manifest.json`, `apps/mobile/ios/Runner/Info.plist`, `apps/mobile/windows/CMakeLists.txt`
- **Exact location:** App label/name `mobile` in manifests/web/windows, package `mobile` in pubspec, Android `namespace/applicationId = com.jeasr.mobile`, release signing TODO using debug keys, web description "A new Flutter project.", local SDK paths in `android/local.properties`.
- **Technical explanation:** Some identifiers are set but user-facing and deployment metadata still reflect template defaults and local-machine config.
- **Root cause:** Incomplete productization/platform hardening.
- **Impact:** Confusing installs/build artifacts across intended apps/devices, release-signing blockers for Android production, and non-portable local Android config.
- **Recommended solution:** Finalize per-target app names/IDs/icons/manifests, configure proper signing/release settings, and avoid machine-specific committed/localized build assumptions where possible.
- **Dependencies / affected components:** Mobile distribution, device installation/testing, branding.

### AUD-011 — In-memory student search rate limiting is process-local and not durable/distributed
- **Severity:** MEDIUM (P2)
- **Affected files:** `apps/backend/src/modules/knowledge-base/knowledge-base.service.ts`
- **Exact location:** `private readonly searchHits = new Map<string, number[]>();` and `enforceSearchRate(...)` store/evict timestamps in memory (observed in modified service).
- **Technical explanation:** Rate-limit counters are kept in Node process memory only.
- **Root cause:** Simple local implementation for newly added/modified search throttling.
- **Impact:** Limits reset on restart and are not shared across instances/horizontal scaling; can be bypassed in multi-instance deployments and behave inconsistently.
- **Recommended solution:** Use a shared store (Redis/DB) or gateway-level rate limiting for production if enforcement must be reliable.
- **Dependencies / affected components:** Student document search endpoint abuse protection, scalability.

---

## 7. Low Issues — P3

### AUD-012 — Static upload directory referenced by backend is missing from repository/runtime layout
- **Severity:** LOW (P3)
- **Affected files:** `apps/backend/src/main.ts`
- **Exact location:** `app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });` in bootstrap; `apps/backend/uploads/` not found.
- **Technical explanation:** Server config assumes an uploads directory exists for serving files (e.g. avatars), but it is absent.
- **Root cause:** Directory not created/committed (possibly runtime-generated) and no bootstrap guard.
- **Impact:** Static file serving may fail for missing paths or cause confusion; upload features depending on this path may error until directory exists/permissions are correct.
- **Recommended solution:** Ensure directory creation at startup or deployment provisioning; document storage path and permissions.
- **Dependencies / affected components:** Profile/avatar and any file-serving features.

### AUD-013 — Root workspace contains unrelated/build artifacts and extra package metadata
- **Severity:** LOW (P3)
- **Affected files:** `.next/` (root), `node_modules/` (root), `package-lock.json` (root, minimal), `tsconfig.json` (root), `apps/mobile/build/`, `apps/mobile/.dart_tool/`, `apps/backend/dist/`, `apps/backend/node_modules/`
- **Exact location:** Root and app directory listings.
- **Technical explanation:** Build outputs, caches, and dependency folders exist in the workspace. `.gitignore` covers many patterns, but presence in local workspace can confuse diagnostics; `.next/` is unexpected given documented NestJS/Flutter stack.
- **Root cause:** Local builds/experiments and dependency installs accumulated.
- **Impact:** Harder troubleshooting, larger workspace, potential confusion about authoritative build artifacts/sources.
- **Recommended solution:** Clean non-essential local artifacts in a disposable manner where safe, clarify whether root Next.js/package files are intentional, and keep reproducible build steps documented.
- **Dependencies / affected components:** Developer experience, CI parity.

### AUD-014 — Flutter launcher entry (`lib/main.dart`) is a development app selector, not a production target
- **Severity:** LOW (P3)
- **Affected files:** `apps/mobile/lib/main.dart`, `apps/mobile/lib/main_student.dart`, `apps/mobile/lib/main_faculty.dart`, `apps/mobile/lib/main_institution.dart`
- **Exact location:** `main.dart` renders `JeasrAppLauncher` allowing manual selection among student/faculty/institution apps; dedicated target entrypoints exist separately.
- **Technical explanation:** Default `flutter run` (without `-t`) behavior depends on launcher implementation, which may not match intended per-role deployment artifacts.
- **Root cause:** Convenience launcher retained alongside production-like entrypoints.
- **Impact:** Risk of testing/running wrong app mode, accidental exposure of role selection UX in non-dev builds if default target used.
- **Recommended solution:** Reserve launcher for dev only, set explicit default target/build flavors/CI commands per app, and document canonical run/build commands.
- **Dependencies / affected components:** Mobile build/release process, QA.

---

## 8. Informational Findings — P4

### AUD-015 — Backend startup performs strict runtime validations (positive guardrails, but operationally sensitive)
- **Severity:** INFORMATIONAL (P4)
- **Affected files:** `apps/backend/src/main.ts`, `apps/backend/src/core/ai/omniroute.client.ts`
- **Exact location:** `main.ts` loads `.env`, rejects weak/missing `LOGIN_EVENT_HASH_SECRET`, calls `validateOmniRouteModels()` before app creation; OmniRoute client requires per-job model env vars and supports optional API key.
- **Technical explanation:** Fail-fast checks prevent insecure/incomplete AI/login-event configuration but require correct env provisioning before any startup/test/bootstrap.
- **Root cause:** Intentional security/config validation design.
- **Impact:** Misconfigured environments fail early (good) but can block diagnostics/tests unless setup is complete.
- **Recommended solution:** Keep validations; provide environment profiles/templates and test harness helpers for safe local/test setup.
- **Dependencies / affected components:** Local dev, CI, e2e/bootstrap.

### AUD-016 — Tenancy middleware includes fallback tenant behavior for unauthenticated/public contexts
- **Severity:** INFORMATIONAL (P4)
- **Affected files:** `apps/backend/src/core/tenancy/tenancy.middleware.ts`
- **Exact location:** If no tenant resolved from JWT or `x-institution-id`, middleware sets `tenantId = 'inst_default_1001'`.
- **Technical explanation:** A default tenant is injected when no tenant is identified, ensuring tenant context is always present.
- **Root cause:** Convenience/default-context behavior for unauthenticated/public access paths.
- **Impact:** May mask missing tenant propagation in some flows and complicate debugging; security depends on guards/routes rejecting unauthorized access appropriately. Needs validation against public endpoints.
- **Recommended solution:** Verify public-route behavior explicitly; consider requiring explicit tenant for tenant-scoped operations and limiting fallback scope.
- **Dependencies / affected components:** Tenancy, public/auth endpoints.

### AUD-017 — Flutter environment/toolchain is functional but non-standard/customized
- **Severity:** INFORMATIONAL (P4)
- **Affected files:** N/A (environment)
- **Exact location:** `flutter doctor -v`: Flutter on `[user-branch]` channel with warning; Windows/Android/Chrome/VS/connected devices/network checks passed. Android SDK path includes spaces; multiple adb binaries reported.
- **Technical explanation:** Development machine can analyze/test Flutter code, but toolchain channel and adb duplication are non-ideal.
- **Root cause:** Local environment setup choices.
- **Impact:** Potential reproducibility differences versus documented/stable Flutter channel; occasional adb/device detection confusion.
- **Recommended solution:** Prefer stable/pinned Flutter channel/SDK for team reproducibility and resolve duplicate adb paths where practical.
- **Dependencies / affected components:** Mobile builds/device testing.

### AUD-018 — Existing diagnostics/docs indicate prior database troubleshooting
- **Severity:** INFORMATIONAL (P4)
- **Affected files:** `apps/backend/JEASR_DATABASE_DIAGNOSIS.md` (untracked), `apps/backend/JEASR_DATABASE_RECOVERY_PLAN.md` (untracked), `apps/backend/check-db.cjs` (untracked), `apps/backend/check-db.sql` (untracked), `docs/REPORT_2026-10-19.md` (untracked)
- **Exact location:** Untracked files present in workspace.
- **Technical explanation:** Ad hoc investigation artifacts suggest recent DB/migration issues and recovery planning.
- **Root cause:** Active incident/debug effort.
- **Impact:** Useful context, but untracked status means knowledge/process may be lost or inconsistent with committed state.
- **Recommended solution:** Convert validated findings into tracked documentation/runbooks or remove obsolete artifacts once resolved.
- **Dependencies / affected components:** Database operations, onboarding.

---

## 9. Build & Configuration Analysis

### 9.1 Backend build/config files

| File | Status | Observed role | Findings |
|---|---|---|---|
| `apps/backend/package.json` | **Modified (dirty)**, syntactically valid | Scripts, deps, Jest config | Scripts include build/start/lint/test/e2e/migrations/maintenance. Dependencies broadly NestJS 11/Prisma 6/Jest 30 stack. |
| `apps/backend/nest-cli.json` | Present, consistent | Nest build config | Standard (`sourceRoot: src`, `deleteOutDir: true`). |
| `apps/backend/tsconfig.json` | Present | TS compiler config | `nodenext` module/resolution, `target ES2023`, `strictNullChecks: true` but `noImplicitAny: false`; `skipLibCheck: true`. |
| `apps/backend/tsconfig.build.json` | Present | Build exclusions | Excludes `node_modules`, `test`, `dist`, `**/*spec.ts`. |
| `apps/backend/.env.example` | **Modified (dirty)** | Environment contract template | Comprehensive list (DB/JWT/OTP/SMTP/AI models/rate/quota/limits). |
| `apps/backend/.env` | Present (ignored), **not tracked** | Local runtime secrets/config | Required bootstrap-critical values observed as set/redacted; many example vars absent. Must not be exposed. |
| `apps/backend/prisma/schema.prisma` | **Modified (dirty)**, `prisma validate` passed | DB schema source of truth | Adds `pg_trgm`, knowledge document scope fields/indexes, chunk normalized content/index; other models/enums. Not fully aligned with applied DB migrations. |
| `apps/backend/prisma/migrations/*` | Mostly tracked; one untracked folder | Schema evolution history | 16 migrations found; 7 unapplied to configured DB. Untracked `20261021170000_student_document_search` aligns with schema/search changes. |
| `apps/backend/scripts/verify-schema-sync.js` | **Modified (dirty)** | Migration/schema parity guard | Requires `DATABASE_URL` to point to migrated `jeasr_test` DB (failed in current environment). |
| `apps/backend/src/main.ts` | Present | Bootstrap/runtime config | Env loading, secret/model validation, trust proxy validation, CORS, static `/uploads`, Swagger, listen port. |
| Docker/CI files | **Missing** | Containerization/pipeline automation | No `Dockerfile*`, `docker-compose*`, or `.github/workflows/*` found in repo (excluding dependencies). |

**Build verification evidence:** `npm run build` ✅, `npx tsc -p tsconfig.build.json --noEmit` ✅, `npx prisma validate` ✅, `npm run lint` ❌ (1812 problems), `npx prisma migrate status` ❌ for current DB state (7 unapplied), `npm run verify:schema-sync` ❌ under current env guard.

### 9.2 Mobile build/config files

| File | Status | Observed role | Findings |
|---|---|---|---|
| `apps/mobile/pubspec.yaml` | Present | Flutter deps/assets/app metadata | SDK `^3.11.5` constraint, deps aligned with app features; single brand asset declared. |
| `apps/mobile/analysis_options.yaml` | Present | Lint/analyzer config | `flutter analyze` reports no issues. |
| `apps/mobile/lib/main*.dart` | Present | Entry points/targets | Dedicated student/faculty/institution mains plus dev launcher `main.dart`. |
| `apps/mobile/android/app/build.gradle.kts` | Present | Android app module config | Kotlin DSL, `com.jeasr.mobile`, Flutter-derived SDK versions, release uses debug signing (TODO). |
| `apps/mobile/android/settings.gradle.kts`, `build.gradle.kts`, `gradle.properties`, wrapper | Present | Android/Gradle build system | AGP `8.11.1`, Kotlin `2.2.20`, Gradle `8.14` wrapper. |
| `apps/mobile/android/local.properties` | Present (local/machine-specific) | Local SDK paths/build metadata | Contains local Flutter/Android SDK paths and build mode/version; environment-specific. |
| `apps/mobile/android/app/src/*/AndroidManifest.xml` | Present | Android permissions/components | Main has `INTERNET`, launcher activity; debug/profile also declare `INTERNET`; no cleartext/network-security policy. |
| `apps/mobile/ios/Runner/Info.plist` | Present | iOS app/runtime config | Generic names, orientations, no ATS exception shown. |
| `apps/mobile/web/index.html`, `manifest.json` | Present | Web bootstrap/PWA metadata | Generic title/description/name (`mobile`). |
| `apps/mobile/windows/CMakeLists.txt` (+ runner) | Present | Windows desktop build | Binary/project named `mobile`. |
| `apps/mobile/macos/*`, `linux/*` | Present | Desktop targets | Not verified on this host. |

**Mobile verification evidence:** `flutter analyze --no-pub` ✅, `flutter test --no-pub` ✅ (51 tests). No platform build commands (`flutter build apk/ios/web/windows`, etc.) executed.

---

## 10. Backend & API Analysis

- **API framework & structure:** NestJS controllers across domain modules under `apps/backend/src/modules/*`, with DTO validation patterns and Swagger decorators observed (e.g. auth, knowledge-base, learning-identity). Global CORS enabled; Swagger at `/api/docs`.
- **Authentication & authorization:** JWT strategy/guard and roles guard/decorator implemented (`modules/auth/jwt.strategy.ts`, `jwt-auth.guard.ts`, `roles.guard.ts`, `roles.decorator.ts`). OTP/trusted-device flows and password/session controls present in auth module (specs exist but not executed). Tenant scope guard exists (`core/tenancy/tenant-scope.guard.ts`) requiring actor/context match.
- **Multi-tenancy:** Middleware derives tenant from JWT/header/fallback; context stored via AsyncLocalStorage; Prisma extension injects `institutionId` for supported operations on tenant-extended client. **Risk:** services largely use base Prisma client, so enforcement may rely on manual query filters rather than the extension (see AUD-004).
- **Database connectivity:** Prisma connects on module init and validates tenancy schema metadata (`prisma.service.ts` + `validateSchemaTenancy`). Configured DB currently has unapplied migrations (AUD-001).
- **Knowledge base / AI / reports / learning identity:** Modules and services present; in-progress changes modify knowledge-base DTO/controller/service and AI assistant controller/service, and schema/migration for normalized search/chunking/scope. OmniRoute integration requires explicit per-job models and optional API key; AI calls are backend-mediated.
- **Request/response contracts:** DTOs and controllers define contracts, but lint/type-safety debt and ongoing modifications reduce confidence. No runtime contract tests executed. Frontend/backend contract mismatches are **NOT VERIFIED** (no integrated run performed).
- **CORS/network:** `app.enableCors()` in bootstrap allows cross-origin access broadly (default behavior unless configured otherwise) — suitable for dev but should be reviewed for production.
- **Error handling/validation:** NestJS validation pipes/guards and custom exceptions appear in code; e2e coverage not verified.
- **External services:** PostgreSQL required; SMTP/Google OAuth/OmniRoute integrations configured by env (partially set/missing in local `.env`). Availability and real deployment connectivity **NOT VERIFIED**.
- **Deployment assumptions:** No container/orchestration manifests in repo; `start:prod` expects built `dist/main`. Trust proxy configurable via `TRUST_PROXY_HOPS`. Static uploads path expected.

**Conclusion:** Backend architecture is comprehensive but currently **not verifiably deployable/runnable end-to-end** in the inspected state due to migration drift, incomplete env/deployment configuration, and unexecuted integration tests.

---

## 11. Security Assessment

> No secret values are disclosed. Locations are identified and values are redacted.

| ID | Severity | Finding | Evidence / Location | Recommendation |
|---|---|---|---|---|
| SEC-001 | HIGH (P1) | **Potential tenant-isolation enforcement gap in data access implementation** (auto-filter extension not used by common service pattern). | `apps/backend/src/core/database/prisma.service.ts` (`tenantClient` created), `apps/backend/src/core/tenancy/tenant.extension.ts` (filters on extended client), no `tenantClient` usages found under `apps/backend/src` | Enforce tenant scoping through a mandatory data-access abstraction/extended client and add regression tests for all critical modules. |
| SEC-002 | HIGH (P1) | **Local environment file with secrets/config exists on disk** (expected for dev, but high-risk if mishandled). | `apps/backend/.env` present (ignored by `.gitignore`; values redacted in audit). Contains DB/JWT/login-event hash/AI model/gateway config entries. | Keep out of VCS/backups/logs, rotate secrets if exposed, use secret manager for non-dev, and restrict file permissions. |
| SEC-003 | MEDIUM (P2) | **Bootstrap/static/runtime security hardening depends on correct env and deployment config** (CORS open by default call, uploads path assumptions, optional integrations). | `apps/backend/src/main.ts` (`enableCors()`, static `uploads`, trust proxy env). `.env` missing many vars from `.env.example`. | Restrict CORS origins in production, validate required env per feature, provision storage securely, and enforce HTTPS/reverse-proxy settings. |
| SEC-004 | MEDIUM (P2) | **JWT/session controls implemented but not revalidated by tests in this audit; middleware fallback tenant could mask issues.** | `jwt.strategy.ts`, `jwt-auth.guard.ts`, `roles.guard.ts`, `tenancy.middleware.ts` (fallback `inst_default_1001`), auth specs not executed. | Run auth/tenancy regression suites against migrated test DB and verify public/unauthenticated endpoint behavior. |
| SEC-005 | LOW (P3) | **Mobile transport security relies on HTTP defaults for local dev.** | `apps/mobile/lib/core/network/api_client.dart` uses `http://...`; Android/iOS manifests lack explicit cleartext/ATS dev exceptions shown. | Use HTTPS in production and explicit, minimal dev-only transport exceptions; avoid cleartext on real networks. |
| SEC-006 | INFORMATIONAL (P4) | **Good practice observed:** startup rejects weak/missing `LOGIN_EVENT_HASH_SECRET` and validates OmniRoute model configuration; secure storage abstraction used in Flutter for session/device data. | `main.ts`, `core/ai/omniroute.client.ts`, `apps/mobile/lib/core/storage/secure_storage_service.dart`, `flutter_secure_storage` dependency. | Maintain and test these controls; ensure production secret quality and rotation procedures. |

**Dependency vulnerabilities:** `npm audit` / automated vulnerability scan **NOT EXECUTED** (read-only audit; no dependency install/changes). Flutter package vulnerability audit **NOT EXECUTED**.

---

## 12. Testing Results

| # | Area | Command | Executed | Result | Error/output or evidence | Reproducible / Notes |
|---|---|---|---:|---|---|---|
| 1 | Repo state | `git status --short` | Yes | **Observed dirty state** | 11 modified tracked files + multiple untracked files (migration, diagnostics, docs, scripts, spec) | Reproducible at audit time |
| 2 | Toolchain (Node/npm/git) | `node -v; npm -v; git --version` | Yes | **Pass (tools present)** | Node `v26.5.0`, npm `12.2.3`, git `2.56.0.windows.1` | Reproducible in this environment |
| 3 | Toolchain (Flutter/Dart) | `flutter --version; dart --version` | Yes | **Pass (tools present, version drift vs docs)** | Flutter `3.47.7` (custom/user branch warning), Dart `3.13.5` | Reproducible; differs from README claims |
| 4 | Flutter environment | `flutter doctor -v` | Yes | **Pass with 1 warning category** | Windows/Android/Chrome/VS/devices/network OK; Flutter on unknown `[user-branch]`, multiple adb binaries noted | Environment-specific |
| 5 | Backend schema validation | `cd apps/backend; npx prisma validate` | Yes | **Pass** | `The schema at prisma\schema.prisma is valid 🚀` | Reproducible |
| 6 | Backend TypeScript typecheck (build config) | `cd apps/backend; npx tsc -p tsconfig.build.json --noEmit` | Yes | **Pass** | Exit success | Reproducible |
| 7 | Backend build | `cd apps/backend; npm run build` | Yes | **Pass** | `nest build` completed successfully | Reproducible |
| 8 | Backend lint | `cd apps/backend; npm run lint` | Yes (completed in background) | **Fail** | `✖ 1812 problems (1611 errors, 201 warnings)` across many files | Reproducible |
| 9 | Backend migration status | `cd apps/backend; npx prisma migrate status` | Yes | **Fail / not up to date** | 16 migrations found; 7 unapplied including `20261021170000_student_document_search`; DB `jeasr_db@localhost:5432` | Reproducible against configured env/DB |
| 10 | Backend schema sync guard | `cd apps/backend; npm run verify:schema-sync` | Yes | **Fail (guarded environment mismatch)** | `DATABASE_URL must point to the migrated jeasr_test database.` | Reproducible with current DATABASE_URL/script behavior |
| 11 | Backend unit/integration tests (Jest) | `npm test` (and others) | **No** | **NOT VERIFIED** | Not executed; requires prepared migrated test DB/env and current workspace is dirty | N/A |
| 12 | Backend e2e tests | `npm run test:e2e` | **No** | **NOT VERIFIED** | Not executed; bootstrap/Prisma/env dependencies likely required | N/A |
| 13 | Flutter static analysis | `cd apps/mobile; flutter analyze --no-pub` | Yes | **Pass** | `No issues found! (ran in 7.9s)` | Reproducible in this environment |
| 14 | Flutter tests | `cd apps/mobile; flutter test --no-pub` | Yes | **Pass** | `51 tests passed`, `All tests passed!` | Reproducible in this environment |
| 15 | Mobile platform builds/runtime (Android/iOS/Web/Windows/macOS/Linux) | `flutter build ...` / device runs | **No** | **NOT VERIFIED** | Not executed; device/emulator/signing/platform constraints | N/A |
| 16 | Dependency vulnerability scans | `npm audit`, etc. | **No** | **NOT VERIFIED** | Not executed to avoid dependency/network side effects beyond diagnostics | N/A |

---

## 13. Dependency Analysis

### 13.1 Backend (`apps/backend/package.json`)

| Package/group | Observation | Risk / notes |
|---|---|---|
| `@nestjs/*` ^11.0.1, `typescript` ^5.7.3 | Modern major versions aligned within Nest 11 ecosystem | Compatibility appears buildable; runtime compatibility not fully verified by tests |
| `prisma` / `@prisma/client` ^6.4.0 | Pinned to v6 line (CLI/API usage in repo) | Schema features/extensions must match DB and migration state; currently drifted in configured DB |
| `bcryptjs` ^3.0.3 | Pure JS bcrypt implementation | Performance characteristics differ from native bcrypt; security adequacy depends on configured rounds (not fully audited) |
| `class-validator` ^0.15.1, `class-transformer` ^0.5.1 | Validation stack present | Must be consistently applied on DTOs/controllers; lint/type issues suggest uneven rigor |
| `google-auth-library` ^11.0.2, `nodemailer` ^9.0.6 | External auth/mail integrations | Env/config dependent; runtime not verified |
| `passport-jwt` ^4.0.1, `jsonwebtoken` usage in middleware | JWT parsing/verification split patterns | Middleware decodes token without verification for tenant extraction; verified auth handled by guards/strategy (design requires careful route protection) |
| Dev deps: Jest 30 / ts-jest 29 / ESLint 9 / typescript-eslint 8 | Strict tooling stack | Lint currently fails massively; Jest/ts-jest major pairing should be validated when tests run |
| `apps/backend/node_modules` present | Installed dependencies exist locally | Actual installed versions not audited against lock resolution; `npm ci/install` not run |

**Backend dependency issues identified:** no confirmed missing/duplicate runtime dependencies from static inspection, but **compatibility and vulnerability status NOT VERIFIED** without install/audit/test execution.

### 13.2 Mobile (`apps/mobile/pubspec.yaml`)

| Package | Declared version | Observation / risk |
|---|---|---|
| Flutter/Dart SDK | `sdk: ^3.11.5`; environment runs Dart 3.13.5 / Flutter 3.47.7 | Analyzer/tests pass in current environment; README version mismatch may confuse teams |
| `flutter_riverpod` | ^2.6.1 | Major v2 API; consistent with code style observed |
| `go_router` | ^14.8.1 | Navigation central to multi-app routers; behavior verified only by widget/unit tests subset |
| `flutter_secure_storage` | ^9.2.4 | Platform-specific secure storage; runtime behavior varies by platform (not verified on devices) |
| `http` | ^1.5.0 | Used for backend API; cleartext/network policy affects runtime |
| `google_sign_in` | ^6.2.2 | Platform config requirements (OAuth client IDs, plist/gradle setup) not fully audited/verified |
| `image_picker`, `file_picker` | ^1.2.3, ^8.3.7 | Require platform permissions/config for some flows (not fully verified) |
| `pdf`, `printing`, `share_plus` | ^3.11.1, ^5.13.2, ^10.1.4 | Platform/runtime dependent; not exercised in this audit |

**Mobile dependency issues identified:** no static resolution errors observed; lockfile (`pubspec.lock`) exists but dependency freshness/vulnerabilities and platform plugin setup completeness are **NOT VERIFIED** without builds/device runs.

### 13.3 Root

- Root `package-lock.json` is minimal (`{ name: "jeasr", lockfileVersion: 3, packages: {} }`) and root `node_modules/` exists; purpose unclear relative to `apps/backend` and `apps/mobile` package management.

---

## 14. Root Cause Summary

1. **Primary root cause (operational/build-state): repository and database are out of sync and in-progress.** The configured backend database has unapplied migrations while schema/code/migration artifacts for recent features are modified or untracked. This prevents a known-good, reproducible runtime state.
2. **Secondary root cause (environment/configuration contract): runtime prerequisites are incomplete or environment-specific.** Backend depends on validated secrets/models and additional service settings; mobile depends on reachable backend URLs and platform transport permissions. These are not fully configured/verified for cross-device execution.
3. **Secondary root cause (engineering controls/architecture enforcement gaps): quality and safety gates are weak in practice.** Backend lint is severely degraded, tests were not revalidated for the current state, and tenant-isolation extension wiring appears disconnected from common data-access usage patterns, creating risk that stated architectural guarantees are not actually enforced everywhere.
4. **Secondary root cause (platform packaging/readiness): mobile targets remain partly template/dev-configured.** Generic metadata/signing/network settings and lack of executed platform builds/runs mean device compatibility issues are expected and unconfirmed.

**Avoided symptom-only conclusions:** "App fails on different devices" is treated as a symptom; underlying causes are traced to DB/env/config/network/isolation/verification gaps evidenced above, not listed as independent unrelated failures.

---

## 15. Recommended Repair Roadmap

### Phase 1: Critical failures (stabilize source-of-truth and database/runtime prerequisites)
- **Required tasks:**
  - Inventory and resolve dirty workspace: classify each modified/untracked file (keep, complete, split, or revert) and ensure required migration(s), code, and tests are consistent.
  - Establish a clean, migrated database target for development/test (`jeasr_test` or agreed dev DB); apply pending migrations in correct order; reconcile untracked `20261021170000_student_document_search` with schema and code.
  - Verify backend bootstrap prerequisites (`DATABASE_URL`, `JWT_SECRET`, `LOGIN_EVENT_HASH_SECRET`, all `OMNIROUTE_MODEL_*`, AI gateway reachability/config, SMTP/credential-email keys if needed) and create required runtime directories (e.g. `uploads`).
  - Run minimal smoke checks: `prisma validate`, `prisma migrate status`, backend start, health/basic endpoint, Swagger availability.
- **Dependencies:** Access to PostgreSQL instance, agreed env values/secrets, decision on in-progress feature scope.
- **Expected results:** Backend starts reliably against a known schema state; no unapplied migrations for target environment; reproducible baseline.
- **Verification criteria:** `prisma migrate status` clean for target DB; `npm run build` and startup succeed with documented env; basic authenticated/public API smoke tests pass.
- **Priority:** **Immediate (P0).**

### Phase 2: Build system and platform compatibility
- **Required tasks:**
  - Define and document canonical build/run commands per app target (`main_student.dart`, `main_faculty.dart`, `main_institution.dart`) and environment (`JEASR_API_BASE_URL`, dev/prod).
  - Configure mobile network access for intended environments (HTTPS endpoints, Android network security/cleartext policy if dev-only, iOS ATS as needed).
  - Finalize platform identifiers/naming/signing/manifests (Android release signing, app labels/icons/bundle IDs as appropriate) and remove machine-specific assumptions from committed config where possible.
  - Add/validate CI build jobs (backend build/test, Flutter analyze/test/build targets feasible on CI runners).
- **Dependencies:** Target deployment environments, certificates/signing assets, device/emulator availability.
- **Expected results:** Repeatable builds for backend and selected Flutter targets; mobile clients can reach correct backend per environment.
- **Verification criteria:** Successful CI/local builds per target; Android emulator/device can authenticate and load core screens against configured backend; web/desktop targets launch with correct API config.
- **Priority:** **High (P1).**

### Phase 3: Backend and API integration
- **Required tasks:**
  - Execute backend Jest suites and e2e tests against migrated disposable test DB; fix regressions introduced by in-progress changes (knowledge-base/search, AI assistant, auth/OTP, quotas, etc.).
  - Validate API contracts used by Flutter clients (auth flows, role-specific endpoints, knowledge search/chat, learning identity, reports) and resolve mismatches.
  - Harden external integrations (SMTP, Google OAuth, OmniRoute gateway) with explicit config validation and failure handling.
  - Review CORS/trust-proxy/upload/static-file behavior for deployment topology.
- **Dependencies:** Stable Phase 1 baseline, test data/fixtures, external service credentials/endpoints (or mocks).
- **Expected results:** Backend API behavior verified and compatible with client expectations.
- **Verification criteria:** `npm test` (and relevant e2e) pass in CI/test env; manual/automated API smoke flows succeed for student/faculty/admin scenarios.
- **Priority:** **High (P1).**

### Phase 4: Application functionality
- **Required tasks:**
  - Validate end-to-end user journeys per app: login/OTP/password change, role-specific dashboards/features, knowledge search/upload (admin/faculty/student as applicable), AI assistant, attendance/lectures, reports/learning identity.
  - Audit and correct tenant/role enforcement on every critical path (server and client routing/guards), including the Prisma tenant-client usage concern.
  - Fix functional defects discovered during integration/device testing; complete or disable unfinished UI/features behind clear flags.
- **Dependencies:** Phases 1–3, seeded tenant/test accounts, representative data.
- **Expected results:** Core workflows function correctly for intended roles and institutions.
- **Verification criteria:** Role-based acceptance checklist passes; no unauthorized cross-tenant/cross-role access in tested scenarios; key features produce correct persisted results.
- **Priority:** **High (P1/P2 by feature criticality).**

### Phase 5: Performance and security
- **Required tasks:**
  - Address lint/type-safety debt systematically, prioritizing auth/tenancy/DB/AI modules.
  - Perform security review: secret management, auth/session/OTP hardening, CORS/headers, upload validation/storage, dependency vulnerability scans (`npm audit`, Flutter deps review).
  - Evaluate rate limiting/storage scaling (e.g. in-memory student search limiter) and DB query/index performance for new search features.
  - Add observability/logging hygiene (no sensitive data in logs) and backup/restore procedures for PostgreSQL.
- **Dependencies:** Functional baseline, security tooling/access, staging-like environment.
- **Expected results:** Reduced defect/security risk and improved operational readiness.
- **Verification criteria:** Lint errors reduced/eliminated per policy; no high/critical unresolved vulnerabilities without mitigation; security test cases pass; performance within acceptable thresholds for expected load.
- **Priority:** **Medium (P2), with security-critical items escalated as needed.**

### Phase 6: Final testing and deployment
- **Required tasks:**
  - Execute full regression matrix across target platforms/devices (Android emulator + physical devices, iOS if in scope, web, Windows as needed) against staging backend.
  - Validate deployment configs (env, DB migrations, reverse proxy/TLS, mail/AI providers, storage) and rollback/backup plans.
  - Freeze release artifacts, tag versions, and produce operational documentation/runbooks.
- **Dependencies:** Completion of prior phases, deployment infrastructure, test devices/accounts.
- **Expected results:** Production-candidate release with verified cross-device behavior.
- **Verification criteria:** All planned platform/runtime checks pass or have approved exceptions; migration/deploy/runbook rehearsed; monitoring and support procedures in place.
- **Priority:** **High before release (P1).**

---

## 16. Final Engineering Verdict

1. **Is the project fundamentally salvageable?** **Yes, likely salvageable.** The codebase shows substantial implemented architecture (modular NestJS backend, Prisma schema/migrations, multi-target Flutter client, auth/tenancy/AI/search/reporting modules, existing test suites and design system). No evidence suggests an irrecoverable core technology choice; primary blockers are state/configuration/integration and quality-control gaps.

2. **Does it require targeted fixes or architectural restructuring?** **Primarily targeted fixes and stabilization, with selective architectural enforcement work.** Major restructuring of the whole product is not evidenced as necessary. However, **tenant-isolation enforcement must be validated and likely tightened** (ensure all DB access uses the intended tenant-scoped path) and the migration/environment workflow needs disciplined restructuring.

3. **What is preventing it from running across devices?** **Confirmed/evidenced contributors:** unapplied database migrations and dirty in-progress backend/schema changes; environment/configuration gaps for services and runtime; mobile defaults to local cleartext backend URLs without verified device/network/security configuration. **Not fully confirmed (runtime NOT VERIFIED):** actual device-specific crashes/build failures on Android/iOS/web/desktop because platform builds/runs were not executed in this audit.

4. **Which issues must be addressed first?** **AUD-001, AUD-002, AUD-005, AUD-007** (stabilize repo state, complete/apply migrations, align env/DB/tooling), then **AUD-006** (device connectivity/config) and **AUD-004** (tenant isolation enforcement verification) in parallel with integration testing.

5. **What is the safest path toward a stable production release?** Use a clean branch/workspace, reconcile and apply migrations to controlled dev/test databases, run full backend and Flutter test/build matrices, fix integration and tenancy issues, configure per-environment secrets/endpoints/TLS, perform staged device QA (emulator then physical), and release only after migration rehearsal and rollback readiness.

6. **What is the estimated complexity of the repair work?** **High (significant engineering effort).** Rationale: multi-module backend with DB migration drift and in-progress feature work, very large lint debt, security-critical tenancy verification, external service integrations (DB/SMTP/AI/OAuth), and multiple client platforms/targets requiring environment-specific configuration and device validation. Effort is dominated by stabilization, verification, and cross-environment testing rather than greenfield implementation.

---

## Audit evidence inventory (commands/observations)

- **Repository & files:** Directory listings, `git status --short`, `git diff --stat/name-status`, `git log -10`, file inspections (`README.md`, `CLAUDE.md`, configs, manifests, source, migrations, `.env.example`, redacted `.env` summary), presence/absence checks for Docker/CI/uploads.
- **Backend diagnostics:** `node -v`, `npm -v`, `npx prisma validate`, `npx tsc -p tsconfig.build.json --noEmit`, `npm run build`, `npm run lint` (failed, 1812 problems), `npx prisma migrate status` (7 unapplied), `npm run verify:schema-sync` (failed due to test-DB guard/env mismatch).
- **Mobile diagnostics:** `flutter --version`, `dart --version`, `flutter doctor -v`, `flutter analyze --no-pub` (pass), `flutter test --no-pub` (51/51 pass).
- **Not executed:** backend Jest/e2e, platform builds/device runs, dependency vulnerability scans, DB migrations, installs/upgrades, destructive operations.

*End of audit (analysis-only).*