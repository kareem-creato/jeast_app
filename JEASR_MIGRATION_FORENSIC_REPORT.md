# JEASR — Migration Forensic Report (Phase 3, Read-Only)

**Project:** JEASR Main (`C:\jeasr_App\jeasr`)  
**Database (inspected, read-only):** PostgreSQL 18.4, database `jeasr_db`, schema `public` (`localhost:5432`, credentials not exposed)  
**Scope:** Read-only forensic analysis of Prisma migration/schema inconsistency. No database writes, no migration-history changes, no migration/sync/seed commands executed, no Prisma artifacts regenerated, no project/config/env files modified, no backend started/restarted.  
**Date:** 2026-11-18  
**Evidence sources:** migration files on disk (Main/backup), `_prisma_migrations` ledger (read-only SQL), database catalog/DDL metadata (read-only SQL: `information_schema`, `pg_*`, `pg_indexes`, `to_regclass`, `pg_get_constraintdef/indexdef/functiondef/triggerdef`), `apps/backend/prisma/schema.prisma`, prior Phase 2 triage (`JEASR_RUNTIME_TRIAGE_REPORT.md`). No student personal records or application content were read.

---

## 1. Incomplete Migration Analysis

**Migration:** `apps/backend/prisma/migrations/20261017123000_google_auth_columns/migration.sql`  
**Down script present:** `apps/backend/prisma/migrations/20261017123000_google_auth_columns/migration.down.sql`  
**File hash (SHA-256, on-disk):** `857729dd7e3f11ee4d66fe83048bcc36b3d7187aa846fa7576e00ddf6d32a282` (229 bytes) — **matches** `_prisma_migrations.checksum` for the recorded ledger row.

### 1.1 Complete SQL operations (as authored)

`migration.sql` executes exactly these operations, in order:
1. `ALTER TABLE "users" ADD COLUMN "googleId" TEXT, ADD COLUMN "avatarUrl" TEXT;`
2. `CREATE UNIQUE INDEX "users_googleId_key" ON "users"("googleId");`

`migration.down.sql` (for reference only, not executed): drops `users_googleId_key`, then drops `avatarUrl` and `googleId`.

### 1.2 Transactionality

- **Authored transaction control:** none (no `BEGIN`/`COMMIT`/`ROLLBACK` in the file).
- **Statement characteristics (PostgreSQL):** `ALTER TABLE ... ADD COLUMN` and `CREATE UNIQUE INDEX` (non-concurrent) are transactional DDL operations in PostgreSQL.
- **Execution context:** Prisma Migrate applies SQL migration scripts via the schema engine/connector; for normal SQL migrations the script is applied as a migration unit (commonly within a transaction, subject to engine behavior and statement compatibility). There is no `CREATE INDEX CONCURRENTLY` or other explicitly non-transactional construct in this script.
- **Conclusion:** **Strongly supported (not provable from ledger alone):** if the script ran as a single atomic transaction, a failure at statement (1) would prevent statement (2) and any column/index additions from that same attempt committing. The ledger/log evidence for the recorded attempt is consistent with failure before successful commit (see 1.4–1.6).

### 1.3 Per-operation intent and actual database state

| # | Operation | Object(s) intended | Created/affected by this migration (intent) | Actual DB state (observed) |
|---:|---|---|---|---|
| 1 | `ALTER TABLE "users" ADD COLUMN "googleId" TEXT, ADD COLUMN "avatarUrl" TEXT` | `users.googleId`, `users.avatarUrl` | **Yes** | `users.googleId`: `text`, nullable, no default — **present**. `users.avatarUrl`: `text`, nullable, no default — **present**. |
| 2 | `CREATE UNIQUE INDEX "users_googleId_key" ON "users"("googleId")` | `users_googleId_key` | **Yes** | Unique index **present**: `CREATE UNIQUE INDEX users_googleId_key ON public.users USING btree ("googleId")`. |

**Attribution:** `users.googleId`, `users.avatarUrl`, and `users_googleId_key` are the direct objects introduced by this migration’s SQL. No other tables/columns/indexes/extensions/constraints are modified by this file.

### 1.4 Ledger evidence for the incomplete migration

From `_prisma_migrations` (read-only):

| Field | Value |
|---|---|
| `id` | `39369ba9-6513-4c8e-ba10-90aa1512b62d` |
| `migration_name` | `20261017123000_google_auth_columns` |
| `checksum` | `857729dd7e3f11ee4d66fe83048bcc36b3d7187aa846fa7576e00ddf6d32a282` (matches file) |
| `started_at` | `2026-11-05T12:25:48.033Z` |
| `finished_at` | `NULL` |
| `rolled_back_at` | `NULL` |
| `applied_steps_count` | `0` |
| `logs` | Failure recorded: **SQLSTATE 42701** `ERROR: column "googleId" of relation "users" already exists` (`check_for_column_name_collision`, `tablecmds.c`) during apply of `20261017123000_google_auth_columns` (schema engine apply_migrations/apply_script). |

