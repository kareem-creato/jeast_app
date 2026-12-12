# JEASR Gate 9 — Comprehensive Read-Only Preflight

**Date:** 2026-12-10  
**Repository:** `C:\jeasr_App\jeasr`  
**Branch / HEAD:** `feature/institution-account-flow` / `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`  
**Mode:** Read-only source and prior-evidence consolidation. No database connection, SQL execution, migration, provisioning, backend startup, or application/source/schema/environment edit occurred in this Gate 9 run.

## 1. Executive verdict

**Verdict: `PARTIALLY_COMPLETED`**

Prior user-provided Gate 7 catalogs establish several concrete blockers: `users.username` is absent; the current `login_events_type_check` permits only `code` and `admin_email`; `auth_otp_challenges`, `rate_limit_counters`, all three OTP proof tables, and `notification_outbox` were absent. Source inspection confirms these objects are used by current login, OTP, faculty application/approval, and notification paths. The last recorded migration history has 11 rows and 9 unique finished names; 18 of the 27 repository migrations are not recorded as finished, including protected F-12 and the later R23/R25 migrations.

The broad Gate 9 catalog/data/privilege sweep did **not** run against PostgreSQL. Gate 7's previous index query failed and aborted the transaction before triggers, sequences, and other later queries. Consequently current indexes, all 38 model tables beyond the subset examined, migration-specific duplicate/orphan/null counts, effective roles/grants, and extensions remain unverified. Do not treat any such missing evidence as zero or as a safe-to-migrate result.

This completes the source/evidence consolidation phase and identifies a bounded remediation roadmap. It does not clear the database for migration or manual application testing. No write-capable remediation batch is presently proven safe.

## 2. Evidence boundaries

### Repository/source evidence reviewed

- `apps/backend/prisma/schema.prisma` (38 Prisma models, current mapped fields/indexes/relations).
- The 26 public migration SQL files, previously source-reviewed and inventoried in Gate 8. F-12 SQL was not opened or inspected in Gate 9.
- OTP send/rate-limit/recovery service source, `AuthModule`, AuthService and InstitutionAdminService call sites, notification outbox worker, and the OTP provisioning SQL.
- Existing Gate 8 readiness report and the user-provided Gate 6, Gate 7, and Gate 7.1 evidence.

### Prior live database evidence carried forward (not refreshed in Gate 9)

- Identity shown in prior user-run read-only session: `jeasr_db`, PostgreSQL 18.4, role `postgres`, address `::1`, port `5432`, `pg_is_in_recovery() = false`; Gate 7 transaction showed `transaction_read_only = on` and was rolled back.
- `_prisma_migrations`: 11 rows, 9 unique migration names. Two names each had a rolled-back row and a finished row; one finished Google Auth row had `applied_steps_count = 0`.
- Confirmed existing in the checked table subset: `users`, `institutions`, `account_codes`, `login_events`.
- Confirmed missing in that subset: `auth_otp_challenges`, `rate_limit_counters`, `otp_send_attempts`, `otp_recovery_proofs`, `otp_recovery_audits`, `notification_outbox`.
- `users.username` was absent from the returned users column list. `login_events_type_check` was validated and limited to `code` and `admin_email`.
- Prior Gate 6 reported the JEASR runtime/OTP roles absent and the session role `postgres` superuser. Those role results are historical and not present-day verification.

### Not established by Gate 9

- No fresh database identity or current role/privilege confirmation.
- No complete table/index/constraint/function/trigger/sequence/extension reconciliation.
- No migration-specific data preflight counts.
- No backend startup or user-flow execution.
- No proof that the application configuration currently has any particular environment value; `.env` was not read.
- No conclusion that an unrecorded migration should be applied.

## 3. Full Prisma model inventory and database reconciliation

`schema.prisma` declares 38 models. Gate 7 inspected only ten named tables; it did not perform the comprehensive all-model catalog scan requested here.

| Prisma model/table | Gate 7 evidence | Status |
|---|---|---|
| `Institution` / `institutions` | Table and returned columns/constraints present. | `CONFIRMED_PRESENT` for those returned objects only |
| `User` / `users` | Table and returned columns/constraints present; `username` absent; an extra `emailVerified` column appeared beside mapped `email_verified`. | `PARTIALLY_PRESENT`; username `CONFIRMED_MISSING`; extra-column impact unresolved |
| `AccountCode` / `account_codes` | Table, columns, constraints present. Index signatures not returned. | `PARTIALLY_PRESENT` |
| `LoginEvent` / `login_events` | Table, columns, constraints present; validated type check has only `code` and `admin_email`. | `CONFLICT` with current `google` / `password_change` event use |
| `InstitutionAuditLog` / `institution_audit_logs` | Not checked in Gate 7 table subset. | `NOT_VERIFIED` |
| `AccountAuditLog` / `account_audit_logs` | Not checked. | `NOT_VERIFIED` |
| `CredentialEmailJob` / `credential_email_jobs` | Not checked. | `NOT_VERIFIED` |
| `TrustedDevice` / `trusted_devices` | Not checked. | `NOT_VERIFIED` |
| `AuthOtpChallenge` / `auth_otp_challenges` | Gate 7 reports table absent. | `CONFIRMED_MISSING` |
| `AcademicYear` / `academic_years` | Not checked. | `NOT_VERIFIED` |
| `Department` / `departments` | Not checked. | `NOT_VERIFIED` |
| `AcademicLevel` / `academic_levels` | Not checked. | `NOT_VERIFIED` |
| `Course` / `courses` | Not checked. | `NOT_VERIFIED` |
| `FacultyDepartment` / `faculty_departments` | Not checked. | `NOT_VERIFIED` |
| `FacultyAcademicLevel` / `faculty_academic_levels` | Not checked. | `NOT_VERIFIED` |
| `FacultyCourse` / `faculty_courses` | Not checked. | `NOT_VERIFIED` |
| `FacultyJoinRequest` / `faculty_join_requests` | Not checked. | `NOT_VERIFIED` |
| `NotificationOutbox` / `notification_outbox` | Gate 7 reports table absent. | `CONFIRMED_MISSING` |
| `Enrollment` / `enrollments` | Not checked. | `NOT_VERIFIED` |
| `AttendanceRecord` / `attendance_records` | Not checked. | `NOT_VERIFIED` |
| `Grade` / `grades` | Not checked. | `NOT_VERIFIED` |
| `Assessment` / `assessments` | Not checked. | `NOT_VERIFIED` |
| `Submission` / `submissions` | Not checked. | `NOT_VERIFIED` |
| `Lecture` / `lectures` | Not checked. | `NOT_VERIFIED` |
| `LectureEngagement` / `lecture_engagements` | Not checked. | `NOT_VERIFIED` |
| `CourseDocument` / `course_documents` | Not checked. | `NOT_VERIFIED` |
| `KnowledgeDocument` / `knowledge_documents` | Not checked. | `NOT_VERIFIED` |
| `DocumentChunk` / `document_chunks` | Not checked. | `NOT_VERIFIED` |
| `ChatSession` / `chat_sessions` | Not checked. | `NOT_VERIFIED` |
| `ChatMessage` / `chat_messages` | Not checked. | `NOT_VERIFIED` |
| `AiQuotaPolicy` / `ai_quota_policies` | Not checked. | `NOT_VERIFIED` |
| `AiQuotaPolicyHistory` / `ai_quota_policy_history` | Not checked. | `NOT_VERIFIED` |
| `AiUsageRecord` / `ai_usage_records` | Not checked. | `NOT_VERIFIED` |
| `LearningIdentitySnapshot` / `learning_identity_snapshots` | Not checked. | `NOT_VERIFIED` |
| `RateLimitCounter` / `rate_limit_counters` | Gate 7 reports table absent. | `CONFIRMED_MISSING` |
| `OtpSendAttempt` / `otp_send_attempts` | Gate 7 reports table absent. | `CONFIRMED_MISSING` |
| `OtpRecoveryProof` / `otp_recovery_proofs` | Gate 7 reports table absent. | `CONFIRMED_MISSING` |
| `OtpRecoveryAudit` / `otp_recovery_audits` | Gate 7 reports table absent. | `CONFIRMED_MISSING` |

