# JEASR Local Migration Reconciliation Audit — 2026-12-04

## Live local reconciliation update — 2026-12-05

This section supersedes the earlier report's statement that PostgreSQL was unavailable and no database inspection was possible. The earlier `pg_ctl status` observation was insufficient to determine listener/service state. In this update the database was reached using a one-off PrismaClient script that read `.env` in memory and issued only catalog `SELECT` queries. No connection string was emitted. A first attempt from the restricted execution context could not reach localhost; the permitted local read-only query subsequently succeeded. A later request for additional read-only catalog queries was denied by the execution approval layer due to a usage limit, so no alternate route was attempted.

### Live database identity and migration history

| Evidence | Observed result |
|---|---|
| Database | `jeasr_db` |
| Server | PostgreSQL 18.4, x86_64-windows, 64-bit |
| Current/session user | `postgres` / `postgres` |
| Current role attributes | superuser, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, INHERIT; login enabled |
| Server address/port | `::1`, 5432 (IPv6 loopback) |
| Recovery state | `pg_is_in_recovery() = false` |
| Public relations counted | 27 relations of kinds table/partitioned table/view/materialized view/foreign table |
| Migration status | User-provided successful `npx prisma migrate status`: 27 migrations found, 18 pending |

The read-only query of `public._prisma_migrations` returned 10 attempt rows for 9 distinct migrations. Two failed attempts were visibly marked rolled back: `20261014120000_update_learning_identity_model_default` (failure due to absent `LearningIdentitySnapshot`, later successful retry) and `20261017123000_google_auth_columns` (failure because `users.googleId` already existed, rolled back 2026-12-03, then a later successful history row). The successful Google row has `finished_at` set and `applied_steps_count=0`; the failed attempt is rolled back, not unfinished. No non-rolled-back unfinished row appeared in the returned snapshot. This is consistent with the user-reported 27 found/18 pending status, but only the returned history rows are direct query evidence.

### Catalog facts directly observed

- `public.users_email_key` exists as a **unique** btree index on `users(email)`; `users_email_idx` also exists. `users_admin_email_lower_key` was not found in the queried catalog. This is a material conflict with the R24 shared-personal-email requirement and with migration `20261017150000_user_personal_email_contract`'s intended final state. No change was made.
- The current validated `login_events_type_check` definition permits only `code` and `admin_email`; migration `20261017130000_login_event_types` expects `code`, `admin_email`, `google`, and `password_change`. This is a confirmed same-name definition conflict.
- Existing public table list includes the core tables `academic_years`, `submissions`, `course_documents`, `assessments`, `lectures`, `courses`, `attendance_records`, `faculty_join_requests`, `knowledge_documents`, `document_chunks`, `login_events`, `users`, and `institutions`. It did not include `credential_email_jobs`, `trusted_devices`, `auth_otp_challenges`, the three AI quota tables, `rate_limit_counters`, OTP recovery tables, `institution_audit_logs`, or `notification_outbox`.
- Expected `academic_years`, `submissions`, `course_documents`, and assessment/lecture fields sampled from migration 181100 were present with the reported PostgreSQL types/defaults/nullability. `assessments.studentId` is nullable, `maxScore` is NOT NULL with default 100, and `assessments_courseId_idx` is present. Many expected 181100 indexes (including academic year/submission/course document indexes) were present. `assessments_studentId_idx` was absent, as the migration's target state expects.
- `AttendanceStatus` includes `EXCUSED`; `DocumentFileType` includes `MP4` and `OTHER`; the four new enum types from 181100 (`LectureStatus`, `MeetingProvider`, `RecordingProvider`, `SubmissionStatus`) exist with the expected labels. `SubmissionStatus` is used by `submissions`.
- `lectures.currentPasscode` still has default `'123456'::text`. This confirms the default-drop effect of migration 260100 is not present. The special row update count for current values equal to `123456` was not queried.
- `pg_trgm` extension was absent in the observed extension query. `jeasr_resend_webhook` schema was absent. No `otp_%` sequence was found (OTP table IDs are UUIDs; this does not by itself establish migration state).
- Queried expected index names for migrations 181300, 201200, 211700, 260000-260200, OTP, R23, and R25 were not present. The corresponding not-yet-created tables were absent where applicable.
- The role query returned only `postgres` among the explicitly queried names. `jeasr_app_role`, both OTP guard group roles, both OTP login roles, the F-12 owner role, and F-12 login role were not found. `jeasr_resend_webhook` schema was also absent. The current database session is a superuser; this is not proof that the PostgreSQL Windows service account is a database role or that app-runtime credentials are least-privileged.
- Google migration history is applied, and `users.googleId` and `users.avatarUrl` columns exist as nullable text. The exact `users_googleId_key` index definition was not in the captured targeted index result; that requirement remains unverified.

The initial all-catalog output was too large and truncated by the tool. The subsequent targeted catalog results captured named indexes, selected columns, enums, roles, relations, migration history and selected constraints, but did not provide full exact definitions for every FK, check, trigger/function, ACL, sequence, or all relevant data counts. Those fields are not inferred from the fact a table exists.

### Per-migration live effect matrix

