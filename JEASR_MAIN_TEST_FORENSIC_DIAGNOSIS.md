# JEASR — MAIN vs TEST Environment Forensic Diagnosis

**Report type:** Read-only forensic investigation (no source/config/env/DB/runtime modifications performed)  
**Date of investigation:** 2026-11-18  
**Investigator scope:** Static inspection of filesystem, git metadata, configuration files, source, migrations, and previously recorded safe diagnostics in-repo; no live database connections, no service restarts, no package changes, no migration commands executed.

---

## 1. Executive Summary

- **JEASR Main (identified):** `C:\jeasr_App\jeasr` — git monorepo on branch `feature/institution-account-flow` (HEAD `b7a9402`), containing `apps/backend` (NestJS/Prisma) and `apps/mobile` (Flutter). This is the only located copy with the current 16-migration history, current Prisma schema, and recent project commits.
- **JEASR Test / "jeasr test" (as named by owner):** **No backend directory literally named `jeasr test` / `jeasr_test` / `jeasr-test` was found on inspected paths.** A path containing "test" exists at `C:\jeasr_environment_test\test_app`, but it contains only a Flutter template app (no backend, no `.env`, no Prisma). The codebase contains extensive *test-database* conventions targeting a local database named `jeasr_test` via `TEST_DATABASE_URL` and guarded scripts (`verify-schema-sync`, prune/migrate/load scripts), but **`TEST_DATABASE_URL` is not present in Main `.env` and no separate configured `jeasr_test` backend environment file was found**.
- **Other relevant copy:** `C:\jeasr_App\jeasr_backup_20261016` is an older snapshot (backend + mobile) with backend `.env`/`.env.example`, only 5 Prisma migrations on disk, and the same configured DB target identity as Main (`localhost:5432`, database `jeasr_db`, schema `public`, port `3000` in `.env`). It is not evidenced as the "test backend" but is a potential source/recipient of shared configuration impact.
- **Database target configuration (Main & backup):** Both `apps/backend/.env` files parse to **`localhost:5432 / jeasr_db / schema=public`** (credentials redacted, not compared). No configured environment was found pointing to a separate `jeasr_test` database. **Direct live DB inspection was not performed** (read-only DB query tooling not executed to avoid credential/connection side effects and because this investigation did not run DB clients); applied/pending migration rows in `_prisma_migrations` are **NOT VERIFIED** live.
- **Previously recorded migration state (from `PROJECT_TECHNICAL_AUDIT.md`):** `npx prisma migrate status` against configured datasource `jeasr_db@localhost:5432` reported **16 migrations found, 7 unapplied** (`20261017130000_login_event_types`, `20261017150000_user_personal_email_contract`, `20261017170000_credential_email_queue`, `20261018110000_reconcile_prisma_schema`, `20261018130000_login_otp_trusted_devices`, `20261020120000_ai_quota_costing`, `20261021170000_student_document_search`). Main currently has all 16 migration directories on disk; `20261021170000_student_document_search/` is **untracked** in git.
- **Most likely primary failure domain (evidence-weighted):** **Main is in a dirty, partially-integrated workspace whose code/schema expect migrations/features not confirmed applied to the configured `jeasr_db`**, combined with **environment/runtime prerequisites and platform connectivity constraints** (missing `uploads/` directory referenced by static serving, incomplete env coverage vs `.env.example`, compile-time mobile API base URL defaults unsuitable for many "all devices" scenarios, Android cleartext HTTP without explicit allowance). Evidence is **insufficient** to prove that a separate "jeasr test" backend modified Main's database; there is **no proof of isolation via a separate configured DB** either.
- **Final classification:** **D (primary, for the Main↔Test relationship): The evidence is insufficient to determine the relationship.** Contributing independent problems in Main align with **A/E characteristics** (independent config/schema/runtime drift in Main and likely mobile/API reachability factors across devices), but the asked-for contamination relationship cannot be confirmed or ruled out from available artifacts.

---

## 2. Main vs Test Environment Comparison

