# JEASR Local Migration Execution Preflight

**Date:** 2026-12-08  
**Target:** local PostgreSQL `jeasr_db`  
**Mode:** migration source review plus attempted read-only database preflight. No SQL writes or migrations were executed.

## Executive decision

**Do not execute migrations yet.** The owner-provided current baseline says PostgreSQL 18.4 is reachable from native Windows PowerShell, 27 migration directories exist, 18 are pending, and the OTP foundation plus its three tables/OTP roles are absent. In this Codex execution context, the attempted Prisma catalog query failed during client initialization (`PrismaClientInitializationError`; no safe catalog result). Therefore the row-level preflight, current object definitions, constraints, privileges, and failed/incomplete migration rows could not be independently verified here.

The 18 migrations below are source-reviewed. All non-F-12 entries are classified **UNVERIFIED** until the read-only data and schema checks in this report run successfully against the confirmed local database. F-12 is **PROTECTED_NO_AUTHORIZATION** and must not be executed or resolved under this task. Prisma migration ordering means F-12 blocks later migrations in the pending chain unless separately authorized and successfully applied. Do not use `migrate resolve` to bypass it.

## Baseline and evidence boundaries

- Owner-provided database facts: PostgreSQL 18.4, local `jeasr_db`, configured normal Prisma connection succeeds from native Windows PowerShell, 27 migration directories / 18 pending, and OTP foundation/tables/OTP roles absent at the last confirmed inspection.
- Repository checkpoint before this report: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; status 371 paths (190 tracked worktree entries, 181 untracked files); staged count 0.
- Attempted current query: Node Prisma client using the existing local `.env` value in memory; output was sanitized to error class only. It failed before any query result. No psql fallback was attempted because this execution context did not provide a successful authenticated route and the task forbids credential exposure.
- No personal rows or sensitive values were selected or reported. No table data, schema, roles, ACLs, migration records, environment, or source files were changed.
- Migration source evidence is not database catalog evidence. SQL inspection does not prove an object exists, a migration is applied, SQL will succeed, or the application runs.

## 18-migration decision matrix

The status column assigns exactly one requested decision status per migration. `UNVERIFIED` means the source can be reviewed but live schema/data preconditions were not observed in this run.