### Key schema details

- Prisma `User.email` is non-unique and has an ordinary index; the model does **not** declare `@unique` on personal email. Student/faculty personal emails can therefore be shared by the intended model. The database index query failed in Gate 7, so a pre-existing unique email index in the live database was not ruled out.
- `institutionalEmail`, `accountCode`, and `googleId` are unique in Prisma; the Gate 7 index query did not complete, so their live index signatures are not proven.
- The schema expects `users.username` and a unique `(institutionId, username)` key; the column itself was confirmed missing. No live index definition was verified.
- The current database output showed both `emailVerified` and `email_verified`, while Prisma maps the declared property to `email_verified`. The extra column is confirmed in the returned column list; its origin/use is unknown.
- Gate 7 did show validated core PK/FK/check/not-null constraints for the returned rows, including `users` institution/department/academic-level relations and `account_codes`/`login_events` constraints. This is not an all-schema relationship validation.
- Tenant composite constraints/indexes for trusted devices, challenges, AI records, and other tables were not verified.

## 4. Indexes, triggers, functions, sequences, and extensions

| Area | Source expectation | Database evidence/result |
|---|---|---|
| Google Auth | `users.googleId` unique index (`users_googleId_key`) | `googleId` and `avatarUrl` columns exist; index definition not verified because the Gate 7 index query failed. |
| Shared personal email | No unique personal `User.email` constraint in Prisma; pending migration changes the global uniqueness contract to ADMIN-only case-insensitive uniqueness. | Index catalog query failed; current database uniqueness behavior remains `NOT_VERIFIED`. Do not add personal-email uniqueness. |
| Tenant and core indexes | Prisma declares indexes on user institution/email/department/academic level, account codes, login events and mapped tenant paths. | Index names, key order, expressions, predicates, valid/ready status not verified. |
| OTP and outbox indexes | OTP partial/unique indexes and outbox idempotency/due indexes are declared in source/migrations. | Required OTP/outbox tables were reported absent; indexes cannot be confirmed. Outbox indexes not inspected in live catalogs. |
| Triggers/functions | Source migrations define account-code mutation and user-status triggers, Arabic document normalization function/trigger, and OTP immutability/authorization/fencing triggers. | No complete live trigger/function inventory. OTP target tables are absent in prior Gate 7 snapshot; all other enabled states and function existence are `NOT_VERIFIED`. |
| Sequences/identity | Relevant models primarily use text/UUID IDs generated by Prisma or application code; no serial sequence was identified for OTP rows. | Gate 7 sequence query was never executed after transaction abort. Actual owned or default-referenced sequences remain `NOT_VERIFIED`. |
| Extensions | Base migration uses `vector`; student document search migration requires `pg_trgm`. | No extension catalog result. Installed/available/version state `NOT_VERIFIED`. Do not install or create extensions in this phase. |

The Gate 7 error occurred at the malformed index-query text; subsequent statements were rejected because the transaction was aborted. The prior `ROLLBACK` ended that transaction. Those refused statements must not be interpreted as empty catalogs or zero results.

## 5. Data preflight

No Gate 9 data-count query ran. The statuses below preserve that limitation; no data values or personal information were read.

| Condition | Result | Migration relevance |
|---|---|---|
| Duplicate case-insensitive ADMIN `users.email` values | `NOT_VERIFIED` | `20261017150000_user_personal_email_contract` aborts if any exist. |
| Duplicate normalized non-null institution organization emails | `NOT_VERIFIED` | Can block `20261202000000_add_institution_audit_log` partial unique index. |
| `users.username` conflicts | Column `username` was `CONFIRMED_MISSING`; no username-value duplicate count is applicable to that absent column. Same-name index/object state remains `NOT_VERIFIED`. | `20261017170000_credential_email_queue` adds the column and tenant unique index. |
| Orphaned FK rows across all affected parent/child relations | `NOT_VERIFIED` | Needed before `181100` and later FK migrations. |
| Duplicate `(institutionId, idempotencyKey)` faculty requests | `NOT_VERIFIED` | `faculty_join_requests` and pre-existing key state were not inspected. NULL keys do not violate the target ordinary unique index. |
| Duplicate non-null `(lectureId, studentId)` attendance pairs | `NOT_VERIFIED` | `20261126010000_harden_lecture_attendance` refuses duplicates for non-null lecture IDs. |
| Lecture passcodes matching migration update predicate `currentPasscode = '123456'` | `NOT_VERIFIED` count | Migration changes matching existing rows; scope and operator impact unknown. |
| OTP provider-account/message duplicates and correlation-token conflicts | `NOT_VERIFIED`; relevant OTP tables were previously absent in `public`. | OTP unique-index/check preconditions; inspect again if partial objects are found. |
| NULLs in columns made NOT NULL / data backfills in `181100` | `NOT_VERIFIED` | Includes updated timestamps and assessment maxScore, plus orphan checks before FKs. |
| Rows whose normalized document content is empty or differs from recomputation | `NOT_VERIFIED` count | `20261021170000_student_document_search` updates derived content. |
| Login event values outside the present check | Existing validated check permits only `code` and `admin_email`; no values were selected/count-queried. | Existing check itself is narrower than current source event types; pending migration replaces it. |
| Conflicting same-name tables/indexes/constraints/functions/triggers | `NOT_VERIFIED` except named table absences above | `IF NOT EXISTS` and name-only guards do not establish definition compatibility. |

## 6. Roles and effective privileges