| Dimension | JEASR Main (confirmed) | JEASR "Test" (owner-named) — evidence | `jeasr_backup_20261016` (older copy, observed) | `C:\jeasr_environment_test\test_app` | `Jeasr_mobile` / `_mobile_temp` |
|---|---|---|---|---|---|
| **Root path** | `C:\jeasr_App\jeasr` | Not located as a named backend directory | `C:\jeasr_App\jeasr_backup_20261016` | `C:\jeasr_environment_test\test_app` | `C:\jeasr_App\Jeasr_mobile`, `C:\jeasr_App\_mobile_temp` |
| **Backend present** | Yes: `apps/backend` | Not found | Yes: `apps/backend` | No | No (Flutter-only projects) |
| **Mobile present** | Yes: `apps/mobile` | Not found | Yes: `apps/mobile` | Yes (template-like Flutter app) | Yes |
| **Git** | Yes, branch `feature/institution-account-flow`, HEAD `b7a9402`, dirty working tree | N/A | Not inspected as git repo (listing shows files/dirs) | No `.git` observed | `_mobile_temp` has `.git`; `Jeasr_mobile` not shown as git here |
| **Backend package config** | `apps/backend/package.json` (NestJS 11, Prisma 6.4.0, Jest, scripts incl. test-db-guarded maintenance/load) | N/A | `apps/backend/package.json` present; spot-check shows `@nestjs/core ^11.0.1`, `prisma ^6.4.0` | N/A | N/A |
| **Prisma schema** | `apps/backend/prisma/schema.prisma` (current, modified in worktree) | N/A | Present (not fully diffed; older migration set) | N/A | N/A |
| **Prisma migrations (dirs)** | 16 migration dirs + `migration_lock.toml` on disk (incl. 7 previously reported unapplied; `20261021170000_student_document_search` untracked) | N/A | 5 migration dirs up to `20261015090000_faculty_course_roles` + lock | N/A | N/A |
| **`.env` present** | Yes: `apps/backend/.env` (exists; contents redacted) | Not found | Yes: `apps/backend/.env` | No `.env*` found (root/depth scan) | Not applicable |
| **`.env.example`** | Yes (modified in worktree) | N/A | Yes | N/A | N/A |
| **DATABASE target (redacted parse)** | `host=localhost`, `port=5432`, `database=jeasr_db`, `schema=public` | No configured test DB env found; scripts reference `jeasr_test` | `host=localhost`, `port=5432`, `database=jeasr_db` (schema not separately printed but URL form consistent) | N/A | N/A |
| **TEST_DATABASE_URL in env** | Not present in `apps/backend/.env` keys; process env not set per prior diagnosis doc | Expected by scripts/guards for `jeasr_test` workflows but not found configured | Not observed | N/A | N/A |
| **Backend PORT (`.env`)** | `3000` | N/A | `3000` | N/A | N/A |
| **Backend env keys (names only, redacted)** | `AI_GATEWAY_URL, DATABASE_URL, JWT_SECRET, LOGIN_EVENT_HASH_SECRET, OMNIROUTE_MODEL_ASSISTANT, OMNIROUTE_MODEL_LEARNING_IDENTITY, OMNIROUTE_MODEL_REPORTS, PORT` | N/A | `AI_GATEWAY_URL, DATABASE_URL, JWT_SECRET, PORT` observed | N/A | N/A |
| **Mobile API base URL config** | `apps/mobile/lib/core/network/api_client.dart`: compile-time `JEASR_API_BASE_URL` or Android `http://10.0.2.2:3000` else `http://127.0.0.1:3000` | N/A | Backup mobile `api_client.dart` shows same defaults/pattern | N/A | Separate Flutter projects (not compared as same app targets) |
| **Shared folders/symlinks** | No symlink/link targets observed in `C:\jeasr_App` or main backend listing; copies are separate directories under `C:\jeasr_App` | No evidence of shared folder/symlink with Main | Separate directory copy | Separate directory | Separate directories; `_mobile_temp` has own `.git` |

**Notes:** "JEASR Test" as a separately created development/test backend could not be positively identified in filesystem artifacts. The strongest "test" constructs found are **database/tooling conventions for `jeasr_test`** and **`C:\jeasr_environment_test\test_app` (mobile-only template)**, neither of which constitutes a configured NestJS test backend copy of Main.

---

## 3. Database Ownership and Isolation Findings

