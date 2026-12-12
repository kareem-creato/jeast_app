# JEASR OTP Local Bootstrap Readiness Assessment

**Date:** 2026-12-08  
**Repository:** `C:\jeasr_App\jeasr`  
**Scope:** Read-only source inspection and attempted read-only local catalog inspection. No bootstrap, SQL write, role/grant change, migration, or environment change was performed.

## Executive result

The OTP bootstrap is **not ready to execute**. Source inspection identifies the required objects and a least-privilege role/grant plan. A read-only catalog query could not connect from this execution environment (`SERVICE_UNAVAILABLE`; details redacted), so the present existence of tables, roles, grants, and migration-history records remains **UNKNOWN**. A prior reconciliation had reported these objects absent and 18 migrations pending, but that observation is historical and is not treated as current database evidence.

The application deliberately requires two separate PostgreSQL connection settings and does not fall back to `DATABASE_URL`. Do not use the `postgres` superuser for either dedicated identity. Do not bootstrap until the current local catalog and the complete migration backlog have been reviewed in an approved environment.

## 1. Foundation migration source review

Reviewed `apps/backend/prisma/migrations/20261127000000_add_otp_recovery_proof_foundation/migration.sql` (332 lines).

### Objects created

The migration conditionally creates two `NOLOGIN` guard/group roles (`jeasr_otp_proof_ingestor`, `jeasr_otp_recovery_operator`) and creates three tables in `public`:

| Table | Main constraints and indexes | References |
| --- | --- | --- |
| `otp_send_attempts` | UUID primary key; unique 64-hex token hash; unique message ID; unique idempotency key; purpose/state checks; owner/state consistency check; provider-message/state check; timestamp defaults; aggregate/state and subject-digest indexes; unique aggregate/idempotency index; partial unique active-attempt-per-aggregate index. | No foreign keys. |
| `otp_recovery_proofs` | UUID primary key; required 64-hex token/evidence hashes and 48-hex subject digest; purpose/event/observed-state/authentication/action checks; unique canonical evidence hash; unique source identity/reference; unique attempt/event/provider-message tuple; retention and consumption consistency checks; indexes on attempt and consumed time. | `attempt_id` references `otp_send_attempts.attempt_id` with `ON DELETE RESTRICT`. |
| `otp_recovery_audits` | UUID primary key; unique proof ID; constrained prior/new states and action; required source/operator/reason/evidence data; creation timestamp default; index on attempt ID. | `attempt_id` references `otp_send_attempts`; `proof_id` references `otp_recovery_proofs`; both `ON DELETE RESTRICT`. |

Across these objects the migration declares 17 indexes, counting primary-key and unique-constraint backing indexes. It adds trigger functions and triggers for immutable attempt identity, proof authorization/immutability/one-time consumption, proof append-only behavior, and authorized append-only audit insertion. It revokes proof/audit write privileges from `PUBLIC`; if `jeasr_app_role` exists, it revokes its proof/audit INSERT/UPDATE/DELETE and grants SELECT.

### Preconditions, dependency, and safety

- Direct SQL has no foreign key to an existing JEASR application table and does not require a pre-existing OTP table. Its FK dependencies are created inside this same migration in the order above.
- It assumes the `public` schema and requires a migration execution identity able to create roles (when absent), tables, indexes, functions and triggers, and apply ACL changes. Existing same-named objects, roles with unexpected attributes, or partial/manual prior application must be checked first: the table and index creation is not generally idempotent.
- This migration contains no application data backfill or row update. It is additive in table creation, but creates roles/functions/triggers and changes ACLs. It is not safe to execute blindly against an unknown or partially provisioned schema.
- Timestamp order places it after the existing 2026-11 migrations and before OTP amendments `20261127010000`, `20261127020000`, `20261127030000`; those amendments alter/index `otp_send_attempts`. The F-12 migration `20261127100000` also assumes `public.otp_send_attempts` and has its own separately documented provisioning prerequisites. F-12 remains outside this authorization.
- The SQL source is not proof that the migration is recorded as applied, nor that any target database has its full expected schema.

## 2. Provisioning SQL source review

