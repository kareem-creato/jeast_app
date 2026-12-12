# JEASR — Runtime Triage Report (Phase 2, Read-Only)

**Project:** JEASR Main (`C:\jeasr_App\jeasr`)  
**Scope:** Read-only runtime triage (no project/config/env/migration/DB-content/package/port/firewall changes; no service restarts/terminations; no credentials/tokens/secrets printed)  
**Date:** 2026-11-18  
**Method:** Read-only OS/network/process inspection, source/script/config inspection, read-only PostgreSQL queries via existing Prisma client + `DATABASE_URL` loaded from `apps/backend/.env` in-process, and code-level route/config review. Live backend startup and HTTP requests were **not executed** where unsafe or impossible (see below).

---

## 1. Backend Process Status

| Check | Result | Evidence | Confidence |
|---|---|---|---|
| Port `3000` listening | **No listener found** | `Get-NetTCPConnection -LocalPort 3000 -State Listen` returned no rows; `netstat -ano | findstr ":3000"` returned no matches | **Confirmed** |
| Port `3000` owned by which process | **N/A (not in use)** | Same as above | **Confirmed** |
| JEASR Main/Backup backend process running | **Not detected** | No process bound to `:3000`; no `nest` processes found | **Confirmed** (for :3000 / nest; other ports not exhaustively scanned for all node apps beyond targeted checks) |
| Other backend instance on different port | **Not identified** | No Nest/JEASR-associated node process observed. Node processes present: PID `26792` = `C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime... \dependencies\node\bin\node.exe` running `...\dependencies\node\node_modules\@oai\artifact-tool\dist\artifact-session\host-daemon.mjs` (harness/tooling, not a JEASR project) | **Strongly suspected none for JEASR; Confirmed non-JEASR for observed node process** |
| Project association (Main vs Backup vs other) | **No running JEASR backend associated** | — | **Confirmed** |

**Severity:** High (no backend available to serve Main). **Confirmed state.**

---

## 2. Backend Startup Result

| Item | Result |
|---|---|
| Main backend already running | **No** (see §1) |
| Safe temporary diagnostic startup performed | **NOT EXECUTED** |

**Reason not executed (safety/risk assessment):**
- `apps/backend/package.json` scripts: `start`/`start:dev` = `nest start` / `nest start --watch` (would compile and can write/refresh build outputs), `start:prod` = `node dist/main`.
- `apps/backend/nest-cli.json`: `"compilerOptions": { "deleteOutDir": true }` — compilation/start flows may delete/replace `dist` contents (filesystem modification; not read-only).
- Build artifacts: `apps/backend/dist/src/main.js` **exists** (compiled), but `apps/backend/dist/main.js` **does not exist** (so `start:prod` target path is absent/misaligned with current dist layout). Running compiled entry via Node would execute application code with unverified side effects (module init, DB connection, potential background jobs/writes depending on modules) and was not authorized.
- Policy prohibits modifying source/build files and cautions against side effects; without explicit authorization to start, **live startup was not attempted**.

**Startup prerequisites observed (static, redacted):**
- `apps/backend/src/main.ts`: loads `.env` (no overwrite of existing process env), requires `LOGIN_EVENT_HASH_SECRET` (≥32 chars, non-placeholder), calls `validateOmniRouteModels()` requiring `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY`, validates `TRUST_PROXY_HOPS`, serves static `uploads/` from `join(process.cwd(), 'uploads')`, listens on `PORT||3000`.
- `apps/backend/.env` key presence (values redacted): `AI_GATEWAY_URL, DATABASE_URL, JWT_SECRET, LOGIN_EVENT_HASH_SECRET, OMNIROUTE_MODEL_ASSISTANT, OMNIROUTE_MODEL_LEARNING_IDENTITY, OMNIROUTE_MODEL_REPORTS, PORT` (shape checks: required hash/model vars present and non-placeholder).
- `apps/backend/uploads/` directory: **missing** (static evidence; runtime mount behavior if started **not observed**).

**Startup success/failure, first fatal error, Prisma/module/port-binding errors:** **NOT EXECUTED / NOT OBSERVED**.

**Severity:** N/A for runtime crash (not run); **Medium** risk indicators documented. **Confidence:** Confirmed not run; static findings confirmed.