These classifications cover observed expected effects, not the truth of every column/constraint in each migration. `PARTIALLY_PRESENT` means a meaningful subset is present while other expected effects are demonstrably absent or unverified; `CONFLICTING` means a current same-name/contract state disagrees with the requested result. Local run safety is separate and remains conditional on data, history and exact object definitions.

| # | Migration | Live effect classification | Live evidence / safety note |
|---:|---|---|---|
| 1 | `20261017130000_login_event_types` | **CONFLICTING** | Same-name validated check allows only two of the four expected values. Existing data distribution was not queried; do not apply without resolving the schema/history mismatch under authorization. |
| 2 | `20261017150000_user_personal_email_contract` | **CONFLICTING** | Global unique `users_email_key` remains; desired admin-only partial index absent. This is a confirmed behavior conflict for shared personal email. Duplicate admin-email precheck was not run. |
| 3 | `20261017170000_credential_email_queue` | **NOT_PRESENT** for the queue table/index effects | `credential_email_jobs` table and its named indexes absent. Whether `username` column/index is independently present was not established in the captured concise column result. Migration depends on users/institutions and must precede reconciliation migration 181100. |
| 4 | `20261018110000_reconcile_prisma_schema` | **PARTIALLY_PRESENT** | Sampled target tables/columns, enum labels, and multiple expected indexes exist; `assessments_studentId_idx` is absent as intended. Exact full FK/check/index definitions were not all captured. Critical ordering dependency: migration 171700 must create `credential_email_jobs` before this migration alters its `updated_at`. |
| 5 | `20261018130000_login_otp_trusted_devices` | **NOT_PRESENT** for table/index effects | Both trusted-device and auth-challenge tables and expected index names absent. No evidence of data-level duplicates in users composite key; the `users_id_institutionId_key` index was absent. |
| 6 | `20261020120000_ai_quota_costing` | **NOT_PRESENT** | All three named AI tables and expected indexes absent. |
| 7 | `20261021170000_student_document_search` | **NOT_PRESENT** for migration feature effects | `pg_trgm` absent; expected search-column/index names were absent. Existing document tables remain. Data volume/backfill count and exact trigger/function state not exhaustively queried. |
| 8 | `20261126000000_add_rate_limit_counters` | **NOT_PRESENT** | `rate_limit_counters` relation and index absent. |
| 9 | `20261126010000_harden_lecture_attendance` | **PARTIALLY_PRESENT** | `lectures` and `attendance_records` exist, but lecture passcode default remains `'123456'` and expected unique attendance index is absent. Duplicate `(lectureId,studentId)` and count of literal passcodes were not queried; data safety unresolved. |
| 10 | `20261126020000_tenant_query_indexes` | **NOT_PRESENT** for named index effects | All five expected index names were absent in the targeted index query. Table contents/size and index build impact unknown. |
| 11 | `20261127000000_add_otp_recovery_proof_foundation` | **NOT_PRESENT** for base objects/roles | Three OTP recovery tables absent; both guard roles absent; expected OTP indexes absent. Provisioning identities not present among queried roles. |
| 12 | `20261127010000_add_otp_send_fencing` | **NOT_PRESENT** | `otp_send_attempts` absent, so fencing column/trigger effect absent. |
| 13 | `20261127020000_add_otp_provider_message_uniqueness` | **NOT_PRESENT** | `otp_send_attempts` table and expected unique index absent. |
| 14 | `20261127030000_add_otp_correlation_token` | **NOT_PRESENT** | `otp_send_attempts` and expected correlation index absent. |
| 15 | `20261127100000_add_resend_webhook_f12_foundation` | **NOT_PRESENT** for F-12 objects | F-12 schema and queried F-12 roles absent. This migration remains protected: inspect-only, no resolution or application. Separate F-12 provisioning prerequisite remains unfulfilled. |
| 16 | `20261202000000_add_institution_audit_log` | **NOT_PRESENT** | `institution_audit_logs` and its queried expected indexes absent. Organization-email lower unique index absent in captured index list. No duplicate normalized organization-email count was queried. |
| 17 | `20261203000000_add_faculty_request_idempotency` | **NOT_PRESENT** for idempotency effect | Expected unique index absent; captured `faculty_join_requests` columns did not include `idempotencyKey`. Duplicate-key precondition not queried. |
| 18 | `20261203010000_add_faculty_notification_outbox` | **NOT_PRESENT** | `notification_outbox` absent; expected enum labels and expected indexes absent. |

Google Auth (`20261017123000_google_auth_columns`, outside the 18): **PARTIALLY_VERIFIED** — applied successful history row and both nullable columns confirmed; exact unique index not captured. The earlier failed attempt is marked rolled back, so it is not an active unfinished failure.

### Read-only data precondition coverage

No targeted duplicate/null/orphan/backfill row-count queries were captured. Therefore all of the following remain **UNKNOWN**: duplicate lower-case ADMIN email groups; duplicate usernames; invalid assessment or other FK references; missing/null reconciliation fields; duplicate lecture/student attendance pairs; count of passcodes equal to `123456`; duplicate OTP provider/correlation/idempotency keys; duplicate normalized organization emails; duplicate faculty `(institutionId,idempotencyKey)` keys; and `document_chunks.normalized_content` rows requiring backfill. Constraint presence and table existence do not establish these data properties.

### OTP provisioning comparison

