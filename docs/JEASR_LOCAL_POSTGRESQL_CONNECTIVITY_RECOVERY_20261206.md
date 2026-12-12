# JEASR Local PostgreSQL Connectivity Recovery — 2026-12-06

## Result

**PARTIAL — BLOCKED BY WINDOWS SERVICE ACCESS DENIAL.** The repository target was correct, but this process could not read the state or configuration of the specifically named Windows service. Since the service state and configured executable/data directory could not be confirmed, it was not started. No database connection, password change, migration, or database write was attempted.

## Repository identity and preservation

| Check | Result |
|---|---|
| Root | `C:\jeasr_App\jeasr` |
| Branch | `feature/institution-account-flow` (expected) |
| HEAD | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` (expected) |
| Staged paths before recovery | 0 |
| Status rows before report | 368 (190 tracked, 178 untracked) |

## Service and listener diagnostics

Only service `postgresql-x64-18` was queried.

| Check | Outcome |
|---|---|
| `Get-CimInstance Win32_Service` for exact service | Access denied by CIM provider |
| `Get-Service -Name postgresql-x64-18` | No service object returned in this process |
| `sc.exe queryex postgresql-x64-18` | Exit 5 (access denied) |
| `sc.exe qc postgresql-x64-18` | Exit 5 (access denied) |
| `Get-Process postgres,pg_ctl` | No matching process visible |
| Listener query for TCP 5432 | 0 listeners visible |
| `C:\Program Files\PostgreSQL\18\bin\pg_isready.exe -h 127.0.0.1 -p 5432` | `127.0.0.1:5432 - no response`; exit 2 |

The service executable, configured data directory, service account, service PID/state, and listener owner/parent process could not be established in this execution context. The earlier audit identified a PostgreSQL 18 installation and data directory, but that historical information is not enough to prove the current Windows service configuration. Because the service state could not be proven STOPPED and its configuration could not be matched, no start request was sent. No restart or termination was attempted.

## Recent log inspection

Read-only metadata/tail inspection covered the three newest log files found under the expected local PostgreSQL 18 `log`/`pg_log` folders. The newest listed file was dated 2026-12-05. No recognized startup-ready, clean-shutdown, listener-bind, permission, authentication, PANIC, or incompatible-data-directory event was emitted by the sanitized filter. This does not establish that the logs are complete or that no earlier startup failure exists; exact log lines and any identifiers were not displayed.

## Configured database connection

`apps/backend/.env` was not read for this recovery attempt, and no database connection attempt was made. The previous rotation phase had already derived the intended local target in memory, but the present service/access blocker prevented a safe fresh server check. Prisma identity verification and any `psql` fallback were therefore not reached. No credentials were emitted.

## Backend startup

Backend startup was not attempted because the configured database connection could not be verified. The separate OTP dedicated-database configuration blocker remains unassessed in this recovery attempt.

## Required next step

An authorized Windows operator must grant the approved maintenance context read access to the exact service metadata, or perform the service-state/configuration verification themselves. If that confirms `postgresql-x64-18` is STOPPED and its executable/data directory match the intended local PostgreSQL 18 instance, the operator may start only that service under the approved authorization. If the service is running without a listener, inspect its startup logs and report the specific cause; do not restart it under this task without a new diagnosis.

## Final integrity checkpoint

The branch and HEAD remain unchanged. No database schema/data, database password/role, service configuration, firewall, `.env`, application source, schema, migration, or dependency was modified. No application table count could be compared because no database connection succeeded. No remote or external service was contacted. The only intended repository addition is this report.
