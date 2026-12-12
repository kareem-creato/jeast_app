# JEASR Database Migration Risk Assessment — 2026-12-08

## Verdict

**PARTIAL — current live identity could not be established from this execution context, so no migration-specific preflight ran. No migration is authorized by this report.** Historical source and catalog findings are preserved below, but no historical database observation is presented as current. The supplied status is 18 pending migrations, 9 completed migrations and 11 history rows (including 2 rolled-back attempts); these are prior verified facts, not results newly queried here.

## Repository and preservation baseline

- Root: `C:\jeasr_App\jeasr`
- Branch: `feature/institution-account-flow` (expected)
- HEAD: `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` (expected)
- Before the original assessment report: 0 staged paths; 190 tracked modified paths; 184 untracked paths; 374 total porcelain entries.
- Before this final live-preflight update: 0 staged paths; 190 tracked modified paths; 185 untracked paths; 375 total porcelain entries.
- Only this existing assessment report is updated by the current task; no other path was written.

## Database evidence and limits

The target is the local `jeasr_db` on PostgreSQL 18 at `::1:5432`, expected session role `postgres`. Prior read-only inspection recorded PostgreSQL 18.4, role `postgres`, loopback address `::1`, port 5432, and `pg_is_in_recovery() = false`. Prior inspection also recorded 27 migration directories, 9 completed migrations, 11 history rows and 2 rolled-back attempts, with no unfinished attempt. The user-provided `migrate status` result was 27 found / 18 pending.

This session did **not** obtain a new database identity or catalog result. `psql` is not on PATH, but the installed client exists at `C:\Program Files\PostgreSQL\18\bin\psql.exe` and reports PostgreSQL 18.4. Against the required target, `pg_isready.exe -h ::1 -p 5432 -d jeasr_db` returned `::1:5432 - no response` (exit 2), and `Test-NetConnection ::1:5432` returned `False`. `netstat` showed no visible listener and `Get-Process -Name postgres` showed no visible process. Service state could not be read: `sc.exe queryex postgresql-x64-18` failed opening the service with Win32 error 5, `Access is denied`; `Get-Service` also failed in this context. One PrismaClient attempt using the existing URL loaded in memory ended as `PrismaClientInitializationError` without a surfaced database code; no identity query completed. These observations establish that this execution context cannot observe/reach the required listener and cannot inspect the service, but do **not** distinguish a stopped service from Windows loopback/service-control isolation. Do not interpret them as proof that PostgreSQL itself is stopped. No alternate target or credentials were tried. No database write, migration, role/grant operation, backup/restore, or external connection occurred.

Historical catalog snapshot from `docs/JEASR_LOCAL_MIGRATION_RECONCILIATION_AUDIT_20261204.md` (live update dated 2026-12-05):

- Present: `users_email_key` (unique), `login_events_type_check` (validated; accepts only `code`, `admin_email`), core tables including `academic_years`, `submissions`, `course_documents`, `login_events`, `users`, `institutions`, `faculty_join_requests`, attendance/lecture/course/document tables.
- Absent: `users_admin_email_lower_key`, `users.username`, `credential_email_jobs`, `trusted_devices`, `auth_otp_challenges`, AI quota tables, `pg_trgm`, `rate_limit_counters`, OTP recovery tables, `institution_audit_logs`, `faculty_join_requests.idempotencyKey`, `notification_outbox`, and the F-12 schema/roles.
- `lectures.currentPasscode` still had default `'123456'`; this was not a count of rows equal to that value.
- Expected user composite key for tenant FKs was absent in that snapshot. No invalid indexes, unvalidated public constraints, or disabled relevant triggers were reported.
- Admin-email duplicates, attendance duplicates, passcode rewrite count, reconciliation null/orphan counts, search backfill count, OTP duplicate keys, organization-email duplicates, and faculty idempotency duplicates were not consistently or fully captured. One prior report section says organization-email duplicates were absent while another says the count was not queried; that result is treated as **UNVERIFIED**.

## Per-migration assessment

The source-level risk review is retained. Because the live identity gate failed in this final pass, every earlier `SAFE_TO_CONSIDER` and dependency-only classification is superseded by `NOT_ENOUGH_EVIDENCE`; dependencies are documented separately. High-risk labels remain where the migration SQL itself is destructive, irreversible, or security-sensitive. No migration is execution-approved.

