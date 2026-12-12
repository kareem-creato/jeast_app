# JEASR Gate 8 — Migration Execution Readiness & Dependency Analysis

**Date:** 2026-12-10  
**Repository:** `C:\jeasr_App\jeasr`  
**Branch / HEAD:** `feature/institution-account-flow` / `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`  
**Mode:** Source and prior-evidence review only. No database connection, SQL execution, migration, provisioning, or source/configuration change occurred.

## 1. Executive verdict

**Verdict: `BLOCKED`**

The database is not ready for the requested full manual-test scope. The last user-supplied Gate 7 catalog results confirm that core tables `users`, `institutions`, `account_codes`, and `login_events` exist, but the following required tables were absent: `auth_otp_challenges`, `rate_limit_counters`, `otp_send_attempts`, `otp_recovery_proofs`, `otp_recovery_audits`, and `notification_outbox`. The same output confirms `users.username` is missing even though the current Prisma model requires it. The current `login_events_type_check` only permits `code` and `admin_email`, while the pending migration expands it for `google` and `password_change`.

Gate 7's migration-history result contains 11 rows and 9 unique migration names. Against the 27 migration directories, 18 names have no completed record; one is the protected F-12 migration. The normal chronological chain therefore reaches F-12 before the R23/R25 migrations. Gate 4/5 evidence also identifies hard startup dependencies on two dedicated OTP database settings, and a privilege-design conflict remains unresolved. No migration should be applied until the protected-chain decision, data/schema preflight, backup, and permission design are separately approved.

This report is **not** a migration authorization and does not claim that any pending migration is safe to execute.

## 2. Evidence boundaries

### Confirmed from source inspected for this report

- 26 public migration directories and their `migration.sql` files were reviewed. The F-12 migration SQL was not opened, executed, or modified.
- `apps/backend/prisma/schema.prisma` was inspected, including mapped tables and the OTP/notification models.
- Auth OTP database services, their module registration, OTP raw-SQL paths, the provisioning artifact, and the NotificationOutbox worker were inspected.
- Git identity and counts were checked before report creation.

### Confirmed by prior user-provided Gate evidence

- PostgreSQL 18.4 local target identity was shown as `jeasr_db`, role `postgres`, loopback `::1`, port `5432`, not in recovery. In the Gate 7 transaction, `transaction_read_only` was `on`.
- Gate 7 returned migration-history rows, table/column catalogs, and constraint definitions. Its index query failed with a syntax error; the transaction then aborted, so trigger, sequence, and database-list queries did not run.
- Gate 6 reported `postgres` as a superuser and the JEASR runtime/OTP roles absent at that inspection. These role facts are historical Gate 6 evidence, not a fresh Gate 8 connection or current privilege verification.
- The Gate 7 read-only snapshot is the evidence for table and column presence below. This report made no database connection and did not refresh that snapshot.

### Not established

- Current live schema, indexes, trigger status, extensions, sequence ownership, grants, role memberships, data conflicts, or backend runtime success.
- Whether the current local configuration has since changed. No `.env` was read.
- Whether a migration that is unrecorded should be applied. Unrecorded status alone is not an execution decision.

## 3. Migration inventory

The repository contains 27 migration directories: 26 public migrations and the one protected F-12 migration. Gate 7 history showed 11 rows but 9 unique names. Each of the two duplicate-name pairs contains one rolled-back attempt and one finished record:

- `20261014120000_update_learning_identity_model_default`: one rolled-back attempt and one finished record.
- `20261017123000_google_auth_columns`: one rolled-back attempt and one finished record. Its finished row has `applied_steps_count = 0`; this proves the history marker, not execution of SQL steps by Prisma.

There were no rows in the supplied output that were both unfinished and not rolled back. The 9 finished names plus 18 names not recorded as finished reconcile to the 27 directories. Of the 18 unrecorded names, 17 are public and one is protected F-12.