**Attempts:** exactly **1** ledger row exists for this migration name (no rolled-back/finished duplicate rows). `applied_steps_count` is **not** treated as sole proof of partial DDL progress; failure cause is taken from logs/error and compared to actual DB state.

### 1.5 Whether operations could have succeeded before the migration failed

- **Recorded attempt:** Logs show failure at the first DDL operation (`ADD COLUMN "googleId"`) due to column-name collision. Therefore, **for this recorded attempt, operations did not successfully apply as written**; statement (1) could not complete and statement (2) would not execute after that error in the same failing script run. **Confirmed (from logs).**
- **Current DB shows all intended effects present:** both columns and the unique index exist. This means the intended end-state **was achieved at some point**, but **not evidenced as achieved by the recorded incomplete ledger attempt**. Possible explanations consistent with evidence: objects were created earlier/out-of-band (e.g. manual SQL or `db push`/other path) before/during divergent history, or applied in an execution not reflected as finished in this row. **The specific out-of-band actor/timing is not recorded in inspected artifacts — insufficient evidence to attribute.**

### 1.6 Consistency with a partially executed migration

- **Not consistent with a “mid-script partial commit” of the recorded failing attempt:** a partial in-transaction commit leaving `googleId` added but index missing (or similar) is **not** observed; `avatarUrl` and `users_googleId_key` are present. A failure at the very first `ADD COLUMN "googleId"` also argues against this attempt having committed step 1.
- **Consistent with “intended effects present but ledger not reconciled”:** DB end-state matches migration intent, while ledger marks the migration as failed/incomplete with an “already exists” collision. This is a **ledger/schema divergence** (and for this attempt, a retry/idempotency failure), not a classic half-applied transactional state. **Confidence: Confirmed (state comparison).**

### 1.7 Whether the migration can be safely retried in principle (without executing)

- **As-is (`migration.sql` unchanged, no ledger/state correction):** **No.** Retrying the script would attempt `ADD COLUMN "googleId"` again and collide with the existing column (same class of error as logged: 42701). The script is **not idempotent** (`ADD COLUMN`/`CREATE UNIQUE INDEX` lack `IF NOT EXISTS` guards).
- **In principle, after controlled reconciliation:** safety depends on verified equivalence between DB objects and migration intent, handling of the failed ledger record, and validation that no dependent assumptions are violated. Determining a safe path requires reviewed recovery actions (see §6–§8); **no retry or repair was performed**.

---

## 2. Main vs Backup Migration Comparison

### 2.1 Migration directories on disk

| Environment | Migration directories (sorted, excluding lock file in count narrative) | Notes |
|---|---|---|
| **Main** `C:\jeasr_App\jeasr\apps\backend\prisma\migrations` | 16 dirs: `20260827173647_add_user_status`, `20261014120000_update_learning_identity_model_default`, `20261014150000_add_account_identity_emails`, `20261014170000_knowledge_pdf_sources`, `20261015090000_faculty_course_roles`, `20261016100000_account_codes_and_login_events`, `20261017100000_institution_account_creation`, `20261017120000_session_token_version`, `20261017123000_google_auth_columns`, `20261017130000_login_event_types`, `20261017150000_user_personal_email_contract`, `20261017170000_credential_email_queue`, `20261018110000_reconcile_prisma_schema`, `20261018130000_login_otp_trusted_devices`, `20261020120000_ai_quota_costing`, `20261021170000_student_document_search` (+ `migration_lock.toml`) | `20261021170000_student_document_search` reported untracked in git (Phase 1/2 context) and contains `migration.sql` + `down.sql`. |
| **Backup** `C:\jeasr_App\jeasr_backup_20261016\apps\backend\prisma\migrations` | 5 dirs: `20260827173647_add_user_status`, `20261014120000_update_learning_identity_model_default`, `20261014150000_add_account_identity_emails`, `20261014170000_knowledge_pdf_sources`, `20261015090000_faculty_course_roles` (+ `migration_lock.toml`) | Older snapshot; no down scripts observed in listing focus (not exhaustively compared). |

### 2.2 SQL content/hash comparison (shared migrations)

Backup `migration.sql` hashes/sizes match Main for all 5 shared migrations:

| Migration | Main SHA-256 | Backup SHA-256 | Match |
|---|---|---|---|
| `20260827173647_add_user_status` | `02d644d20ca1cf17ad8689d083ef8b7fbc9fe6435f98769ba299e26f625813db` | same | **Yes** |
| `20261014120000_update_learning_identity_model_default` | `105385a236abb045a5bf7bbf463b854612d000f37f548d2e0060121bbaea408c` | same | **Yes** |
| `20261014150000_add_account_identity_emails` | `b929671fb678d5d6fce649c3986039e08d72d8df510e33f4ffbd656c402c791d` | same | **Yes** |
| `20261014170000_knowledge_pdf_sources` | `e82d501ea85f4268ab9d6917841ae1b332c928bddd29f95e965fd0e39623eef1` | same | **Yes** |
| `20261015090000_faculty_course_roles` | `6977c181408528632aaad2e3a29aea2cb4c8b5cbbfc8eae8e9e519c790ebc3ab` | same | **Yes** |