### Prior evidence

Gate 6 user-provided output reported the inspection session role `postgres` as `SUPERUSER`, `CREATEDB`, `CREATEROLE`, `BYPASSRLS`, and LOGIN. The `jeasr_app_role`, `jeasr_app_login`, OTP guard roles, and OTP login identities were reported absent then. Gate 6 effective checks under `postgres` do not demonstrate least-privilege Runtime capability because it is superuser. Gate 9 did not refresh role existence, membership, ACLs, PUBLIC grants, ownership, or effective privileges.

### Intended role matrix (source-derived, not current grants)

| Role | Required operations | Must not receive | Current evidence |
|---|---|---|---|
| Runtime application | Normal CRUD for only active app tables. OTP send uses the main `PrismaService` to write `otp_send_attempts`; `OtpRateLimits` needs read/insert/update/delete on `rate_limit_counters`; OTP login needs CRUD on `auth_otp_challenges`; faculty lifecycle/outbox requires select/update/insert on `notification_outbox`; business flows require relevant account/login tables. | Superuser, role/database creation, schema ownership, broad DDL, proof ingestion/recovery/audit writes. | Effective privileges not currently verified. Last identity evidence used `postgres`, which is not acceptable as a least-privilege design. |
| OTP proof-ingest login | `USAGE` on public; membership in `jeasr_otp_proof_ingestor`; SELECT/UPDATE attempts for locked lookup; INSERT proofs. | Normal app role membership; recovery/audit write; superuser/DDL. | Provisioning source defines this; role presence/grants not refreshed. |
| OTP recovery-execution login | `USAGE` on public; membership in `jeasr_otp_recovery_operator`; SELECT/UPDATE attempts/proofs; INSERT audits. | Proof ingestion, audit update/delete, normal app role membership, superuser/DDL. | Provisioning source defines this; role presence/grants not refreshed. |
| Migration operator | Separate temporary/controlled DDL operator for approved migrations; OTP foundation also creates guard roles and applies limited ACL changes. Extension/role privilege requirements depend on chosen installation ownership. | Everyday application login. | No migration-role existence or current grants verified. |
| Test database role | Isolated disposable test DB; privileges needed by its own schema setup and test operations. | Production/live credentials or use of `jeasr_db` for destructive test setup. | No test role or test database verified. |

### Confirmed source-level privilege conflict

The OTP foundation migration conditionally revokes Runtime-role proof/audit DML but grants that role `SELECT` on `otp_recovery_proofs` and `otp_recovery_audits`. This conflicts with the stricter desired boundary that ordinary Runtime cannot read proof/audit contents. Separately, the provisioning artifact grants the ingest and recovery identities the documented narrow operations but does not grant the normal Runtime identity the INSERT/UPDATE it needs for active OTP send attempts. The source uses normal `PrismaService` for the OTP send lifecycle. These are design/permission decisions; no grants should be improvised.

## 7. Migration reconciliation — all 26 public migrations

The migration-history snapshot has 11 rows / 9 distinct names. The first 9 names below have finished records; the other 17 public migrations have no finished record. The 18th unrecorded repository migration is protected F-12 and is deliberately not source-inspected. “Finished” is a history result, not full schema match proof.

| Migration | History | Gate evidence / required function | Gate 9 status |
|---|---|---|---|
| `20260827173647_add_user_status` | FINISHED | Only a subset of initial tables checked. | `PARTIALLY_PRESENT` |
| `20261014120000_update_learning_identity_model_default` | FINISHED + rolled-back attempt | Learning snapshot/default not checked. | `PARTIALLY_PRESENT` |
| `20261014150000_add_account_identity_emails` | FINISHED | Relevant user/institution columns present; indexes unverified. | `PARTIALLY_PRESENT` |
| `20261014170000_knowledge_pdf_sources` | FINISHED | Target columns/tables not checked. | `PARTIALLY_PRESENT` |
| `20261015090000_faculty_course_roles` | FINISHED | Target table/flags not checked. | `PARTIALLY_PRESENT` |
| `20261016100000_account_codes_and_login_events` | FINISHED | Both tables and returned constraints present; indexes/triggers not comprehensively checked. | `PARTIALLY_PRESENT` |
| `20261017100000_institution_account_creation` | FINISHED | `academic_title` present; audit table not checked. | `PARTIALLY_PRESENT` |
| `20261017120000_session_token_version` | FINISHED | `token_version` and `email_verified` columns present. | `PARTIALLY_PRESENT` |
| `20261017123000_google_auth_columns` | FINISHED (steps 0) + rolled-back attempt | Google columns present; unique index unverified. | `PARTIALLY_PRESENT` |
| `20261017130000_login_event_types` | NOT RECORDED | Current validated check is narrower than source requirement. | `FINISHED_BUT_SCHEMA_MISMATCH` is not applicable to history; `NOT_RECORDED_AND_REQUIRED`, current schema conflict confirmed |
| `20261017150000_user_personal_email_contract` | NOT RECORDED | Required for shared personal-email contract; duplicate ADMIN emails and `users_email_key` presence unknown. | `NOT_RECORDED_AND_REQUIRED`; `OWNER_REVIEW_REQUIRED` preflight |
| `20261017170000_credential_email_queue` | NOT RECORDED | `users.username` confirmed missing; queue table not checked. | `NOT_RECORDED_AND_REQUIRED` |
| `20261018110000_reconcile_prisma_schema` | NOT RECORDED | Broad schema/data changes not preflighted. | `OWNER_REVIEW_REQUIRED` |
| `20261018130000_login_otp_trusted_devices` | NOT RECORDED | `auth_otp_challenges` confirmed missing; trusted devices and composite index unverified. | `NOT_RECORDED_AND_REQUIRED` for login OTP |
| `20261020120000_ai_quota_costing` | NOT RECORDED | AI tables/parent keys not checked. | `NOT_RECORDED_BUT_NOT_REQUIRED_YET` for narrow manual auth tests |
| `20261021170000_student_document_search` | NOT RECORDED | Extensions/search objects/data effects not checked. | `NOT_RECORDED_BUT_NOT_REQUIRED_YET` unless testing document search |
| `20261126000000_add_rate_limit_counters` | NOT RECORDED | Counter table confirmed missing; OTP rate-limit source uses it. | `NOT_RECORDED_AND_REQUIRED` for OTP paths |
| `20261126010000_harden_lecture_attendance` | NOT RECORDED | Attendance duplicates and passcode update count unknown. | `OWNER_REVIEW_REQUIRED` |
| `20261126020000_tenant_query_indexes` | NOT RECORDED | Existing target index signatures unverified. | `NOT_RECORDED_BUT_NOT_REQUIRED_YET` for minimal smoke test |
| `20261127000000_add_otp_recovery_proof_foundation` | NOT RECORDED | All three target tables confirmed missing; role/ACL design unresolved. | `NOT_RECORDED_AND_REQUIRED` for proof/recovery; `OWNER_REVIEW_REQUIRED` |
| `20261127010000_add_otp_send_fencing` | NOT RECORDED | Depends on missing OTP foundation table. | `BLOCKED_BY_DEPENDENCY` |
| `20261127020000_add_otp_provider_message_uniqueness` | NOT RECORDED | Depends on missing OTP foundation table. | `BLOCKED_BY_DEPENDENCY` |
| `20261127030000_add_otp_correlation_token` | NOT RECORDED | Depends on missing OTP foundation table. | `BLOCKED_BY_DEPENDENCY` |
| `20261202000000_add_institution_audit_log` | NOT RECORDED | Institution audit table and normalized-email duplicate state not checked; after protected F-12 in order. | `BLOCKED_BY_DEPENDENCY`; `OWNER_REVIEW_REQUIRED` |
| `20261203000000_add_faculty_request_idempotency` | NOT RECORDED | Faculty request table and idempotency data not checked; after protected F-12. | `BLOCKED_BY_DEPENDENCY` |
| `20261203010000_add_faculty_notification_outbox` | NOT RECORDED | Outbox table confirmed missing; after protected F-12. | `BLOCKED_BY_DEPENDENCY` and required for outbox |