| Order | Migration | Main effects / risk from SQL source | Dependency | Decision |
| ---: | --- | --- | --- | --- |
| 1 | `20261017130000_login_event_types` | Replaces `login_events_type_check` with an allowed-value check on `login_type`; existing disallowed values cause failure. No explicit transaction. | Existing `login_events` table and prior constraint. | **UNVERIFIED** |
| 2 | `20261017150000_user_personal_email_contract` | Explicit transaction and `ACCESS EXCLUSIVE` lock on `users`; aborts if duplicate case-insensitive ADMIN emails exist; drops `users_email_key`; creates partial unique lower(email) index for ADMIN only. Student/faculty personal email remains non-unique by this migration. | Existing `users` table, `role`, `email`, and expected old index. | **UNVERIFIED** |
| 3 | `20261017170000_credential_email_queue` | Creates `credential_email_jobs`, two FKs/indexes, adds nullable `users.username`, and creates unique `(institutionId, username)` index. No explicit transaction; existing same-name objects or FK/index conflict can leave partial work. | `users`, `institutions`; unique index requires compatible definitions. | **UNVERIFIED** |
| 4 | `20261018110000_reconcile_prisma_schema` | Creates/reconciles enums, tables/columns, indexes and many FKs; backfills nullable `updatedAt`/`maxScore`; changes `assessments.studentId` nullability/FK; drops `assessments_studentId_idx`; drops default on `credential_email_jobs.updated_at`. No explicit transaction; broadest drift/data-impact surface. | Existing core JEASR tables, enums, relations and compatible partial schema. | **UNVERIFIED** |
| 5 | `20261018130000_login_otp_trusted_devices` | Adds composite users index; creates trusted-device and OTP challenge tables with keys/FKs/indexes (guarded `IF NOT EXISTS`). Existing users key/data must support composite relationship; same-name object definitions still need inspection. | `users(id, institutionId)` and existing OTP field/column assumptions. | **UNVERIFIED** |
| 6 | `20261020120000_ai_quota_costing` | Creates quota policy/history/usage tables, composite unique keys/indexes and FKs to institutions/users/policies. No row backfill; incompatible pre-existing names or FK parent keys block it. | `institutions`; `users(id, institutionId)` unique key; prior quota policy table within migration. | **UNVERIFIED** |
| 7 | `20261021170000_student_document_search` | Alters knowledge document/chunk search columns, creates/replaces normalization function and trigger, updates existing chunk content, creates indexes including trigram index. Data update and extension/index prerequisites need review; no explicit transaction. | Existing `knowledge_documents`, `document_chunks`; required trigram operator class/extension and expected columns. | **UNVERIFIED** |
| 8 | `20261126000000_add_rate_limit_counters` | Creates rate-limit counter table/index with `IF NOT EXISTS`; additive, but existing object shape and permissions unknown. | None beyond target schema/name availability. | **UNVERIFIED** |
| 9 | `20261126010000_harden_lecture_attendance` | Drops lecture passcode default, updates existing lecture rows, adds guarded check logic and unique attendance key. Existing passcodes, null/invalid values, duplicate attendance and concurrent writes require preflight. | Existing `lectures` and `attendance_records` columns. | **UNVERIFIED** |
| 10 | `20261126020000_tenant_query_indexes` | Adds ordinary indexes to lecture, attendance, grade, login-event and enrollment tables. No row mutation; exact table/column presence and index-name/definition conflicts still need checking. | Existing tenant-scoped tables/columns. | **UNVERIFIED** |
| 11 | `20261127000000_add_otp_recovery_proof_foundation` | Creates two conditional NOLOGIN guard roles; attempt, proof, audit tables; 17 indexes; trigger functions/triggers and ACL hardening. No app-row backfill. Table/index creation is not generally guarded and partial/manual conflicts can fail. | `public` schema; migration identity privileges to create roles and DDL; role and same-name object review. | **UNVERIFIED** |
| 12 | `20261127010000_add_otp_send_fencing` | Adds `fencing_generation BIGINT NOT NULL DEFAULT 1`, function and trigger; existing rows receive default 1. Later updates are constrained to monotonic increments. | `otp_send_attempts` from step 11. | **UNVERIFIED** |
| 13 | `20261127020000_add_otp_provider_message_uniqueness` | Adds unique `(provider_account_id, provider_message_id)` index; duplicate non-null pairs block creation. | `otp_send_attempts` from step 11. | **UNVERIFIED** |
| 14 | `20261127030000_add_otp_correlation_token` | Adds nullable correlation token, format check, partial unique index; no backfill. Existing duplicate/invalid non-null tokens or name conflicts block it. | `otp_send_attempts` from step 11. | **UNVERIFIED** |
| 15 | `20261127100000_add_resend_webhook_f12_foundation` | Protected explicit-transaction migration creating dedicated schema/inbox/audit/function/ACL arrangement. It requires pre-staged F-12 ownership/role/grant prerequisites and expects OTP fencing/correlation columns for orchestration. | OTP attempt table plus fencing/correlation fields; F-12 dedicated schema/roles and staged provisioning. | **PROTECTED_NO_AUTHORIZATION** |
| 16 | `20261202000000_add_institution_audit_log` | Creates institution audit table/indexes/FK and case-insensitive unique index for non-null organization email. Duplicate normalized organization emails block the unique index; cascade FK semantics require owner approval/data validation. | Existing `institutions` table and its organization email values. | **UNVERIFIED** |
| 17 | `20261203000000_add_faculty_request_idempotency` | Adds nullable `idempotencyKey`, then unique `(institutionId, idempotencyKey)` index; existing nulls are allowed but duplicate non-null pairs block it. | Existing `faculty_join_requests(institutionId)`. | **UNVERIFIED** |
| 18 | `20261203010000_add_faculty_notification_outbox` | Creates two enums, outbox table, indexes and cascading FKs to institutions/users. Existing enum/table names or invalid FK definitions/ownership are conflicts; no backfill. | `institutions`, `users`. | **UNVERIFIED** |