**Conclusion:** shared migration files are **identical** (confirmed). No evidence of modified or missing files within the shared prefix.

### 2.3 Migrations added after the backup

Present in **Main only** (11): `20261016100000_account_codes_and_login_events`, `20261017100000_institution_account_creation`, `20261017120000_session_token_version`, `20261017123000_google_auth_columns`, `20261017130000_login_event_types`, `20261017150000_user_personal_email_contract`, `20261017170000_credential_email_queue`, `20261018110000_reconcile_prisma_schema`, `20261018130000_login_otp_trusted_devices`, `20261020120000_ai_quota_costing`, `20261021170000_student_document_search`.

### 2.4 Timestamps, ordering, and dependency relationships

| Migration (chronological by name/timestamp) | Ordering intent | Key dependencies / relationships (from SQL) |
|---|---|---|
| `20261016100000_account_codes_and_login_events` | Extends account/login model | Adds `users.accountCode` unique, `account_audit_logs`, expands `login_events` (cols/indexes/FKs), `account_codes`, backfills codes, trigger. Foundational for later auth/account migrations. |
| `20261017100000_institution_account_creation` | Builds on institutions/users | Adds institution org email columns and partial unique indexes. |
| `20261017120000_session_token_version` | Builds on users | Adds `users.token_version`. |
| `20261017123000_google_auth_columns` | Builds on users | Adds `users.googleId`, `users.avatarUrl`, unique index (incomplete in ledger). |
| `20261017130000_login_event_types` | Depends on `login_events` | Relaxes/redefines `login_events_type_check` to include `password_change`. |
| `20261017150000_user_personal_email_contract` | Depends on users role/email data | Drops `users_email_key`, adds partial unique index for admin lower(email); guards against duplicate case-insensitive admin emails. |
| `20261017170000_credential_email_queue` | Depends on users/institutions | Creates `credential_email_jobs`; adds `users.username` + unique `(institutionId, username)`. |
| `20261018110000_reconcile_prisma_schema` | Broad reconciliation | Idempotent/additive (guarded) creation/alteration of many enums/tables/columns/indexes/FKs/defaults (academic_years, lecture/recording enums/cols, assessments/submissions/course_documents adjustments, etc.). Depends on prior core tables; designed to be tolerant of pre-existing objects. |
| `20261018130000_login_otp_trusted_devices` | Depends on users/institutions | Adds `users_id_institutionId_key`, `trusted_devices`, `auth_otp_challenges` with composite user FKs; guarded/idempotent. |
| `20261020120000_ai_quota_costing` | Depends on institutions/users | Creates `ai_quota_policies`, `ai_quota_policy_history`, `ai_usage_records` with FKs/uniques/indexes (**not** guarded with IF NOT EXISTS in authored SQL). |
| `20261021170000_student_document_search` | Depends on knowledge documents/chunks | Adds `pg_trgm`, knowledge/document chunk columns, normalization function/trigger, trigram and btree indexes; uses `IF NOT EXISTS`/replace patterns (largely idempotent). |

**Conflicts/overlaps (from inspection):**
- `20261018110000_reconcile_prisma_schema` contains guarded operations that may overlap conceptually with objects also addressed elsewhere; its idempotent guards reduce conflict risk on re-application in compatible states.
- `20261020120000_ai_quota_costing` is **non-idempotent** in form (plain `CREATE TABLE/INDEX/CONSTRAINT`) — retry after partial/external creation could conflict (objects currently absent in DB). 
- No duplicate migration directory names on disk. No evidence of same-timestamp filename collisions.

### 2.5 Changed-after-applied / ledger-vs-file integrity signals

- **`20261014120000_update_learning_identity_model_default`:** ledger contains a **rolled-back attempt** (`started 2026-10-13T22:42:13.011Z`, `rolled_back_at 2026-10-13T22:43:12.629Z`, `checksum d0286bdf...`, `applied_steps_count 0`, logs show relation `LearningIdentitySnapshot` missing) followed by a **successful attempt** (`started 2026-10-13T22:43:16.729Z`, `finished 2026-10-13T22:43:16.772Z`, `checksum 105385a2...` = current file). **Confirmed:** migration content/checksum differed at time of failed attempt vs current/successful file (historical file change or alternate content applied then corrected). Current file is not “changed after being applied” relative to the successful ledger row (checksums match).
- **`20261017123000_google_auth_columns`:** checksum matches on-disk file but migration is not finished (divergence between ledger status and DB effects). No evidence the file changed after the recorded attempt.
- **All other applied (finished, non-rolled-back) ledger rows** have checksums matching current Main `migration.sql` files (confirmed by comparison). Unapplied migrations (absent from ledger) cannot have “changed after being applied”.

