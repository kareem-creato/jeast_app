# JEASR — PostgreSQL WAL Lock & Safe Backup Diagnostic

Date: 2026-12-04  
Mission: JEASR-LOCAL-DB-DIAG-001  
Repository: `C:\jeasr_App\jeasr`

## Executive result

- **Immediate connection state:** the local PostgreSQL server is not running according to `pg_ctl`, and `localhost:5432` does not accept connections.
- **Underlying reason for service/server nonavailability:** **UNRESOLVED.** The service manager, service registry, and Windows event log were inaccessible to this process. No recent PostgreSQL startup-error log was present; the most recent non-empty PostgreSQL log is from 2026-11-30.
- **WAL sharing violation:** confirmed. A read-only file open fails with Windows error `0x80070020` (`ERROR_SHARING_VIOLATION`), consistent with an incompatible open handle. **The process owning the handle could not be identified.**
- No PostgreSQL process or service action was taken. No service was started/stopped/restarted and no process was terminated.
- No PostgreSQL data, WAL, environment, ACL, registry, or service configuration file was changed. No backup was attempted in this diagnostic.

## Target and installed instance evidence

The prior authorized local bootstrap inspection established the configured target as `localhost:5432/jeasr_db`, with `NODE_ENV` unset (backend default: development). No connection string or credential is reproduced here.

Installation metadata under `C:\Program Files\PostgreSQL\18` reports:

| Item | Observed |
|---|---|
| PostgreSQL version | 18.4 executable metadata; data directory `PG_VERSION` is 18 |
| Installation executable candidate | `C:\Program Files\PostgreSQL\18\bin\postgres.exe` exists |
| Installed service name | `postgresql-x64-18` (`installation_summary.log`) |
| Installation-reported service account | `NT AUTHORITY\NetworkService` |
| Installation-reported data directory | `C:\Program Files\PostgreSQL\18\data` |
| Installation-reported database port | 5432 |
| Base config entries | `port=5432`, `listen_addresses='*'`, `logging_collector=on` |

The service's current configured `ImagePath`, startup mode, and running/stopped service state could not be read. `postmaster.opts` is historical metadata and contains a PostgreSQL executable/data-directory reference, but is not a substitute for the current service configuration. No second PostgreSQL installation was visible in the bounded inspection; because the service registry could not be enumerated, duplicate service registrations or another instance referencing this data directory cannot be ruled out.

## Service and process inventory

| Inspection | Result |
|---|---|
| `sc.exe queryex type= service state= all` | Exit 5, access denied; PostgreSQL service status inventory unavailable. |
| `sc.exe query postgresql-x64-18` and `sc.exe qc postgresql-x64-18` | Both exit 5, access denied; current service state, `ImagePath`, start mode and service configuration unavailable. |
| `Get-CimInstance Win32_Service` / `Win32_Process` | Access to CIM resources denied. |
| Service registry enumeration | Access denied. No registry value was changed. |
| Visible `Get-Process` PostgreSQL/postmaster search | No matching PostgreSQL process was visible. |
| PID in stale `postmaster.pid` (12232) | `Process.GetProcessById(12232)` reports that PID is not running. The file timestamp is 2026-11-30; its recorded `ready` state is stale and does not describe current server state. |
| `tasklist` process query | Failed with “The user name or password is incorrect”; no process inventory was obtained from it. |
| `netstat -ano` search for `:5432` | No listener line was returned. |

These results establish that no server/listener was observable from this context, not that every Windows process/service was exhaustively visible.

## WAL file and handle ownership

Target file: `C:\Program Files\PostgreSQL\18\data\pg_wal\00000001000000000000000C`

- File exists; length 16,777,216 bytes (16 MiB); `Archive` attribute; last write 2026-11-30 12:58:27.
- A read-only open using `FileAccess.Read` and `FileShare.Read` failed with `IOException`, HRESULT `0x80070020`, message that another process is using the file. This is direct evidence of an incompatible open handle at inspection time.
- The handle owner is **NOT IDENTIFIED**. No Sysinternals `handle.exe` was available. `openfiles /query` reports that the global “maintain objects list” flag is not enabled and exits 5; this diagnostic did not enable it. Windows Restart Manager session startup returned code 29, so no owner list was obtained. Process/CIM/tasklist restrictions also prevent matching the handle to an executable.
- The previous cold-copy attempt observed the same sharing violation while hashing this WAL segment. It is not evidence that PostgreSQL owns the handle: PostgreSQL was not visible, `pg_ctl` reports no server, and the PID recorded in `postmaster.pid` is absent. An antivirus, indexer, backup tool, other process, or hidden/unobservable PostgreSQL process is not distinguished by the available evidence.