| Migration | Source effects and important risk | Gate 7 history / known database reconciliation | Planning category |
|---|---|---|---|
| `20260827173647_add_user_status` | Initial schema: `vector` extension; core enums; institutions, departments, academic levels, users, courses, faculty assignments/requests, enrollment, attendance, grades, assessment, lecture, knowledge, chat, and learning-identity tables; indexes and FKs. Large non-idempotent baseline DDL; no row backfill in the shown SQL. | FINISHED. `users` and `institutions` confirmed present; this does not establish every baseline object. | Already recorded; do not repeat. |
| `20261014120000_update_learning_identity_model_default` | Alters `learning_identity_snapshots.modelUsed` default to `Gemini 3.3`. No row update. | FINISHED; one rolled-back attempt also recorded. | Already recorded; do not repeat. |
| `20261014150000_add_account_identity_emails` | Adds institution organization-email fields and user account/institutional-email fields. Backfills `users.accountCode` for student/faculty rows from stable IDs; adds unique indexes for organization email, account code, and institutional email. The uniqueness assumptions and pre-existing columns/indexes require preflight. | FINISHED. Gate 7 showed the relevant email/account-code columns present; indexes were not successfully inspected. | Already recorded; do not repeat. |
| `20261014170000_knowledge_pdf_sources` | Adds `knowledge_documents.fileData BYTEA` and `document_chunks.pageNumber INTEGER`. No data update. | FINISHED; those tables/columns were not part of the Gate 7 table subset. | Already recorded; do not repeat. |
| `20261015090000_faculty_course_roles` | Adds five faculty-course capability flags and backfills `isCourseLead` for the first assignment in each course, ordered by creation/id. Data changes are intentional and deterministic but alter existing rows. | FINISHED; table-level details were not in Gate 7's inspected subset. | Already recorded; do not repeat. |
| `20261016100000_account_codes_and_login_events` | Adds `users.must_change_password`; creates `account_codes` with checks, FKs, indexes and immutable/disable triggers; creates `login_events` with allowed-type check and indexes. Trigger side effects update account-code rows on user deletion/status change. | FINISHED. Both tables were confirmed present. Gate 7 showed the login type check currently permits only `code` and `admin_email`. | Already recorded; do not repeat. |
| `20261017100000_institution_account_creation` | Adds `users.academic_title`; creates `account_audit_logs` and three indexes. | FINISHED; table not inspected in Gate 7. | Already recorded; do not repeat. |
| `20261017120000_session_token_version` | Adds `users.token_version` and `users.email_verified`, with defaults. Existing rows receive defaults. | FINISHED; both mapped fields were present in the Gate 7 column output (`token_version`, `email_verified`). | Already recorded; do not repeat. |
| `20261017123000_google_auth_columns` | Adds `users.googleId`, `users.avatarUrl`, then creates unique `users_googleId_key`. | FINISHED marker; columns confirmed present. Index definition was not verified because the Gate 7 index query failed. | Already recorded; do not repeat. |
| `20261017130000_login_event_types` | Drops/recreates `login_events_type_check` to allow `code`, `admin_email`, `google`, and `password_change`. No data update; same-name constraint must exist for the DROP. | NOT RECORDED. Existing Gate 7 check is the older two-value definition, a confirmed incompatibility for the newly allowed event values. | `REQUIRED_FOR_MANUAL_TESTING`; preflight constraint and exact current data still needed. |
| `20261017150000_user_personal_email_contract` | Explicit transaction and `ACCESS EXCLUSIVE` lock on `users`; aborts if duplicate case-insensitive ADMIN emails exist; drops `users_email_key`; creates partial unique `lower(email)` for ADMIN only. The intended student/faculty personal-email behavior remains shared/non-unique. A missing drop target or duplicate ADMIN email can stop it. | NOT RECORDED. Gate 7 did not establish index definitions or duplicate counts. | `REQUIRED_FOR_MANUAL_TESTING` for R24/shared-email behavior, plus `OWNER_REVIEW_REQUIRED` for its index/data preconditions. |
| `20261017170000_credential_email_queue` | Creates `credential_email_jobs` with status check, two FKs and two indexes; adds nullable `users.username` and unique `(institutionId, username)`. No explicit wrapping transaction; partial application/name conflict is possible. | NOT RECORDED. `users.username` is **CONFIRMED_MISSING** by Gate 7's complete returned users-column list. Queue table existence was not checked. | `REQUIRED_FOR_FULL_BACKEND`; preflight table/FK/index state before execution. |
| `20261018110000_reconcile_prisma_schema` | Broad reconciliation: creates missing types/tables/columns with mixed guards; adds academic years, submissions, course documents; adds many columns to academic/users/assessment/lecture/attendance/faculty-request tables; backfills null `updatedAt` and `assessments.maxScore`; sets NOT NULL; drops a declared assessment index and assessment FK, changes `studentId` nullability/FK, removes a credential-job default, adds indexes and guarded FKs. This is the broadest drift and data-impact migration. | NOT RECORDED. Most affected tables/columns and all data predicates were not inspected by Gate 7. | `OWNER_REVIEW_REQUIRED`; prerequisite for several later models. No blanket approval implied. |
| `20261018130000_login_otp_trusted_devices` | Adds unique composite `users(id, institutionId)` index; creates `trusted_devices` and `auth_otp_challenges` with composite tenant FKs and indexes, using `IF NOT EXISTS`. Same-name objects may have conflicting definitions despite the guards. | NOT RECORDED. `auth_otp_challenges` was **CONFIRMED_MISSING**. Trusted-device presence was not checked. | `REQUIRED_FOR_MANUAL_TESTING` where OTP login is exercised; dependent on valid user composite key. |
| `20261020120000_ai_quota_costing` | Creates quota policy/history/usage tables, composite indexes/unique keys and tenant/user FKs. No backfill; requires parent unique keys and compatible role enum. | NOT RECORDED; affected tables not checked in Gate 7. | `REQUIRED_FOR_LATER_FEATURES` (AI usage); parent-key and orphan checks first. |
| `20261021170000_student_document_search` | Requires `pg_trgm`; adds search-scope columns and non-null normalized content; defines immutable normalization function and trigger; updates chunks where normalized content is empty or differs from computed value; creates GIN trigram and scope indexes. Data rewrite and extension/function/index prerequisites. | NOT RECORDED; extensions, search columns, functions, trigger and affected-row count not verified. | `REQUIRED_FOR_LATER_FEATURES`; preflight extension and normalization update impact. |
| `20261126000000_add_rate_limit_counters` | Creates `rate_limit_counters` and updated-at index with `IF NOT EXISTS`; existing name with different shape is not repaired. | NOT RECORDED; table **CONFIRMED_MISSING**. | `REQUIRED_FOR_MANUAL_TESTING` for current OTP send/verification rate limits. |
| `20261126010000_harden_lecture_attendance` | Drops static `lectures.currentPasscode` default, changes rows equal to `123456` to generated six-digit values, rejects duplicate non-null `(lectureId, studentId)` groups, then creates unique attendance index. Changes existing passcodes; duplicate groups abort. | NOT RECORDED; attendance rows/duplicates/passcodes were not inspected in Gate 7. | `OWNER_REVIEW_REQUIRED` for passcode/data impact and duplicate preflight; full attendance functionality depends on it. |
| `20261126020000_tenant_query_indexes` | Adds five tenant-scoped indexes to lectures, attendance, grades, login events and enrollments using `IF NOT EXISTS`. No row update; conflicting same-name indexes may be skipped rather than repaired. | NOT RECORDED; target signatures not verified. | `NOT_REQUIRED_YET` for a narrow smoke test; required for the declared performance/index target after signature checks. |
| `20261127000000_add_otp_recovery_proof_foundation` | Conditionally creates two NOLOGIN guard roles; creates `otp_send_attempts`, `otp_recovery_proofs`, `otp_recovery_audits`, indexes, authorization/immutability/append-only triggers and functions; revokes proof/audit DML from PUBLIC and conditionally grants `SELECT` to `jeasr_app_role`. No application-row backfill. Table/index creation is not generally idempotent and migration needs role/DDL/ACL authority. | NOT RECORDED; all three tables **CONFIRMED_MISSING** in Gate 7. Gate 6 reported guard/login roles absent at that time. | `REQUIRED_FOR_OTP` and `OWNER_REVIEW_REQUIRED`; schema, data, role and privilege design must be approved first. |
| `20261127010000_add_otp_send_fencing` | Adds `fencing_generation BIGINT NOT NULL DEFAULT 1`, function and update trigger; existing attempt rows receive generation 1. Replaces same-name trigger if present. | NOT RECORDED; foundation table absent. | `REQUIRED_FOR_OTP`; blocked by foundation. |
| `20261127020000_add_otp_provider_message_uniqueness` | Adds unique `(provider_account_id, provider_message_id)` index; multiple NULL values are allowed, duplicate non-null pairs conflict. | NOT RECORDED; foundation table absent; data uniqueness not checked. | `REQUIRED_FOR_OTP`; blocked by foundation and duplicate preflight if partial data exists. |
| `20261127030000_add_otp_correlation_token` | Adds nullable correlation token, guarded named check constraint, partial unique index for non-null tokens and a column comment. No backfill. Check-name probe is not schema-qualified. | NOT RECORDED; foundation table absent. | `REQUIRED_FOR_OTP`; blocked by foundation and prior OTP sequence. |
| `20261202000000_add_institution_audit_log` | Creates `institution_audit_logs`, indexes and cascading institution FK; creates partial unique `lower(organizationEmail)` index for non-null values. Existing normalized duplicates can block it; cascade semantics affect retention. | NOT RECORDED. Gate 7 did not query the audit table, index, or duplicate organization-email counts. | `REQUIRED_FOR_FULL_BACKEND` for R23 audit/email management; `OWNER_REVIEW_REQUIRED` for data and retention semantics. |
| `20261203000000_add_faculty_request_idempotency` | Adds nullable `faculty_join_requests.idempotencyKey` and unique `(institutionId, idempotencyKey)` index. NULL keys do not collide under normal PostgreSQL unique-index semantics; duplicate non-null pairs do. | NOT RECORDED; request table/column/data were not checked. | `REQUIRED_FOR_MANUAL_TESTING` of R25; preflight same-name objects and non-null duplicate keys. |
| `20261203010000_add_faculty_notification_outbox` | Creates event/status enums, `notification_outbox`, unique idempotency index, due/status and tenant/target indexes, cascading FKs to institutions/users. No backfill; same-name enum/table conflicts fail. | NOT RECORDED; `notification_outbox` **CONFIRMED_MISSING**. | `REQUIRED_FOR_NOTIFICATION_OUTBOX` and faculty lifecycle tests. |

