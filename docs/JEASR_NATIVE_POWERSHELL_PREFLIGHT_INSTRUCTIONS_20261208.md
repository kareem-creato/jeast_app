# Native Windows PowerShell: Read-Only Migration Preflight

## Purpose and safety

Run the prepared SQL file against the **local** PostgreSQL instance only, explicitly forced to IPv6 loopback `::1`, port `5432`, database `jeasr_db`. Do not rely on `PGHOST`, `PGSERVICE`, or implicit connection defaults. Every executable statement is a read-only `SELECT`/`WITH SELECT`; the file does not apply, resolve, or repair migrations. It reports aggregate counts, catalog identifiers, booleans, and result classifications, not personal row values or secrets.

**Do not run** `prisma migrate deploy`, `prisma migrate dev`, `prisma migrate resolve`, `db push`, the OTP provisioning SQL, or any role/grant command during this preflight.

## Working directory and input file

Open the approved native Windows PowerShell session that already has access to the local database. Set the repository and SQL file paths:

```powershell
$Repo = 'C:\jeasr_App\jeasr'
$Sql = Join-Path $Repo 'apps\backend\prisma\preflight\20261208_pending_migrations_read_only.sql'
Set-Location (Join-Path $Repo 'apps\backend')
```

Use the native Windows PowerShell environment and the already approved local PostgreSQL authentication mechanism. Every `psql` command below explicitly supplies `-h ::1 -p 5432 -d jeasr_db`. Do not print or inspect `PGHOST`, `PGSERVICE`, other environment variables, or connection strings. Do not put a password or connection string in a command, script, or transcript. If the approved mechanism is unavailable, stop; do not add credentials to command arguments.

## Stage A — Standalone connection identity check

Run this standalone query first. It is a separate `psql` process and makes no schema or data changes:

```powershell
$IdentitySql = "SELECT current_database() AS database_name, version() AS server_version, inet_server_addr() AS server_address, inet_server_port() AS server_port, current_database()='jeasr_db' AS expected_database, current_user='postgres' AS expected_local_user, version() LIKE 'PostgreSQL 18.%' AS expected_major_version, inet_server_port()=5432 AS expected_port, inet_server_addr()::text IN ('::1','127.0.0.1') AS expected_loopback_address;"
$IdentityOutput = & psql -X -h ::1 -p 5432 -d jeasr_db -c $IdentitySql 2>&1
$IdentityExit = $LASTEXITCODE
$IdentityOutput
"IDENTITY_EXIT=$IdentityExit"
```

Inspect the returned row. Proceed to Stage B only if the query exits successfully and `expected_database`, `expected_major_version`, `expected_port`, and `expected_loopback_address` are all true. The expected local user check is separate: confirm `current_user` is the approved local role and `expected_local_user` is true. If any check fails or the query cannot connect, stop. Do not treat the first row of the multi-statement file as a gate: `psql -f` does not stop later statements merely because a returned boolean is false.

## Stage B — Complete read-only preflight

Only after Stage A has been manually confirmed, run the complete file in a new process with the same explicit target:

## Verify file contents before running

This PowerShell check lists executable non-comment statements and rejects any statement whose leading verb is not `SELECT` or `WITH` (the `WITH` clause is used only for SELECT queries):

```powershell
$SqlText = Get-Content -LiteralPath $Sql -Raw
$SqlText = [regex]::Replace($SqlText, '(?m)^\s*--[^\r\n]*', '')
$Statements = @($SqlText -split ';' | Where-Object { $_.Trim() })
$Bad = $Statements | Where-Object { $_ -notmatch '^\s*(SELECT|WITH)\b' }
if ($Bad) { throw 'Preflight file contains a non-read-only statement; do not execute it.' }
'Read-only statement prefix check passed.'
```

This check is a convenience, not a SQL parser, and a SELECT prefix alone does not establish read-only behavior. Review each complete statement and invoked function too. The prepared statements use SELECT/SELECT-CTEs and catalog inspection, aggregate, scalar, and privilege-check functions only. They contain no DML/DDL, write-capable function calls, session changes, temporary objects, explicit locks, or role/privilege changes. Do not run the file if any statement or function has changed.

## Execute and capture sanitized output

### New-process mode: `psql -f`

