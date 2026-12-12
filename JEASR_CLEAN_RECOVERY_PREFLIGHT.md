# JEASR — Clean Database Recovery Preflight (Phase 4, Read-Only)

**Project:** JEASR Main (`C:\jeasr_App\jeasr`)  
**Target for this preflight:** proposed new isolated PostgreSQL database `jeasr_recovery` (not created; not migrated)  
**Current database:** `jeasr_db` (`localhost:5432`, schema `public`) — **inspected read-only in earlier phases; must remain untouched**  
**Date:** 2026-11-18  
**Scope:** Inspect-only review of migration SQL/order/dependencies, clean-empty-DB applicability, PostgreSQL/extension/privilege prerequisites, backend startup/config readiness, and mobile API connectivity constraints.  
**Changes made:** Only this report was created. No project/config/env/migration files changed; no database/schema/ledger/contents changed; no database created; no migration, seed, reset, resolve, deploy, db-push, build, backend start, Flutter build/run, service restart, or package install executed.  
**Evidence labels:** **Observed** = read-only inspection result; **Static** = source/file inspection only; **Not executed** = unsafe/unapproved; **Proposed** = command template for owner-approved execution only. No secrets, credentials, tokens, or personal records are included.

---

## 1. Executive Readiness Status

| Area | Status | Finding |
|---|---|---|
| Migration chain on a truly empty DB | **Structurally applicable, high confidence (Static)** | All 16 migration scripts were read in order. The chain is dependency-ordered; the previous `jeasr_db` blocker (`googleId already exists`) is a pre-existing-object collision, not an empty-DB defect. No SQL datum/precondition was found that would fail on a fresh database. |
| `jeasr_recovery` database | **Not ready (Observed)** | Does not exist yet. Read-only server query returned only `jeasr_db` and `jeasr_test`. |
| PostgreSQL role/extensions | **Likely sufficient for current admin role, must confirm for execution role (Observed)** | Current role is `rolsuper=true`, `rolcreatedb=true`, `rolcreaterole=true`, `rolcanlogin=true`. `vector` 0.8.6 is available and installed in current `jeasr_db`; `pg_trgm` 1.6 is available but not installed in current `jeasr_db`. Upgrade/install on the new DB still requires owner approval. |
| Migration source-of-truth | **Decision required (Observed/Static)** | `20261021170000_student_document_search` is present on disk with `migration.sql` + `down.sql` but is untracked in git. Current `schema.prisma` and generated Prisma DMMF include its objects, so omitting it would leave schema drift. Owner must explicitly include/approve it. |
| Backend startup readiness | **Not verified; several risks (Static)** | `.env` still targets `jeasr_db` and must not be edited for this preflight. Inject `DATABASE_URL` via process environment instead. `start:prod` points at `dist/main.js`, which is absent; `dist/src/main.js` exists. `nest build/start` can mutate `dist` (`deleteOutDir: true`). `uploads/` is missing. Mandatory env checks exist for `LOGIN_EVENT_HASH_SECRET`, `JWT_SECRET`, and all three `OMNIROUTE_MODEL_*`. |
| Mobile connectivity | **Not verified; likely environment-specific (Static/Observed)** | No repo-defined `JEASR_API_BASE_URL`. Fallbacks are `http://10.0.2.2:3000` (Android non-web) and `http://127.0.0.1:3000` (all others). No explicit Android cleartext config or iOS ATS exception found. Physical devices cannot generally use those loopback-style fallbacks. |
| Existing `verify-schema-sync.js` | **Not usable for this target (Static/Observed)** | Script hard-refuses any target other than `localhost` + database `jeasr_test`. Do not use it for `jeasr_recovery` unless owner approves a reviewed change; use direct read-only verification instead. |
| Overall | **NOT READY to execute** | No execution-blocker found in the migration SQL itself, but owner approvals, untracked-migration decision, new DB provisioning, runtime smoke test, and mobile connectivity validation are all outstanding. |