| # | Migration | Classification | Existing effects / exact preconditions and principal risk | Dependencies and eventual position |
|---:|---|---|---|---|
| 1 | `20261017130000_login_event_types` | **NOT_ENOUGH_EVIDENCE** | `migration.sql` drops and recreates `login_events_type_check`, expanding allowed values from `code`,`admin_email` to include `google`,`password_change`. A historical validated check was a subset of the target set, but its current definition and validation state were not rechecked. | First pending migration. Reconfirm the named validated check and history before any execution. |
| 2 | `20261017150000_user_personal_email_contract` | **NOT_ENOUGH_EVIDENCE** | Transaction takes `ACCESS EXCLUSIVE` lock, aborts on duplicate `lower(email)` groups for `role='ADMIN'` (including multiple NULL emails), drops global `users_email_key`, creates partial unique `lower(email)` for ADMIN. The new index permits multiple NULLs, but the guard does not. Admin duplicate-group count is unknown. Dropping global uniqueness is an intentional contract change needed for shared non-admin personal email. | After #1. Exact guard count and owner acceptance of the uniqueness transition are gates. |
| 3 | `20261017170000_credential_email_queue` | **NOT_ENOUGH_EVIDENCE** | Creates `credential_email_jobs` with account/institution FKs, status check and two lookup indexes; adds nullable `users.username` and unique `(institutionId,username)`. With a newly added nullable username, historical rows start NULL and PostgreSQL permits multiple NULLs in a unique index. Same-name index/table collisions and current parent definitions still require fresh catalog checks. | Must precede #4, which alters `credential_email_jobs.updated_at`. |
| 4 | `20261018110000_reconcile_prisma_schema` | **HIGH_RISK_REQUIRES_MANUAL_REVIEW** | Broad guarded table/column/enum reconciliation. Backfills NULL `updatedAt` on academic years, submissions and course documents; backfills NULL assessment `maxScore` to 100; sets NOT NULL and adjusts defaults; makes assessment `studentId` nullable; drops/recreates its FK with `ON DELETE SET NULL`; drops `assessments_studentId_idx`; creates many indexes/FKs. `IF NOT EXISTS` does not repair incompatible same-name definitions. Null, duplicate, orphan and exact-definition checks are not current. | Requires #3 queue table. Must reconcile every pre-existing object and all data predicates before consideration. |
| 5 | `20261018130000_login_otp_trusted_devices` | **NOT_ENOUGH_EVIDENCE** | Adds unique `users(id,institutionId)`, then creates `trusted_devices` and `auth_otp_challenges` with tenant composite FKs, uniqueness and lookup indexes. Historical snapshot said both tables and composite index were absent; this is not current confirmation. | After #4 in Prisma order; creates the composite parent key used by #6. |
| 6 | `20261020120000_ai_quota_costing` | **NOT_ENOUGH_EVIDENCE** | Creates policy, history and usage tables with tenant FKs, composite user FKs, unique version keys and lookup indexes. Historical snapshot said the tables were absent; exact enum/parent-key and name conflicts were not rechecked. | Requires `users(id,institutionId)` from #5 and policy parent table within this migration. |
| 7 | `20261021170000_student_document_search` | **NOT_ENOUGH_EVIDENCE** | Requires `pg_trgm`; adds metadata columns and `normalized_content`; creates normalization functions and replaces its trigger; updates chunks whose stored normalization differs from the function result; creates btree and GIN indexes. Extension state was historically absent; affected-row count and extension ownership/privilege were not verified. | After #6 chronologically; requires knowledge/document tables and usable `pg_trgm`. |
| 8 | `20261126000000_add_rate_limit_counters` | **NOT_ENOUGH_EVIDENCE** | Additive `CREATE TABLE IF NOT EXISTS` plus `updated_at` index; no row backfill or destructive statement. Historical snapshot said table/index absent, but exact object absence and schema were not rechecked live. | Independent SQL prerequisite; still follows earlier pending timestamps. |
| 9 | `20261126010000_harden_lecture_attendance` | **HIGH_RISK_REQUIRES_MANUAL_REVIEW** | Drops default from `lectures.currentPasscode`, replaces each current value exactly equal to `123456` with a random six-digit value, aborts on duplicate non-NULL `(lectureId,studentId)`, then creates unique index. Historical default was still `123456`; affected row and duplicate counts are unknown. Random replacement is not reversible from migration output. | Requires current lecture/attendance columns and explicit operational plan for changed passcodes. |
| 10 | `20261126020000_tenant_query_indexes` | **NOT_ENOUGH_EVIDENCE** | Creates five nonunique btree indexes for lectures, attendance, grades, login events and enrollments; no data mutation. Prior queried names were absent, but exact current table/column definitions, collisions and index-build impact are not fully verified. | After #9 by timestamp; each indexed table/column must be confirmed. |
| 11 | `20261127000000_add_otp_recovery_proof_foundation` | **HIGH_RISK_REQUIRES_MANUAL_REVIEW** | Creates roles/tables/constraints/indexes/functions/triggers; replaces named triggers; enforces proof/audit append-only and guarded consumption; revokes proof/audit DML from PUBLIC and conditionally adjusts `jeasr_app_role`. Prior snapshot found OTP tables and named runtime roles absent. Check exact role DDL, ownership, current grants, and runtime role plan. | Base for #12–#15; no OTP provisioning or role/grant action is authorized here. |
| 12 | `20261127010000_add_otp_send_fencing` | **NOT_ENOUGH_EVIDENCE** | Adds `fencing_generation BIGINT NOT NULL DEFAULT 1`, replaces the fencing function/trigger. Existing rows would receive generation 1; trigger behavior changes future updates. Its base table's prior absence is historical only. | Requires #11 `otp_send_attempts`. |
| 13 | `20261127020000_add_otp_provider_message_uniqueness` | **NOT_ENOUGH_EVIDENCE** | Creates unique `(provider_account_id,provider_message_id)`; PostgreSQL permits repeated NULL-containing keys. No duplicate count is available, and target table's prior absence is not current confirmation. | Requires #11 and its columns; preserve strict migration order. |
| 14 | `20261127030000_add_otp_correlation_token` | **NOT_ENOUGH_EVIDENCE** | Adds nullable token, conditionally adds UUIDv4 check, creates partial unique index where token is non-NULL, and comments the column. Existing rows are intended to remain NULL; a same-named constraint is checked by name only in source, so its definition must be verified. | Requires #11; planned after #12/#13 in timestamp order. |
| 15 | `20261127100000_add_resend_webhook_f12_foundation` | **HIGH_RISK_REQUIRES_MANUAL_REVIEW** | Protected F‑12 migration: transaction, role assumptions/switch, dedicated schema/tables/indexes, append-only trigger, SECURITY DEFINER functions, PUBLIC revokes and narrow grants. Its function body performs event DML and a fenced OTP-attempt update when invoked; the migration itself must not be confused with that later runtime behavior. Schema/roles were historically absent. | Requires prior OTP objects, fencing/correlation fields and separately provisioned ownership/privileges. **F‑12 is inspection-only here; separate authorization is mandatory.** It blocks later Prisma migrations in the pending sequence. |
| 16 | `20261202000000_add_institution_audit_log` | **NOT_ENOUGH_EVIDENCE** | Creates additive audit table/FK/indexes and partial unique `lower(organizationEmail)` index. Duplicate normalized organization-email count is unresolved (prior evidence conflicts). No user personal-email uniqueness is introduced. | After #15 under Prisma ordering; require the F‑12 gate and fresh duplicate/catalog checks. |
| 17 | `20261203000000_add_faculty_request_idempotency` | **NOT_ENOUGH_EVIDENCE** | Adds nullable `idempotencyKey` and unique `(institutionId,idempotencyKey)`. A prior snapshot said column/index absent; existing requests would receive NULL on add, but table/column/index definitions were not rechecked live. | After #16 in Prisma order. |
| 18 | `20261203010000_add_faculty_notification_outbox` | **NOT_ENOUGH_EVIDENCE** | Creates two enums and `notification_outbox`, unique idempotency key, delivery indexes and cascading institution/user FKs. No backfill. Historical outbox table was absent, but enum-name collisions and exact parent constraints were not fully confirmed. | After #17 in chronological sequence; fresh type/table/FK signature checks required. |