Source-level role/grant analysis in the original report remains valid. Live read-only role evidence shows only `postgres` among the requested role names; both OTP NOLOGIN guard roles and both LOGIN identities are absent, and `jeasr_app_role` is absent. Thus the provisioning prerequisites are not currently present under those names. Effective ACLs/default privileges were not successfully captured; do not execute provisioning SQL or infer current effective permissions. The connected `postgres` role is a superuser with broad attributes, so it is unsuitable evidence for application-role least privilege.

### Revised migration sequencing and hold points

The live data confirms the first two migration concerns are not theoretical. Before any write authorization, reconcile (1) the global personal-email unique index versus the intended shared-email contract and migration 171500, and (2) the login-events check mismatch versus migration 171300, with exact history and data checks. Preserve the required migration timestamp order. Migration 171700 must precede 181100 because 181100 alters its queue table; do not attempt 181100 independently. Migration 181100 is partly already represented in catalog and must be reconciled object-by-object against migration history before applying. 181300 and 201200-211700 and later additions have expected missing effects; data preconditions still need SELECT checks.

Migration 260100 is a hold point because it removes the passcode default and randomizes existing literal `123456` values. Do not apply until the affected row count and operational effect are understood and separately authorized. OTP base and amendments must remain ordered 270000 → 270100 → 270200/270300. OTP identity provisioning is a separate privileged operator task and not approved here. F-12 remains inspect-only and separately authorized. R23 (612020) then R25 (612030, 612031) remain later additive stages after their own duplicate/definition checks. No batch is approved for execution by this read-only audit.

### Runtime verification boundary

Verified runtime facts are limited to successful local connection/query execution and server identity/recovery metadata. No migration was run, no application behavior or migration runtime was tested, no writes occurred, and no SMTP/provider/external integration was contacted. The database session used the `postgres` superuser for inspection; this does not validate the app's configured runtime role.

## Executive verdict

**PARTIAL — LIVE CATALOG/HISTORY REVIEWED; DATA PREFLIGHT AND SOME EXACT DEFINITIONS REMAIN UNVERIFIED.** PostgreSQL was reached read-only at localhost. 18 pending migrations were reported by the successful Prisma status command; direct history evidence confirms the Google migration's successful record and two rolled-back failures. Catalog evidence confirms multiple missing pending effects and two important conflicts. Several targeted exact-object and data-condition checks remain incomplete because result output was truncated and a later approval-gated read was denied. No migration, SQL write, test, build, or runtime application verification was performed.

No migration should be applied on the basis of this audit alone. First recover the local server through the separately authorized PostgreSQL recovery process, verify the backup independently, then capture a read-only catalog and migration-history baseline and reconcile preconditions/data-dependent checks before selecting batches.

## Evidence scope and baseline

### Git and local backup