### 2.6 Backup as a coherent earlier database lineage

- Backup contains a contiguous, hash-identical prefix of 5 migrations matching Main and consistent with an earlier project state. **Confirmed coherent as a migration-file snapshot.**
- **Insufficient evidence** that the backup directory was ever the authoritative source for, or migrated against, the currently inspected `jeasr_db` instance; and no backup `_prisma_migrations` ledger/DB dump was inspected. Backup cannot be assumed to represent the current DB’s lineage without separate verification.

---

## 3. Database Object Comparison

**Scope:** tables, columns, indexes, extensions, constraints, and relevant functions/triggers tied to previously identified missing/inconsistent objects and to unapplied/incomplete migrations. "Expected" reflects current `schema.prisma` and/or migration SQL intent; "Actual" reflects read-only catalog inspection of `jeasr_db.public`.

| Object | Expected | Actual | Introduced by migration (lineage) | Status / Notes |
|---|---|---|---|---|
| `users.googleId` (column) | `TEXT`, nullable, unique | **Present** (`text`, YES, no default) | `20261017123000_google_auth_columns` | **Present (drift vs ledger)** |
| `users.avatarUrl` (column) | `TEXT`, nullable | **Present** (`text`, YES) | `20261017123000_google_auth_columns` | **Present (drift vs ledger)** |
| `users_googleId_key` (unique index on `users.googleId`) | Unique btree index | **Present** | `20261017123000_google_auth_columns` | **Present (drift vs ledger)** |
| `users.username` (column) | `TEXT`/nullable, unique per `(institutionId, username)` per schema intent | **Missing** | `20261017170000_credential_email_queue` | **Missing** |
| `users_institutionId_username_key` (unique index) | Unique on `(institutionId, username)` | **Missing** (not in `pg_indexes` for users) | `20261017170000_credential_email_queue` | **Missing** |
| `users_id_institutionId_key` (unique index) | Unique on `(id, institutionId)` (supports composite FKs) | **Missing** | `20261018130000_login_otp_trusted_devices` | **Missing** |
| `users_email_key` (unique index) | **Removed** by `20261017150000` (replaced for admin case-insensitive contract) but still implied by older state; current schema has `@@index([email])` not global unique | **Present** (`UNIQUE ... btree (email)`) | Pre-existing; **should be dropped** by `20261017150000_user_personal_email_contract` | **Unexpectedly present** (migration not applied) |
| `users_admin_email_lower_key` (partial unique index) | Unique on `lower(email)` WHERE `role='ADMIN'` | **Missing** | `20261017150000_user_personal_email_contract` | **Missing** |
| `users` ordinary `users_email_idx` | Non-unique index on `email` (per schema `@@index`) | **Present** | Baseline / earlier migrations | **Present** |
| `account_audit_logs` (table) | Table with columns/indexes per migration | **Present** (table exists; columns/indexes created earlier) | `20261016100000_account_codes_and_login_events` (applied) | **Present** |
| `credential_email_jobs` (table) | Table + indexes + FKs + status check | **Missing** (`to_regclass` null) | `20261017170000_credential_email_queue` | **Missing** |
| `trusted_devices` (table) | Table + indexes + composite/user/institution FKs | **Missing** | `20261018130000_login_otp_trusted_devices` | **Missing** |
| `auth_otp_challenges` (table) | Table + indexes + composite/user/institution FKs | **Missing** | `20261018130000_login_otp_trusted_devices` | **Missing** |
| `ai_quota_policies` (table) | Table + uniques/indexes/FKs | **Missing** | `20261020120000_ai_quota_costing` | **Missing** |
| `ai_quota_policy_history` (table) | Table + uniques/indexes/FKs | **Missing** | `20261020120000_ai_quota_costing` | **Missing** |
| `ai_usage_records` (table) | Table + indexes/FKs | **Missing** | `20261020120000_ai_quota_costing` | **Missing** |
| `knowledge_documents.department_id` (column) | Nullable `TEXT` mapped to `department_id` | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `knowledge_documents.academic_level_id` (column) | Nullable `TEXT` | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `knowledge_documents.course_id` (column) | Nullable `TEXT` | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `knowledge_documents_*` search indexes | `knowledge_documents_institution_department_level_idx`, `knowledge_documents_institution_course_idx` | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `document_chunks.normalized_content` (column) | `TEXT NOT NULL DEFAULT ''` (mapped) | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `document_chunks_normalized_content_trgm_idx` (GIN trigram index) | GIN index on `normalized_content gin_trgm_ops` | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `pg_trgm` extension | Installed in `public`/DB | **Not installed** (`pg_extension` has no `pg_trgm`; installed: `pgcrypto`, `plpgsql`) | `20261021170000_student_document_search` (`CREATE EXTENSION IF NOT EXISTS pg_trgm`) | **Missing** |
| `normalize_arabic_search` (function) | SQL function in `public` | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `document_chunks_normalize_search_content` (trigger function) | PL/pgSQL function | **Missing** | `20261021170000_student_document_search` | **Missing** |
| `document_chunks_normalize_search_content` (trigger) | BEFORE INSERT/UPDATE trigger on `document_chunks` | **Missing** (no non-internal triggers on `document_chunks`) | `20261021170000_student_document_search` | **Missing** |
| `login_events.login_type` CHECK constraint | Must allow `('code','admin_email','google','password_change')` | **Present but outdated:** `CHECK (login_type = ANY (ARRAY['code','admin_email','google']))` | `20261017130000_login_event_types` (to replace constraint) | **Divergent / not updated** |
| `assessments.studentId` FK delete rule | Expected `ON DELETE SET NULL` per `20261018110000` reconciliation | **CASCADE** (`assessments_studentId_fkey`: `FOREIGN KEY ("studentId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE`) | Adjusted by `20261018110000_reconcile_prisma_schema` (guarded drop/re-add) | **Not reconciled** (migration unapplied) |
| `assessments_studentId_idx` (index) | Expected present | **Missing** | `20261018110000_reconcile_prisma_schema` | **Missing** (as per reconciliation intent) |
| `assessments.facultyId` default / nullability | `TEXT` nullable, no hard default of empty string per current schema; reconciliation sets `ALTER COLUMN "facultyId" DROP DEFAULT` | **NOT NULL with default `''::text`** | Baseline vs `20261018110000_reconcile_prisma_schema` adjustment | **Divergent** (migration unapplied) |
| `lectures.departmentId/academicLevelId/academicYearId`, status/meeting/recording/provider columns & enums | Added/ensured by reconciliation migration | **Present** (columns exist; enum types `LectureStatus`, `MeetingProvider`, `RecordingProvider` exist) | `20261018110000_reconcile_prisma_schema` (also possible earlier baseline/db-push effects) | **Present** (compatible with intent) |
| `submissions`/`course_documents`/`academic_years` tables & key columns | Ensured/adjusted by reconciliation | **Present** (tables/columns/indexes/constraints observed) | Baseline and/or `20261018110000_reconcile_prisma_schema` | **Present** (largely compatible; not exhaustively diffed field-by-field against every schema nuance) |
| `assessments_academicYearId_fkey` | FK to `academic_years(id)` | **Present** (`ON DELETE SET NULL`) | `20261018110000_reconcile_prisma_schema` intent / existing state | **Present** |