## Read-only preflight checklist and results

The live SQL checks below were **not completed** because the configured Prisma client failed before returning catalog data. Their result is `UNVERIFIED`, not zero. Queries should return counts/booleans only; do not select or print personal values.

| Migration(s) | Required read-only checks | Result this run |
| --- | --- | --- |
| 171300 | Count `login_events` rows whose `login_type` is outside `code/admin_email/google/password_change`; inspect current check definition. | **UNVERIFIED** |
| 171500 | Count grouped `lower(email)` duplicates restricted to `role='ADMIN'`; inspect all existing email indexes and their predicates. Never return email values. | **UNVERIFIED** |
| 171700 | Inspect target table/columns/index definitions and FK parents; check duplicate non-null `(institutionId, username)` if username already exists. | **UNVERIFIED** |
| 181100 | Compare every target table, column, enum label, default, nullability, index and FK with SQL; count null rows before `SET NOT NULL`; count orphan references for each FK; verify assessment maxScore and affected index/default drift. | **UNVERIFIED** |
| 181300 | Inspect composite parent key and target definitions; check for duplicate `(account_id, device_id_hash)` if table exists and orphan account/institution pairs. | **UNVERIFIED** |
| 201200 | Inspect parent unique keys and FK definitions; count orphan institution/user composite references in any pre-existing target tables. | **UNVERIFIED** |
| 211700 | Verify extension and exact search columns/functions/triggers; count rows requiring normalization and confirm update effects on derived search content without returning content. | **UNVERIFIED** |
| 260000 | Check existing counter table/index definitions, if present. | **UNVERIFIED** |
| 260100 | Count duplicate attendance `(lectureId, studentId)` groups; count passcodes violating the migration's check and inspect null/default behavior. The migration's exact predicates must be used when running the query. | **UNVERIFIED** |
| 260200 | Verify all indexed table/column pairs exist and existing same-name indexes match. | **UNVERIFIED** |
| OTP 270000–270300 | Verify all expected OTP tables, columns, constraints, triggers and roles; count duplicate provider-account/message pairs and correlation tokens; inspect partial objects and migration history. Foundation absent per owner-confirmed prior observation, not re-proven live here. | **UNVERIFIED** |
| 271000 F-12 | Inspect only if separately authorized; validate dedicated schema/owner/roles/grants and OTP prerequisites. No execution or resolution permitted here. | **UNVERIFIED; protected** |
| 1202 | Count duplicate `lower(organizationEmail)` values among non-null values to match writer contract; inspect institution FK and existing audit object. | **UNVERIFIED** |
| 1203 | Count duplicate non-null `(institutionId, idempotencyKey)` groups; inspect column/index definitions. | **UNVERIFIED** |
| 120301 | Inspect enum/table/index/FK definitions and count orphan institution/account values if object already exists. | **UNVERIFIED** |

No affected row counts are asserted in this report. The owner-supplied observation of absent OTP tables/roles is preserved as prior evidence only.

## Dependency graph and ordering

Prisma’s normal pending-migration order is chronological. The source dependency chain and important parent prerequisites are:

```text
existing core schema
  ├─ 171300 login_events check
  ├─ 171500 users email contract
  ├─ 171700 credential queue / users.username
  └─ 181100 broad schema reconciliation
       ├─ 181300 trusted devices + login challenges
       ├─ 201200 AI quota tables (composite users key)
       ├─ 211700 search normalization (knowledge document tables + trigram support)
       ├─ 260000 rate-limit counters
       ├─ 260100 attendance/passcode hardening
       ├─ 260200 tenant indexes
       └─ 270000 OTP proof foundation
            ├─ 270100 fencing
            ├─ 270200 provider-message uniqueness
            ├─ 270300 correlation token
            └─ 271000 F-12 (protected; separate prerequisite provisioning)
  ├─ 1202 institution audit + normalized organization-email uniqueness
  ├─ 1203 faculty request idempotency
  └─ 120301 notification outbox
```