### Classification totals

| Classification | Count |
|---|---:|
| SAFE_TO_CONSIDER | 0 |
| BLOCKED_BY_DATA | 0 confirmed |
| BLOCKED_BY_SCHEMA | 0 currently verified |
| BLOCKED_BY_OWNERSHIP_OR_PRIVILEGES | 0 currently verified |
| HIGH_RISK_REQUIRES_MANUAL_REVIEW | 4 |
| NOT_ENOUGH_EVIDENCE | 14 |
| **Total** | **18** |

Zero in a `BLOCKED_*` category means the required current evidence was unavailable to confirm that classification; it does not mean the corresponding data, schema, or privilege conditions are clear. Dependencies remain in the table's separate dependency column; `BLOCKED_BY_DEPENDENCY` is not used as a classification.

## Data conflicts and destructive operations

- **Data conflict counts newly verified in the final live-preflight pass: none; actual counts are UNKNOWN, not zero.** No migration-specific data query completed. Historical reports do not establish all requested counts.
- **Known historical schema/contract mismatches:** (1) global unique `users_email_key` remains while the intended personal-email contract allows non-admin personal email sharing; (2) validated `login_events_type_check` is narrower than the target values; (3) `lectures.currentPasscode` retains default `'123456'`. These are schema/effect findings, not verified row-conflict counts.
- Exact data predicates requiring counts before execution:
  - #2: migration guard is `role='ADMIN' GROUP BY lower(email) HAVING count(*)>1`; it includes NULL email groups. Separately count unique-index conflicts only for non-NULL email values under the partial ADMIN predicate.
  - #4: NULL rows targeted by three `updatedAt` backfills and NULL `assessments.maxScore`; duplicate `(academic_years.institutionId,name)` and `(submissions.assessmentId,studentId)` groups; all affected FK orphan predicates; verify type/nullability/default and named definitions before statements.
  - #7: chunks for which `normalized_content IS DISTINCT FROM` the exact normalization function result; do not infer from a missing column/table.
  - #9: count exactly `currentPasscode='123456'`; duplicate non-NULL `(lectureId,studentId)` pairs; do not expose identifiers or passcodes.
  - #13/#14: duplicate non-NULL provider-account/message pairs and non-NULL correlation-token validity/duplicates, only if OTP table exists.
  - #16: duplicate non-NULL `lower(organizationEmail)` groups.
  - #17: if the column already exists despite the prior snapshot, duplicate non-NULL `(institutionId,idempotencyKey)` pairs.
  - #5/#6: composite-key and orphan checks; if any required table/column is absent, classify `UNVERIFIED_MISSING_OBJECT`; query errors are `UNVERIFIED_QUERY_ERROR`, never zero.

Potentially destructive or behavior-changing source operations are concentrated in #2 (drop global unique index), #4 (data backfills, NOT NULL/default/FK changes, drop index/constraint), #7 (normalization UPDATE and trigger replacement), #9 (random irreversible passcode replacement and unique index), #11/#12/#14 (trigger/function/privilege behavior), and #15 (protected role/schema/grant/function setup). Source inspection found no row DELETE/TRUNCATE in these 18 migrations. F‑12's function body does perform INSERT/UPDATE when later called; that runtime behavior is not executed by this audit.

## Dependency graph and eventual order

```text
171300 → 171500 → 171700 → 181100 → 181300 → 201200 → 211700
                                             ↓
260000 → 260100 → 260200 → 270000 → 270100 → 270200 → 270300 → F-12
                                                                    ↓
                                                        612020 → 612030 → 612031
```

The arrow represents required Prisma timestamp order; additional object dependencies include #3 → #4 (`credential_email_jobs`), #5 → #6 (composite user tenant key), #11 → #12/#13/#14, and #11/#12/#14 → F‑12. Several branches are technically independent at SQL-object level, but no out-of-order `migrate resolve` or isolated application is recommended. F‑12 remains an execution barrier for the later pending R23/R25 migrations unless the owner separately authorizes and resolves its reviewed prerequisite plan.

## Staged migration plan and gates (planning only)