| Question | Finding | Evidence | Confidence |
|---|---|---|---|
| 1. Do they share the same PostgreSQL database? | **Configured to share the same DB target between Main and backup copy:** both point to `jeasr_db` on `localhost:5432`. **No configured separate `jeasr_test` DB environment found.** Actual live instance/schema contents shared or divergent: **NOT VERIFIED** (no live DB query). | `apps/backend/.env` (Main) parsed: host/port/db/schema; `jeasr_backup_20261016/apps/backend/.env` parsed: host/port/db; prior audit recorded datasource `jeasr_db@localhost:5432`. | **Main↔backup config target: Confirmed. Main↔"jeasr test" live sharing: Unverified.** |
| 2. Do they share the same DATABASE_URL? | **Same target components (host/port/database, and schema where parsed) confirmed; full URL string equality including credentials NOT VERIFIED** to avoid secret exposure. | Parsed env values (redacted). | **Strongly suspected same effective URL/target; not fully provable without exposing secrets.** |
| 3. Do they share the same database name? | **Yes (configured):** `jeasr_db`. | `.env` parsing for Main and backup. | **Confirmed (configured).** |
| 4. Do they share the same PostgreSQL schema? | **Yes (configured, Main):** `public`. Backup schema parameter not re-parsed with query helper in this pass but conventional/default URL form observed earlier; treat as likely `public`. | Main `.env` parse result `schema=public`. | **Confirmed for Main; Strongly suspected for backup.** |
| 5. Do they share the same backend port? | **Yes (configured):** `PORT=3000` in Main and backup `.env`. | `.env` key reads. | **Confirmed (configured).** |
| 6. Does either environment point to the other environment's backend? | **No explicit cross-environment backend URL found.** Mobile clients target localhost/emulator-host defaults or compile-time `JEASR_API_BASE_URL`; not a named pointer to "test backend". Backend `.env` values do not contain inter-backend HTTP references (no such keys present). | `api_client.dart` base URL logic; backend env keys. | **Confirmed (no evidence of cross-pointer).** |
| 7. Did the test copy modify or replace any Main configuration? | **No direct evidence that a separate "jeasr test" copy modified/replaced Main files.** Main has substantial uncommitted modifications (code, schema, `.env.example`, scripts) and untracked files/migration consistent with in-progress development in-place. Backup is older and separate. | `git status` (dirty), `git branch/HEAD`, file modification dates not compared; backup migration count lower. | **Unverified / not supported by direct evidence.** |
| 8. Are there shared folders, symlinks, or references between the copies? | **No filesystem symlinks/reparse links observed in inspected listings.** Copies reside as separate sibling directories under `C:\jeasr_App`. Shared **database name target** (`jeasr_db`) is a logical shared dependency, not a filesystem link. | Directory listings (`Mode/LinkType`), path structure. | **Confirmed no symlinks observed; Confirmed separate folders.** |

**Isolation conclusion (database):** Based on configuration artifacts, Main and the inspected backup **do not demonstrate DB isolation** (same `jeasr_db` target). There is **no evidence** of a separate operational `jeasr_test` database being used by a found "test backend" environment; only guardrails/scripts reference `jeasr_test`.

---

## 4. Migration State Comparison

### 4.1 Migration directories on disk

| Environment/copy | Prisma migrations on disk | Notes |
|---|---|---|
| **Main** `C:\jeasr_App\jeasr\apps\backend\prisma\migrations` | 16 directories + `migration_lock.toml` (through `20261021170000_student_document_search`) | `20261021170000_student_document_search` is **untracked** in git (`git ls-files --others --exclude-standard ...` shows `down.sql`, `migration.sql`). |
| **Backup** `C:\jeasr_App\jeasr_backup_20261016\apps\backend\prisma\migrations` | 5 directories + `migration_lock.toml` (through `20261015090000_faculty_course_roles`) | Older snapshot; lacks all migrations from `20261016100000...` onward. |
| **"jeasr test" backend copy** | Not found | Cannot compare. |

### 4.2 Previously reported configured-DB migration status (not re-executed live)

Source: `PROJECT_TECHNICAL_AUDIT.md` (recorded safe diagnostic in same workspace context): `npx prisma migrate status` reported **16 migrations found in filesystem, 7 have not yet been applied** to `jeasr_db@localhost:5432`.