### Protected F-12 row — not source-reviewed here

`20261127100000_add_resend_webhook_f12_foundation` is **PROTECTED_NOT_INSPECTED**. It is not included in the 26-file SQL review. Prior Gate 5/7 planning evidence states that it depends on the OTP attempt/fencing/correlation objects and protected provisioning prerequisites, and that its pending chronological position blocks the three later migrations from normal ordered deployment. This is carried forward as prior evidence, not freshly verified from its SQL. No implementation or execution recommendation is made for F-12.

## 4. Prisma schema and database reconciliation

| Object/requirement | Schema expectation | Gate 7 evidence | Classification |
|---|---|---|---|
| `institutions`, `users` | Core tenant and identity models | Both tables present; their reported PK/FK/check/not-null constraints were validated in catalog output. | `CONFIRMED_PRESENT` (for table existence and returned constraints only) |
| `account_codes`, `login_events` | Mapped Prisma models with indexes/FKs | Both tables present; columns and constraints were returned. | `CONFIRMED_PRESENT` (returned objects only) |
| `users.username` | Nullable field with unique `(institutionId, username)` in Prisma | Missing from the returned complete `users` column list. | `CONFIRMED_MISSING` |
| `login_events.login_type` check | Migration expands accepted values to `google`, `password_change` in addition to current values | Actual check was reported as only `code`, `admin_email`. | `CONFLICT` with current backend event types until reconciled |
| `auth_otp_challenges` | Prisma model and login OTP persistence | Gate 7 table check says absent. | `CONFIRMED_MISSING` |
| `rate_limit_counters` | Prisma model/raw SQL OTP counters | Gate 7 table check says absent. | `CONFIRMED_MISSING` |
| `otp_send_attempts`, `otp_recovery_proofs`, `otp_recovery_audits` | Prisma models/raw SQL OTP lifecycle and proof/recovery | Gate 7 table check says all absent. | `CONFIRMED_MISSING` |
| `notification_outbox` | Prisma model and active notification worker | Gate 7 table check says absent. | `CONFIRMED_MISSING` |
| `trusted_devices`, `credential_email_jobs`, `institution_audit_logs`, `faculty_join_requests` | Declared models and/or service dependencies | Not included in the Gate 7 existence check. | `NOT_VERIFIED` |
| `users.googleId`, `users.avatarUrl`, `token_version`, `email_verified`, account/institutional email fields, `academic_title` | Declared/mapped user fields | Present in the Gate 7 column output. | `CONFIRMED_PRESENT` for columns only |
| `users.email` uniqueness | Prisma declares a non-unique index; student/faculty personal email can be shared. | Gate 7 constraints show NOT NULL but the index query failed. A unique index is not ruled out by the constraints query alone. | `NOT_VERIFIED` at database-index level; do not assume email uniqueness or add one |
| `users` has legacy `emailVerified` plus mapped `email_verified` | Prisma maps `emailVerified` to `email_verified`; no separate camel-case database column is declared. | Gate 7 column output included both `emailVerified` and `email_verified`. | Extra legacy column observed; impact not established, likely schema drift requiring review |
| Google unique index and all other expected indexes | Prisma declares unique/index definitions for Google ID, user identity, login, tenant and outbox tables. | Gate 7 index query was malformed and the transaction aborted before later checks. | `NOT_VERIFIED`; no index absence or match may be inferred |
| `vector`, `pg_trgm`, normalization functions/triggers, OTP triggers/sequences | Required by datasource/migrations and raw SQL paths | No successful Gate 7 catalog result for these objects. | `NOT_VERIFIED` |