1. **Gate 0 — Identity/history:** from the approved native PowerShell context, verify `jeasr_db`, PostgreSQL 18, `::1:5432`, expected role `postgres`, recovery state, complete `_prisma_migrations` including failed/rolled-back rows, and no new unfinished row. Do not proceed on a mismatch.
2. **Gate 1 — Read-only data/catalog preflight:** run the prepared `apps/backend/prisma/preflight/20261208_pending_migrations_read_only.sql` only after its separate identity query passes. Record each check as `VERIFIED_ZERO`, `VERIFIED_NONZERO`, `UNVERIFIED_MISSING_OBJECT`, or `UNVERIFIED_QUERY_ERROR`; do not coerce errors to zero. Confirm exact definitions, not just names.
3. **Gate 2 — Backup/restore readiness:** verify an existing cold backup and its provenance; a file manifest/hash is not proof of restorability. Require a tested restore to a disposable local target before any destructive/irreversible batch. No backup was created or restored here.
4. **Gate 3 — Early schema:** assess #1; resolve #2 admin duplicate/contract gate; apply consideration to #3 only after table/index/FK preconditions. Stop on any positive duplicate or definition conflict.
5. **Gate 4 — Reconciliation:** do not consider #4 until every expected/actual column, enum, constraint, FK, index and its data predicate has a documented outcome. Preserve the source's `updatedAt`/`maxScore` backfill counts and `assessments_studentId_idx` removal decision.
6. **Gate 5 — Additive feature migrations:** in timestamp order, recheck each schema/data gate for #5–#10. #9 requires a reviewed passcode rotation plan and exact affected count.
7. **Gate 6 — OTP/F‑12:** provision/verify dedicated identities only under separate authorization; review OTP grants and triggers. Apply #11–#14 only after that review. **Do not apply or resolve #15 (F‑12) in this assessment.** Its unresolved authorization/prerequisite status blocks #16–#18 in strict Prisma order.
8. **Gate 7 — R23/R25:** only after earlier ordered migrations and F‑12 governance are resolved, recheck organization-email duplicates, idempotency behavior, enum/table/FK signatures, then consider #16–#18.

No batch is authorized for execution. The existing cold-backup report describes a backup, but its consistency/restorability was not established by this assessment.

## Verification boundary

- **Migration SQL source:** inspected for all 18 listed `migration.sql` files, including exact high-risk DML, DDL, predicates and dependencies described above.
- **Historical catalog/history:** summarized only from the cited 2026-12-05 live update and user-supplied migration-status facts; not independently refreshed on 2026-12-09.
- **Current database:** identity attempt failed at Prisma client initialization; installed `psql` was not on PATH and the explicit-target readiness check returned no response. No per-migration catalog or data query ran in this task.
- **Runtime:** no application startup/test, migration execution, provisioning, provider, or production verification.
- **Preflight SQL:** source inspected; not executed. Where relation/column checks fail or objects are absent, outcome remains unverified.

## Final verdict

**PARTIAL — 18 migration sources reviewed; historical database evidence identifies significant schema risks, but current identity, catalog definitions, and migration-specific row counts could not be revalidated. No migration should be executed from this report alone.**

## Final live database preflight attempt — 2026-12-09

### Identity and access result

The repository gate passed: root `C:\jeasr_App\jeasr`, branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. At the start of this update there were 0 staged paths, 190 tracked modified paths, 185 untracked paths and 375 total status entries. The existing assessment and preflight SQL were present.

The local PostgreSQL client is installed at `C:\Program Files\PostgreSQL\18\bin\psql.exe` (18.4), but is not resolved by PATH. The exact target readiness command `pg_isready.exe -h ::1 -p 5432 -d jeasr_db` returned `::1:5432 - no response` (exit 2); TCP probe `Test-NetConnection ::1:5432` returned `False`. No `:5432` listener or PostgreSQL process was visible to this execution context. `sc.exe queryex postgresql-x64-18` failed at `OpenService` with Win32 error 5, `Access is denied`; `Get-Service` likewise could not provide a state. Therefore **service state and database existence remain unknown**. The evidence proves only that this process cannot observe/reach the required local endpoint and lacks permission to inspect the service. It does not distinguish a stopped PostgreSQL service from loopback/service-control isolation, and is not evidence that the database itself is broken.

The available Node runtime is v26.5.0; installed Prisma CLI and client are 6.4.0. One attempt to initialize Prisma using the existing local URL loaded in memory failed with `PrismaClientInitializationError` (no database error code was surfaced). No identity query reached PostgreSQL. No alternate host, account or credential was tried. The live identity gate failed, so all migration-specific checks were stopped as required.

### Preflight SQL validation and check statuses

Static inspection of `apps/backend/prisma/preflight/20261208_pending_migrations_read_only.sql` found 42 executable statements: 22 `SELECT` and 20 `WITH ... SELECT`; lexical quote/comment/parenthesis checks passed; all 18 pending migration identifiers are present. No DDL/DML/privilege keywords or known side-effect function calls were detected outside comments and literals. The preflight file was not edited or executed.

The SQL is read-only, but not every data query is internally guarded against a missing relation. It directly references tables historically reported absent, including `trusted_devices`, AI quota tables, OTP tables, and `notification_outbox`. If executed against that historical schema, PostgreSQL would return missing-relation errors for affected statements. Those errors must be reported as `UNVERIFIED_MISSING_OBJECT` (or `UNVERIFIED_QUERY_ERROR` when catalog evidence says the object exists), never as zero. No such query error was observed because the file was not run. The accompanying native PowerShell instructions specify continuing after individual errors; a single transaction would become aborted after an error, so checks that error cannot be represented as completed in that transaction. This guard/transaction limitation remains documented rather than “fixed” by changing the SQL or instructions in this task.