**Summary:** The database reflects the **applied prefix** up to/including `20261017120000_session_token_version` in effect for most checked objects, plus **out-of-ledger presence** of `20261017123000_google_auth_columns` artifacts, while objects/changes introduced by `20261017130000`, `20261017150000`, `20261017170000`, `20261018130000`, `20261020120000`, `20261021170000` are broadly **absent**, and several `20261018110000` reconciliation adjustments are **not reflected** (despite many reconciled-era structures existing). This is a **mixed/partially-drifted state**, not a clean "at migration X" state.

---

## 4. Migration Ledger Integrity

### 4.1 Complete metadata for relevant migrations

| migration_name | id | checksum (ledger) | started_at | finished_at | rolled_back_at | applied_steps_count | logs (summary) |
|---|---|---|---|---|---|---:|---|
| `20260827173647_add_user_status` | `9d396eb3-f02d-4652-be99-8c3b2a99e77d` | `02d644d...` (matches file) | 2026-08-27T17:36:47.576Z | 2026-08-27T17:36:49.083Z | null | 1 | null |
| `20261014120000_update_learning_identity_model_default` (attempt 1) | `53a9e82b-dcf6-4000-8271-d53b82c775b4` | `d0286bdf...` (**does not match current file**) | 2026-10-13T22:42:13.011Z | null | 2026-10-13T22:43:12.629Z | 0 | Failed: `42P01` relation `"LearningIdentitySnapshot"` does not exist |
| `20261014120000_update_learning_identity_model_default` (attempt 2) | `d4fc2739-de10-427e-9f10-9062e48fbe00` | `105385a2...` (matches file) | 2026-10-13T22:43:16.729Z | 2026-10-13T22:43:16.772Z | null | 1 | null |
| `20261014150000_add_account_identity_emails` | `e1e357f4-50e2-44a3-8938-1e4804b4e956` | `b929671f...` (matches) | 2026-10-13T22:43:16.773Z | 2026-10-13T22:43:16.826Z | null | 1 | null |
| `20261014170000_knowledge_pdf_sources` | `3d365655-58dc-4719-91e4-460a3a657515` | `e82d501e...` (matches) | 2026-10-13T23:43:10.364Z | 2026-10-13T23:43:10.380Z | null | 1 | null |
| `20261015090000_faculty_course_roles` | `41c6f0ce-8d57-4835-9801-5fe2c410d013` | `6977c181...` (matches) | 2026-10-15T12:05:48.825Z | 2026-10-15T12:05:48.896Z | null | 1 | null |
| `20261016100000_account_codes_and_login_events` | `14569082-4d7f-42aa-a622-b3d5a981f129` | `83d5a21f...` (matches) | 2026-11-05T12:25:47.860Z | 2026-11-05T12:25:47.997Z | null | 1 | null |
| `20261017100000_institution_account_creation` | `a768493f-0522-4c92-bda7-32d71902d440` | `0c8b043b...` (matches) | 2026-11-05T12:25:47.999Z | 2026-11-05T12:25:48.021Z | null | 1 | null |
| `20261017120000_session_token_version` | `ec1f4d42-37f0-4a54-8d6b-f26b4d45ea89` | `e030c0c6...` (matches) | 2026-11-05T12:25:48.022Z | 2026-11-05T12:25:48.031Z | null | 1 | null |
| **`20261017123000_google_auth_columns`** | `39369ba9-6513-4c8e-ba10-90aa1512b62d` | `857729dd...` (matches file) | 2026-11-05T12:25:48.033Z | **null** | **null** | **0** | **Failed:** `42701` column `"googleId"` already exists (apply blocked) |
| `20261017130000_login_event_types` | — | — | — | — | — | — | **No ledger row** (migration file exists on disk) |
| `20261017150000_user_personal_email_contract` | — | — | — | — | — | — | **No ledger row** |
| `20261017170000_credential_email_queue` | — | — | — | — | — | — | **No ledger row** |
| `20261018110000_reconcile_prisma_schema` | — | — | — | — | — | — | **No ledger row** |
| `20261018130000_login_otp_trusted_devices` | — | — | — | — | — | — | **No ledger row** |
| `20261020120000_ai_quota_costing` | — | — | — | — | — | — | **No ledger row** |
| `20261021170000_student_document_search` | — | — | — | — | — | — | **No ledger row** (untracked migration dir) |