The Gate 7 column and constraint outputs covered only existing tables from its target subset. They do not prove the remainder of the 1,051-line Prisma schema is present. In particular, no conclusion is made here about every course, assessment, faculty, search, attendance, or AI table.

## 5. Dependency graph and ordered execution considerations

```text
20260827173647 base schema [FINISHED]
  ├─ 20261014* email / learning / knowledge additions [FINISHED]
  ├─ 20261015* faculty-course flags [FINISHED]
  ├─ 20261016* account codes + login events [FINISHED]
  ├─ 20261017* account/audit, token, Google [FINISHED]
  └─ pending chronological chain:
       171300 login-event check
       → 171500 personal-email contract
       → 171700 credential queue + username
       → 181100 broad schema reconciliation
       → 181300 trusted devices + auth OTP challenges
       → 201200 AI quota
       → 211700 search normalization
       → 260000 rate-limit counters
       → 260100 attendance/passcode hardening
       → 260200 tenant indexes
       → 270000 OTP proof foundation
       → 270100 fencing
       → 270200 provider-message uniqueness
       → 270300 correlation token
       → 271000 F-12 [PROTECTED; unresolved]
       → 20261202000000 R23 institution audit
       → 20261203000000 R25 idempotency
       → 20261203010000 R25 notification outbox
```