**F-12:** `20261127100000_add_resend_webhook_f12_foundation` has no finished record in the supplied migration history, but its SQL and implementation were not inspected in this phase. It is `PROTECTED_NOT_INSPECTED`. Its dependency/order statement is carried only from Gate 8's prior evidence. No content or behavior is inferred from its name.

## 8. Application flow impact

| Application flow | Source path evidence | Database readiness implication |
|---|---|---|
| Student registration, login, profile/email OTP | AuthController/AuthService call OTP send; OtpRateLimits uses raw SQL on `rate_limit_counters`; OtpSendLifecycle inserts/updates `otp_send_attempts`; Auth OTP login uses `auth_otp_challenges`. | `rate_limit_counters`, `otp_send_attempts`, and `auth_otp_challenges` were reported missing. These OTP paths are not test-ready. Missing dedicated connection settings also prevents backend startup before the flow is reached. |
| Faculty application/reapplication | AuthService creates `faculty_join_requests`; R25 uses idempotency and transactionally creates outbox events. | `faculty_join_requests` current state not checked; idempotency migration is unrecorded; outbox is confirmed absent. Faculty lifecycle cannot be considered ready. |
| Faculty login/dashboard/courses/scheduling | Prisma models include users, assignments, courses, lectures; faculty dashboard reads audit history. | Most related tables were not in Gate 7's catalog subset. Presence/constraints remain `NOT_VERIFIED`; missing OTP dependencies affect login. |
| Institution account/settings/faculty approvals/audit | InstitutionAdminService updates requests and writes InstitutionAuditLog and NotificationOutbox; AuthService also writes institution audit records. | R23 audit table unverified; outbox confirmed absent; both relevant migrations occur after protected F-12. Transactions that write missing outbox/audit objects may fail. |
| OTP proof ingestion/recovery | Separate providers and raw-SQL services exist; source search found no non-test production call site for `ingestAuthenticatedEvidence()` or `recover()`. | Providers are still registered startup dependencies. Tables and role status are absent/unknown from prior snapshot; proof/recovery not operationally verified. |
| Notification Outbox | Active worker is registered in InstitutionAdminModule; polls periodically, claims leases, emails, and records retry/sent state through PrismaService. | Table is confirmed absent. Worker may log query errors; writes in lifecycle transactions can fail. No real email was sent. |
| Scheduling and attendance | Prisma models and attendance/passcode hardening migration exist. | Actual tables/data/duplicates not checked. Do not test these paths as ready. |
| Document search | Search migration requires `pg_trgm`, a normalization function/trigger and updates normalized chunks. | Extension/functions/triggers/table data remain unverified. |
| AI quota/features | AI models and migration require composite parent keys and additional tables. | Tables and parent indexes not checked; not ready for AI feature tests. |

No code presence is treated as proof that any route works. No route, backend process, email provider, or application integration was run.

## 9. Startup blockers

1. `DATABASE_URL` is the normal Prisma datasource; prior owner-provided local Prisma connection succeeded, but this task did not re-open configuration or reconnect.
2. `OtpProofIngestionPrismaService` and `OtpRecoveryExecutionPrismaService` are both registered in `AuthModule`. `requireDedicatedDatabaseUrl()` rejects a missing/invalid value and has no fallback. Their `onModuleInit()` methods connect the clients. Therefore both `OTP_PROOF_INGEST_DATABASE_URL` and `OTP_RECOVERY_EXECUTION_DATABASE_URL` are hard startup dependencies. The earlier owner-provided startup result explicitly identified the ingest URL as missing; the recovery URL is also required by source. Current values remain unknown because `.env` was not read.
3. JWT secret validation is also a source-level startup precondition in `AuthModule`; current configuration was not inspected.
4. Missing tables are principally feature blockers, not necessarily connection-startup blockers. Prisma `$connect()` does not itself prove a table exists. The outbox worker begins polling after module init and may log its later missing-table errors; outbox-using transactions can fail when they execute.

## 10. Consolidated gap register

The priority counts below use one primary priority per finding: **P0 = 1, P1 = 7, P2 = 5 (13 total)**.