| Migration | On disk (Main) | On disk (Backup) | Applied/pending/failed in live DB | Belongs to |
|---|---:|---:|---|---|
| `20261017130000_login_event_types` | Yes | No | **Reported unapplied on configured `jeasr_db` (prior audit); live ledger NOT VERIFIED now** | Present in Main history; absent from backup snapshot |
| `20261017150000_user_personal_email_contract` | Yes | No | **Reported unapplied** / **NOT VERIFIED live** | Main history |
| `20261017170000_credential_email_queue` | Yes | No | **Reported unapplied** / **NOT VERIFIED live** (adds `users.username` per diagnosis docs) | Main history |
| `20261018110000_reconcile_prisma_schema` | Yes | No | **Reported unapplied** / **NOT VERIFIED live** | Main history |
| `20261018130000_login_otp_trusted_devices` | Yes | No | **Reported unapplied** / **NOT VERIFIED live** | Main history |
| `20261020120000_ai_quota_costing` | Yes | No | **Reported unapplied** / **NOT VERIFIED live** | Main history |
| `20261021170000_student_document_search` | Yes (**untracked**) | No | **Reported unapplied** / **NOT VERIFIED live** | Main in-progress/untracked work |

**Additional migrations present in Main but not in backup (also part of forward history):** `20261016100000_account_codes_and_login_events`, `20261017100000_institution_account_creation`, `20261017120000_session_token_version`, `20261017123000_google_auth_columns` (and others listed above). Their live applied state is **NOT VERIFIED** in this investigation.

### 4.3 Schema vs database / drift indicators

- `apps/backend/prisma/schema.prisma` (Main, modified) declares models/fields/extensions (e.g. `pg_trgm`, `KnowledgeDocument.departmentId/academicLevelId/courseId`, `DocumentChunk.normalizedContent`, AI quota models, trusted devices/OTP challenges, username, etc.) that align with later migrations including `20261021170000_student_document_search`.
- `apps/backend/scripts/verify-schema-sync.js` requires `DATABASE_URL` to point to **localhost/`jeasr_test`** and performs `prisma migrate diff` (shadow schema) with cleanup DDL; prior audit recorded it **failed in current environment** due to `jeasr_db` target — so sync against Main's configured DB was **not verifiably clean** via that guard.
- **Differences between Prisma schema and actual DB structure:** **NOT VERIFIED** (no `migrate diff`/DB introspection executed).
- **Failed/incomplete migrations:** **NOT VERIFIED** live (`_prisma_migrations.logs/rolled_back_at/finished_at` not read). Prior diagnosis document notes user-reported `P2022 users.username` and `googleId` migration collision symptoms, but these are **historical/user-reported context**, not re-verified in this pass.

**Interpretation:** The seven migrations are **owned by Main's current migration lineage on disk** (and absent from the older backup). There is **no evidence** they were created by or belong exclusively to a separate "jeasr test" backend copy. Whether "test work" applied them to a different DB (`jeasr_test`) cannot be confirmed.

---

## 5. Backend Startup Findings (Main)

**Primary files inspected:** `apps/backend/src/main.ts`, `apps/backend/src/app.module.ts`, `apps/backend/src/core/database/prisma.service.ts`, `apps/backend/src/core/tenancy/tenancy.middleware.ts`, `apps/backend/src/core/tenancy/tenant.extension.ts`, `apps/backend/src/core/ai/omniroute.client.ts`, `apps/backend/src/modules/auth/email.service.ts`, `apps/backend/.env.example`, `apps/backend/package.json`.

### 5.1 Startup sequence (static trace)

1. `main.ts` `loadEnvironmentFile()` reads `process.cwd()/.env` if present and populates `process.env` **only for keys not already defined**.
2. **Hard env checks (bootstrap blockers if violated):**
   - `LOGIN_EVENT_HASH_SECRET` must exist, length ≥ 32, and not start with `replace-`. **Main `.env`: present, length ≥ 32, non-placeholder (value redacted).**
   - `validateOmniRouteModels()` requires `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY` to be set/non-empty/non-placeholder. **Main `.env`: all present/non-empty/non-placeholder (values redacted).**
   - `TRUST_PROXY_HOPS` (if set) must be non-negative integer; default used as `0` when unset — **unset in Main `.env`, format OK by default.**
3. Dynamic imports `AppModule` and creates Nest app (`NestExpressApplication`).
4. CORS enabled (`app.enableCors()`).
5. Static assets: `app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' })`. **`apps/backend/uploads/` directory is missing** (observed). Runtime behavior on missing path is **NOT VERIFIED** here but is a concrete deployment/runtime risk.
6. Swagger configured at `/api/docs`.
7. Listens on `process.env.PORT || 3000` (Main configured `3000`).