### 4.2 Integrity findings

- **Failed migrations:** **Yes** — `20261017123000_google_auth_columns` has an unfinished, non-rolled-back failure record (and is the current blocker). Historically, `20261014120000_update_learning_identity_model_default` had a failed/rolled-back attempt but later succeeded.
- **Multiple attempts:** **Yes** for `20261014120000_update_learning_identity_model_default` (2 rows: rolled back + finished). **No** for `20261017123000_google_auth_columns` (single failed row).
- **Rollback metadata:** present and consistent for the rolled-back historical attempt (`rolled_back_at` set, `finished_at` null). No rollback recorded for the current incomplete migration.
- **Checksum verification (file vs ledger):** all finished/rolled-back rows match current on-disk `migration.sql` checksums **except** the rolled-back attempt of `20261014120000...` (`d0286...` in ledger vs `105385...` on disk/current success) — indicating the migration content differed at that time. Current files for all migrations on disk are hashable and compared to ledger where rows exist.
- **Ledger vs actual schema contradictions:** **Yes (confirmed).**
  - Ledger marks `20261017123000_google_auth_columns` as not applied/failed; DB contains its intended columns and index.
  - Ledger shows `20261017120000_session_token_version` applied and DB has `token_version` (consistent), but subsequent expected lineage is absent in ledger and mostly absent in schema.
  - `login_events` CHECK, users unique/index state (`users_email_key` still present, admin partial unique missing), and several reconcile-intended adjustments do not match the "all earlier applied, later pending" simple narrative.
- **Disk vs ledger completeness:** 7 migration directories have **no ledger entries** (and the 8th in sequence is failed/incomplete), so migration history cannot advance until resolved.

**Overall ledger integrity assessment:** **Compromised/inconsistent** for forward progress (blocking failed row + missing rows + schema/ledger divergence for google columns). Historical prefix is mostly consistent except the documented earlier changed-content retry.

---

## 5. Likely Failure Mechanism

**Confidence:** **Strongly suspected** for root trigger; **Confirmed** for immediate failure recorded in ledger.

1. **Immediate (recorded) cause — Confirmed:** on `2026-11-05T12:25:48.033Z`, applying `20261017123000_google_auth_columns` failed with PostgreSQL `42701` because `users.googleId` already existed. The migration is non-idempotent and could not proceed; Prisma recorded the migration as started but not finished/rolled back (`applied_steps_count 0`), blocking subsequent migrations.
2. **Underlying state divergence — Strongly suspected, specific actor unproven:** the presence of `users.googleId`, `users.avatarUrl`, and `users_googleId_key` despite no successful ledger completion for this migration indicates these objects were introduced outside a consistent, finished migration-history record (e.g. manual DDL, `prisma db push`, a prior execution path not reflected as finished, or work against a shared/drifted database state). **Insufficient evidence** to identify which tool/person/environment performed it or when (beyond object existence and the 2026-11-05 failure log).
3. **Contributing context — Confirmed/Strongly suspected:** (a) historical evidence that `20261014120000_update_learning_identity_model_default` was edited/retried with different checksums shows migration-history fragility occurred before; (b) Main contains later migrations (including untracked `20261021170000_student_document_search`) and schema evolution not reflected in DB; (c) backup/Main configured to same DB name in inspected envs (per prior phases) raises risk of shared-target drift, though causation is **unverified**.
4. **Why forward migrations are absent — Confirmed:** Prisma Migrate stops applying new migrations when an earlier migration is in a failed/unresolved state; hence no ledger rows exist for `20261017130000` onward.