| Item | Observed value |
|---|---|
| Branch | `feature/institution-account-flow` |
| HEAD | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` |
| `git status --porcelain=v1 --untracked-files=all` rows | 362 |
| Tracked status rows | 190 (all worktree modifications) |
| Untracked files | 172 |
| Staged entries | 0 |
| Deleted / renamed / conflicts | 0 / 0 / 0 |
| Existing backup directory | `C:\Users\mega tech\AppData\Local\JEASR\backups\postgresql18_cold_cluster_20261204_011440` |
| Backup enumeration | 2,681 files; 98,005,814 bytes |
| Backup content-manifest SHA-256 | `B65B6BFB008D34276DF65D3C82621EA0641CABD2B14FC700D768AAC168F945A0` |

The backup digest is a deterministic SHA-256 over sorted relative path, file size, and each file's SHA-256. It is **not** a single-file archive hash and does not prove that this previously created cold copy is complete, transactionally consistent, or restorable. No backup contents were changed.

The repository audit report did not exist at baseline. This report is the sole intended file creation in this audit; Git state should therefore show one additional untracked report after creation, subject to concurrent user changes. The existing worktree was already dirty; this report does not attribute any prior status row to this task.

### Database reachability and evidence boundary (superseded by live update above)

- Sanitized target derived in memory from the backend configuration: host `localhost`, port `5432`, database `jeasr_db`; classified local.
- The previous `pg_ctl status` returned “no server running,” but this did not establish listener/service state and was superseded by successful local database queries in the update above.
- `psql` was not on PATH; queries used PrismaClient with a one-off script, configured URL read in memory, and SELECT-only raw SQL. No credential was printed.
- The catalog and migration-history evidence, plus remaining verification gaps, are listed in the live update above.

### Classification convention

`FULLY_PRESENT`, `PARTIALLY_PRESENT`, `NOT_PRESENT`, `CONFLICTING`, and `UNKNOWN` describe actual database effects, not source-file contents. The live update above provides the current observed per-migration classifications. The detailed source summaries below remain valid as source inspection. Local run safety is still conditional where it depends on exact object definitions, row conditions, history, roles, extension privileges or runtime behavior. A syntactically plausible or guarded migration is not thereby proven safe.

## The 18 migration assessments

Ordered by migration timestamp. Types, nullability, defaults, keys, relations, and data operations below are from SQL source. See the live per-migration matrix above for observed catalog status and limits.

| # | Migration / actual DB classification | Source effects and checks | Data/destructive risk and dependency / local run assessment |
|---:|---|---|---|
| 1 | `20261017130000_login_event_types` — **UNKNOWN** | Alters `login_events_type_check`, replacing the check on `login_type` with allowed strings `code`, `admin_email`, `google`, `password_change`; no column/type/default/index/FK changes. | Drops then recreates a named constraint. Existing rows with any other value can make the add fail. Depends on the earlier `login_events` table and existing named constraint. DB state/data unavailable; run safety **UNKNOWN**. |
| 2 | `20261017150000_user_personal_email_contract` — **UNKNOWN** | In transaction, locks `users` ACCESS EXCLUSIVE; checks case-insensitive duplicate emails only for `role='ADMIN'`; drops `users_email_key`; creates partial unique expression index `users_admin_email_lower_key` on `lower(email)` where role ADMIN. | Intent is to remove global `users.email` uniqueness while preserving case-insensitive uniqueness only for admins. The migration aborts on duplicate admin emails. Removing the index is an intentional uniqueness-contract change; lock can block traffic. Depends on `users`, the exact old index, and role values. Do **not** infer current presence or that shared personal addresses are safe without catalog/data checks. |
| 3 | `20261017170000_credential_email_queue` — **UNKNOWN** | Creates `credential_email_jobs`: text PK `id`; required text account/institution/recipient/encrypted_secret; required `iv`,`auth_tag` varchar(32); status varchar(16) default `pending`; attempt/resend counts integer default 0; nullable error varchar(64); created/updated timestamptz(6) default current timestamp. Check status pending/sent/failed. FKs to users/institutions, cascade delete/update. Adds two nonunique lookup indexes. Adds nullable text `users.username`; unique `(institutionId,username)` index. | No row update/backfill/drop. Must check table/column/index conflicts and duplicate non-NULL usernames before unique index creation. Depends on users/institutions and exact naming. Run safety **UNKNOWN**. |
| 4 | `20261018110000_reconcile_prisma_schema` — **UNKNOWN** | Adds guarded enum types `LectureStatus`, `MeetingProvider`, `RecordingProvider`, `SubmissionStatus`; adds values EXCUSED to `AttendanceStatus`, MP4/OTHER to `DocumentFileType`. Creates/repairs `academic_years`, `submissions`, `course_documents`, adding their expected columns/defaults. Adds `users.emailOtpHash/emailOtpExpires`; assessment description/maxScore/faculty/year; lecture description/status/provider/recording/department/level/year; course academic year; attendance lecture; faculty join request academic year. Creates listed unique/nonunique indexes and FKs. Backfills null `updatedAt` on three tables and null `assessments.maxScore=100`; makes these required. Makes `assessments.studentId` nullable and replaces its FK with `ON DELETE SET NULL`; changes credential job `updated_at` to have no default. Drops `assessments_studentId_idx`; creates course index. | No table/row delete, but broad repair has important risk: it assumes partially existing columns have compatible types; `ADD COLUMN IF NOT EXISTS` does not reconcile an incompatible existing definition. Backfills change data; `SET NOT NULL`, unique indexes, and FKs may fail on bad rows. Drops one index and FK, changes nullability/defaults. Depends on many preexisting app tables, `credential_email_jobs`, enum types, and legacy FK/index state. Requires full per-object catalog/data reconciliation before run; safety **UNKNOWN**. |
| 5 | `20261018130000_login_otp_trusted_devices` — **UNKNOWN** | Adds unique `(users.id,institutionId)` index. Creates `trusted_devices` with text PK, account/institution, varchar(64) device hash, timestamps/defaults, nullable revoked timestamp, composite account+tenant FK and institution FK (cascade); unique account/hash and tenant/revocation index. Creates `auth_otp_challenges` with text PK, account/tenant, varchar(64) OTP hash, nullable device hash, varchar(16) login type, expiration, attempts/resend counters, sent/consumed/created timestamps; composite account+tenant and institution FKs; two indexes. | No backfill/drop. Existing duplicate users composite IDs or partial existing objects can block/fail. Depends on users/institutions and composite user uniqueness. Safety **UNKNOWN**. |
| 6 | `20261020120000_ai_quota_costing` — **UNKNOWN** | Creates `ai_quota_policies`, `ai_quota_policy_history`, `ai_usage_records`. IDs text PK. Policy quotas/percent/day/version integers required; nullable decimal(14,6) monthly cap; effective timestamp, approver, created default. History has required institution/policy/version/new JSON/change actor, nullable old JSON, created default. Usage has required institution/user/Role/model, nullable token counts, decimal(14,8) costs default 0, bool estimated default false, varchar(16) state default reserved, created default. Includes tenant/version unique indexes, lookup indexes, institution/user composite FKs; cascades and approver/actor RESTRICT. | No data update/drop. Non-idempotent CREATEs and named constraints require objects absent and clean dependencies. Depends on `Role`, institutions, and users `(id,institutionId)`. Safety **UNKNOWN**. |
| 7 | `20261021170000_student_document_search` — **UNKNOWN** | `CREATE EXTENSION IF NOT EXISTS pg_trgm`; adds nullable text `department_id`, `academic_level_id`, `course_id` to knowledge_documents and required text `normalized_content` default empty to document_chunks. Creates immutable SQL Arabic normalization function, trigger function and BEFORE INSERT/UPDATE OF content trigger. Backfills normalized_content where empty/different. Creates two btree document indexes and GIN `gin_trgm_ops` index. | Backfill rewrites normalized content; index creation may be large and needs `pg_trgm` availability/privilege. Trigger is dropped/recreated (existing trigger definition replaced). Depends on both document tables and pg_trgm operator class. Local extension availability and row-volume impact unknown; safety **UNKNOWN**. |
| 8 | `20261126000000_add_rate_limit_counters` — **UNKNOWN** | Creates table if absent: `counter_key` text PK; required window timestamp; hit_count integer default 0; updated timestamp default now. Creates updated index if absent. | Additive, guarded. If preexisting same-named table/index differs, `IF NOT EXISTS` will not validate definition. Depends on target schema/search path. Safety **UNKNOWN**. |
| 9 | `20261126010000_harden_lecture_attendance` — **UNKNOWN** | Drops default from `lectures.currentPasscode`; updates rows equal to `123456` to a random six-digit string; checks duplicate non-NULL `(lectureId,studentId)` attendance pairs; creates unique index on that pair. | Data-changing random backfill, non-reversible and non-deterministic; generated passcodes are not preserved in the migration output. Fails if duplicates exist; unique index changes allowed data cardinality. Depends on lectures/attendance_records columns and a reviewed plan for affected accounts. Safety **UNKNOWN** and should not be treated as routine until exact affected row counts/backups are verified. |
| 10 | `20261126020000_tenant_query_indexes` — **UNKNOWN** | Creates five guarded nonunique btree indexes: lectures `(institutionId,startTime,endTime)`; attendance `(institutionId,studentId,date)`; grades `(institutionId,studentId,courseId)`; login_events `(institution_id,created_at)`; enrollments `(institutionId,studentId)`. | No row/column changes; disk, lock, and runtime impact depend on table size and server version/settings. Existing definitions with same names are not validated by IF NOT EXISTS. Depends on five base tables/columns. Safety **UNKNOWN**. |
| 11 | `20261127000000_add_otp_recovery_proof_foundation` — **UNKNOWN** | Creates NOLOGIN group roles `jeasr_otp_proof_ingestor` and `jeasr_otp_recovery_operator` if absent. Creates `otp_send_attempts` (UUID PK; hashes/IDs/idempotency unique; text purpose/state fields with checks; ownership/provider checks; timestamps and counters), `otp_recovery_proofs` (UUID PK, attempt FK RESTRICT, evidence hashes/references, source/authentication fields, retention/consumption fields and checks), `otp_recovery_audits` (UUID PK, attempt/proof FKs RESTRICT, decision/evidence/operator/reason/timestamp). Creates described unique/lookup indexes. Adds immutable identity, authenticated ingestion/consumption, append-only proof/audit trigger functions and triggers. Revokes proof/audit DML from PUBLIC; conditionally revokes DML and grants SELECT to `jeasr_app_role`. | Role and table creation is not guarded against existing objects; triggers are dropped/recreated. Conditional grant only runs if role exists. Migration alone does not provision login roles/membership. Important privileges/state prerequisites; no row backfill, but enforcement changes. Requires operator-approved roles and current application role review. Safety **UNKNOWN**. |
| 12 | `20261127010000_add_otp_send_fencing` — **UNKNOWN** | Adds `otp_send_attempts.fencing_generation BIGINT NOT NULL DEFAULT 1`; creates/replaces trigger function enforcing positive, monotonic, at-most-one-step increases; drops/recreates BEFORE UPDATE trigger. | Existing rows receive 1; updates constrained. Trigger replacement is behavioral. Depends on OTP foundation table and trigger. Existing values/trigger drift unknown; safety **UNKNOWN**. |
| 13 | `20261127020000_add_otp_provider_message_uniqueness` — **UNKNOWN** | Creates unique index if absent on `(provider_account_id,provider_message_id)`, nullable values allowed per PostgreSQL NULL semantics. | Fails on duplicate non-NULL pairs; no row changes. Depends on OTP foundation columns. Must inspect duplicates and exact index definition; safety **UNKNOWN**. |
| 14 | `20261127030000_add_otp_correlation_token` — **UNKNOWN** | Adds nullable text `correlation_token`; conditionally adds UUIDv4-format check; creates partial unique index for non-NULL token; adds column comment. | Existing rows intentionally remain NULL/no backfill. Non-NULL invalid values or duplicate tokens can block constraints/index. Depends on OTP foundation. Guard queries by constraint name and may accept a same-named incompatible constraint, so catalog verification required. Safety **UNKNOWN**. |
| 15 | `20261127100000_add_resend_webhook_f12_foundation` — **UNKNOWN; PROTECTED F-12, inspect only** | One explicit transaction, role preflight/temporary role switch and postflight. Creates dedicated schema objects under `jeasr_resend_webhook_ingestor`: `resend_webhook_inbox` (BIGINT identity PK, provider/env/account/Svix identifiers, optional event/email/correlation fields, classification/reason, timestamps/hash, composite dedupe unique); `resend_webhook_audit` (BIGINT identity PK, inbox FK RESTRICT, optional attempt/correlation/provider ID, classification/reason/decision/session/execution identity/time). Adds indexes, append-only audit trigger/function, single SECURITY DEFINER orchestration function with strict input checks, dedupe and exact OTP correlation/fenced update. Revokes PUBLIC schema/table/function rights and grants runtime login schema USAGE and execute only on orchestration function. | Not a standalone deployable migration: source explicitly requires Stage A schema/owner/membership and Stage B narrow OTP-attempt privileges, followed by separate cleanup Stage C. Transaction can roll back its own DDL but cannot roll back prerequisites outside it. It can mutate one `otp_send_attempts.provider_message_id` and `updated_at` only when called; migration application itself creates functions/triggers, not event rows. **Do not resolve/apply without separate F-12 authorization** and prerequisite reconciliation. Safety **UNKNOWN**. |
| 16 | `20261202000000_add_institution_audit_log` — **UNKNOWN; R23 inspected only** | Creates `institution_audit_logs`: text PK; required institution/actor text, action varchar(64), nullable previous/new text, required result varchar(32), nullable JSONB metadata, created timestamptz(6) default now. Institution FK cascade; three lookup indexes. Also creates partial unique expression index on `lower(institutions.organizationEmail)` where non-NULL. | Additive table/index, no backfill. Potential unique-index failure if normalized organization emails duplicate. Does not add uniqueness to User.email or personal student email. Requires institutions and a data duplicate check; safety **UNKNOWN**. |
| 17 | `20261203000000_add_faculty_request_idempotency` — **UNKNOWN; R25 inspected only** | Adds nullable text `faculty_join_requests.idempotencyKey`; creates unique `(institutionId,idempotencyKey)` index. | Existing NULLs can repeat; duplicate non-NULL institution/key pairs block creation. No backfill/drop. Depends on faculty_join_requests and institutionId. Safety **UNKNOWN**. |
| 18 | `20261203010000_add_faculty_notification_outbox` — **UNKNOWN; R25 inspected only** | Creates enums `FacultyNotificationEvent` (SUBMISSION/APPROVAL/REJECTION/REAPPLICATION), `NotificationOutboxStatus` (PENDING/PROCESSING/SENT/FAILED/RETRYING). Creates notification_outbox with text PK; required institution/target/destination/payload JSONB/event/status/idempotency; attempt count/nextAttempt; nullable error, lease owner/expiry, provider ID, sentAt; timestamps/defaults. Unique `(institutionId,idempotencyKey)`, three lookup indexes, FKs to institutions/users cascade. | No backfill/drop. Non-idempotent types/table/constraints; ensure absent and align exact schema before applying. Payload contents are application-controlled; schema alone does not prove secrets are excluded. Safety **UNKNOWN**. |

## Expected schema versus actual database

| Area | Expected from source/schema | Actual local database result |
|---|---|---|
| All 18 migrations | Effects summarized above | **UNKNOWN** — no catalog connection |
| `_prisma_migrations` rows, including unfinished/failed | One row per successfully applied migration; failed/rolled-back records may have `finished_at`/`rolled_back_at` distinctions | **UNKNOWN** — no history query |
| `users.email` personal-email uniqueness | The named email-contract migration removes global `users_email_key`; Prisma source has `email String` and `@@index([email])`, not `@unique`. It adds admin-only lower-case partial unique index. | **UNKNOWN** — no index catalog query; cannot assert it is absent or that migration is recorded |
| Google auth | `20261017123000_google_auth_columns` adds nullable `users.googleId`, `avatarUrl`, and unique `users_googleId_key`; current Prisma User model declares `googleId String? @unique`, `avatarUrl String?`. | Column/index definitions **UNKNOWN**; migration applied history **UNKNOWN** |
| OTP base/fencing/provider/correlation | Four migration files establish base proof/audit/attempt, fencing generation, provider-account message uniqueness and nullable correlation token; schema.prisma contains corresponding models/fields/index mappings. | **UNKNOWN** including FKs, privileges, roles, table rows and migration history |
| F-12 | Hand-written schema and objects in dedicated `jeasr_resend_webhook`; explicit provisioning stages outside Prisma migration. | **UNKNOWN**; no role/schema/function/ACL inspection. F-12 is not authorized for resolution here. |
| R23 | `institution_audit_logs` and organization-email expression index expected by SQL; schema model maps audit table. | **UNKNOWN**; no table/index/history query |
| R25 | nullable idempotency column + composite unique index; outbox enums/table/indexes/FKs expected. | **UNKNOWN**; no database/history query |

The current Prisma schema is a source expectation, not proof of live/local catalog parity. No inference of `FULLY_PRESENT`, `PARTIALLY_PRESENT`, `NOT_PRESENT`, or `CONFLICTING` is supportable without catalogs.

## Migration history and Google reconciliation

`20261017123000_google_auth_columns/migration.sql` exists in source and is an earlier migration than the 18 listed entries. Its SQL adds nullable text `users.googleId` and `users.avatarUrl`, then unique index `users_googleId_key`. Prisma `User` source contains `googleId String? @unique` and `avatarUrl String?`. The required verification—columns and exact index definition in PostgreSQL plus an applied `_prisma_migrations` row—could not be performed. Its status is **UNKNOWN**, not confirmed applied.

No statement is made about any migration being applied, failed, rolled back, or pending based on database history. The user-provided count of 18 pending migrations could not be independently reconciled against `_prisma_migrations`.

## Dependency and ordering graph

At minimum, migration timestamp order must remain the Prisma sequence. Source dependencies are:

```text
existing JEASR baseline schema / earlier migrations
  ├─ 20261017123000_google_auth_columns (earlier migration; status unknown)
  ├─ 20261017130000_login_event_types
  ├─ 20261017150000_user_personal_email_contract
  ├─ 20261017170000_credential_email_queue
  ├─ 20261018110000_reconcile_prisma_schema
  │    └─ 20261018130000_login_otp_trusted_devices
  ├─ 20261020120000_ai_quota_costing
  ├─ 20261021170000_student_document_search
  ├─ 20261126000000_add_rate_limit_counters
  ├─ 20261126010000_harden_lecture_attendance
  ├─ 20261126020000_tenant_query_indexes
  └─ 20261127000000_add_otp_recovery_proof_foundation
       ├─ 20261127010000_add_otp_send_fencing
       │    ├─ 20261127020000_add_otp_provider_message_uniqueness
       │    ├─ 20261127030000_add_otp_correlation_token
       │    └─ 20261127100000_add_resend_webhook_f12_foundation (also requires separate F-12 stages)
       └─ provisioning/otp-recovery-identities.sql (separate authorized provisioning, not a migration)
  ├─ 20261202000000_add_institution_audit_log (R23)
  └─ 20261203000000_add_faculty_request_idempotency (R25)
       └─ 20261203010000_add_faculty_notification_outbox (R25)