This is the repository's chronological order, not a recommendation to run every migration. The OTP chain has direct table/function dependencies: foundation → fencing → provider uniqueness → correlation. The three R23/R25 migrations occur after protected F-12. Do not skip F-12 with manual SQL or `migrate resolve`; the normal ordered migration flow cannot reach the final three while F-12 remains pending. No independent migration execution is proposed.

## 6. Readiness categories and scope

| Scope | Migration(s) | Reason / condition |
|---|---|---|
| Manual auth/login tests | `171300`, `171500`, `181300`, `260000` | Current login-event check is too narrow; R24 shared-email contract is pending; OTP challenge and rate-limit tables are absent. All require ordered migration and preflight. |
| Full backend/auth account flows | `171700`, `181100`, `260100` | Username/credential queue, broad schema reconciliation, and attendance behavior are current-source requirements. Data/null/FK/duplicate checks and owner approval remain. |
| OTP proof/recovery | `270000`–`270300` | Required OTP tables are missing; roles and grants require separate review/provisioning; Runtime/OTP grants have an unresolved conflict. |
| Notification outbox | `20261203010000` | Outbox table is confirmed absent and worker is active. The later position is blocked by protected F-12. |
| R23 audit/email lifecycle | `20261202000000` | Migration is pending and after protected F-12; normalized organization-email duplicates and cascade retention require preflight/owner review. |
| R25 idempotent faculty applications | `20261203000000` | Migration is pending and after protected F-12; request-table and idempotency state were not verified. |
| Later feature scope | `201200`, `211700` | AI quota and document search; not needed for a narrow account/auth smoke test, but required for those feature paths. |
| Performance only | `260200` | Index-only optimization; not proof of functional correctness. Existing index signatures still need checking. |
| Owner review/data risk | `181100`, `260100`, `270000`, `20261202000000`, protected F-12 | Broad changes, data rewrites/constraints, role/ACL operations, retention/uniqueness, or protected migration boundary. |