**Not inferred solely from `applied_steps_count`:** conclusions combine logs (exact SQLSTATE/message), object presence/absence, checksum comparisons, and ordering.

---

## 6. Recovery Scenarios

> Scenarios are **analytical options only**. None executed. Any action that changes DB, ledger, files, or runtime requires explicit owner approval and controlled execution.

### Scenario A — Safely resume the existing migration lineage

**Concept:** reconcile the failed `20261017123000_google_auth_columns` ledger/DB state so history truthfully reflects reality, then apply pending migrations in order on the intended database, preserving data.

- **Preconditions:** verified full backup/restore point of `jeasr_db` (and confirmation it is the correct target); owner confirmation of intended schema/migration set (including whether untracked `20261021170000_student_document_search` belongs); read-only verification that DB objects match either "already applied" or "not applied" for each affected migration; maintenance window; access controls and tested procedure in a disposable clone first. Resolve data/precondition risks (e.g. `20261017150000` requires no duplicate case-insensitive admin emails).
- **Data-loss risk:** **Low–Medium if carefully executed** (additive migrations dominate) but **non-zero**: constraint/index changes (`20261017150000`, reconcile adjustments such as `assessments.studentId` FK behavior/default changes) and any manual correction errors can affect data/integrity or fail on existing rows. Incomplete understanding of out-of-band changes increases risk.
- **Potential downtime:** **Medium** (backup, validation, migration application, verification; possible locks on large tables).
- **Required backup:** **Mandatory** verified logical and/or physical backup + restore test before touching `jeasr_db`; ideally rehearse on a restored clone.
- **Verification steps:** pre/post compare `_prisma_migrations` status; diff actual schema objects against `schema.prisma`/migration expectations; run application smoke tests and `prisma migrate status` (read/check in approved context) against the correct target; validate critical queries/auth/knowledge-search paths.
- **Rollback strategy:** restore verified backup/snapshot if migration or reconciliation fails; keep reversible scripts and decision log. Do not rely on down scripts in production without review.
- **Owner approvals required:** confirm target DB/environment, approve backup/restore plan and maintenance window, approve specific ledger-reconciliation method and migration set/order (including untracked migration), approve execution of any Prisma/SQL commands in a controlled session, approve post-migration validation criteria.

### Scenario B — Restore from a verified backup and replay the appropriate migrations

**Concept:** restore `jeasr_db` (or provision a replacement) from a known-good backup taken at a coherent point, then replay the correct, reviewed migration lineage to reach the desired state.

- **Preconditions:** existence of a **verified, recent-enough backup** with known migration state; clarity on which migration level the backup represents; validated migration chain (Main vs any other source of truth) including handling of `20261021170000_student_document_search`; environment to test restore+replay.
- **Data-loss risk:** **High relative to current live data** if backup is stale (loss of transactions since backup). **Low for schema-history correctness** if backup is coherent and replay is clean. Risk depends entirely on backup currency and integrity.
- **Potential downtime:** **Medium–High** (restore duration, replay, validation, cutover).
- **Required backup:** the **source backup to restore from** must be verified; additionally take a backup of the **current** `jeasr_db` state before overwrite/replace for forensic rollback.
- **Verification steps:** confirm restored DB’s `_prisma_migrations` and schema match expected baseline; replay migrations in staging clone; compare row counts/critical integrity (without exposing personal data in logs) as appropriate; full app/API verification.
- **Rollback strategy:** retain current-state backup/snapshot and ability to repoint/restore back; staged cutover.
- **Owner approvals required:** approve selected restore point and accept data-loss window; approve migration replay set; approve cutover plan and rollback point; approve any destructive restore/replace operations.

### Scenario C — Repair schema and migration history through a controlled, reviewed recovery procedure

**Concept:** produce an explicit, reviewed repair plan (DB object fixes + ledger corrections + migration-file decisions) tailored to observed drift (e.g. google columns present but ledger failed; later migrations absent; possible reconcile gaps), validate on a clone, then apply to target.