---

## 3. Database Connectivity Result

Read-only queries executed against configured Main datasource (`apps/backend/.env` `DATABASE_URL`, loaded in-process; target parsed previously as `localhost:5432 / jeasr_db / schema=public`, credentials not exposed).

| Check | Result | Confidence |
|---|---|---|
| PostgreSQL server availability / reachability | **Reachable** | **Confirmed** |
| Current database name | `jeasr_db` | **Confirmed** |
| Current schema | `public` | **Confirmed** |
| PostgreSQL version | `PostgreSQL 18.4 on x86_64-windows, compiled by msvc-19.44.35227, 64-bit` | **Confirmed** |
| `_prisma_migrations` table exists | **Yes** (`public._prisma_migrations`) | **Confirmed** |

**No student personal records or application content were read.** Only metadata/catalog and migration ledger tables were queried.

---

## 4. Actual Migration Ledger

### 4.1 Ledger rows (`_prisma_migrations`, ordered by `started_at`)

| migration_name | started_at | finished_at | rolled_back_at | applied_steps_count | State |
|---|---|---|---|---:|---|
| `20260827173647_add_user_status` | 2026-08-27T17:36:47.576Z | 2026-08-27T17:36:49.083Z | null | 1 | Applied |
| `20261014120000_update_learning_identity_model_default` | 2026-10-13T22:42:13.011Z | null | 2026-10-13T22:43:12.629Z | 0 | Rolled back (failed attempt) |
| `20261014120000_update_learning_identity_model_default` | 2026-10-13T22:43:16.729Z | 2026-10-13T22:43:16.772Z | null | 1 | Applied (retry) |
| `20261014150000_add_account_identity_emails` | 2026-10-13T22:43:16.773Z | 2026-10-13T22:43:16.826Z | null | 1 | Applied |
| `20261014170000_knowledge_pdf_sources` | 2026-10-13T23:43:10.364Z | 2026-10-13T23:43:10.380Z | null | 1 | Applied |
| `20261015090000_faculty_course_roles` | 2026-10-15T12:05:48.825Z | 2026-10-15T12:05:48.896Z | null | 1 | Applied |
| `20261016100000_account_codes_and_login_events` | 2026-11-05T12:25:47.860Z | 2026-11-05T12:25:47.997Z | null | 1 | Applied |
| `20261017100000_institution_account_creation` | 2026-11-05T12:25:47.999Z | 2026-11-05T12:25:48.021Z | null | 1 | Applied |
| `20261017120000_session_token_version` | 2026-11-05T12:25:48.022Z | 2026-11-05T12:25:48.031Z | null | 1 | Applied |
| `20261017123000_google_auth_columns` | 2026-11-05T12:25:48.033Z | **null** | **null** | **0** | **Incomplete/failed (started, not finished, not rolled back)** |

**Confirmed:** ledger contains a blocking incomplete migration record for `20261017123000_google_auth_columns`.

### 4.2 Comparison: disk vs ledger (Main: `apps/backend/prisma/migrations`)

**On disk (16 dirs + lock):** `20260827173647_add_user_status`, `20261014120000_update_learning_identity_model_default`, `20261014150000_add_account_identity_emails`, `20261014170000_knowledge_pdf_sources`, `20261015090000_faculty_course_roles`, `20261016100000_account_codes_and_login_events`, `20261017100000_institution_account_creation`, `20261017120000_session_token_version`, `20261017123000_google_auth_columns`, `20261017130000_login_event_types`, `20261017150000_user_personal_email_contract`, `20261017170000_credential_email_queue`, `20261018110000_reconcile_prisma_schema`, `20261018130000_login_otp_trusted_devices`, `20261020120000_ai_quota_costing`, `20261021170000_student_document_search`, `migration_lock.toml`.