### 5.2 Database connection and tenancy initialization

- `PrismaService` extends `PrismaClient`, creates `tenantClient = createTenantPrismaClient(this)`.
- `onModuleInit`: `validateSchemaTenancy(Prisma.dmmf)` then `await this.$connect()`.
  - **Potential startup blocker:** DB unreachable/invalid `DATABASE_URL` → `$connect()` failure.
  - **DMMF tenancy validation:** enforces `institutionId` on non-exempt models at startup (schema-level, not DB-level).
- `TenancyMiddleware` applied globally (`forRoutes('*')`): resolves tenant from Bearer JWT decode (`institutionId`), else `x-institution-id` header, else fallback `inst_default_1001`. Tenant stored via `AsyncLocalStorage`.
- `tenant.extension.ts` auto-injects `institutionId` filters/data when tenant context exists for non-global models. **Note:** `PrismaService` exposes `tenantClient`, but usage patterns across modules were not exhaustively re-verified in this pass; prior audit noted limited/no observed `tenantClient` usage — **runtime enforcement path is a risk area, not re-proven here**.

### 5.3 Environment and integration dependencies (startup vs runtime)

| Dependency | Startup impact | Main `.env` status (names/shape only) | Finding |
|---|---|---|---|
| `DATABASE_URL` | Required for Prisma connect/queries | Present (target `jeasr_db`, localhost) | DB must be reachable and schema-compatible; **live reachability/schema NOT VERIFIED** |
| `JWT_SECRET` | Used by auth/JWT flows (not hard-failed in `main.ts` shown) | Present | Missing/invalid would break auth, likely not bootstrap unless module throws |
| `LOGIN_EVENT_HASH_SECRET` | **Bootstrap blocker** | Present, valid shape | OK |
| 3× `OMNIROUTE_MODEL_*` | **Bootstrap blocker** | Present, valid shape | OK (identifiers redacted not needed) |
| `AI_GATEWAY_URL` / `OMNIROUTE_API_KEY` | Runtime for AI calls; client defaults base URL if unset | `AI_GATEWAY_URL` present; API key not inspected | AI features may fail at runtime if gateway unreachable/auth mismatched |
| `CREDENTIAL_EMAIL_ENCRYPTION_KEY`, `LOGIN_URL`, SMTP vars | Runtime for credential email flows | Not present in Main `.env` key list; `.env.example` defines them | **Feature-level/runtime risk** (email/credential delivery), not proven bootstrap blocker |
| Static `uploads/` | Request/runtime for served files; mount behavior at startup **NOT VERIFIED** | Directory absent | **Confirmed missing asset directory** |

### 5.4 Assessment

- **A successful TypeScript build does not imply runtime success.** Prior audit recorded `build`/`tsc` success but migration/schema/env/runtime concerns remained.
- **Likely startup blockers (if occurring):** DB unavailable/auth failure on connect, or missing/invalid hard-required env vars — but Main's hard-checked vars are present in shape.
- **Likely post-start/request-time failures:** schema/DB drift (unapplied migrations, missing columns/tables/indexes/extensions as expected by code), missing `uploads/` for file URLs, incomplete SMTP/credential-email config for flows that need it, AI gateway dependency for AI/report/identity features.

---

## 6. Flutter API Connectivity Findings (Main)

**Primary files inspected:** `apps/mobile/lib/core/network/api_client.dart`, `apps/mobile/pubspec.yaml`, `apps/mobile/android/app/src/main/AndroidManifest.xml`, `apps/mobile/ios/Runner/Info.plist`, splash screens (`apps/student|faculty|institution/*_splash_screen.dart`), `apps/mobile/lib/features/auth/providers/auth_provider.dart`.

### 6.1 Resolved API base URL logic

`ApiClient.baseUrl` (`apps/mobile/lib/core/network/api_client.dart`):
- If `String.fromEnvironment('JEASR_API_BASE_URL')` is non-empty → use it.
- Else if not web and `defaultTargetPlatform == TargetPlatform.android` → `http://10.0.2.2:3000`.
- Else → `http://127.0.0.1:3000`.

**Implication:** Without a build-time `--dart-define=JEASR_API_BASE_URL=...`, clients default to loopback/emulator-host addresses on port `3000`.