- **Preconditions:** deep diff of every pending/reconcile migration against actual DB; decisions on idempotency/ordering, on whether to author corrective SQL or use approved Prisma recovery mechanisms; agreement on canonical migration history (including git tracking of `20261021170000_student_document_search`); tested runbook on cloned database.
- **Data-loss risk:** **Medium–High** (highest complexity): manual or semi-manual reconciliation can introduce mistakes, miss constraints/data conditions, or encode wrong assumptions.
- **Potential downtime:** **Medium–High** (analysis, rehearsals, execution, verification).
- **Required backup:** **Mandatory** verified backups and clone-based rehearsal; point-in-time recovery capability where possible.
- **Verification steps:** object-by-object parity checks, constraint/index validation, ledger consistency, migration engine status checks (approved), integration/regression tests, targeted checks for `20261017150000` precondition and auth/search/AI schema dependencies.
- **Rollback strategy:** restore-from-backup primary; keep all corrective scripts versioned/reviewed; no in-place unreviewed hotfixes.
- **Owner approvals required:** approve repair design authored by responsible engineer/DBA, approve any non-standard ledger manipulation or custom SQL, approve acceptance criteria, approve production execution window.

### Comparative notes

| Scenario | Typical fit | Key tradeoff |
|---|---|---|
| A | Current DB data must be preserved and drift is understood/reconcilable | Requires precise reconciliation of failed ledger + pending chain |
| B | Trusted backup exists and data loss since backup is acceptable | Easiest history correctness, highest potential data loss |
| C | State too drifted for straightforward resume and no suitable backup | Most flexible, highest engineering/risk burden |

---

## 7. Recommended Safest Scenario

**Recommendation (evidence-based):** **Scenario A — Safely resume the existing migration lineage**, but **only after** (1) a verified backup and restore test of current `jeasr_db`, (2) rehearsal on a cloned copy of the current database, and (3) explicit resolution of the `20261017123000_google_auth_columns` ledger/schema divergence and pending-migration preconditions. 

**Rationale:**
- The database is **reachable and structurally close to the applied prefix through `20261017120000`** with many core tables present; most missing items correspond to **later additive migrations** (tables/columns/indexes/extensions) rather than evidence of wholesale corruption. This favors preserving current data over restore-from-backup when backup currency/fitness is unknown (**insufficient evidence** of a suitable verified backup was available in this investigation).
- The blocking issue is **narrowly identified** (one failed, non-rolled-back ledger row whose intended DDL effects appear present) followed by an ordered set of unapplied migrations — a pattern amenable to controlled reconciliation if carefully validated.
- **Caveats:** if rehearsal reveals irreconcilable drift, hidden data issues (e.g. duplicates blocking `20261017150000`), or if a verified coherent backup with acceptable freshness exists and is preferred by owner, **Scenario B** may become safer. **Scenario C** should be reserved for cases where A/B are not viable.

**This is a recommendation, not execution authority.**

---

## 8. Exact Actions Requiring Owner Approval

The following actions were **not performed** and must not be taken without explicit owner approval, appropriate backups, and (where applicable) tested rehearsal:

1. **Data protection / environment control:** take, verify, and (if needed) restore PostgreSQL backups/snapshots of `jeasr_db` (and any related DBs); define maintenance window and access controls.
2. **Target confirmation:** confirm authoritative database/instance/schema for JEASR Main; confirm whether `jeasr_db` is shared with other environments and accept/mitigate that risk.
3. **Migration scope decisions:** decide inclusion/order/status of all migrations from `20261017123000` onward, explicitly including untracked `apps/backend/prisma/migrations/20261021170000_student_document_search/` and any git/workspace reconciliation.
4. **Ledger/schema reconciliation:** approve and execute reviewed recovery steps for `_prisma_migrations` and/or schema (e.g. marking failed migration state consistent with verified DB reality, applying pending migrations, or equivalent controlled SQL/Prisma recovery commands such as `prisma migrate resolve` / `prisma migrate deploy` / other engine operations — **all prohibited in this investigation and high-risk if misused**).
5. **Migration application:** run any migration, schema sync, or database-altering command (`prisma migrate deploy/dev`, `prisma db push`, `prisma migrate reset`, custom DDL) against the target.
6. **Precondition handling:** approve data checks/remediation required by migrations (e.g. duplicate case-insensitive admin emails for `20261017150000`) before applying.
7. **Runtime validation:** start/restart backend services, run seed scripts, or modify `.env`/config/ports/firewall for verification.
8. **Post-recovery verification:** approve criteria and execution of `migrate status`/schema diff checks, automated tests, and functional smoke tests against recovered environments.

---

## Evidence Gaps / Insufficient Evidence

- **Who/what/when** created `users.googleId`, `users.avatarUrl`, and `users_googleId_key` outside a finished ledger record for `20261017123000_google_auth_columns` (manual SQL, `db push`, other environment, or earlier partial process) — **unknown**.
- **Full contents/state** of any backup database, backup `_prisma_migrations` ledger, or separate `jeasr_test` instance — **not inspected**.
- **Runtime impact** beyond schema incompatibility (no backend started, no HTTP exercised) — **not observed** in this phase.
- **Exhaustive object-by-object diff** of every table/column/index/constraint against the entire current Prisma schema beyond the relevant and sampled objects above — **not fully enumerated**; selected high-risk/reported objects were verified.

*End of report. Database and project state preserved (read-only investigation).*