| ID | Priority | Finding | Evidence status | Remediation gate |
|---|---|---|---|---|
| G9-01 | P0 | Backend startup hard-depends on two dedicated OTP database settings; prior startup reported the ingest setting missing. | Source-confirmed; missing ingest setting historically confirmed; current config not read. | Separate local config/identity plan and successful startup evidence; no fallback to main URL. |
| G9-02 | P1 | OTP send schema absent: `rate_limit_counters` and `otp_send_attempts`; login OTP challenge table also absent. | Confirmed missing in Gate 7 table check. | Approved ordered migrations plus role/privilege design. |
| G9-03 | P1 | OTP proof/recovery tables absent and recovery roles/grants were historically absent. | Tables confirmed missing Gate 7; roles absent Gate 6 only. | OTP foundation and separately approved least-privilege provisioning. |
| G9-04 | P1 | Notification outbox table absent while application worker and transactional writers exist. | Confirmed missing Gate 7; source call sites confirmed. | Ordered migration path and no-provider test plan. |
| G9-05 | P1 | `users.username` absent though current model and account flows require it. | Confirmed from Gate 7 full users-column result. | Reconcile existing queue/index objects, then authorized ordered migration. |
| G9-06 | P1 | `login_events` check is narrower than current `google`/`password_change` event types. | Confirmed validated check definition from Gate 7. | Ordered check replacement; inspect related source paths and retain audit behavior. |
| G9-07 | P1 | Protected pending F-12 lies before R23/R25 migrations in chronological order. | History says no finish record; dependency boundary is prior Gate 8 evidence; SQL not inspected. | Explicit separate owner decision. Do not bypass, execute, resolve, or inspect under this phase. |
| G9-08 | P1 | OTP privilege design conflict: Runtime needs send-attempt/counter writes; intended proof/audit isolation conflicts with conditional Runtime SELECT grants. | Source-confirmed; effective current privileges not verified. | Approve an exact role/ACL design and verify it read-only before provisioning. |
| G9-09 | P2 | `181100` broad reconciliation includes backfills, nullability/FK changes, index/default drops. | Source-confirmed; target schema/data preflight absent. | Complete table/column/null/orphan/index checks; owner approval for data/semantic effects. |
| G9-10 | P2 | Index, trigger/function, sequence, and extension inventory incomplete. | Gate 7 index syntax error aborted transaction; no Gate 9 catalog refresh. | Re-run each catalog query in an independent read-only transaction. |
| G9-11 | P2 | Twenty-eight Prisma models have not had their full existence/definition checked in the live catalog. | Gate 7 only checked a 10-table subset. | Catalog reconciliation over all 38 models and relational objects. |
| G9-12 | P2 | Extra legacy `users.emailVerified` column and live personal-email index semantics are unresolved. | Extra column seen; unique/index query failed. Prisma `User.email` is not unique. | Inspect index definitions and code/data use; preserve shared personal emails. |
| G9-13 | P2 | Migration data preconditions (duplicates, orphans, nulls, attendance/passcode and normalized-document update counts) have no current counts. | NOT VERIFIED; no Gate 9 SQL executed. | Aggregate-only read-only preflight; no data repair without separate authorization. |

## 11. Prioritized remediation roadmap

### Batch 0 — Evidence and owner decisions; read-only

- Obtain current full-schema/index/trigger/function/sequence/extension catalog output and all migration-specific aggregate data preflights using separate `BEGIN READ ONLY`/`ROLLBACK` groups.
- Refresh current role attributes, memberships, ownership, PUBLIC ACLs, and effective privileges without changing grants.
- Confirm a restorable backup and destination before any future DDL window; no backup was performed in this phase.
- Obtain a separate explicit owner decision for protected F-12 and record whether/how it can be handled without bypassing normal migration ordering.
- Decide the OTP Runtime/proof/audit privilege boundary and exact missing startup settings setup.

### Batch 1 — No write batch is cleared yet

There is **no write-capable migration batch that this evidence proves safe**. The first candidate batch can only be defined after Batch 0, backup validation, and explicit authorization. The chronological pending chain starts with login-event types, email contract, credential queue, and broad schema reconciliation; the normal deploy chain later reaches protected F-12 before R23/R25. No single later R23/R25 or OTP migration is proposed for independent application.

### Candidate sequence after separate approval (planning only)

1. Apply the authorized pre-F-12 migrations in Prisma order only after each data/schema condition is resolved and the owner accepts the possibility of a partial ordered deployment reaching F-12.
2. Do not proceed past F-12 without its separate decision and authorization; do not use `migrate resolve` to skip it.
3. After the order barrier is resolved, apply R23/R25 migrations in order, validate audit/idempotency/outbox definitions, then separately provision OTP identities with verified effective grants.
4. Configure dedicated local OTP connections out-of-band and test only against an isolated local development database. Real provider delivery and production operations remain separate.

These are sequencing constraints, not instructions or authorization to execute migrations.

## 12. Exact owner decisions/approvals needed

1. Decide the F-12 protected migration path in a separate task; this Gate 9 report neither opens its SQL nor authorizes it.
2. Approve or reject the current eager startup dependency on both OTP clients; do not remove it or add fallback without a separate implementation decision.
3. Approve a least-privilege role split resolving Runtime OTP-send writes and proof/audit read isolation; validate exact effective privileges before grant changes.
4. Approve a controlled local migration window only after a verified backup and completed read-only data preflight.
5. Decide how to handle any duplicate/orphan/null/conflicting object counts if future preflight finds them; no automatic cleanup is authorized.
6. Approve the exact manual-test scope: auth/account smoke tests versus full student/faculty/institution, attendance, AI/search and notification coverage.

## 13. First safe remediation batch

The first safe batch is **non-mutating preparation only**: complete the read-only catalog/data/privilege capture and obtain the owner decisions above. No migration, schema edit, role grant, credential edit, or application fix is cleared by the current evidence. This is the smallest safe next step because migration execution is blocked by unknown data preconditions and the protected chronological barrier.

## 14. Integrity and final limitations

Pre-report checkpoint matched the required state: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; 376 status entries, 190 tracked modified, 186 untracked, 0 staged, 0 deleted, 0 renamed. The Gate 9 report path did not exist before creation.

Adding the requested report necessarily adds one new untracked path. Expected post-report counts are 377 status entries, 190 tracked modified, 187 untracked, 0 staged, 0 deleted, and 0 renamed. No other file was authorized or changed by this task. No PostgreSQL connection/query, migration, provisioning, backend startup, real email/provider call, staging, commit, or remote operation occurred.

Gate 9's comprehensive live data preflight remains incomplete because the only available Gate 7 transcript ended with an aborted transaction after the index-query syntax error; this run did not have an attached authenticated interactive psql session. All uncollected database results remain `NOT_VERIFIED`. No claim of readiness or migration safety is made.

## 15. Gate 9 live-evidence completion attempt — 2026-12-10

### Connection/session availability

The requested repository identity still matched. A read-only process inventory found **zero `psql` processes**, so there was no existing interactive database session to continue. No new `psql` process was started because this environment cannot receive the owner's interactive `-W` password entry. No database connection or query was attempted in this completion follow-up. This is an access limitation, not a PostgreSQL failure.

Accordingly, the following requested results remain **`NOT VERIFIED`**; no prior missing evidence was converted to a zero count:

| Requested live evidence | Exact check/query scope prepared | Result | Impact / dependency | Owner decision |
|---|---|---|---|---|
| All 38 model relations | `pg_class`/`pg_namespace` existence and relation kind for every mapped table listed in section 3. | `NOT VERIFIED` | Cannot establish full schema readiness or detect extra same-name object types. | Owner runs read-only catalog query below. |
| Columns/types/nullability/defaults/identity | `pg_attribute`, `pg_type`, `pg_attrdef`, `pg_get_expr` over all 38 expected relations. | `NOT VERIFIED` | Required before any missing-column, NOT NULL, backfill, or generated-key migration decision. | Owner runs query below. |
| PK/FK/unique/check constraints | `pg_constraint`, `pg_get_constraintdef`, validation/deferrability flags, scoped to public schema and expected tables. | `NOT VERIFIED` | Unverified FK/orphan and same-name constraint compatibility blocks migration readiness. | Owner runs query below. |
| Index definitions/signatures | `pg_index`, `pg_get_indexdef`, key order, predicate, uniqueness, primary/valid/ready flags for all expected tables. | `NOT VERIFIED` | Google Auth, personal-email uniqueness, tenant keys, OTP, and outbox semantics remain unresolved. | Owner runs query below. |
| Triggers/functions | User-trigger name/table/enabled state/function schema/name; function presence only, no function source. | `NOT VERIFIED` | Account-code/search/OTP trigger behavior cannot be asserted. | Owner runs query below. |
| Identity/serial/sequences/default references | Identity flags, default expressions, owned sequences, and sequence owners for the 38 model relations. | `NOT VERIFIED` | Runtime sequence needs/ownership remain unknown; source uses UUIDs for many identifiers but does not prove live state. | Owner runs query below. |
| Extensions | Installed extension name/version for `vector` and `pg_trgm`. | `NOT VERIFIED` | Base vector/search migrations cannot be reconciled against extension catalog. | Owner runs query below; do not install. |
| Roles/memberships/ACL/effective privileges | Attributes, memberships/options, schema/table/sequence ACLs, owners, PUBLIC ACLs, and effective privileges only for roles that exist. | `NOT VERIFIED` in current Gate 9; Gate 6 is historical evidence only. | Runtime/OTP role readiness and privilege conflicts are unresolved. Do not use `postgres` superuser checks as Runtime proof. | Owner runs query below; no grants/role changes. |
| Migration data preflight | Aggregate-only migration predicates listed below; no personal row output. | `NOT VERIFIED` | No pending migration can be declared data-safe from this run. | Owner runs checks only after its target object/columns are confirmed. |

### Manual read-only capture instructions

Use the owner's native PowerShell and interactive password prompt; do not place a password or URL in the command:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h ::1 -p 5432 -U postgres -d jeasr_db -W
```

First verify identity in its own transaction. Stop if any field differs from the expected local target:

```sql
BEGIN READ ONLY;
SELECT current_database() AS database_name,
       current_user AS current_role,
       version() AS server_version,
       inet_server_addr() AS server_address,
       inet_server_port() AS server_port,
       pg_is_in_recovery() AS in_recovery,
       current_setting('transaction_read_only') AS transaction_read_only;
ROLLBACK;
```

Run each catalog query below in a fresh `BEGIN READ ONLY; ... ROLLBACK;` transaction. If any query errors, issue `ROLLBACK;` before starting the next one. These queries are read-only and return catalog names, definitions, flags, and aggregate values only.

#### A. Relation presence for all Prisma models

```sql
WITH expected(table_name) AS (VALUES
 ('institutions'),('academic_years'),('departments'),('academic_levels'),('users'),
 ('account_codes'),('login_events'),('institution_audit_logs'),('account_audit_logs'),
 ('credential_email_jobs'),('trusted_devices'),('auth_otp_challenges'),('courses'),
 ('faculty_departments'),('faculty_academic_levels'),('faculty_courses'),
 ('faculty_join_requests'),('notification_outbox'),('enrollments'),('attendance_records'),
 ('grades'),('assessments'),('submissions'),('lectures'),('lecture_engagements'),
 ('course_documents'),('knowledge_documents'),('document_chunks'),('chat_sessions'),
 ('chat_messages'),('ai_quota_policies'),('ai_quota_policy_history'),('ai_usage_records'),
 ('learning_identity_snapshots'),('rate_limit_counters'),('otp_send_attempts'),
 ('otp_recovery_proofs'),('otp_recovery_audits')
)
SELECT e.table_name, c.oid IS NOT NULL AS exists,
       c.relkind AS relation_kind, owner.rolname AS relation_owner
FROM expected e
LEFT JOIN pg_namespace n ON n.nspname='public'
LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.table_name
LEFT JOIN pg_roles owner ON owner.oid=c.relowner
ORDER BY e.table_name;
```

#### B. Columns and constraint catalog

Use the same `expected(table_name)` VALUES list from query A.

```sql
WITH expected(table_name) AS (VALUES
 ('institutions'),('academic_years'),('departments'),('academic_levels'),('users'),
 ('account_codes'),('login_events'),('institution_audit_logs'),('account_audit_logs'),
 ('credential_email_jobs'),('trusted_devices'),('auth_otp_challenges'),('courses'),
 ('faculty_departments'),('faculty_academic_levels'),('faculty_courses'),
 ('faculty_join_requests'),('notification_outbox'),('enrollments'),('attendance_records'),
 ('grades'),('assessments'),('submissions'),('lectures'),('lecture_engagements'),
 ('course_documents'),('knowledge_documents'),('document_chunks'),('chat_sessions'),
 ('chat_messages'),('ai_quota_policies'),('ai_quota_policy_history'),('ai_usage_records'),
 ('learning_identity_snapshots'),('rate_limit_counters'),('otp_send_attempts'),
 ('otp_recovery_proofs'),('otp_recovery_audits')
)
SELECT c.relname AS table_name, a.attname AS column_name,
       format_type(a.atttypid,a.atttypmod) AS data_type,
       NOT a.attnotnull AS nullable,
       pg_get_expr(d.adbin,d.adrelid) AS default_expression,
       a.attidentity AS identity_code
FROM pg_namespace n
JOIN pg_class c ON c.relnamespace=n.oid
JOIN expected e ON e.table_name=c.relname
JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
WHERE n.nspname='public' AND c.relkind IN ('r','p')
ORDER BY c.relname,a.attnum;
```

```sql
WITH expected(table_name) AS (VALUES
 ('institutions'),('academic_years'),('departments'),('academic_levels'),('users'),
 ('account_codes'),('login_events'),('institution_audit_logs'),('account_audit_logs'),
 ('credential_email_jobs'),('trusted_devices'),('auth_otp_challenges'),('courses'),
 ('faculty_departments'),('faculty_academic_levels'),('faculty_courses'),
 ('faculty_join_requests'),('notification_outbox'),('enrollments'),('attendance_records'),
 ('grades'),('assessments'),('submissions'),('lectures'),('lecture_engagements'),
 ('course_documents'),('knowledge_documents'),('document_chunks'),('chat_sessions'),
 ('chat_messages'),('ai_quota_policies'),('ai_quota_policy_history'),('ai_usage_records'),
 ('learning_identity_snapshots'),('rate_limit_counters'),('otp_send_attempts'),
 ('otp_recovery_proofs'),('otp_recovery_audits')
)
SELECT tbl.relname AS table_name, con.conname, con.contype,
       pg_get_constraintdef(con.oid) AS definition,
       con.convalidated, con.condeferrable, con.condeferred, con.confmatchtype