| Check | Result |
|---|---|
| Standalone live identity query | `UNVERIFIED_QUERY_ERROR` — Prisma initialization failed before a database result; psql readiness also had no response. |
| PostgreSQL service state | `UNVERIFIED_QUERY_ERROR` — Windows denied `OpenService` (error 5). |
| Current database identity and existence | `NOT_RUN` — identity gate did not pass. |
| Current `_prisma_migrations` history and pending list | `NOT_RUN` — earlier user-reported/history results remain historical only. |
| 42 statements in prepared preflight SQL | `NOT_RUN` — 0 executed. |
| Migration-specific data-conflict counts | `NOT_RUN`; actual counts are unknown, **not zero**. |
| Current schema, ACL, role ownership and F-12 function security | `NOT_RUN`; historical catalog findings are not current confirmation. |

Thus 43 live SQL checks remain unresolved: one standalone identity attempt failed before a result, and 42 prepared statements were not run. Readiness probes and service-control queries are separate non-SQL diagnostics.

### Superseding classification matrix

The prior table above now uses only the required six-category taxonomy. Since no current database identity/catalog/data evidence was obtained, no migration is currently `SAFE_TO_CONSIDER`; dependency relations stay in the dependency column and do not form a classification. Source-intrinsic high-risk items remain classified as such.

| Required classification | Count |
|---|---:|
| `SAFE_TO_CONSIDER` | 0 |
| `BLOCKED_BY_DATA` | 0 currently verified |
| `BLOCKED_BY_SCHEMA` | 0 currently verified |
| `BLOCKED_BY_OWNERSHIP_OR_PRIVILEGES` | 0 currently verified |
| `HIGH_RISK_REQUIRES_MANUAL_REVIEW` | 4 |
| `NOT_ENOUGH_EVIDENCE` | 14 |
| **Total** | **18** |

The four high-risk migrations are #4 (schema reconciliation/backfills and constraint changes), #9 (irreversible random passcode replacement), #11 (OTP roles/triggers/privilege changes), and #15 (protected F-12 security-definer/grant work). The other 14 remain `NOT_ENOUGH_EVIDENCE` because required current checks were not possible. The zero blocked-category counts indicate no current blocking data/schema/privilege fact was freshly verified; they do not indicate clearance.

### Final preservation and action boundary

The assessment report is the only file updated by this final pass. Final branch and HEAD remained the expected values; staged count remained zero; the worktree remained 190 tracked modified paths and 185 untracked paths (375 total), with the same status-path inventory captured before this report update. The prepared SQL, migration files, schema, application, configuration and `.env` were not modified. No SQL, migration, provisioning, backup/restore, database write, external connection or production operation occurred.

**Final verdict: `PARTIAL` — the prepared client exists, but this execution context cannot reach the required IPv6 loopback listener and cannot inspect the PostgreSQL service. The exact underlying service-versus-isolation cause remains unresolved. Do not treat prior catalog snapshots as current or execute migrations from this assessment.**

## Final live preflight completion attempt — 2026-12-09

### Identity gate attempt in this execution context

Repository identity passed again: `C:\jeasr_App\jeasr`, branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; staged count 0. Before this report update, the worktree had 190 tracked modified paths and 185 untracked paths (375 total). The existing report and preflight SQL were present.

One explicit-target `psql` identity attempt was made with `-h ::1 -p 5432 -U postgres -d jeasr_db -w`, running only `BEGIN TRANSACTION READ ONLY; SELECT current_database(), current_user, version(), inet_server_addr(), inet_server_port(), pg_is_in_recovery(); COMMIT;`. It failed before returning a database result: exit code 2, `connection to server at "::1", port 5432 failed: Connection timed out (0x0000274C/10060)`. This is consistent with the prior sandbox observation. The user's separately verified native PowerShell identity result is user-supplied evidence and was not reproduced here. No migration-specific statement was run after the identity gate failed.

### Check totals and classifications

- Successful live SQL checks in this execution: **0**.
- Failed live connection/identity checks: **1** (the psql identity attempt; no SQL result returned).
- Statements in the prepared preflight not executed: **42**.
- Verified migration-specific data-conflict counts: **none**; actual values remain unknown, not zero.
- Migration classification remains: 0 `SAFE_TO_CONSIDER`, 0 currently verified `BLOCKED_BY_DATA`, 0 currently verified `BLOCKED_BY_SCHEMA`, 0 currently verified `BLOCKED_BY_OWNERSHIP_OR_PRIVILEGES`, 4 `HIGH_RISK_REQUIRES_MANUAL_REVIEW`, 14 `NOT_ENOUGH_EVIDENCE` (18 total).
- Highest-risk source changes remain #4 (schema/backfill/constraint reconciliation), #9 (random irreversible passcode replacement), #11 (OTP security/role/trigger behavior), and #15 (protected F-12 security-definer/privilege setup). No migration is genuinely `SAFE_TO_CONSIDER` without the missing live checks.

### Safe native PowerShell procedure for the verified local session

The prior runner used Node spawnSync with -w. -w disables password prompts, and spawnSync does not attach its child process to the current interactive console. Replacing -w with -W in spawnSync does not establish interactive prompting. The procedure below calls the fixed psql.exe directly from native Windows PowerShell, with stdin attached to that console and no Start-Process, child-process wrapper, stdin redirection, or pipe around psql. psql -W forces the local password prompt. The password is never an argument, environment variable, file, or log entry. PostgreSQL documents -W and the behavior of -f here: https://www.postgresql.org/docs/18/app-psql.html

Do not enable PowerShell transcription during password entry. Run Stage A, inspect the six output fields, then run Stage B as a separate block in the same PowerShell session. Stage B refuses to start unless Stage A validated every field. If the session closes, repeat Stage A. Every psql call explicitly supplies ::1, 5432, jeasr_db, and postgres; it does not rely on PGHOST, PGSERVICE, or implicit target defaults.