These categories describe feature relevance, not an instruction to apply migrations. The target for “manual testing” must first be narrowed to exact flows; a full-backend manual test target requires substantially more of the schema than a health endpoint.

## 7. PostgreSQL role and privilege matrix

Current role presence/attributes were **not** refreshed in Gate 8. The last Gate 6 evidence reported `postgres` as superuser and JEASR runtime/OTP roles absent. The local successful identity query used `postgres`; this is not a least-privilege runtime design and should not be taken as proof of current grants. Migration role and test role existence remain unknown.

| Role | Minimum intended capabilities from source | Explicit exclusions / unresolved issues | Evidence status |
|---|---|---|---|
| Runtime application | CRUD only for active application tables; raw OTP send lifecycle requires SELECT/INSERT/UPDATE on `otp_send_attempts`; `OtpRateLimits` requires SELECT/INSERT/UPDATE/DELETE on `rate_limit_counters`; normal application operations include CRUD on `auth_otp_challenges`, `account_codes`, `login_events`, and the outbox. UUID IDs are caller-generated; no serial sequence privilege was identified for these specific OTP objects. | No superuser, role/database creation, schema ownership, or broad DDL. Runtime must not ingest proofs, consume proofs, or write recovery audits. The OTP foundation conditionally grants `SELECT` on proof/audit to `jeasr_app_role`, conflicting with a strict no-read boundary; additionally the provisioning script does not grant Runtime `otp_send_attempts` writes although the active send lifecycle uses the normal Prisma client. Resolve both before provisioning. | Intended capabilities derived from source; actual grants/effective access unknown. |
| OTP proof ingest login | `USAGE` on `public`; membership in `jeasr_otp_proof_ingestor`; SELECT/UPDATE on attempts for the locked lookup; INSERT on proofs. Trigger authorization also checks the transaction-local setting and guard-role membership. | No recovery audit or proof-update permissions; no normal app role membership; no superuser/DDL. | Exact source grants in `otp-recovery-identities.sql`; actual role/grants not current-verified. |
| OTP recovery execution login | `USAGE` on `public`; membership in `jeasr_otp_recovery_operator`; SELECT/UPDATE on attempts and proofs; INSERT on audits. SELECT+UPDATE supports `FOR UPDATE`; trigger checks authorization and membership. | No delete, audit update, proof ingestion, normal app role membership, superuser, or DDL. | Exact source grants; actual role/grants not current-verified. |
| Migration operator | Separate one-time operator with only the DDL/extension/role/ACL capabilities needed for the specifically approved ordered migrations. OTP foundation conditionally creates guard roles and executes REVOKE/GRANT; `181100` changes broad schema objects. | Must not be the everyday runtime identity. Exact privileges depend on the approved batch and extension/role ownership model. No current migration role identified/verified. | Design only; no role or membership proof. |
| Test database role | Separate disposable local test database and credentials; test runner needs the schema/data privileges its test setup explicitly uses, with test-only DDL/migrations isolated from development/production data. | Do not reuse production or app-superuser credentials; do not run destructive test setup against `jeasr_db`. No test role/database was inspected or verified. | Required boundary; actual setup unknown. |