FROM pg_constraint con
JOIN pg_class tbl ON tbl.oid=con.conrelid
JOIN pg_namespace ns ON ns.oid=tbl.relnamespace AND ns.nspname='public'
JOIN expected e ON e.table_name=tbl.relname
ORDER BY tbl.relname,con.conname;
```

#### C. Indexes, triggers/functions, sequences, extensions

```sql
WITH expected(table_name) AS (VALUES
 ('institutions'),('academic_years'),('departments'),('academic_levels'),('users'),
 ('account_codes'),('login_events'),('institution_audit_logs'),('account_audit_logs'),
 ('credential_email_jobs'),('trusted_devices'),('auth_otp_challenges'),('courses'),
 ('faculty_departments'),('faculty_academic_levels'),('faculty_courses'),
 ('faculty_join_requests'),('notification_outbox'),('enrollments'),('attendance_records'),
 ('grades'),('assessments'),('submissions'),('lectures'),('lecture_engagements'),
 ('course_documents'),('knowledge_documents'),('document_chunks'),('chat_sessions'),
 ('chat_messages'),('ai_quota_policies'),('ai_quota_policy_history'),('ai_usage_records'),
 ('learning_identity_snapshots'),('rate_limit_counters'),('otp_send_attempts'),
 ('otp_recovery_proofs'),('otp_recovery_audits')
)
SELECT tbl.relname AS table_name, idx.relname AS index_name,
       i.indisprimary, i.indisunique, i.indisvalid, i.indisready,
       am.amname AS access_method, pg_get_indexdef(i.indexrelid) AS definition,
       pg_get_expr(i.indpred,i.indrelid) AS predicate
FROM pg_index i
JOIN pg_class tbl ON tbl.oid=i.indrelid
JOIN pg_namespace ns ON ns.oid=tbl.relnamespace AND ns.nspname='public'
JOIN expected e ON e.table_name=tbl.relname
JOIN pg_class idx ON idx.oid=i.indexrelid
JOIN pg_am am ON am.oid=idx.relam
ORDER BY tbl.relname,idx.relname;
```

```sql
SELECT tbl.relname AS table_name, tg.tgname AS trigger_name,
       tg.tgenabled AS enabled_code, pn.nspname AS function_schema,
       p.proname AS function_name, owner.rolname AS function_owner
FROM pg_trigger tg
JOIN pg_class tbl ON tbl.oid=tg.tgrelid
JOIN pg_namespace ns ON ns.oid=tbl.relnamespace AND ns.nspname='public'
JOIN pg_proc p ON p.oid=tg.tgfoid
JOIN pg_namespace pn ON pn.oid=p.pronamespace
JOIN pg_roles owner ON owner.oid=p.proowner
WHERE NOT tg.tgisinternal
ORDER BY tbl.relname,tg.tgname;
```

The inventory query above lists installed user triggers. This second query explicitly reports expected public migration trigger/function names as present or absent, without selecting function bodies:

```sql
WITH expected(table_name,trigger_name,function_name) AS (VALUES
 ('account_codes','account_codes_immutable_code_trigger','jeasr_reject_account_code_mutation'),
 ('users','users_disable_account_code_trigger','jeasr_disable_account_code_on_user_change'),
 ('document_chunks','document_chunks_normalize_search_content_trigger','document_chunks_normalize_search_content'),
 ('otp_send_attempts','otp_send_attempts_identity_immutable_trg','otp_send_attempts_identity_immutable_fn'),
 ('otp_recovery_proofs','otp_recovery_proofs_ingest_guard_trg','otp_recovery_proofs_ingest_guard_fn'),
 ('otp_recovery_proofs','otp_recovery_proofs_identity_immutable_trg','otp_recovery_proofs_identity_immutable_fn'),
 ('otp_recovery_proofs','otp_recovery_proofs_no_delete_trg','otp_recovery_proofs_no_delete_fn'),
 ('otp_recovery_audits','otp_recovery_audits_append_only_trg','otp_recovery_audits_append_only_fn'),
 ('otp_send_attempts','otp_send_attempts_fencing_trg','otp_send_attempts_fencing_fn')
)
SELECT e.table_name,e.trigger_name,e.function_name,
       tg.oid IS NOT NULL AS trigger_exists,tg.tgenabled AS enabled_code,
       fn.oid IS NOT NULL AS function_exists,fn_owner.rolname AS function_owner
FROM expected e
LEFT JOIN pg_namespace ns ON ns.nspname='public'
LEFT JOIN pg_class tbl ON tbl.relnamespace=ns.oid AND tbl.relname=e.table_name
LEFT JOIN pg_trigger tg ON tg.tgrelid=tbl.oid AND tg.tgname=e.trigger_name AND NOT tg.tgisinternal
LEFT JOIN pg_proc fn ON fn.pronamespace=ns.oid AND fn.proname=e.function_name
LEFT JOIN pg_roles fn_owner ON fn_owner.oid=fn.proowner
ORDER BY e.table_name,e.trigger_name;
```

```sql
WITH expected(table_name) AS (VALUES
 ('institutions'),('academic_years'),('departments'),('academic_levels'),('users'),
 ('account_codes'),('login_events'),('institution_audit_logs'),('account_audit_logs'),
 ('credential_email_jobs'),('trusted_devices'),('auth_otp_challenges'),('courses'),
 ('faculty_departments'),('faculty_academic_levels'),('faculty_courses'),
 ('faculty_join_requests'),('notification_outbox'),('enrollments'),('attendance_records'),
 ('grades'),('assessments'),('submissions'),('lectures'),('lecture_engagements'),
 ('course_documents'),('knowledge_documents'),('document_chunks'),('chat_sessions'),
 ('chat_messages'),('ai_quota_policies'),('ai_quota_policy_history'),('ai_usage_records'),
 ('learning_identity_snapshots'),('rate_limit_counters'),('otp_send_attempts'),
 ('otp_recovery_proofs'),('otp_recovery_audits')
)
SELECT tbl.relname AS table_name, a.attname AS column_name,
       a.attidentity AS identity_code,
       pg_get_expr(d.adbin,d.adrelid) AS default_expression,
       seq.relname AS owned_sequence, seq_owner.rolname AS sequence_owner
FROM pg_namespace ns
JOIN pg_class tbl ON tbl.relnamespace=ns.oid AND tbl.relkind IN ('r','p')
JOIN expected e ON e.table_name=tbl.relname
JOIN pg_attribute a ON a.attrelid=tbl.oid AND a.attnum>0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid=tbl.oid AND d.adnum=a.attnum
LEFT JOIN pg_depend dep ON dep.refobjid=tbl.oid AND dep.refobjsubid=a.attnum
 AND dep.classid='pg_class'::regclass AND dep.deptype IN ('a','i')