### 6.2 Platform/network configuration

| Platform/config | Evidence | Finding |
|---|---|---|
| **Android** | `AndroidManifest.xml` includes `<uses-permission android:name="android.permission.INTERNET"/>`; no `android:usesCleartextTraffic`, no `android:networkSecurityConfig` found | HTTP base URLs (`http://...`) may be blocked on modern Android cleartext policies depending on target SDK/device defaults — **NOT VERIFIED at runtime**, but a strong compatibility risk |
| **iOS** | `Info.plist` inspected; no App Transport Security exceptions shown | HTTP to non-local/cleartext contexts can be restricted by ATS — **NOT VERIFIED** |
| **Web** | Default falls to `http://127.0.0.1:3000` unless dart-defined | Works only when backend is reachable at same host/port from browser context; CORS enabled in backend |
| **Desktop (Windows/Linux/macOS)** | Default `127.0.0.1:3000` | Requires backend on same machine/loopback; feasible for local dev but not for remote devices |
| **Physical devices** | Defaults `10.0.2.2` (Android) / `127.0.0.1` (others) do not route to a LAN dev PC | **High likelihood of connection failure across physical devices** unless correctly dart-defined and network-reachable |

### 6.3 Backend listener vs reachability

- Backend listens on `PORT`/`3000` (`main.ts`). Nest default bind/host not explicitly set to non-local in inspected code; actual interface binding and firewall exposure **NOT VERIFIED**.
- A backend running and reachable on the host does **not** guarantee reachability from emulators/physical devices/web contexts given the default URLs above.

### 6.4 Client request/behavior notes

- `ApiClient` maps `SocketException`/`ClientException` to user-facing connection errors (Arabic message includes `baseUrl`).
- `401` on authenticated requests (except change-password path handling) clears session and triggers session-expired callback.
- Splash screens delay ~1s then navigate based on `authState.isAuthenticated` without explicitly awaiting `isInitialized`; `AuthNotifier` restores session asynchronously and may call `GET /users/profile` when authenticated. This can create timing/UX edge cases but is **not proven** as the reported cross-device failure.

**Connectivity verdict:** **API connectivity is a plausible primary or co-primary cause for "fails across all tested devices"** when devices/builds rely on default loopback/emulator URLs or are affected by platform cleartext restrictions; however, without knowing tested device types/build defines/network topology, this remains **strongly suspected, not runtime-confirmed**.

---

## 7. Exact Failure Chain

**Observed/reported context:** "The application opens, and the problem is reported across all tested devices."

| Stage | Expected | Evidence / suspected issue | Earliest-failure candidate? | Confidence |
|---|---|---|---|---|
| **App Launch** | Flutter UI renders splash | Splash screens implemented; no static evidence of launch crash | No | **Confirmed UI path exists; runtime launch success NOT VERIFIED** |
| **Configuration Loading** | Base URL/theme/locale/session restore initialized | `ApiClient.baseUrl` resolved at access time; providers initialized; session restore async in `AuthNotifier` | Possible for wrong effective config, but not a crash by evidence | **Strongly suspected (config suitability), not confirmed** |
| **API Initialization** | HTTP client ready with correct endpoint | Defaults to `10.0.2.2:3000` (Android) / `127.0.0.1:3000` (others) unless dart-defined; Android cleartext not explicitly allowed | **Yes, if target device cannot reach endpoint** | **Strongly suspected** |
| **Authentication** | Login/OTP/profile calls succeed against compatible backend+DB | Backend requires DB/schema-compatible state and env; Main DB reported behind migrations; `/users/profile` may be hit on restore | **Yes** (connection refused/timeout, 5xx/Prisma errors, or 401 flows) | **Strongly suspected** |
| **Dashboard** | Role-specific data loads | Depends on successful auth and many module queries against current schema/tenant data | Downstream of auth/connectivity/schema | **Unverified** |
| **Data Requests** | Feature endpoints return valid payloads | Unapplied migrations/untracked search migration and dirty service/schema state increase likelihood of query/runtime errors | Downstream | **Strongly suspected (schema drift), Unverified at runtime** |

**Most defensible earliest actual failure (given "all tested devices"):** inability to establish a successful API request to the intended backend (wrong base URL for device class, backend not running/reachable, or transport blocked) **or** immediate backend request failure due to DB/schema incompatibility once reachable. **Exact first failing request and error signature are NOT VERIFIED** without device logs/backend logs/live reproduction.