#### Stage A — interactive identity gate

Run from the repository root in a normal interactive Windows PowerShell console. psql is invoked directly; only the query result is directed to a short-lived temporary file, not the console input. The temp file is deleted immediately. This stage does not read or execute the 42-check file.

~~~powershell
Set-Location 'C:\jeasr_App\jeasr'
$Psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$SqlPath = 'apps/backend/prisma/preflight/20261208_pending_migrations_read_only.sql'
$global:JEASRPreflightIdentityGatePassed = $false
$IdentityOutput = [System.IO.Path]::GetTempFileName()
$IdentitySql = "BEGIN TRANSACTION READ ONLY; SELECT current_database(), current_user, version(), inet_server_addr()::text, inet_server_port(), CASE WHEN pg_is_in_recovery() THEN 't' ELSE 'f' END; COMMIT;"
try {
    & $Psql -X -W -A -t -F '|' -v ON_ERROR_STOP=on -h '::1' -p '5432' -U 'postgres' -d 'jeasr_db' -o $IdentityOutput -c $IdentitySql
    $IdentityExit = $LASTEXITCODE
    if ($IdentityExit -ne 0) { throw "Identity query failed (psql exit $IdentityExit). Stop; do not run Stage B." }
    $IdentityRow = [System.IO.File]::ReadAllText($IdentityOutput).Trim()
    $IdentityFields = [regex]::Split($IdentityRow, '\|')
    if ($IdentityFields.Count -ne 6) { throw 'Identity output must contain exactly six fields. Stop; do not run Stage B.' }
    $IdentityFields = @($IdentityFields | ForEach-Object { $_.Trim() })
    $IdentityOK =
        ($IdentityFields[0] -eq 'jeasr_db') -and
        ($IdentityFields[1] -eq 'postgres') -and
        ($IdentityFields[2] -match '^PostgreSQL 18\.4(\s|$)') -and
        ($IdentityFields[3] -eq '::1/128') -and
        ($IdentityFields[4] -eq '5432') -and
        ($IdentityFields[5] -eq 'f')
    if (-not $IdentityOK) { throw ('Identity mismatch; stop without Stage B. Returned row: ' + $IdentityRow) }
    Write-Host ('IDENTITY=' + ($IdentityFields -join '|'))
    Write-Host 'IDENTITY_GATE=PASS; inspect all six fields above before Stage B.'
    $global:JEASRPreflightIdentityGatePassed = $true
}
finally {
    Remove-Item -LiteralPath $IdentityOutput -Force -ErrorAction SilentlyContinue
}
~~~

The six fields are database, role, version, server address, port, and recovery state. The accepted values are jeasr_db, postgres, a version beginning PostgreSQL 18.4, ::1/128, 5432, and f. The exact confirmed address ::1/128 is accepted; every other address is rejected. Any psql error, malformed row, or mismatch throws before Stage B. The owner-reported successful interactive identity row was jeasr_db|postgres|PostgreSQL 18.4 on x86_64-windows, compiled by msvc-19.44.35227, 64-bit|::1/128|5432|f. The earlier -w error fe_sendauth: no password supplied means prompting was disabled; it does not establish a bad password or an unavailable database.

#### Stage B — 42 isolated read-only checks

Run separately only after inspecting Stage A's IDENTITY_GATE=PASS. A same-session gate prevents running these checks after Stage A failure. The generator reads the unchanged SQL file, requires exactly 42 SELECT/WITH statements, and creates a temporary psql script and result file outside the repository. The original 42 statements are inserted unchanged. One direct psql process is then invoked with -W. Before any preflight statement, that same connection runs and verifies the complete identity predicate; a mismatch or query error quits the script with all 42 checks not run. Each statement has its own BEGIN TRANSACTION READ ONLY and COMMIT; any failed statement is recorded by SQLSTATE, rolled back, and followed by the next independent transaction. No check is treated as zero when it errors or references a missing object.