LEFT JOIN pg_class seq ON seq.oid=dep.objid AND seq.relkind='S'
LEFT JOIN pg_roles seq_owner ON seq_owner.oid=seq.relowner
WHERE ns.nspname='public'
ORDER BY tbl.relname,a.attnum;
```

```sql
SELECT extname, extversion FROM pg_extension
WHERE extname IN ('vector','pg_trgm') ORDER BY extname;
```

#### D. Roles and privilege evidence

```sql
SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
       rolinherit, rolreplication, rolbypassrls
FROM pg_roles
WHERE rolname IN ('jeasr_app_role','jeasr_app_login',
 'jeasr_otp_proof_ingestor','jeasr_otp_recovery_operator',
 'jeasr_otp_proof_ingest_login','jeasr_otp_recovery_exec_login')
ORDER BY rolname;
```

```sql
SELECT member.rolname AS member_role, parent.rolname AS granted_role,
       m.admin_option, m.inherit_option, m.set_option
FROM pg_auth_members m
JOIN pg_roles member ON member.oid=m.member
JOIN pg_roles parent ON parent.oid=m.roleid
WHERE member.rolname IN ('jeasr_app_role','jeasr_app_login',
 'jeasr_otp_proof_ingestor','jeasr_otp_recovery_operator',
 'jeasr_otp_proof_ingest_login','jeasr_otp_recovery_exec_login')
   OR parent.rolname IN ('jeasr_app_role','jeasr_otp_proof_ingestor','jeasr_otp_recovery_operator')
ORDER BY member_role,granted_role;
```

```sql
WITH role_names(role_name) AS (VALUES
 ('jeasr_app_role'),('jeasr_app_login'),
 ('jeasr_otp_proof_ingestor'),('jeasr_otp_recovery_operator'),
 ('jeasr_otp_proof_ingest_login'),('jeasr_otp_recovery_exec_login')
), table_names(table_name) AS (VALUES
 ('otp_send_attempts'),('otp_recovery_proofs'),('otp_recovery_audits'),
 ('rate_limit_counters'),('auth_otp_challenges'),('notification_outbox'),
 ('users'),('institutions'),('account_codes'),('login_events')
), privileges(privilege_name) AS (VALUES
 ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER')
)
SELECT r.rolname, t.table_name, p.privilege_name,
       has_table_privilege(r.oid,c.oid,p.privilege_name) AS effective_privilege,
       owner.rolname AS table_owner, c.relacl
FROM role_names rn
JOIN pg_roles r ON r.rolname=rn.role_name
CROSS JOIN table_names t
CROSS JOIN privileges p
LEFT JOIN pg_namespace n ON n.nspname='public'
LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=t.table_name
LEFT JOIN pg_roles owner ON owner.oid=c.relowner
WHERE c.oid IS NOT NULL
ORDER BY r.rolname,t.table_name,p.privilege_name;
```

```sql
SELECT n.nspname AS schema_name, owner.rolname AS schema_owner,
       CASE WHEN acl.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(acl.grantee) END AS grantee,
       acl.privilege_type, acl.is_grantable
FROM pg_namespace n
JOIN pg_roles owner ON owner.oid=n.nspowner
LEFT JOIN LATERAL aclexplode(COALESCE(n.nspacl,acldefault('n',n.nspowner))) acl ON true
WHERE n.nspname='public'
ORDER BY grantee,acl.privilege_type;
```

```sql
SELECT s.relname AS sequence_name, owner.rolname AS sequence_owner,
       CASE WHEN acl.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(acl.grantee) END AS grantee,
       acl.privilege_type, acl.is_grantable
FROM pg_class s
JOIN pg_namespace n ON n.oid=s.relnamespace AND n.nspname='public'
JOIN pg_roles owner ON owner.oid=s.relowner
LEFT JOIN LATERAL aclexplode(COALESCE(s.relacl,acldefault('S',s.relowner))) acl ON true
WHERE s.relkind='S'
ORDER BY s.relname,grantee,acl.privilege_type;
```

Missing role/table combinations must be reported as missing, not as an effective privilege denial. Do not use the `postgres` superuser's effective privileges as Runtime evidence. Keep ACL output limited to the public schema and relevant roles/objects when reporting.

#### E. Migration data conditions

For migration-specific data conditions, use the existing prepared checks in `apps/backend/prisma/preflight/20261208_pending_migrations_read_only.sql` only after confirming the target relation/columns exist. Run each check in an independent `BEGIN READ ONLY` / `ROLLBACK` transaction. The bundle's F-12 inspection-only checks are outside this Gate 9 capture; skip them entirely. In particular capture the checks for: ADMIN lower(email) duplicate groups; lower(organizationEmail) duplicates; username/index readiness; reconciliation null/backfill/orphan counts; attendance duplicate groups and exact `currentPasscode = '123456'` affected count; normalized document row changes; OTP nullable unique-key conflicts; faculty idempotency duplicate groups; and outbox FK/idempotency preflight. A missing relation/column, permission error, or failed query must be reported as `NOT VERIFIED` with the error, never as zero.

### Gate 9 completion matrix

| Area | Exact check source | Result | Evidence source | Impact / migration dependency | Owner action |
|---|---|---|---|---|---|
| Full 38-model catalog | Queries A/B above | `NOT VERIFIED` | No psql session (process count 0); no database query attempted. | All schema-based migration matching remains partial. | Run manually after identity gate. |
| Index definitions/signatures | Query C, index query | `NOT VERIFIED` | Gate 7 malformed query; no new live session. | Google, email, tenant, OTP, outbox index semantics unresolved. | Capture complete output. |
| Triggers/functions | Query C, trigger query | `NOT VERIFIED` | Gate 7 transaction aborted before trigger check. | Account-code/search/OTP function activation unproven. | Capture names/status only; no function source. |
| Sequence/default dependencies | Query C, sequence query | `NOT VERIFIED` | Gate 7 transaction aborted before sequence check. | Runtime sequence grants and ownership unresolved. | Capture metadata; do not infer from UUID design. |
| Extensions | Query C, extension query | `NOT VERIFIED` | No live catalog query. | `vector`/`pg_trgm` requirements unresolved. | Read-only check only. |
| Roles/ACL/effective rights | Query D | `NOT VERIFIED` current | Gate 6 results are historical. | Runtime/OTP permission conflict remains open. | Refresh using existing roles; no privilege changes. |
| Data preflight | Existing prepared check set, excluding all F-12 checks | `NOT VERIFIED` | No live aggregate query. | No pending migration is data-cleared. | Execute only after relation/column existence check. |

## 16. Updated decision

No live Gate 9 evidence was obtained in this follow-up. The comprehensive database evidence remains incomplete, so the overall Gate 9 verdict remains **`PARTIALLY_COMPLETED`**. The prepared SQL above is for the owner to run manually after entering the password in the interactive psql prompt; no password or connection string should be sent back. Once the result sets are pasted, classify every failed/missing-object check explicitly and update the relevant G9-01–G9-13 evidence without creating duplicate gap IDs. No remediation or migration is authorized by this follow-up.