| Migration (previously identified set of 7 + context) | On disk | In ledger | Actual status |
|---|---:|---:|---|
| `20261017130000_login_event_types` | Yes | **No** | **Not applied (absent from ledger)** |
| `20261017150000_user_personal_email_contract` | Yes | **No** | **Not applied** |
| `20261017170000_credential_email_queue` | Yes | **No** | **Not applied** (expected to add `users.username` among other effects) |
| `20261018110000_reconcile_prisma_schema` | Yes | **No** | **Not applied** |
| `20261018130000_login_otp_trusted_devices` | Yes | **No** | **Not applied** |
| `20261020120000_ai_quota_costing` | Yes | **No** | **Not applied** |
| `20261021170000_student_document_search` | Yes (untracked in git) | **No** | **Not applied** |
| `20261017123000_google_auth_columns` | Yes | **Yes** | **Failed/incomplete in ledger** (`finished_at=null`, `rolled_back_at=null`) |

**Note:** This **differs from** the earlier reported `migrate status` summary ("7 have not yet been applied") by revealing the **actual blocking state**: `google_auth_columns` is recorded but incomplete, and all subsequent migrations (including the seven) are absent from the ledger. The previous summary is **not a complete representation of current DB state**.

### 4.3 Required tables/columns checks vs current schema expectations (read-only)

| Object | Expected by current schema/migrations lineage | Actual (DB) | Result |
|---|---|---|---|
| `users.username` column | Yes (e.g. later migration/schema) | **Absent** | **Missing** |
| `users.googleId` column | Yes (migration `20261017123000_google_auth_columns`) | **Present** | **Present despite incomplete migration record (drift)** |
| `public.credential_email_jobs` | Yes | **Absent** (`to_regclass` null) | **Missing** |
| `public.trusted_devices` | Yes | **Absent** | **Missing** |
| `public.auth_otp_challenges` | Yes | **Absent** | **Missing** |
| `public.ai_quota_policies` | Yes | **Absent** | **Missing** |
| `public.ai_usage_records` | Yes | **Absent** | **Missing** |
| `knowledge_documents.department_id/academic_level_id/course_id` | Yes (later schema/search-related) | **Absent** | **Missing** |
| `document_chunks.normalized_content` | Yes (search-related) | **Absent** | **Missing** |
| `pg_trgm` extension | Yes (search-related) | **Not installed** | **Missing** |

**Severity:** **Critical** (database not compatible with Main codebase). **Confirmed.**

---

## 5. HTTP Health Results

| Item | Result |
|---|---|
| Existing health/status endpoint (inspected, not invented) | **`GET /`** — `apps/backend/src/app.controller.ts` (`@Get()` → `AppService.getHello()` returns `"Hello World!"`, `apps/backend/src/app.service.ts`). No dedicated `/health` or `/status` route found in source scan. |
| Backend running/target reachable | **No** (no process listening on `:3000`, §1) |
| Read-only HTTP GET requests issued | **NOT EXECUTED** — no running Main backend endpoint to test without starting services (startup not performed; see §2). No login credentials submitted. |

| URL (local, redacted as needed) | HTTP status | Response time | Response summary | Reached Main backend |
|---|---:|---:|---|---|
| `http://localhost:3000/` (intended) | N/A | N/A | **Not executed (no listener)** | **No** |
| Safe public status endpoint (other than `/`) | N/A | N/A | None identified in code | **No** |

**Severity:** High (service unavailable at tested port). **Confirmed no listener; request outcomes not observed.**

---

## 6. Effective Flutter API Configuration (Main: `apps/mobile`)

**Source:** `apps/mobile/lib/core/network/api_client.dart` (inspected). App was **not rebuilt**; configuration **not modified**.