This starts a **new psql process**. It must authenticate independently through the approved local mechanism available to that process (for example, the user's already configured local authentication). An open interactive psql session does not authenticate this separate process. `-X` ignores psql startup files. Do not enable `ON_ERROR_STOP`: some data queries reference tables that may be absent because a migration is pending; psql reports that read-only error and continues to later checks.

```powershell
$Output = & psql -X -h ::1 -p 5432 -d jeasr_db -f $Sql 2>&1
$PsqlExit = $LASTEXITCODE
$Output
"PREFLIGHT_PSQL_EXIT=$PsqlExit"
```

The host, port, and database are explicit; no credential is supplied in the command. `$Output` contains only psql output/errors. Do not write it over an existing report or user file. Do not proceed if Stage A was not successful and verified. Do not enable `ON_ERROR_STOP`: individual missing-object errors must not prevent later independent diagnostics from running.

### Interactive mode: `psql` and `\i`

This opens and authenticates a psql process against the explicit local target. At its prompt, run the same Stage A identity query and verify every target condition before executing `\i` in that **same session**:

```text
psql -X -h ::1 -p 5432 -d jeasr_db
```

At the psql prompt, run this identity query and inspect its result:

```sql
SELECT current_database() AS database_name, version() AS server_version, inet_server_addr() AS server_address, inet_server_port() AS server_port, current_database()='jeasr_db' AS expected_database, current_user='postgres' AS expected_local_user, version() LIKE 'PostgreSQL 18.%' AS expected_major_version, inet_server_port()=5432 AS expected_port, inet_server_addr()::text IN ('::1','127.0.0.1') AS expected_loopback_address;
```

Only after manually confirming all conditions, enter this separately:

```text
\i 'C:/jeasr_App/jeasr/apps/backend/prisma/preflight/20261208_pending_migrations_read_only.sql'
```

Run `\i` only after you have inspected the identity row and confirmed database, server major version, port, loopback address, and the expected local user. If any condition fails, quit without running `\i`. An interactive session does not authenticate a separate PowerShell `psql -f` process. Do not enable a transcript that records secret prompts or enter credentials into a command line. The identity query is a separate gate; the identity row inside the full SQL file is informational and does not stop later statements.

To save output, direct only the query result stream to a local report file after confirming the output contains no unexpected columns or values. Prefer copying aggregate counts and booleans into the migration report manually. Do not capture connection prompts, environment variables, or a connection string. If using PowerShell redirection, first ensure the destination is a new task output file and not a protected/pre-existing file; do not overwrite an existing report or user file.

## Reporting results and errors

- Preserve each result’s `check_name` / `migration_name` label and aggregate counts/booleans.
- Successful data-count queries emit `VERIFIED_ZERO` or `VERIFIED_NONZERO` where a result status is provided. `VERIFIED_ZERO` is valid only when the query actually completed successfully and all required relations and columns are confirmed present. For the schema-reconciliation backfill check, a missing required column is explicitly `UNVERIFIED_MISSING_OBJECT`.
- Report SQL errors exactly enough to identify the migration/check and PostgreSQL error code, but redact connection details and any unexpected row content.
- Classify every data check as exactly one of `VERIFIED_ZERO`, `VERIFIED_NONZERO`, `UNVERIFIED_MISSING_OBJECT`, or `UNVERIFIED_QUERY_ERROR`.
- Several checks necessarily reference tables that are created by pending migrations. PostgreSQL resolves those relation names before evaluating a SELECT, so a missing table produces a query error rather than a result row; the SQL deliberately does not disguise that error as a zero. When a data statement fails, use its exact error and the relation/column catalog results: absent required relation/column means `UNVERIFIED_MISSING_OBJECT`; if catalog says required objects exist, classify it `UNVERIFIED_QUERY_ERROR`. A column absent from a required table is also `UNVERIFIED_MISSING_OBJECT`. Do not infer zero from a missing result, a false presence bit, or a failed statement. If one statement reports several counts and any prerequisite is missing, classify the entire statement `UNVERIFIED_MISSING_OBJECT`.
- A catalog item is `OBJECT_ABSENT`, `OBJECT_PRESENT_MATCHING_DEFINITION`, `OBJECT_PRESENT_CONFLICTING_DEFINITION`, or `OBJECT_PRESENT_INVALID/UNVALIDATED` according to its corresponding signature/status columns. Some generic relation/column inventory rows intentionally say `OBJECT_PRESENT_DEFINITION_UNVERIFIED`; do not upgrade those to matching without checking the dedicated index, FK, constraint, or trigger signature rows. A presence bit alone is not proof of a matching definition. `users_email_key` is expected absent after the source migration drops the global email unique index; its continued presence is a conflict with that migration's target state.
- Do not interpret zero rows from a missing/failed query as zero conflicts.
- A positive duplicate, orphan, invalid-value, partial-history, invalid-index, or conflicting-definition result is a stop condition for migration execution pending owner review.
- The F-12 section is inspection only. It does not authorize or provision F-12.

## Explicit stop condition

This task prepares diagnostics only. Do not run any migration, provisioning SQL, data repair, role creation, grant/revoke, or application bootstrap. Return the sanitized outputs and SQL errors for a subsequent migration-by-migration decision.
