# JEASR Local Bootstrap Report — STOPPED BEFORE DATABASE MUTATION

Date: 2026-12-04  
Mission: JEASR-LOCAL-BOOTSTRAP-001  
Repository: `C:\jeasr_App\jeasr`

## Result

**PARTIAL — BLOCKED BEFORE PROVISIONING.** The configured database target is a local development target, but PostgreSQL is stopped/unreachable and a cold backup could not be fully hash-verified because a WAL file was held open. The authorization required a reliable backup before any database mutation. No migration, role, privilege, environment, or database-content change was made. Backend startup was not attempted.

## Repository and configuration discovery

- Backend working directory: `C:\jeasr_App\jeasr\apps\backend`.
- Effective `DATABASE_URL` came from `apps/backend/.env` (the file was parsed in memory; its value was not printed or recorded). Sanitized target: scheme `postgresql`, host `localhost`, port `5432`, database `jeasr_db`, login name `postgres`.
- The configured login name is `postgres`; its actual PostgreSQL `rolsuper` and effective grants could not be queried because the server was unavailable. Do not assume this is a restricted normal application identity; verify before manual testing.
- `NODE_ENV` was unset in the inspected process and backend `.env`; `main.ts` defaults it to `development`.
- `OTP_PROOF_INGEST_DATABASE_URL` and `OTP_RECOVERY_EXECUTION_DATABASE_URL` were absent from both process environment and backend `.env`.
- No connection-string passwords, tokens, keys, or `.env` values are included in this report.
- PostgreSQL 18 tools exist at `C:\Program Files\PostgreSQL\18\bin` but are not on PATH. The data directory is `C:\Program Files\PostgreSQL\18\data`; its `PG_VERSION` is 18. The directory contains database files (2,681 files, 98,005,814 bytes reported during discovery), so it was treated as containing valuable existing data.
- `pg_ctl status` reported no server running; `pg_isready` reported no response at localhost:5432. No PostgreSQL process or listener was observed. Service Control Manager inspection returned access denied, so Windows service registration/state could not be independently verified.
- `pg_tblspc` had no entries; `pg_wal` is inside the data directory. A stale `postmaster.pid`/`postmaster.opts` pair exists (timestamps 2026-11-30); it was not removed or changed.

The local URL and development mode establish the configured target as local development with high confidence. No database connection was made because the server was not accepting connections. Consequently, the exact database catalog, migration ledger, role membership, grants, and whether the named database exists in the local cluster remain **NOT VERIFIED**.

## Backup protection phase and blocker

Because the local PostgreSQL data directory is non-empty, a cold copy was started before any database mutation at:

`C:\Users\mega tech\AppData\Local\JEASR\backups\postgresql18_cold_cluster_20261204_011440`

The copy completed with the same reported file count and total bytes as the source. Hash verification did **not** complete: PowerShell could not read `C:\Program Files\PostgreSQL\18\data\pg_wal\00000001000000000000000C` because another process had it open. Therefore the copy is **unverified and must not be relied on as a recovery backup**. No manifest was written. The partial copy was preserved; it was not deleted, replaced, or retried.

The sharing violation conflicts with `pg_ctl status` (no server) and the absence of an observed PostgreSQL process/listener. Its owner/cause is unresolved. Under the mission stop condition, no further backup attempt or PostgreSQL start was made.

## OTP database architecture and prerequisites (source inspection)

- `otp-recovery-database.service.ts:17-50, 60-93, 107-140` requires dedicated PostgreSQL URLs, validates URL shape, creates two Prisma clients, and connects them during Nest module initialization. There is no fallback to `DATABASE_URL`.
- `auth.module.ts:43-56` registers both clients as mandatory providers. The first missing URL fails during provider construction; after it is supplied, the other missing URL will also block initialization.
- `otp-recovery-database.service.spec.ts:35-81` explicitly tests fail-closed behavior for missing/blank variables and asserts no `DATABASE_URL` fallback.
- `schema.prisma:957-1050` defines `OtpSendAttempt`, `OtpRecoveryProof`, and `OtpRecoveryAudit`. The foundation migration creates these tables and the `jeasr_otp_proof_ingestor` and `jeasr_otp_recovery_operator` guard roles (`20261127000000_add_otp_recovery_proof_foundation/migration.sql:11-320`).
- `prisma/provisioning/otp-recovery-identities.sql:1-73` requires that foundation migration first, creates separate login roles, grants them membership in the narrow guard roles, and gives only the documented table/schema permissions. It explicitly excludes the normal application identity from those memberships.
- Intended topology: three different login identities (`DATABASE_URL`, `OTP_PROOF_INGEST_DATABASE_URL`, `OTP_RECOVERY_EXECUTION_DATABASE_URL`) against the same local PostgreSQL database and `public` schema. Same credentials for the normal app and either OTP identity are not permitted by the documented least-privilege design. Physical database separation is not supported by the current shared tables/FK arrangement.
- No runtime migration status could be queried. The only source-backed minimum for the proof tables and guard roles is `20261127000000_add_otp_recovery_proof_foundation`; role provisioning follows it. Any migration replay must be planned against the complete existing migration ledger so later pending migrations are not applied inadvertently.