Reviewed `apps/backend/prisma/provisioning/otp-recovery-identities.sql` (73 lines). This is a separate operator-run provisioning artifact, not automatically executed by Prisma migration or application startup. Its header requires the foundation migration to have been applied first.

It conditionally creates two LOGIN roles: `jeasr_otp_proof_ingest_login` and `jeasr_otp_recovery_exec_login`. It grants each membership in its corresponding `NOLOGIN` guard role and grants both `USAGE` on `public`.

| Login identity | Table privileges granted |
| --- | --- |
| Proof ingestion | `SELECT, UPDATE` on `otp_send_attempts`; `INSERT` on `otp_recovery_proofs`. |
| Recovery execution | `SELECT, UPDATE` on `otp_send_attempts`; `SELECT, UPDATE` on `otp_recovery_proofs`; `INSERT` on `otp_recovery_audits`. |

No sequence grants are present; the schema uses caller-provided UUID identifiers. The provisioning SQL contains no explicit `REVOKE`; revocation of PUBLIC/application proof and audit DML is performed by the foundation migration. Neither login is granted superuser, database ownership, CREATEDB, CREATEROLE, or membership in the normal app role by this file. The migration executor still needs elevated schema/role provisioning capability; the two runtime logins should not.

The script is **partially idempotent**: role creation is conditional and GRANTs may be repeated, but it does not validate or repair existing role attributes, passwords, unrelated memberships, or privilege drift. It assumes both guard roles and all three tables already exist. It will not make an already overprivileged role safe. Existing role attributes and effective grants therefore require independent preflight.

The listed table grants are scoped to the code's operations, including `SELECT` plus `UPDATE` for rows locked with `FOR UPDATE`. Effective privileges could be broader through ownership, PUBLIC, inherited memberships, or other grants; this could not be inspected live. In addition, `createAttempt()` inserts into `otp_send_attempts` through the normal `PrismaService`, while the reviewed provisioning script does not grant the ordinary app identity INSERT there. Confirm the actual normal-role owner/default ACL and make no additional grant without separate design review.

## 3. Live database inspection and migration status

The requested read-only Prisma catalog query used the configured local connection in memory without printing the connection string. It failed before returning catalog rows with sanitized classification **`SERVICE_UNAVAILABLE`**.

Consequently, current values are:

| Requested evidence | Current result |
| --- | --- |
| Database identity, server version/address/port, current role and recovery state | UNKNOWN in this execution environment. |
| Presence/definitions of all three OTP tables and referenced columns | UNKNOWN. |
| Presence/attributes/membership of both guard roles and both login roles | UNKNOWN. |
| Existing schema/table/sequence grants and effective privileges | UNKNOWN. |
| OTP foundation migration state (applied/pending/failed/incomplete) | UNKNOWN. |
| Current total pending/failed migration count | UNKNOWN. |
| Data collisions or incompatible same-named partial objects | UNKNOWN. |

A previous audit had observed 18 pending migrations and the OTP tables/roles absent at that time. This is **historical only** and must be refreshed; it is not a current inspection result. No retry via elevated or alternate execution context was made.

## 4. Service requirements, call sites, and startup behavior

Reviewed:

- `apps/backend/src/modules/auth/otp-recovery-database.service.ts` (lines 9–20, 43–48, 59–95, 98–143)
- `apps/backend/src/modules/auth/auth.module.ts` (lines 16–20, 43–56)
- `apps/backend/src/modules/auth/otp-recovery-proof.service.ts` (lines 287–303, 305–360, 362–..., 553–...)

`requireDedicatedDatabaseUrl()` rejects a missing/invalid setting and has no `DATABASE_URL` fallback. Both Prisma service providers are registered in `AuthModule`; their `onModuleInit()` calls `$connect()`. This means both dedicated settings/connections are a hard application startup dependency even if an operation is not invoked during ordinary startup.