---

## 2. Migration Inventory and Empty-DB Assessment

All 16 migration directories under `apps/backend/prisma/migrations` were read in timestamp order. `migration_lock.toml` declares `provider = "postgresql"`.

| # | Migration | Primary effects | Dependency / ordering requirement | Data-precondition risk on empty DB | Empty-DB applicability | Retry/idempotency note |
|---:|---|---|---|---|---|---|
| 1 | `20260827173647_add_user_status` | Creates `vector` extension (`IF NOT EXISTS`), 8 enums, baseline tables (including `learning_identity_snapshots`), indexes, FKs. | None; must run first. | None. `UPDATE`-free. | **Expected success** if role may create extension/types/tables in target schema. | Mostly non-idempotent (`CREATE TYPE/TABLE` unguarded); fresh DB is the intended case. |
| 2 | `20261014120000_update_learning_identity_model_default` | Sets `learning_identity_snapshots.modelUsed` default to `Gemini 3.3`. | Requires #1. | None. | **Expected success.** | Single `ALTER`; historical checksum retry in `jeasr_db` is irrelevant to a fresh chain. |
| 3 | `20261014150000_add_account_identity_emails` | Adds institution/user identity email columns; backfills `accountCode`; creates 3 unique indexes. | Requires #1 users/institutions. | `UPDATE users ...` is a **no-op on empty DB**. No duplicate/collision risk until real rows exist. | **Expected success.** | Non-idempotent column/index creation. |
| 4 | `20261014170000_knowledge_pdf_sources` | Adds `knowledge_documents.fileData BYTEA`, `document_chunks.pageNumber INTEGER`. | Requires #1. | None. | **Expected success.** | Non-idempotent. |
| 5 | `20261015090000_faculty_course_roles` | Adds 5 faculty-course permission columns; ranks existing assignments to set one course lead. | Requires #1. | CTE `UPDATE` is a **no-op on empty DB**. | **Expected success.** | Non-idempotent. |
| 6 | `20261016100000_account_codes_and_login_events` | Adds `users.must_change_password`; creates `account_codes`, trigger functions/triggers, `login_events`, 5 indexes. Initial check allows `('code','admin_email')`. | Requires #1; later migrations depend on `login_events`. | None on empty DB. | **Expected success.** | Non-idempotent; triggers/functions require normal DDL privileges. |
| 7 | `20261017100000_institution_account_creation` | Adds `users.academic_title`; creates `account_audit_logs` + 3 indexes. | Requires #1. | None. | **Expected success.** | Non-idempotent. |
| 8 | `20261017120000_session_token_version` | Adds `users.token_version`, `users.email_verified`. | Requires #1. | None. | **Expected success.** | Non-idempotent. |
| 9 | `20261017123000_google_auth_columns` | Adds `users.googleId`, `users.avatarUrl`, `users_googleId_key`. | Requires #1. | None on empty DB. This is the exact migration that collided in `jeasr_db`; a fresh DB has no such objects. | **Expected success.** | Non-idempotent (`ADD COLUMN`/`CREATE UNIQUE INDEX` unguarded). |
| 10 | `20261017130000_login_event_types` | Drops/re-adds `login_events_type_check` with `password_change` added. | Requires #6. | None. | **Expected success.** | Non-idempotent: unguarded `DROP CONSTRAINT`; would fail if constraint absent. Fine after #6. |
| 11 | `20261017150000_user_personal_email_contract` | `BEGIN`/`LOCK users`; guards duplicate case-insensitive ADMIN emails; drops `users_email_key`; adds partial unique `users_admin_email_lower_key`; `COMMIT`. | Requires baseline `users_email_key` from #1. | **Guard passes on empty DB** (no rows). This is the only explicit data-dependent guard in the chain. | **Expected success.** | Explicit transaction control is unusual; engine behavior should be confirmed in rehearsal. `DROP INDEX` unguarded but valid after #1. |
| 12 | `20261017170000_credential_email_queue` | Creates `credential_email_jobs` + indexes/check/FKs; adds `users.username` and `(institutionId, username)` unique index. | Requires #1; later OTP/quota migrations rely on user identity. | None. | **Expected success.** | Non-idempotent. |
| 13 | `20261018110000_reconcile_prisma_schema` | Creates missing enums/types/tables (`LectureStatus`, `MeetingProvider`, `RecordingProvider`, `SubmissionStatus`, `academic_years`, `submissions`, `course_documents`), adds `EXCUSED`/`MP4`/`OTHER` enum values, many guarded columns/indexes/FKs, removes `assessments_studentId_idx`, changes assessment FK to `SET NULL`, adjusts `updatedAt` defaults. | Requires #1–#12; creates some of its own dependencies via `CREATE TABLE IF NOT EXISTS`. | All `UPDATE`/`SET NOT NULL` operations act on newly created empty tables or no-op. Enum additions are irreversible but appropriate for a fresh DB. | **Expected success.** | Mostly guarded; designed to tolerate both fresh and db-push-drifted states. `ALTER TYPE ... ADD VALUE` and FK replacement are irreversible semantics; review once, then do not rerun casually. |
| 14 | `20261018130000_login_otp_trusted_devices` | Adds `users_id_institutionId_key`; creates `trusted_devices`, `auth_otp_challenges` with composite user FKs and indexes. | Requires #1; composite FK target from this migration is required by #15. | None. | **Expected success.** | Guarded/idempotent style. |
| 15 | `20261020120000_ai_quota_costing` | Creates `ai_quota_policies`, `ai_quota_policy_history`, `ai_usage_records`, indexes, and composite FKs to `users(id, institutionId)`. | **Hard dependency on #14** for `users_id_institutionId_key`; also on #1 institutions/users. | None. | **Expected success if #14 succeeded.** | Plain unguarded `CREATE TABLE/INDEX/CONSTRAINT`; retry after partial creation would collide. |
| 16 | `20261021170000_student_document_search` | Creates `pg_trgm`; adds knowledge/document-chunk search columns; creates normalization functions/trigger; backfills `normalized_content`; creates 3 indexes. | Requires #1 knowledge tables; extension creation privilege. | `UPDATE document_chunks` is a **no-op on empty DB**; trigger handles future rows. | **Expected success** if `pg_trgm` install is permitted. | Mostly `IF NOT EXISTS` / `CREATE OR REPLACE`; **untracked in git** but required by current `schema.prisma`/DMMF. |