---

## 8. Root Cause Assessment

### 8.1 Primary cause

**Unconfirmed relationship; primary technical cause in Main is likely multi-factor:**
1. **Configured/runtime state drift in Main (independent):** code and Prisma schema in a dirty, forward-moving state while the configured database `jeasr_db` was previously reported as missing 7 migrations (including `student_document_search`, currently untracked on disk). This can break authentication-adjacent or data endpoints that touch evolved schema.
2. **Client-to-backend connectivity/configuration mismatch (cross-device amplifier):** hardcoded default loopback/emulator API endpoints and absence of explicit Android cleartext/network-security configuration can prevent successful API calls on many real-device test setups.

**Distinction:** I cannot attribute these to "jeasr test" contamination with evidence. I can attribute them to **Main workspace/config/DB-target conditions and mobile defaults**.

### 8.2 Secondary/contributing causes

- `apps/backend/uploads/` missing while backend serves `/uploads/`.
- Backend `.env` contains only a subset of `.env.example` variables; runtime features depending on omitted config (e.g. SMTP/credential email encryption/login URL/quotas as applicable) may fail when exercised.
- Dirty git state with many modified and untracked files (including migration and scripts/docs) increases inconsistency and reproducibility risk.
- `verify-schema-sync` guard mismatch with current `DATABASE_URL` target (`jeasr_db` vs required `jeasr_test`) prevents easy parity validation in-place.
- Potential tenancy/client-usage nuances noted in prior audit (not re-proven): risk of unintended scoping/behavior depending on tenant resolution path.

### 8.3 Hypotheses (not confirmed)

- A separate "jeasr test" workflow may have been executed inside Main's workspace or against shared `jeasr_db`, affecting schema/data state. **No artifact found to confirm this.**
- Backend may fail to start or crash on specific requests in current environment; **not observed live**.

---

## 9. Evidence and Confidence Matrix

| # | Finding | Evidence | Environment(s) | Confidence |
|---|---|---|---|---|
| E1 | Main identified at `C:\jeasr_App\jeasr` (git, current app/migrations) | `git branch/HEAD/status`, dir tree, schema/migrations | Main | **Confirmed** |
| E2 | No backend dir named `jeasr test` found; `C:\jeasr_environment_test\test_app` is Flutter-only | Filesystem searches/listings | Workspace/C: samples | **Confirmed (searched locations)** |
| E3 | Main and backup `.env` target same DB identity `localhost:5432/jeasr_db` (schema `public` for Main) | `.env` parsing (redacted) | Main, backup | **Confirmed (configured target)** |
| E4 | No configured `TEST_DATABASE_URL` / no `.env` pointing to `jeasr_test` found | Env key inspection, diagnosis docs, file search | Main/workspace | **Confirmed (artifacts inspected)** |
| E5 | 7 migrations previously reported unapplied on `jeasr_db` | `PROJECT_TECHNICAL_AUDIT.md` citing `prisma migrate status` | Main configured DB | **Strongly suspected current relevance; prior observation confirmed in record, live now unverified** |
| E6 | Main has `student_document_search` migration untracked and schema/services modified | `git ls-files --others`, migration dir exists, schema content | Main | **Confirmed** |
| E7 | Backend bootstrap hard-requires LOGIN_EVENT_HASH_SECRET and 3 OmniRoute model vars | `main.ts`, `omniroute.client.ts`, env key/shape checks | Main | **Confirmed** |
| E8 | `apps/backend/uploads/` missing while statically served | `main.ts`, directory existence check | Main | **Confirmed** |
| E9 | Mobile base URL defaults to `10.0.2.2:3000` (Android) / `127.0.0.1:3000` else unless `JEASR_API_BASE_URL` defined | `api_client.dart` | Main mobile | **Confirmed** |
| E10 | Android manifest lacks explicit cleartext/network security config for HTTP | `AndroidManifest.xml` inspection | Main mobile | **Confirmed** |
| E11 | Splash navigates after fixed delay without awaiting `isInitialized` | Splash source, auth provider restore logic | Main mobile | **Confirmed (code behavior); impact unverified** |
| E12 | Live DB schema/data, migration ledger, backend runtime errors, device connectivity failures | Not observed in this investigation | All | **Unverified** |
| E13 | "jeasr test" backend modified Main DB/config | No direct artifact linkage found | N/A | **Unverified** |