## PostgreSQL logs and connection diagnosis

PostgreSQL log directory: `C:\Program Files\PostgreSQL\18\data\log`.

| Log evidence | Interpretation |
|---|---|
| `postgresql-2026-12-04_000000.log`, `postgresql-2026-12-03_000000.log`, `postgresql-2026-12-02_000000.log`, and `postgresql-2026-12-01_000000.log` are zero bytes. | No startup/shutdown diagnostic is available in these current files. |
| `postgresql-2026-11-30_125324.log` records that the database system had been shut down at 12:52:08 EET, followed by later checkpoint activity at 12:58. | Evidence of a previously operating PostgreSQL instance; not evidence of its current state. |
| The same 2026-11-30 log records `FATAL: password authentication failed for user "postgres"` at 22:05:36 EET. | A client authentication failure; this does not explain the current absent listener and no password was logged. |
| `postgresql-2026-11-30_000000.log` has a checkpoint entry at 12:52:08 EET. | No later clean shutdown/startup cause was found in the non-empty logs reviewed. |

Read access to the Windows System event log was denied, so Service Control Manager failure events could not be checked. The immediate reason connections fail is that there is no running server/listener visible. Whether the configured service is stopped, failed to start, crashed, or is blocked by another instance/process remains unknown.

## Safe backup assessment

No backup was run in this diagnostic.

The prior bootstrap task left an unverified cold-copy directory at `C:\Users\mega tech\AppData\Local\JEASR\backups\postgresql18_cold_cluster_20261204_011440`. It was not modified or retried here and must not be relied on as a recovery backup.

1. **Logical backup:** appropriate only after the confirmed local server is running and accepting connections, and after the exact local database/instance is reconfirmed. Use PostgreSQL backup tooling with non-logging credential handling; verify archive readability and preferably restore to a separate local test target. This mission did not execute it.
2. **Filesystem-level cold backup:** appropriate only after an authorized operator establishes that PostgreSQL is fully stopped, no process has any data-directory/WAL handle, no second service/instance references the directory, and external tablespaces are included. Preserve the entire cluster (including `global`, `pg_wal`, configuration, and tablespaces); verify hashes and recoverability before database changes. A read-only `pg_ctl status` alone is insufficient when the WAL file remains locked.
3. Do not copy, modify, or remove the WAL file or stale `postmaster.pid` to make startup succeed. Do not terminate an unknown handle owner.

No process termination, service stop/start/restart, or configuration change is justified by current evidence. Further action requires an authorized operator context that can read service/process/handle ownership without closing handles, followed by an appropriate backup method.

## Commands and methods used

Read-only commands included:

- `pg_ctl.exe status -D "C:\Program Files\PostgreSQL\18\data"` — exit 3, `pg_ctl: no server running`.
- `pg_isready.exe -h localhost -p 5432` — exit 2, `localhost:5432 - no response`.
- `sc.exe queryex type= service state= all`; `sc.exe query/qc postgresql-x64-18` — denied, exit 5.
- `Get-CimInstance Win32_Service` and `Win32_Process` — access denied.
- `Get-Process` search and `Process.GetProcessById(12232)` — no visible PostgreSQL process; recorded PID absent.
- `netstat.exe -ano` filtered for `:5432` — no listener line.
- Read-only PostgreSQL log metadata and filtered log search; no file contents containing credentials were exposed.
- Read-only `File.Open` probe on the WAL path with `FileAccess.Read` and `FileShare.Read` — failed with `0x80070020`.
- `openfiles.exe /query` — object tracking not enabled; no setting was changed.
- Read-only Restart Manager probe — `RmStartSession` returned 29; no application/process owner list was obtained.

## Remaining unknowns

- Current Windows service state, start mode, service `ImagePath`, and service failure reason.
- Whether another PostgreSQL instance/service is configured to the same data directory.
- Process holding the WAL segment open and whether it is PostgreSQL, backup software, antivirus, or another process.
- Windows Service Control Manager events after the last non-empty PostgreSQL log.
- Whether the local database `jeasr_db` is present and which migrations/roles are applied (no connection was possible).
- Whether the existing local application login is suitably restricted; its effective grants were not queried.
- A verified backup and any recovery procedure.

## Git and preservation checkpoint

Before this report: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 357 status rows (190 tracked, 167 untracked), 0 staged. The only repository file intentionally created by this mission is this diagnostic report. Afterward, the expected state is 358 rows (190 tracked, 168 untracked), 0 staged, same branch and HEAD. No data/config/service/process mutation or destructive Git operation occurred.