## OTP recovery wiring limitation

`OtpRecoveryProofService` holds authenticated evidence ingestion and recovery methods (`otp-recovery-proof.service.ts:366-557`). A source search found no non-test production call sites for `ingestAuthenticatedEvidence` or `recover`, and `AuthModule` does not register an `OTP_EVIDENCE_AUTHENTICATOR` provider. Without that authenticator, evidence ingestion intentionally fails closed. Standard OTP verification/resend flows use their separate services. Thus the missing URL definitely blocks Nest startup, while the evidence-ingestion/recovery pathway itself is not currently demonstrated as operational. Whether mandatory startup coupling should remain is a design question; no bypass or source change was made.

## Commands and actions

Read-only discovery commands/results:

| Command/action | Result |
|---|---|
| Sanitized PowerShell parse of effective `DATABASE_URL`, OTP URL variable presence, and `NODE_ENV` | Local target metadata recorded above; no secret values printed. |
| `Get-Command psql,pg_dump,pg_restore,pg_isready` | Not found on PATH. Absolute PostgreSQL 18 executables exist under `C:\Program Files\PostgreSQL\18\bin`. |
| `pg_ctl status -D "C:\Program Files\PostgreSQL\18\data"` | Exit 3; `pg_ctl: no server running`. |
| `pg_isready -h localhost -p 5432` | Exit 2; `localhost:5432 - no response`. |
| `robocopy "C:\Program Files\PostgreSQL\18\data" <new backup path> /E /COPY:DAT /DCOPY:DAT /XJ /R:0 /W:0 /NP /NFL /NDL` | Cold copy created; file count/size matched; later source hash read failed on a WAL file with a sharing violation. Backup verification failed; no retry. |
| Git status/branch/HEAD checkpoint | No Git operation other than read-only status/rev-parse/branch inspection. |

Not performed: PostgreSQL connection/catalog query, database creation, migration status/apply, role/password/grant changes, environment edits, Nest startup, API health request, email/provider calls, or source/dependency changes.

## Remaining blockers and safest next step

1. Have the local PostgreSQL owner identify the process/handle using the WAL file and provide an approved way to confirm the cluster is fully stopped. Do not terminate an unknown process.
2. Create and hash-verify a consistent recoverable backup of this local cluster. The partial copy above is not verified and should be preserved until an owner decides its disposition.
3. Only after backup verification, start/connect to the confirmed local cluster and inspect database/migration/role state. Do not apply migrations until the exact local target and pending migration set are confirmed.
4. If provisioning is then authorized to continue, apply only the missing required OTP foundation migration, run the reviewed identity provisioning SQL, create/set credentials out of band, and verify each identity’s effective permissions without granting membership to the application identity.
5. Configure the three local URLs securely without printing values; verify target database/schema match and all three login identities differ; then start Nest and check local health. Startup success alone would not prove OTP recovery end to end.

## Git and file preservation

Before the report: branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; status 356 rows (190 tracked, 166 untracked), 0 staged. The four PRA audit documents were already present at that checkpoint.

The only repository file intentionally created by this bootstrap attempt is this report. No repository source, tests, schema, migrations, dependencies, configuration, or `.env` was modified. The cold-copy directory is outside the repository. After this report, status is expected to be 357 rows (190 tracked, 167 untracked), 0 staged, with the same branch and HEAD. No staging, commits, destructive Git operation, production/staging access, database mutation, deployment, real email, or provider call occurred.