The provisioning SQL supplies UUIDs from application code and has no sequence grants for the OTP tables. It creates two LOGIN roles and grants them only their guard memberships plus the table privileges above; the foundation migration creates NOLOGIN guard roles. The script does not prove that existing roles have safe attributes or that inherited/PUBLIC grants are absent.

## 8. Backend startup and OTP/outbox blockers

### Startup configuration

`apps/backend/prisma/schema.prisma` obtains the ordinary client from `DATABASE_URL`. `AuthModule` registers `OtpProofIngestionPrismaService` and `OtpRecoveryExecutionPrismaService`. In `otp-recovery-database.service.ts`, each provider calls `requireDedicatedDatabaseUrl()` with no fallback to `DATABASE_URL`, and each `onModuleInit()` calls `$connect()`. Therefore both `OTP_PROOF_INGEST_DATABASE_URL` and `OTP_RECOVERY_EXECUTION_DATABASE_URL` are hard startup requirements in the current design, even if the corresponding operation is never invoked. The prior owner-provided startup error confirms the ingest URL was missing; the recovery URL is also required by the source.

Gate 4/5 source search found no production call site for `ingestAuthenticatedEvidence()` or `recover()` outside their service implementation; the providers are registered and the operations exist, but no active production consumer was found. This is source-search evidence, not runtime proof. Whether eager connection to both clients is an intentional hard dependency is a separate architecture decision; this report does not propose changing it.

### OTP send lifecycle

The ordinary OTP send path uses the main `PrismaService`: the send lifecycle inserts and updates `otp_send_attempts`; `OtpRateLimits` performs `INSERT ... ON CONFLICT`, SELECT, UPDATE, and DELETE against `rate_limit_counters`; login OTP uses `auth_otp_challenges`. The first two tables and challenge table are confirmed missing in Gate 7. Thus setting the dedicated URLs alone does not make OTP sending usable.

### Notification outbox

`NotificationOutboxService` is registered in `InstitutionAdminModule`, starts a periodic worker on module init outside tests, claims rows with `findMany`/`updateMany`, sends via the email service, and records sent/retry/failure state. The worker uses the normal Prisma client. `notification_outbox` is confirmed absent in Gate 7. Existing faculty lifecycle transactions that write an outbox event therefore cannot be considered test-ready until the table exists. No real email/provider operation was performed or authorized.

## 9. Manual-testing prerequisites and risks

Before any controlled local migration window:

1. Define exact manual-test flows and their required tables/features; do not use “all backend” as an unspecified target.
2. Take a verified restorable local backup and validate restoration only into a separate disposable local instance.
3. Complete read-only data/catalog preflight for all pending public migrations, including duplicate ADMIN emails, expected `users_email_key` presence, exact `username`/credential queue state, broad reconciliation null/FK/index/default conditions, extension/function/search preconditions, attendance duplicate/passcode predicates, OTP uniqueness and partial-object definitions, normalized organization-email duplicates, faculty idempotency duplicates, and outbox FK/enum/index conflicts.
4. Obtain owner decisions for the broad reconciliation, passcode rewrite and attendance uniqueness, email/organization uniqueness, cascade retention, OTP roles/ACLs, and the protected F-12 migration. Do not repair rows without a separate data plan.
5. Resolve the OTP permission design conflict: ordinary Runtime must write `otp_send_attempts`, while proof/audit read access granted to the runtime role conflicts with the intended isolation. Verify effective privileges in a fresh read-only Gate 6-style check before any role provisioning.
6. Separately provision least-privilege Runtime and OTP identities only after the relevant tables and trigger guards are reviewed. Configure dedicated local settings out-of-band; never substitute the main URL for either dedicated setting.
7. Use normal Prisma migration ordering only after authorization. Because F-12 is pending and protected, do not start a deployment that will reach it until the owner has made a separate decision. Do not manually apply later R23/R25 migrations or mark them applied to bypass it.
8. After any separately authorized migration phase, inspect migration history and catalog definitions again, then run tests/manual flows against the local target. No such actions occurred here.

### Schema and data risks requiring special attention

- `181100` updates nullable timestamps and `assessments.maxScore`, sets NOT NULL, changes assessment relationship/nullability, and drops an index/default. Existing values and drift must be examined first.
- `171500` holds an ACCESS EXCLUSIVE lock and can stop on duplicate ADMIN emails or an absent expected index. Its design must preserve shared student/faculty personal email behavior; no global `User.email` uniqueness is proposed.
- `260100` changes existing `123456` lecture passcodes and refuses duplicate lecture/student attendance pairs. No affected-row count was collected.
- `211700` updates derived normalized content and needs `pg_trgm` support; affected rows and extension state are unknown.
- `270000` creates roles, functions, triggers, tables and changes ACLs; it is not safe to infer clean state from missing tables alone.
- `20261202000000` adds normalized organization-email uniqueness and a cascading FK; uniqueness and retention effects require explicit preflight/decision.
- All `IF NOT EXISTS`/name-guarded DDL still needs definition checks: PostgreSQL may silently leave an incompatible same-name object untouched.

## 10. Exact next authorized action

The next action should be **read-only completion of the migration-specific catalog/data preflight**, followed by an explicit owner decision on F-12 and the OTP privilege conflict. The next write-capable action, if any, must be a separately authorized local migration plan with a verified backup and a narrowed test scope. No migration, `migrate resolve`, provisioning, role change, or backend startup is authorized by this Gate 8 report.

## 11. Integrity and limitations

Pre-report Git checkpoint: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; 375 status entries, 190 tracked modified, 185 untracked, 0 staged, 0 deleted, 0 renamed. The requested report path did not exist before this task.

Because the deliverable is a new repository file, its creation necessarily adds one untracked status entry. Therefore a literal final requirement that status remain 375 while also creating this report is impossible. The expected final state is 376 status entries, 190 tracked modified, 186 untracked, 0 staged, 0 deleted, and 0 renamed. This report is the only file this task is authorized to add. No database connection, SQL, migration, provisioning, source/schema/environment edit, Git staging, commit, or remote operation occurred.

The F-12 SQL was not opened. Index/trigger/sequence definitions and present-day role grants remain unverified because Gate 7's catalog transaction aborted after the index syntax error and no database connection was made for Gate 8.