### 2.1 Chain-level result

- **Ordering:** Chronological names match SQL dependencies; no duplicate names/timestamp collisions found.
- **Empty-DB blockers found:** **None statically identified.** The blockers in `jeasr_db` are caused by its existing drift, not by the migration content itself.
- **Pre-existing-data dependencies found:** Only `20261017150000` has an explicit correctness guard (duplicate case-insensitive ADMIN emails). On an empty DB it cannot fail for that reason. The backfill migrations (#3, #5, #16) are no-ops.
- **Critical dependency to preserve:** #14 must precede #15 because #15 references `users(id, institutionId)`. Do not cherry-pick #15 without #14.
- **Untracked migration decision:** `20261021170000_student_document_search` should be treated as part of the intended final schema unless the owner explicitly chooses a different source of truth. Omitting it would leave `pg_trgm`, search columns, `normalizedContent`, functions, trigger, and indexes absent while the current Prisma client still expects them.
- **Confidence:** High (static SQL review + observed DMMF/schema state). **Not confirmed by actual apply**, because applying migrations is outside this read-only phase.

---

## 3. Database and Extension Requirements for `jeasr_recovery`

### 3.1 Observed server facts

| Check | Observed result | Implication |
|---|---|---|
| Databases present | `jeasr_db`, `jeasr_test`; **`jeasr_recovery` absent** | New DB must be created with owner approval. Do not clone/template from `jeasr_db`. Use a clean template such as `template0` after confirming locale/collation requirements. |
| Current role privileges | `rolsuper=true`, `rolcreatedb=true`, `rolcreaterole=true`, `rolcanlogin=true` | Current admin role can create the DB and extensions. Execution role for the approved session must be confirmed; a least-privilege migration role may need explicit grants. |
| `vector` extension | Available version `0.8.6`; installed in current `jeasr_db` | Baseline migration #1 will create it in the fresh DB if permitted. |
| `pg_trgm` extension | Available version `1.6`; **not installed** in current `jeasr_db` | Migration #16 will create it in the fresh DB if permitted. This is expected and not an error on a clean target. |
| PostgreSQL version | 18.4 (from prior read-only triage) | Migration SQL uses features compatible with this version. |

### 3.2 Requirements checklist

- New DB name exactly `jeasr_recovery`, isolated from `jeasr_db` and `jeasr_test`.
- Empty `public` schema before `migrate deploy` (no tables, enums, ledger, or extension objects copied from `jeasr_db`).
- `DATABASE_URL` for recovery supplied via process environment from a secret manager; do **not** edit `apps/backend/.env`.
- Role used for migration must be able to: create database (if not pre-created), create schema objects, create `vector` and `pg_trgm`, and write `_prisma_migrations`.
- Owner-approved rollback point: because the target is new and empty, dropping/recreating `jeasr_recovery` is an acceptable rollback **only if approved**; never repoint to or overwrite `jeasr_db`.
- Do not use `npm run verify:schema-sync` against this target; it refuses anything except `localhost/jeasr_test`.

---

## 4. Backend Readiness Findings

| Item | Finding | Impact / required action |
|---|---|---|
| Env loading | `main.ts` loads `process.cwd()/.env` but **does not override existing process env**. | Inject recovery `DATABASE_URL` before process start; leave `.env` untouched. |
| Hard startup checks | `LOGIN_EVENT_HASH_SECRET` (≥32 chars, not `replace-`), all three `OMNIROUTE_MODEL_ASSISTANT/REPORTS/LEARNING_IDENTITY` (non-empty, not `replace-`), `JWT_SECRET` (non-empty, not the documented placeholder), `TRUST_PROXY_HOPS` (non-negative integer). | Must be supplied from secret manager for the approved smoke test. No fallback AI models are permitted. |
| Current `.env` key set | 8 keys only: `AI_GATEWAY_URL`, `DATABASE_URL`, `JWT_SECRET`, `LOGIN_EVENT_HASH_SECRET`, 3 model IDs, `PORT`. No secret values were read or printed. | It targets `jeasr_db`; do not edit it. Other documented settings in `.env.example` are feature-dependent (SMTP, credential-email encryption, OTP limits, quotas, upload/search limits). |
| Prisma client | Generated client present; DMMF observed with 32 models and current-schema markers (`AiQuotaPolicy`, `TrustedDevice`, `AuthOtpChallenge`, `CredentialEmailJob`, `User.username`, `User.googleId`, `DocumentChunk.normalizedContent`). | Client appears aligned with current `schema.prisma`; no regeneration required for this preflight. Regeneration, if ever approved, is a separate action. |
| Tenancy validation | `PrismaService.onModuleInit()` calls `validateSchemaTenancy(Prisma.dmmf)` before `$connect()`. | Startup will fail fast if a schema model lacks `institutionId`; this is a useful approved smoke-test signal. |
| Entry/build mismatch | `package.json` `start:prod` = `node dist/main`; observed files: `dist/src/main.js` exists, `dist/main.js` absent. | Do not assume `npm run start:prod` works. Use approved build then `node dist/src/main.js`, or owner-approved script correction in a separate task. |
| Build side effects | `nest-cli.json` has `deleteOutDir: true`; `npm run build` and `nest start*` mutate `dist`. | Approved build must occur in an acceptable working copy; do not run during read-only phases. |
| Static uploads | `main.ts` serves `join(process.cwd(), 'uploads')` at `/uploads/`; directory is missing. | Avatar/upload-serving paths may be unavailable until owner approves creating/populating the directory. |
| `verify-schema-sync.js` | Hardcoded `localhost` + `jeasr_test`. | Not suitable for `jeasr_recovery`; use direct verification queries. |

---

## 5. Mobile Readiness Findings

| Aspect | Finding |
|---|---|
| Base URL source | `String.fromEnvironment('JEASR_API_BASE_URL')`; used only when non-empty. |
| Repo-defined define | None found. |
| Android fallback | `http://10.0.2.2:3000` for non-web Android. Suitable for the standard emulator reaching host loopback; **not suitable for a physical device**. |
| Other fallbacks | `http://127.0.0.1:3000` for web/iOS/desktop. Works only where “localhost” means the same machine as the backend. |
| Android transport | `INTERNET` permission present; no `usesCleartextTraffic` or `networkSecurityConfig` found. HTTP may be blocked by default on modern Android/target SDK. |
| iOS transport | No explicit `NSAppTransportSecurity` exception found in inspected `Info.plist`. HTTP to arbitrary hosts may be blocked by ATS. |
| Current backend reachability | No backend listener on port 3000 was confirmed in earlier triage; no Flutter app was built/run in this phase. |
| Required validation | Build each target with an explicit reachable URL, e.g. `--dart-define=JEASR_API_BASE_URL=http://<reachable-host>:3000`; use HTTPS or approved cleartext configuration for device testing. |

---

## 6. Eight-Step Recovery Plan (PROPOSED ONLY — NOT EXECUTED)

> Every command below is a **template**. The owner must first set secret-bearing variables from a secret manager. Values are never echoed, committed, or written into `.env`. `jeasr_db` is never a source, target, or template.

### Step 1 — Approve scope and freeze the `jeasr_db` boundary

**Prerequisites:** Owner decision on target DB, migration set, untracked migration, maintenance window, and rollback point.  
**Proposed command:** None (approval gate only).  
**Expected result:** Written approval; recorded decision to include `20261021170000_student_document_search`; explicit “do not touch `jeasr_db`” instruction.  
**Risks:** Without this gate, an operator could accidentally migrate the wrong DB or omit schema-required objects.

### Step 2 — Read-only pre-provisioning checks

**Prerequisites:** Admin connection string held in `$env:JEASR_POSTGRES_ADMIN_URL` from secret manager.  
**Proposed commands (NOT EXECUTED):**

```powershell
psql $env:JEASR_POSTGRES_ADMIN_URL -Atqc "SELECT datname FROM pg_database WHERE datname IN ('jeasr_db','jeasr_test','jeasr_recovery') ORDER BY datname;"
psql $env:JEASR_POSTGRES_ADMIN_URL -Atqc "SELECT rolcreatedb, rolsuper, rolcanlogin FROM pg_roles WHERE rolname = current_user;"
psql $env:JEASR_POSTGRES_ADMIN_URL -Atqc "SELECT name, default_version FROM pg_available_extensions WHERE name IN ('vector','pg_trgm') ORDER BY name;"
```

**Expected result:** `jeasr_recovery` absent; privileges sufficient; both extensions available.  
**Risks:** Low; read-only. A least-privilege execution role could still need grants not visible for the admin role.

### Step 3 — Create the isolated empty database

**Prerequisites:** Step 1 approvals; Step 2 confirms absence of `jeasr_recovery`.  
**Proposed command (NOT EXECUTED):**

```powershell
psql $env:JEASR_POSTGRES_ADMIN_URL -v ON_ERROR_STOP=1 -c "CREATE DATABASE jeasr_recovery TEMPLATE template0;"
```

**Expected result:** New empty DB, not derived from `jeasr_db`.  
**Risks:** Creates a DB object; owner approval required. Verify locale/collation expectations before choosing `template0`.

### Step 4 — Validate schema/migration source of truth

**Prerequisites:** Step 3 complete; no edits to tracked files unless separately approved.  
**Proposed commands (NOT EXECUTED):**

```powershell
cd C:\jeasr_App\jeasr\apps\backend
node .\node_modules\prisma\build\index.js validate --schema .\prisma\schema.prisma
Get-ChildItem .\prisma\migrations -Directory | Sort-Object Name | Select-Object -ExpandProperty Name
```

**Expected result:** Schema validates; 16 migration directories listed including `20261021170000_student_document_search`.  
**Risks:** Low/read-only. If the owner excludes the untracked migration, stop and reconcile source-of-truth before proceeding.

### Step 5 — Apply the full migration chain once

**Prerequisites:** Approved `DATABASE_URL` for `jeasr_recovery` in `$env:JEASR_RECOVERY_DATABASE_URL`; Steps 3–4 passed.  
**Proposed commands (NOT EXECUTED):**

```powershell
cd C:\jeasr_App\jeasr\apps\backend
$env:DATABASE_URL = $env:JEASR_RECOVERY_DATABASE_URL
node .\node_modules\prisma\build\index.js migrate status --schema .\prisma\schema.prisma
node .\node_modules\prisma\build\index.js migrate deploy --schema .\prisma\schema.prisma
```

**Expected result:** 16 migrations applied in order with no failed/unfinished ledger rows.  
**Risks:** This mutates the new DB. **Do not use** `migrate dev`, `migrate reset`, `migrate resolve`, `db push`, seeds, or direct ledger edits. `migrate deploy` is the intended non-interactive apply path.

### Step 6 — Verify ledger, extensions, and key objects

**Prerequisites:** Step 5 succeeded.  
**Proposed commands (NOT EXECUTED):**

```powershell
psql $env:JEASR_RECOVERY_DATABASE_URL -Atqc "SELECT migration_name, finished_at IS NOT NULL, rolled_back_at IS NULL, applied_steps_count FROM _prisma_migrations ORDER BY migration_name;"
psql $env:JEASR_RECOVERY_DATABASE_URL -Atqc "SELECT extname FROM pg_extension WHERE extname IN ('vector','pg_trgm') ORDER BY extname;"
psql $env:JEASR_RECOVERY_DATABASE_URL -Atqc "SELECT to_regclass('public.users'), to_regclass('public.credential_email_jobs'), to_regclass('public.trusted_devices'), to_regclass('public.auth_otp_challenges'), to_regclass('public.ai_quota_policies'), to_regclass('public.ai_usage_records');"
psql $env:JEASR_RECOVERY_DATABASE_URL -Atqc "SELECT to_regclass('public.learning_identity_snapshots'), to_regclass('public.document_chunks');"
```

**Expected result:** 16 finished, non-rolled-back rows; both extensions installed; expected tables present; no personal data queried.  
**Risks:** Low/read-only. Do not use `verify-schema-sync.js`; it is pinned to `jeasr_test`.

### Step 7 — Approved backend build and smoke test

**Prerequisites:** Step 6 passed; owner approval for build/`dist` mutation and runtime start; all mandatory secrets supplied from secret manager; acceptable working copy.  
**Proposed commands (NOT EXECUTED):**

```powershell
cd C:\jeasr_App\jeasr\apps\backend
$env:DATABASE_URL = $env:JEASR_RECOVERY_DATABASE_URL
# Set LOGIN_EVENT_HASH_SECRET, JWT_SECRET and OMNIROUTE_MODEL_* from the secret manager; never echo them.
npm run build
node .\dist\src\main.js
curl.exe http://127.0.0.1:3000/
curl.exe http://127.0.0.1:3000/api/docs
```

**Expected result:** Backend starts, tenancy DMMF validation passes, `GET /` returns the existing hello response, Swagger is available, no schema errors.  
**Risks:** `npm run build` deletes/recreates `dist` (`deleteOutDir: true`); `npm run start:prod` is not used because `dist/main.js` is absent. `uploads/` is still missing. No AI gateway or authenticated business flow is proven by this smoke test.

### Step 8 — Mobile connectivity and regression checks

**Prerequisites:** Step 7 backend reachable; per-device reachable URL and transport policy approved.  
**Proposed commands (NOT EXECUTED):**

```powershell
cd C:\jeasr_App\jeasr\apps\mobile
flutter run -t lib/main_student.dart -d <device> --dart-define=JEASR_API_BASE_URL=http://<reachable-host>:3000
flutter run -t lib/main_faculty.dart -d <device> --dart-define=JEASR_API_BASE_URL=http://<reachable-host>:3000
flutter run -t lib/main_institution.dart -d <device> --dart-define=JEASR_API_BASE_URL=http://<reachable-host>:3000
flutter analyze
flutter test
```

Backend regression (separate, approved):

```powershell
cd C:\jeasr_App\jeasr\apps\backend
npm test
```

**Expected result:** Each app target reaches the recovery backend on the intended device; no cleartext/ATS failure; backend tests pass (project guidance expects 44/44 Jest tests).  
**Risks:** HTTP cleartext may be blocked; physical devices need a real host IP/hostname, not `10.0.2.2` or device-local `127.0.0.1`; builds/installs alter local build artifacts/device state.

---

## 7. Commands and Actions Explicitly Not Executed

| Action | Status | Reason |
|---|---|---|
| `CREATE DATABASE jeasr_recovery` | **Not executed** | Creating databases is outside read-only preflight; owner approval required. |
| `prisma migrate deploy/status/dev/reset/resolve` against any DB | **Not executed** | Migration/ledger state changes or unsafe interaction with current drift; owner approval required. |
| `prisma db push/pull` | **Not executed** | Can mutate schema/history and recreate the drift pattern already observed in `jeasr_db`. |
| Seeds / maintenance scripts / account-code migration | **Not executed** | Would write application data. |
| `npm run build`, `nest start*`, `node dist/src/main.js` | **Not executed** | Build mutates `dist`; startup connects to DB and may execute module side effects. |
| HTTP requests to backend | **Not executed** | No approved running backend; route was identified statically only. |
| Flutter build/run/install | **Not executed** | Alters artifacts/device state; requires explicit base URL and transport decisions. |
| `.env` edits / secret rotation / port or firewall changes | **Not executed** | Prohibited by scope; secrets never exposed. |
| `verify-schema-sync.js` | **Not executed** | Pinned to `localhost/jeasr_test`, not the recovery target. |
| Changes to `jeasr_db` or `jeasr_test` | **Not executed / prohibited** | `jeasr_db` must remain untouched; `jeasr_test` is outside this recovery target. |

---

## 8. Owner Approval List

| ID | Approval required | Why |
|---|---|---|
| A1 | Confirm `jeasr_recovery` as the only recovery target and reaffirm `jeasr_db` is untouched. | Prevents wrong-DB mutation or reliance on drifted data. |
| A2 | Approve creation of a new empty DB from a clean template and accept rollback by dropping/recreating only that DB. | Database creation/destruction is outside read-only scope. |
| A3 | Approve inclusion of untracked `20261021170000_student_document_search` in the migration source of truth, or provide alternate decision. | Current schema/DMMF require its objects; omission creates drift. |
| A4 | Approve the exact 16-migration set and order; forbid cherry-picking #15 without #14. | #15 has a hard composite-FK dependency on #14. |
| A5 | Approve migration execution role and extension creation (`vector`, `pg_trgm`). | DDL/extension privileges are required for a clean apply. |
| A6 | Approve injection of recovery `DATABASE_URL` via process env and all mandatory secrets from secret manager; no `.env` edits. | Current `.env` points to `jeasr_db`; secrets must never be printed/committed. |
| A7 | Approve backend build/`dist` mutation, or provide an isolated working copy, and approve direct `node dist/src/main.js` startup. | `deleteOutDir: true`; `start:prod` path is stale. |
| A8 | Approve creation/population of `apps/backend/uploads/` if upload-serving APIs are in scope. | Directory is missing and served by `main.ts`. |
| A9 | Approve per-platform API base URL, host reachability, and cleartext/HTTPS/ATS policy for device tests. | Fallback URLs are not valid for all devices. |
| A10 | Approve verification criteria: 16 finished migrations, both extensions present, key objects present, `GET /` and `/api/docs` pass, `npm test` / Flutter checks pass. | Defines “done” and prevents false success. |
| A11 | Approve any use of `verify-schema-sync.js` change or accept direct verification queries. | Script is hardcoded to `jeasr_test`. |
| A12 | Approve maintenance window and communication/cutover plan if this DB will replace an active target. | Prevents concurrent access or accidental client repointing. |

---

## 9. Expected Issues to Anticipate During Approved Execution

1. **Extension privilege failure:** `CREATE EXTENSION "vector"` (#1) or `CREATE EXTENSION pg_trgm` (#16) fails if the execution role lacks permission. This is environmental, not a migration defect.
2. **`20261017150000` lock behavior:** The script contains explicit `BEGIN`/`LOCK TABLE`/`COMMIT`. On a fresh empty table the duplicate-email guard passes, but the approved rehearsal should confirm the engine handles the explicit transaction wrappers as expected.
3. **Enum semantics in #13:** `ALTER TYPE ... ADD VALUE IF NOT EXISTS` is irreversible; new values cannot be reused inside the same transaction where they are added. The script does not appear to reuse the new values in DDL, but the full apply should be observed once.
4. **#14 → #15 dependency:** If #14 is skipped or fails, #15 fails on the composite FK to `users(id, institutionId)`.
5. **Untracked migration:** If `20261021170000` is omitted, final DB will not match current Prisma schema even if the other 15 migrations succeed.
6. **Backend entry mismatch:** `npm run start:prod` targets a nonexistent `dist/main.js`; use the observed `dist/src/main.js` after an approved build or fix the script in a separate approved change.
7. **Missing `uploads/`:** Static file routes may return 404 until the directory exists; this does not block core DB readiness.
8. **Mobile false negatives:** Even with a healthy backend, apps may fail on physical devices because of fallback URLs or HTTP transport policy.
9. **Wrong verification script:** A green `verify:schema-sync` result would be meaningless for `jeasr_recovery` unless the script is reviewed/changed and approved.

---

## 10. Final Verdict

**NOT READY** — for immediate execution of the clean-database recovery.

### Reasons

1. The target `jeasr_recovery` does not exist yet and no empty-DB apply rehearsal was performed.
2. Owner approvals A1–A12 are outstanding, including the untracked migration decision and rollback boundary.
3. Runtime startup was not executed; build/`dist`, stale `start:prod` path, missing `uploads/`, and env injection remain unverified in a live recovery context.
4. Mobile reachability and cleartext/ATS behavior were not validated for any target device.
5. No verified rollback/cutover plan for the new target has been approved.

### What is ready

The **plan and static preflight** are ready: the 16-migration chain is ordered and appears applicable to a genuinely empty PostgreSQL database; no migration SQL was found that depends on pre-existing `jeasr_db` data. After the approval gate and an approved rehearsal produce 16/16 finished migrations plus passing backend/mobile smoke checks, this verdict can be revisited.

---

*End of report. No database, migration history, project file, environment file, build artifact, service, or device state was modified during this preflight.*