```

The graph captures source-level prerequisites, not a recommendation to bypass or reorder Prisma history. The reapply/idempotency migration is followed by outbox migration; F-12 source directly references OTP columns introduced by OTP migrations and additionally requires separately provisioned roles/schema/privileges.

## Data-loss, compatibility, and operational risk

- **Explicit removal:** the personal-email contract drops `users_email_key`; reconcile this intended contract against current catalog and duplicate account data. The supported product behavior allows shared student personal email; never restore a global unique constraint on `User.email`.
- **Potential blocking/data mutation:** schema reconciliation performs three `updatedAt` backfills, assessment `maxScore` backfill, sets columns NOT NULL, changes assessment student nullability/FK, drops an index/FK, and alters a timestamp default. Inspect exact current types, nulls, dependencies, and indexes first.
- **Non-deterministic update:** attendance hardening replaces literal `123456` passcodes with random six-digit values. This loses the previous fixed value and does not record the generated replacement. Count affected rows before any future application; determine product handling and rollback strategy.
- **Constraint collision:** admin email partial unique, username, AI policy/version, submission pair, attendance pair, OTP provider IDs/correlation, R23 organization-email index, R25 idempotency and outbox keys can fail on duplicates.
- **Extension/index resources:** `pg_trgm` must be available and permitted; GIN/index creation may consume substantial disk/locks. No concurrent-index option appears in the inspected SQL.
- **Privilege changes:** OTP foundation revokes proof/audit DML from PUBLIC and conditionally from `jeasr_app_role`; F-12 applies dedicated-schema/function ACLs. Effective role membership, ownership, grant options and service account permissions must be checked independently.
- **Cascade behavior:** OTP login tables, AI models, audit log, outbox and credential jobs define cascades as listed; deleting referenced users/institutions can remove related rows. These are FK semantics, not migration-time data deletes, but they materially affect later data lifecycle.
- **Idempotence is uneven:** several files use `IF NOT EXISTS`, but it does not verify an existing object's definition. Other migrations are deliberately non-idempotent. Do not use object presence alone to mark migration history complete or resolve a migration.

## OTP provisioning SQL privilege analysis (not executed)

File: `apps/backend/prisma/provisioning/otp-recovery-identities.sql` (73 lines). It is expressly outside `prisma/migrations` and is intended for separate authorized operator execution after OTP foundation migration.

### Role operations

- Conditionally creates LOGIN roles `jeasr_otp_proof_ingest_login` and `jeasr_otp_recovery_exec_login` if names are absent.
- Grants group membership: `jeasr_otp_proof_ingestor` to proof-ingest login; `jeasr_otp_recovery_operator` to recovery-exec login.
- It does not alter existing role attributes/passwords when the role already exists, so drifted existing roles are **not corrected** by rerun. Out-of-band secret/password configuration is explicitly assumed.
- No SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, database ownership, schema ownership, or role membership for the normal app role is granted by this SQL. Membership grants are the two specific guard roles above.

### Exact object privileges

Both login identities receive `USAGE ON SCHEMA public`.

| Identity | Table privileges |
|---|---|
| `jeasr_otp_proof_ingest_login` | `SELECT, UPDATE` on `otp_send_attempts`; `INSERT` on `otp_recovery_proofs` |
| `jeasr_otp_recovery_exec_login` | `SELECT, UPDATE` on `otp_send_attempts`; `SELECT, UPDATE` on `otp_recovery_proofs`; `INSERT` on `otp_recovery_audits` |

There are no sequence grants in this SQL; these OTP table IDs use caller-supplied UUIDs. There is no explicit `REVOKE` in this provisioning file. Comments rely on the foundation migration to revoke proof/audit DML from PUBLIC and `jeasr_app_role`, and to grant app SELECT only. Because role-level inherited/public grants and existing ACLs are not inspected, effective privilege minimization is **UNKNOWN**.

The script is partially rerunnable syntactically (conditional role creation and repeatable GRANTs) but not a complete drift-reconciliation guarantee. `GRANT` can be repeated; an existing LOGIN role's attributes/password/membership drift is not validated or corrected, and absent prerequisite group roles cause failure. It is not executed. Whether local PostgreSQL service identity, application role, guard roles, membership, or login credentials meet assumptions is **UNKNOWN**.

## Safe ordered reconciliation plan (recommendation only)

No batch is approved for execution by this audit. After the local server is safely available and a verified backup exists:

1. **Read-only baseline first:** confirm database identity/server/recovery state; query all `_prisma_migrations` rows including failed/un-finished/rolled-back details; capture table/column definitions, enums, indexes, constraints/FKs, sequences, extensions, roles/memberships/ACLs, and targeted duplicate/null counts. Compare exact migration checksums/history to files. Do not infer application status from partial objects.
2. **Resolve history/schema divergence:** specifically establish the Google migration status and objects; the email global index contract; reconcile migration 1811's broad partial-repair expectations; confirm whether 18 names truly remain unapplied. Any partially applied/failed record requires a migration-specific recovery plan and separate authorization before `migrate resolve` or SQL.
3. **Ordinary additive/core changes in timestamp order:** only after preflight, review 171300, 171500, 171700, 181100, 181300, 201200, 211700, then 260000/260100/260200. Separate attendance passcode randomization and any nontrivial backfill from index-only work in operator planning; count/backup/communicate affected rows first.
4. **OTP foundation then amendments:** 270000, 270100, 270200, 270300 in order, validating role/ACL prerequisites and duplicates after each approved step. Provisioning SQL remains a separate authorization/action and needs review of effective privileges and credentials out-of-band.
5. **F-12 hold point:** do not apply/resolve 271000 here. It is explicitly protected and requires separately authorized F-12 stages and exact role/schema/column-grant preflight. Obtain independent F-12 approval and follow its approved provisioning sequence.
6. **R23 then R25 additive work:** after duplicate checks and schema baseline, 612020 audit log; then 612030 idempotency; then 612031 outbox. Verify expected FK cascade and notification payload policy with owners. These do not create student/faculty personal-email uniqueness.
7. After each authorized batch, capture resulting catalog/history and verify checksums/objects before proceeding. Do not use `db push`, reset, blanket resolve, or schema-only presence to bypass migration history.

## Operations requiring separate authorization

- Starting/recovering PostgreSQL or changing service/process state; diagnosing/releasing the currently observed WAL handle; any ACL, ownership, service-account, security-level, or configuration change.
- Validating/restoring the existing backup or making any new backup operation against the database directory.
- Any database connection after recovery if not explicitly limited to read-only diagnostics; all writes, provisioning, DDL, DML, role/grant changes, migration application/resolution, extension creation, and seed actions.
- Any F-12 prerequisite provisioning, migration application/resolution, cleanup stage, role grant, or schema/ACL mutation.
- OTP identity provisioning SQL and out-of-band login credential/secret setup.
- Resolving duplicates or changing rows affected by attendance passcode/randomization or any backfill/constraint preflight.

## Verification gaps and unresolved questions

1. Is the local cluster safely recoverable, and is the existing cold-copy backup complete and restoreable? The hash above is only a manifest digest; backup correctness is not established.
2. Does `jeasr_db` exist on the expected local PostgreSQL 18 instance, and what are its server version, current role, recovery state, and actual schema/search path?
3. Which of the 18 migrations are recorded applied, failed, unfinished or absent? Is Google migration `20261017123000_google_auth_columns` recorded applied?
4. Do current objects match each expected definition exactly, including partial indexes, expressions, operator classes, enum values, trigger/function bodies, FK actions and ACLs?
5. Are data preconditions satisfied: duplicate admin emails, usernames, attendance tuples, OTP provider/correlation keys, organization emails, faculty idempotency keys, assessment nulls, or passcode rows equal to `123456`?
6. Are required extensions, database privileges, login/group roles, role membership and least-privilege ACLs provisioned as intended? F-12 stages are especially unresolved and protected.
7. No runtime/application behavior, migration execution, rollback, performance, lock duration, backup restore, or application compatibility has been verified.

## Final integrity checkpoint — live update

Final observed Git state after this report update: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; `git status --porcelain=v1 --untracked-files=all` has 363 rows (190 tracked worktree entries, 173 untracked entries); staged paths 0. The audit report is already one of the untracked documents. The existing dirty files remain present; this audit did not stage or commit anything, and no reset/clean/stash/checkout/switch was used. No database writes, environment/source/schema/migration edits, tests, builds, or migrations were performed. The connected session executed only SELECT catalog/history queries. The exact row-count of all database data preconditions was not captured, and the final additional catalog query was not executed after approval review denied execution due to usage limit.

**Final verdict: PARTIAL — live catalog and migration-history evidence are available, but data preconditions, some exact constraint/index/function/ACL definitions, and complete per-effect verification remain unresolved. No migration is cleared for application by this audit.**