The final three features have direct references to existing institution/user/faculty-request tables; chronological migration ordering still applies even where they do not depend on every preceding feature’s data. F-12 depends specifically on the OTP attempt structure and required later OTP columns, plus its protected provisioning stages.

## Proposed safe execution sequence

1. Take and verify a restorable backup using a method appropriate to the running local PostgreSQL server; record the backup hash and test restore only into a separate disposable local instance. No backup was performed here.
2. From native approved PowerShell, capture current `prisma migrate status` and read-only `_prisma_migrations` history, including failed and rolled-back rows. Reconcile that the 18 expected migrations and order exactly match this report.
3. Run every listed data/schema preflight and resolve each `UNVERIFIED` item. Never deduplicate, rewrite, backfill, drop, or normalize existing data without a separately approved data-repair plan.
4. Obtain owner decision/authorization for destructive or semantics-changing operations: replacing the login-event constraint, dropping the global users email index, dropping the assessment lookup index, assessment nullability/FK change, attendance uniqueness/passcode hardening, normalized organization-email uniqueness, cascade FKs, and the broad reconciliation migration.
5. Handle F-12 as a separate protected task. Its prerequisites, provisioning, exact source, and approval must be reviewed independently. Do not mark it resolved/applied without actual successful execution and schema verification.
6. Only after the full ordered set is authorized, use the normal Prisma migration mechanism once against the confirmed local database, then verify every migration record and resulting catalog definition. Do not manually apply a later migration out of order.
7. Run separately authorized role provisioning for OTP only after the foundation schema is applied and verified; no such role provisioning is included in this plan’s execution.

### Independent migration question

No pending migration is recommended for independent execution. Prisma’s normal deployment processes pending migrations in order. Applying the OTP foundation alone while earlier migrations remain pending would bypass the normal sequence/history; manually executing it or using `migrate resolve` is not recommended. The F-12 position also prevents later migrations from being applied normally until that protected migration is separately decided.

## OTP and F-12 decisions

- OTP order: foundation `270000` → fencing `270100` → provider-message unique index `270200` → correlation token `270300` → F-12 consumes later OTP fields but remains separately protected.
- The OTP identity script `apps/backend/prisma/provisioning/otp-recovery-identities.sql` is not a migration and must be reviewed/executed only after foundation schema verification. It creates dedicated LOGIN identities and narrow object grants; it must not use the `postgres` superuser as either runtime identity. The script does not remediate an existing overprivileged role or validate effective inherited grants.
- No OTP role provisioning, grants, or credential configuration was performed.
- F-12 `20261127100000_add_resend_webhook_f12_foundation` is **PROTECTED_NO_AUTHORIZATION**. It is explicit-transaction SQL, but requires separate owner/role/schema setup and references the OTP `fencing_generation` and `correlation_token`. It blocks later Prisma migrations in chronological deployment order while pending. This report does not propose its execution, resolution, or modification.

## Operations requiring owner approval

- A verified backup and separate restore-validation destination.
- A complete migration execution window for all pending migrations in order.
- Data repair, if any duplicate, orphan, null, invalid-value, or conflicting object checks fail.
- Semantics-changing constraints/index drops or additions identified above.
- Separate F-12 authorization and provisioning plan.
- OTP role provisioning and local secret configuration after the foundation is applied and verified.
- Any decision to deviate from normal Prisma migration order (not recommended by this report).

## Final integrity and limitations

Final verification: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; staged count 0. The only intended repository change from this task is the new preflight report. The status path count before creation was 371; expected after creation is 372. No DB write, migration, role/grant operation, environment/source/schema edit, staging, commit, remote action, or backup occurred.

**Verdict: UNVERIFIED — do not execute pending migrations until native PowerShell read-only catalog/data checks complete and all owner decisions are recorded.**