- `createAttempt()` inserts a durable send-attempt record using the normal `PrismaService`.
- `ingestAuthenticatedEvidence()` uses the ingestion client and an authenticated-evidence transaction to record provider evidence and correlate it to an attempt.
- `recover()` uses the recovery client to lock/validate the proof and attempt, consume evidence, update state, and persist an audit.
- A source search of non-test backend files found no production call sites invoking `ingestAuthenticatedEvidence()` or `recover()`; the provider/service are registered, but no active application flow call was found. This is source-search evidence only, not runtime proof.

The dedicated identities express a security boundary and should not be collapsed into the normal app identity or superuser. Whether connecting both clients synchronously at startup is intentional product architecture or an unnecessary hard dependency is a separate design decision; this assessment does not propose changing it. The current missing-setting startup failure is consistent with the implemented fail-fast behavior.

## 5. Required prerequisites and safe order

No provisioning or migration command was run. Before an authorized bootstrap:

1. In an approved local PowerShell environment, re-check branch/worktree and use the existing local DB connection only for catalog reads. Confirm database identity is the intended local database; inspect all migration history including failed/incomplete rows and re-check table/role/ACL definitions.
2. Reconcile the entire pending migration set. The previously reported 18 pending migrations means a normal `prisma migrate deploy` would apply all pending migrations in order, not only the OTP foundation migration. Do not run it until each pending migration and its preconditions are approved.
3. Confirm no same-named partial tables, indexes, triggers, functions, or unexpected roles; check relevant uniqueness/data conditions for the later OTP amendments. Preserve historical rows.
4. Only after the foundation is safely recorded as applied, have an authorized database operator review/provision the two dedicated LOGIN identities and exact grants. Set unique credentials out of band using an approved secret manager/process; never use `postgres` for either runtime identity.
5. Configure local `OTP_PROOF_INGEST_DATABASE_URL` and `OTP_RECOVERY_EXECUTION_DATABASE_URL` with those respective least-privilege identities. Keep the ordinary `DATABASE_URL` separate. Do not expose values in shell history/logs.
6. Apply/reconcile the later OTP amendments in timestamp order only after review. Treat F-12's schema/provisioning and migration as separately protected work.
7. Verify effective grants and read-only connection identity for each role before attempting application startup. Any failure involving normal-role INSERT on `otp_send_attempts` needs a design/ACL decision, not an improvised grant.

### Can the OTP foundation be applied alone?

The SQL itself has no dependency on a pre-existing application table and could be reasoned about as a standalone DDL unit in a carefully controlled database. However, **there is no supported Prisma command here to deploy only this single migration while leaving earlier migrations pending**. `prisma migrate deploy` processes all pending migrations; manually executing one and marking it resolved out of order can desynchronize migration history and is not recommended. With the prior backlog of 18 pending migrations, a targeted OTP-only apply is not considered safe or supported without a separately designed and authorized migration reconciliation plan.

## 6. Commands reserved for a later authorized phase (not executed)

Read-only status command, from `apps/backend`:

```powershell
npx prisma migrate status
```

The following are **not authorized in this assessment** and must not be run until the full migration backlog and database preconditions are approved:

```powershell
npx prisma migrate deploy
```

`migrate deploy` may apply every pending migration, not just the OTP foundation. After an approved migration phase has applied and verified the foundation, an authorized operator could run the reviewed provisioning file from an approved `psql` session:

```text
\i 'C:/jeasr_App/jeasr/apps/backend/prisma/provisioning/otp-recovery-identities.sql'
\password jeasr_otp_proof_ingest_login
\password jeasr_otp_recovery_exec_login
```

These commands create/alter security posture and are **examples for a future separately authorized phase only**; none was executed. Configure the two URL settings only through the approved local secret mechanism after provisioning and grant verification. Do not use a superuser identity for application runtime.

## 7. Integrity and limitations

Initial and final checkpoint: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; staged changes `0`. Before report creation, `git status --porcelain=v1` contained 370 entries, including extensive pre-existing modifications and untracked files. This task preserved them; the only intended addition is this report. No database write, role/grant change, migration, environment/source/schema modification, staging, commit, or remote operation occurred. The database catalog result remains unavailable from this execution environment, and no runtime startup test was performed.

**Readiness verdict: NOT READY — refresh live catalog and reconcile the full pending migration backlog before any authorized bootstrap.**