~~~powershell
if (-not $global:JEASRPreflightIdentityGatePassed) { throw 'Stage A has not passed in this PowerShell session. Stop.' }
if ($Psql -ne 'C:\Program Files\PostgreSQL\18\bin\psql.exe' -or $SqlPath -ne 'apps/backend/prisma/preflight/20261208_pending_migrations_read_only.sql') { $global:JEASRPreflightIdentityGatePassed = $false; throw 'Target paths changed since Stage A. Rerun and verify Stage A.' }
$PsqlScript = [System.IO.Path]::GetTempFileName()
$PsqlOutput = [System.IO.Path]::GetTempFileName()
try {
    $Generator = @'
const fs=require('node:fs');
const sqlPath=process.argv[2], scriptPath=process.argv[3], outputPath=process.argv[4];
function splitStatements(src) {
  const out=[]; let start=0, depth=0, mode='normal', block=0, dollar='';
  for(let i=0;i<src.length;i++) {
    const c=src[i], n=src[i+1]||'';
    if(mode==='line'){if(c==='\n')mode='normal';continue;}
    if(mode==='block'){if(c==='/'&&n==='*'){block++;i++;}else if(c==='*'&&n==='/'){block--;i++;if(!block)mode='normal';}continue;}
    if(mode==='single'){if(c==="'"&&n==="'")i++;else if(c==="'")mode='normal';continue;}
    if(mode==='double'){if(c==='"'&&n==='"')i++;else if(c==='"')mode='normal';continue;}
    if(mode==='dollar'){if(src.startsWith(dollar,i)){i+=dollar.length-1;mode='normal';}continue;}
    if(c==='-'&&n==='-'){mode='line';i++;continue;}
    if(c==='/'&&n==='*'){mode='block';block=1;i++;continue;}
    if(c==="'"){mode='single';continue;}
    if(c==='"'){mode='double';continue;}
    if(c==='$'){const m=src.slice(i).match(/^\$(?:[A-Za-z_][A-Za-z_0-9]*)?\$/);if(m){dollar=m[0];mode='dollar';i+=dollar.length-1;continue;}}
    if(c==='(')depth++;else if(c===')')depth--;
    else if(c===';'&&depth===0){const s=src.slice(start,i).trim();if(s)out.push(s);start=i+1;}
    if(depth<0)throw new Error('Unbalanced SQL parentheses');
  }
  if(mode!=='normal'&&mode!=='line')throw new Error('Unterminated SQL quote/comment');
  if(depth!==0)throw new Error('Unbalanced SQL parentheses');
  const tail=src.slice(start).trim();if(tail)out.push(tail);return out;
}
function firstKeyword(s) {
  let x=s.trim();
  while(x.startsWith('--')||x.startsWith('/*')) {
    if(x.startsWith('--')){const e=x.indexOf('\n');x=e<0?'':x.slice(e+1).trimStart();}
    else{const e=x.indexOf('*/');if(e<0)throw new Error('Unterminated leading comment');x=x.slice(e+2).trimStart();}
  }
  return (x.match(/^([A-Za-z]+)/)||[])[1]?.toUpperCase()||'';
}
const statements=splitStatements(fs.readFileSync(sqlPath,'utf8'));
if(statements.length!==42||statements.some(s=>!['SELECT','WITH'].includes(firstKeyword(s))))throw new Error('Static gate failed: expected 42 SELECT/WITH statements.');
const psqlPath=p=>p.replace(/\\/g,'/').replace(/'/g,"''");
const lines=['\\set ON_ERROR_STOP off','\\pset format unaligned','\\pset tuples_only on','\\f |',"\\o '"+psqlPath(outputPath)+"'"];
lines.push('\\set jeasr_stageb_identity_ok false',"SELECT current_database()='jeasr_db' AND current_user='postgres' AND version() LIKE 'PostgreSQL 18.4 %' AND inet_server_addr()::text='::1/128' AND inet_server_port()=5432 AND NOT pg_is_in_recovery() AS jeasr_stageb_identity_ok",'\\gset','\\if :jeasr_stageb_identity_ok',"SELECT 'STAGE_B_IDENTITY_GATE=PASS';");
for(let i=0;i<statements.length;i++){
  const s=statements[i], m=s.match(/SELECT\s+'([^']+)'\s+AS\s+(?:check_name|migration_name)/i);
  const label=(m?m[1]:'statement_'+String(i+1).padStart(2,'0')).replace(/[^A-Za-z0-9_]/g,'_');
  const id=String(i+1).padStart(2,'0');
  const err="SELECT 'CHECK_END|"+id+"|SQL_ERROR|' || :'jeasr_error_state' || '|"+label+"';";
  lines.push('BEGIN TRANSACTION READ ONLY;','\\if :ERROR','\\set jeasr_error_state :SQLSTATE','ROLLBACK;',err,'\\else',s+';','\\if :ERROR','\\set jeasr_error_state :SQLSTATE','ROLLBACK;',err,'\\else','COMMIT;','\\if :ERROR','\\set jeasr_error_state :SQLSTATE','ROLLBACK;',err,'\\else',"SELECT 'CHECK_END|"+id+"|EXECUTED|"+label+"';",'\\endif','\\endif','\\endif');
}
lines.push('\\else',"SELECT 'STAGE_B_IDENTITY_GATE=FAIL';",'\\endif');
fs.writeFileSync(scriptPath,lines.join('\n')+'\n',{encoding:'utf8'});
console.log('GENERATED_READ_ONLY_PSQL_SCRIPT statements='+statements.length);
'@
    $Generator | & node - $SqlPath $PsqlScript $PsqlOutput
    if ($LASTEXITCODE -ne 0) { throw 'Runner generation failed; psql checks were not started.' }

    & $Psql -X -W -v ON_ERROR_STOP=off -h '::1' -p '5432' -U 'postgres' -d 'jeasr_db' -f $PsqlScript
    $PsqlExit = $LASTEXITCODE
    if (-not (Test-Path -LiteralPath $PsqlOutput)) { throw "No result file (psql exit $PsqlExit); no result is treated as zero." }
    $ResultText = [System.IO.File]::ReadAllText($PsqlOutput)
    $StageBGatePassed = $ResultText -match '(?m)^STAGE_B_IDENTITY_GATE=PASS\s*$'
    if (-not $StageBGatePassed) { Write-Host 'STAGE_B_IDENTITY_GATE=FAIL_OR_UNVERIFIED; all 42 checks not run.' }
    $Markers = [regex]::Matches($ResultText, '(?m)^CHECK_END\|(\d{2})\|(EXECUTED|SQL_ERROR\|[A-Z0-9]{5})\|([A-Za-z0-9_]+)\s*$')
    if (-not $StageBGatePassed) { $Markers = @() }
    $Counts = @{ PASS=0; FAILED=0; UNVERIFIED=0; NOT_RUN=0 }
    $Kinds = @{ UNVERIFIED_MISSING_OBJECT=0; PERMISSION_DENIED=0; UNVERIFIED_QUERY_ERROR=0; UNVERIFIED_RESULT_REVIEW=0 }
    $Seen = @{}
    $Offset = 0
    foreach($Marker in $Markers){
        $Id=$Marker.Groups[1].Value
        if($Seen.ContainsKey($Id)){continue}
        $Seen[$Id]=$true
        $Segment=$ResultText.Substring($Offset,$Marker.Index-$Offset)
        $Offset=$Marker.Index+$Marker.Length
        $State=$Marker.Groups[2].Value
        if($State.StartsWith('SQL_ERROR|')){
            $Code=$State.Substring(10)
            if($Code -in @('42P01','42703','42704')){$Counts.UNVERIFIED++;$Kinds.UNVERIFIED_MISSING_OBJECT++}
            elseif($Code -eq '42501'){$Counts.UNVERIFIED++;$Kinds.PERMISSION_DENIED++}
            else{$Counts.UNVERIFIED++;$Kinds.UNVERIFIED_QUERY_ERROR++}
        }
        elseif($Segment -match 'UNVERIFIED_MISSING_OBJECT|UNVERIFIED_QUERY_ERROR|OBJECT_PRESENT_DEFINITION_UNVERIFIED|\bUNKNOWN\b'){
            $Counts.UNVERIFIED++;$Kinds.UNVERIFIED_RESULT_REVIEW++
        }
        elseif($Segment -match 'VERIFIED_NONZERO|OBJECT_PRESENT_CONFLICTING|OBJECT_PRESENT_INVALID'){$Counts.FAILED++}
        elseif(($Id -eq '01' -and $Segment -match '00_connection\|t\|t\|t\|::1/128\|t\|t\|f') -or $Segment -match 'VERIFIED_ZERO|OBJECT_ABSENT|OBJECT_PRESENT_MATCHING_DEFINITION'){$Counts.PASS++}
        else{$Counts.UNVERIFIED++;$Kinds.UNVERIFIED_RESULT_REVIEW++}
    }
    $Counts.NOT_RUN=42-$Seen.Count
    Write-Host '--- Preflight result rows (aggregate/catalog output only) ---'
    Write-Host $ResultText
    Write-Host ('SUMMARY total=42 pass='+$Counts.PASS+' failed='+$Counts.FAILED+' unverified='+$Counts.UNVERIFIED+' not_run='+$Counts.NOT_RUN)
    Write-Host ('UNVERIFIED_DETAIL missing_object='+$Kinds.UNVERIFIED_MISSING_OBJECT+' permission_denied='+$Kinds.PERMISSION_DENIED+' query_error='+$Kinds.UNVERIFIED_QUERY_ERROR+' result_review='+$Kinds.UNVERIFIED_RESULT_REVIEW)
    Write-Host ('PSQL_EXIT_CODE='+$PsqlExit)
    Write-Host 'PASS means explicit zero/expected result; FAILED means a verified nonzero/conflict; UNVERIFIED includes missing objects, permission denial, SQL errors, and results requiring review. No result authorizes a migration.'
}
finally {
    Remove-Item -LiteralPath $PsqlScript,$PsqlOutput -Force -ErrorAction SilentlyContinue
}
~~~