| Aspect | Effective configuration |
|---|---|
| Build-time define | **`JEASR_API_BASE_URL`** via `String.fromEnvironment('JEASR_API_BASE_URL')`; used when non-empty. **No `JEASR_API_BASE_URL` definition found in repo source/config outside build artifacts** (source scan). |
| Hardcoded/platform fallback (when define empty) | **Android (non-web):** `http://10.0.2.2:3000`  \| **All other platforms / web:** `http://127.0.0.1:3000` |
| Android emulator | Fallback `http://10.0.2.2:3000` targets host loopback from emulator (typical); **can reach Main backend only if backend runs on host port 3000 and is reachable** (currently no listener). **Runtime not verified.** |
| Physical Android device | `10.0.2.2` is **not** the host machine on physical devices; fallback is **not appropriate** for reaching a dev PC backend without correct LAN/reachable URL. **Cannot reach identified Main backend with fallback.** |
| iOS | Fallback `http://127.0.0.1:3000` (localhost of device/simulator context) — **physical iOS devices cannot reach host backend via localhost**; simulator may differ. **Not verified.** |
| Web | Fallback `http://127.0.0.1:3000` — requires backend reachable from browser context at same origin host/port; subject to environment. **Not verified.** |
| Desktop (Windows/macOS/Linux) | Fallback `http://127.0.0.1:3000` — can reach local backend on same machine if running. **Not verified.** |
| Android transport/security (static) | `apps/mobile/android/app/src/main/AndroidManifest.xml`: `INTERNET` permission present; **no `android:usesCleartextTraffic` / `networkSecurityConfig` observed** (HTTP defaults may be restricted on modern Android). |
| Can configured URL reach identified Main backend now? | **No** — no Main backend listener on `:3000` (§1, §5). Even if started, fallback URLs are only suitable for specific local/emulator cases, not “all tested devices”. |

**Severity:** **High** (cross-device connectivity risk/misconfiguration likely). **Confirmed (static config); runtime reachability not verified.**

---

## 7. First Confirmed Failure

| Field | Details |
|---|---|
| **Classification** | **C. Backend connects to PostgreSQL but fails on missing/incompatible schema** (confirmed incompatible migration/schema state). **Contextual confirmed states:** no JEASR backend process listening on `:3000` (service unavailable), and Flutter fallback API configuration unsuitable for many device types (unverified at runtime but statically confirmed). |
| **First confirmed runtime failure (evidence-based)** | **Database `jeasr_db` (schema `public`, localhost:5432) is in a failed/incompatible migration state for Main:** migration `20261017123000_google_auth_columns` is recorded in `_prisma_migrations` as started but **`finished_at=null`, `rolled_back_at=null`, `applied_steps_count=0`**, while `users.googleId` exists (drift). Subsequent migrations through `20261021170000_student_document_search` are **absent from the ledger**, and required schema objects are missing (e.g. `users.username`, `credential_email_jobs`, `trusted_devices`, `auth_otp_challenges`, `ai_quota_policies`, `ai_usage_records`, `knowledge_documents` added columns, `document_chunks.normalized_content`, `pg_trgm`). Any backend/runtime path relying on the current Prisma schema/migrations will be unable to function correctly against this database. |
| **Exact evidence** | §3–§4 (live read-only query results): ledger rows and object/column/extension checks listed above. |
| **File/endpoint** | DB: `jeasr_db.public._prisma_migrations`; migrations on disk: `apps/backend/prisma/migrations/*` (esp. `20261017123000_google_auth_columns/` and `20261017130000...20261021170000_*`); schema: `apps/backend/prisma/schema.prisma`. (No HTTP endpoint failure observed; backend not running.) |
| **Error message** | No live application exception captured (startup/requests not executed). **Observed DB state:** incomplete migration record (no `finished_at`/`rolled_back_at`) and missing DB objects as enumerated. |
| **Severity** | **Critical** |
| **Confidence** | **Confirmed** (DB state) |
| **Confirmed vs hypothesis** | **Confirmed:** DB reachable but migration/schema incompatible and blocked at `20261017123000_google_auth_columns`. **Confirmed:** no backend listening on `3000`. **Hypothesis/Strongly suspected:** Flutter clients on tested devices fail at API connection/auth due to base URL/transport (runtime not observed). **Not executed:** backend startup crash signature and HTTP health responses. |

---

## 8. Root Cause Assessment