---

## 10. Safe Recovery Options (recommendations only — no execution)

1. **Stabilize and identify baseline:** Create an isolated snapshot/branch or working copy for diagnosis; inventory intended "Main" vs any actual test backend/DB used by owner. Do not modify `jeasr_db` before ownership/backup clarity.
2. **Confirm database topology (read-only first):** With owner-provided, non-disclosed credentials/session, perform read-only checks on the intended DB(s): current database/schema, extension presence, table/column/index existence for evolved features, and `_prisma_migrations` status — separately for `jeasr_db` and `jeasr_test` if both exist.
3. **Reconcile migration lineage:** Decide authoritative migration set for Main (including whether untracked `20261021170000_student_document_search` is intended). Only after backup and verification, bring the **correct** database to the required state in a controlled environment (never on ambiguous/shared production-like targets).
4. **Backend runtime prerequisites:** Ensure required env vars for intended environment are complete and valid; restore/create `uploads/` storage path if needed; run backend locally and capture startup/request logs against a known-good DB.
5. **Mobile connectivity hardening for multi-device testing:** Build/run with explicit `JEASR_API_BASE_URL` appropriate to each device/network; ensure backend bind/firewall allows access; address Android/iOS cleartext transport policy as appropriate for the environment (dev-only allowances vs HTTPS).
6. **Regression verification (post-recovery, in safe env):** Backend tests against a migrated disposable `jeasr_test` database, schema sync checks per guard policy, and platform-specific device runs.

---

## 11. Questions That Require Owner Confirmation

1. What exact path/machine/process constitutes "jeasr test" (separate backend copy)? Was it a folder, a separate clone, another port, or only a separate database (`jeasr_test`)?
2. Was any migration, `prisma db push`, manual SQL, restore, or schema-altering script executed against `jeasr_db` during or after "jeasr test" work?
3. Which devices/platforms were tested ("all tested devices") — Android emulator, physical Android/iOS, web, Windows desktop — and how was the app built/run (`flutter run`, installed APK/IPA, `--dart-define=JEASR_API_BASE_URL`, etc.)?
4. Is the backend expected to run on the same machine as clients? What host/IP should mobile devices use to reach it?
5. Does a PostgreSQL database named `jeasr_test` exist, and if so, which environment/codebase was pointed to it?
6. Are the uncommitted Main changes (including untracked `20261021170000_student_document_search`) intended for the "Main" app state that must run now?
7. Is there any deployment/service manager (PM2, NSSM, Docker, IIS reverse proxy, etc.) that may be starting a different backend instance than the inspected source?

---

## 12. Recommended Next Diagnostic Step

**Perform a controlled, read-only runtime triage in a safe local session (no DB/schema changes):** (a) start the Main backend from `C:\jeasr_App\jeasr\apps\backend` with the current env and capture the full startup log through "listening" (or the exact failure); (b) from the same host, issue read-only HTTP checks to `GET /` and the auth/login endpoint path expected by the client to observe reachability and error payloads; (c) in parallel, capture the Flutter client run log on one representative failing device with an explicit, network-correct `JEASR_API_BASE_URL` to determine whether the first failure is connectivity/DNS/transport, 4xx/5xx from backend, or a subsequent data/schema error. This will convert the current "strongly suspected/unverified" failure chain into a confirmed first-failure signature.

---

## 13. Final Decision (Required Classification)

**D. The evidence is insufficient to determine the relationship between Main and the reported "jeasr test" environment.**

**Rationale:** No separately configured "jeasr test" NestJS backend environment was identified; no configured `jeasr_test` database target was found; and no direct artifact proves that test work modified Main's configuration or shared/live database state. At the same time, Main and an older backup share the same configured `jeasr_db` target, and Main is in a dirty, migration/schema-forward state with previously reported unapplied migrations — so contamination cannot be ruled out, nor can independent Main/environment/connectivity failure be excluded as the primary user-visible cause.

**Contributing cause characterizations:** evidence supports significant **independent Main-side issues consistent with A** (workspace/schema/config/runtime drift relative to configured DB) and plausible **device/API connectivity issues consistent with E**; **B/C are not confirmed**.