The result categories are exclusive. A SQLSTATE 42P01, 42703, or 42704 maps to UNVERIFIED_MISSING_OBJECT; 42501 maps to PERMISSION_DENIED; any other SQL failure maps to UNVERIFIED_QUERY_ERROR. Query-returned UNVERIFIED_MISSING_OBJECT, UNVERIFIED_QUERY_ERROR, or OBJECT_PRESENT_DEFINITION_UNVERIFIED stays unverified. VERIFIED_NONZERO and conflicting/invalid object definitions are FAILED. An unrecognized result is UNVERIFIED_RESULT_REVIEW. A check without an end marker is NOT_RUN. Missing objects and errors are never treated as zero. The generated script uses psql's default continue-after-error behavior with ON_ERROR_STOP off and rolls back the failed transaction before continuing. psql documents this behavior and its ERROR/SQLSTATE variables at https://www.postgresql.org/docs/18/app-psql.html

PASS describes only the returned preflight result; it is not approval to apply a migration. Review all result rows and the existing risk assessment. Do not run migrations, provisioning SQL, DDL, DML, grants, or repairs.

### Runner corrections and static validation — 2026-12-09

- Replaced the spawnSync/-w design with direct calls from interactive Windows PowerShell to C:\Program Files\PostgreSQL\18\bin\psql.exe using -W. The password is entered only at psql's local prompt and is not stored in arguments, environment variables, temporary files, or logs.
- Stage A checks six fields separately: jeasr_db, postgres, PostgreSQL 18.4, ::1/128, 5432, and f. Any mismatch prevents Stage B. The actual confirmed IPv6 loopback representation ::1/128 passes.
- Stage B requires the same-session Stage A gate and rechecks the identity predicate on its own psql connection before any preflight statement; mismatch or query error quits before the 42 checks. It generates temporary wrapper/output files, leaves the 42 original statements unchanged, and uses one independent READ ONLY transaction per statement with rollback and continuation after errors.
- The final summary reports PASS, FAILED, UNVERIFIED, and NOT_RUN totals plus the distinct missing-object, permission-denied, query-error, and result-review counts. Unrecognized outcomes remain unverified.
- This is a documentation change only. Static validation is performed after the edit; this runner, psql, SQL, and database are not executed or contacted.

### Current final status

The earlier automated runner attempt produced **0 successful preflight checks, 1 failed identity attempt, and 42 checks not run** because it used -w and supplied no password. The owner later reported a separate successful interactive psql -W identity query with the expected row, including server address ::1/128. That confirms the interactive connection identity only; it is not a result for any of the 42 preflight checks. No runner, psql process, database connection, or preflight query was executed during this documentation correction. The six-category migration counts remain **0 / 0 / 0 / 0 / 4 / 14** in the required order, with no change to migration conclusions. This report is the only file updated; no migration/provisioning occurred and the Git index was not changed.