| Cause | Type | Evidence | Confidence |
|---|---|---|---|
| **Primary (confirmed):** Configured Main database (`jeasr_db`) is out of sync and blocked by an incomplete migration (`20261017123000_google_auth_columns`) with partial schema drift and multiple unapplied/missing migrations and schema objects required by current Main code. | **Confirmed root cause / blocking condition** | §3, §4 (ledger + catalog checks) | **Confirmed** |
| **Contributing (confirmed):** No JEASR Main backend process currently serving requests (port 3000 unused). | **Confirmed contributing condition** | §1, §5 | **Confirmed** |
| **Contributing (strongly suspected):** Mobile API base URL defaults (`10.0.2.2`/`127.0.0.1`) and lack of explicit Android cleartext config prevent reliable connectivity “across all tested devices” unless correctly built and networked. | **Strongly suspected contributing cause** | §6, `api_client.dart`, `AndroidManifest.xml` | **Strongly suspected** |
| **Contributing (risk):** `uploads/` missing, incomplete `.env` vs `.env.example`, dirty workspace/untracked migration, `start:prod`/dist layout mismatch. | **Risk / secondary issues** | §2, filesystem/source inspection | **Confirmed observations; runtime impact partly unverified** |
| **Main vs “jeasr test” contamination** | **Relationship** | No direct evidence found; backup/Main share configured `jeasr_db` target (same name/host/port) while backup is older migration-wise — cannot attribute causation | **Unverified / Insufficient evidence** (consistent with prior classification D) |

---

## 9. Recommended Recovery Plan

*Recommendations only; do not execute without appropriate authorization and safeguards.*

1. **Preserve state & take verified backups:** Before any repair, create and verify backups of `jeasr_db` (and any other relevant DBs) using owner-approved, non-destructive procedures; record migration ledger and schema state.
2. **Resolve migration ledger/schema drift on the correct target:** With owner confirmation of which database must serve Main, address the **incomplete `20261017123000_google_auth_columns`** record and partial application (e.g. `googleId` present) and reconcile subsequent migrations in the correct, reviewed order on a safe environment first (not by guessing). Do **not** run migration-mutating commands until a reviewed plan is approved.
3. **Align code/migrations/workspace intent:** Decide whether untracked `20261021170000_student_document_search` and current dirty schema/service changes are part of Main; stabilize git/workspace to a known-good baseline for the intended deployment.
4. **Start and validate backend in controlled environment:** After DB is compatible, perform an authorized startup of Main backend, capture logs, confirm `GET /` (`http://localhost:3000/`) and authenticated flows against a safe dataset.
5. **Fix client connectivity for target devices:** Build/run Flutter with explicit `--dart-define=JEASR_API_BASE_URL=<reachable-backend-url>` per platform/device; ensure backend bind address/firewall allow access; review Android/iOS HTTP transport policy for the intended environment (dev vs production).
6. **Regression checks:** Run backend/mobile tests and schema checks against migrated disposable test DB per project guards once environment is authorized.

---

## 10. Commands or Actions Requiring Owner Approval

| Action | Why approval/controls needed |
|---|---|
| Start Main backend (`nest start`, `node dist/src/main.js`, or `npm run start*`) | May compile/modify `dist`, connect to DB, initialize modules, and trigger side effects/background behavior; live startup not executed here. |
| Any Prisma/migration command (`migrate status/deploy/dev/resolve/reset`, `db push/pull`, `generate` with side effects in env) | Can read/alter migration state or schema; **forbidden by this triage policy** and risky given current incomplete ledger. |
| Any SQL beyond read-only inspection, restores, or data fixes | Would modify database contents/schema. |
| Rebuild/run Flutter with `--dart-define=JEASR_API_BASE_URL=...`, install APKs, change device/emulator networking, firewall/port exposure | Alters runtime/test conditions and possibly system/network config. |
| Creating `uploads/`, changing `.env`/configs, cleaning git state, installing packages | Modifies project/environment state. |
| Read-only but privileged diagnostics on production/shared DBs or capturing logs that may include sensitive data | Privacy/security approval required. |

---

## Test Execution Summary

| Test | Status |
|---|---|
| TEST 1 — Existing backend process | **EXECUTED** (read-only) |
| TEST 2 — Main backend startup (live) | **NOT EXECUTED** (unsafe/not authorized; static risk assessment provided) |
| TEST 3 — Database read-only diagnostics | **EXECUTED** (read-only SQL/catalog/ledger queries) |
| TEST 4 — HTTP API health | **NOT EXECUTED** (no running backend; route identified as `GET /`) |
| TEST 5 — Flutter API configuration | **EXECUTED** (static inspection; no rebuild) |
| TEST 6 — Failure classification | **COMPLETED** (evidence-based) |

*End of report. No existing files, database contents, migrations, or runtime services were modified.*