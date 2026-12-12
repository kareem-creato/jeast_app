# JEASR — PostgreSQL WAL Diagnostic 2

Date: 2026-12-04  
Mission: JEASR-LOCAL-DB-DIAG-002  
Repository: `C:\jeasr_App\jeasr`

## Result

- PostgreSQL service metadata is now confirmed from the read-only service registry key.
- The server is not accepting connections: `pg_ctl` reports no server running and `pg_isready` reports no response on localhost:5432.
- **Why the Windows service is not running/why startup failed remains unknown.** SCM status/config queries and Windows event-log access were denied. The registry contains configured startup metadata, not current runtime state.
- A read-only, no-sharing WAL open fails with Windows `0x80070020` (`ERROR_SHARING_VIOLATION`). This is consistent with a conflicting open handle. **The owner PID/process could not be established.**
- No service/process action, file modification, backup, or security-boundary bypass was performed.

## A. Identity and diagnostic-tool availability

- User: `kareem\mega tech`.
- PowerShell process integrity: Low Mandatory Level, SID `S-1-16-4096` (from `whoami /groups`).
- `handle.exe`, `handle64.exe`, `procexp.exe`, and `procexp64.exe` were not found on PATH or in the checked conventional locations (`C:\Sysinternals`, `C:\Program Files\Sysinternals`, `C:\Program Files\SysinternalsSuite`, `C:\Tools\Sysinternals`). This is a bounded check, not a full-disk search.
- Windows Restart Manager could not be used: `RmStartSession` returned code 29; no owner list was produced.
- `openfiles /query` reported that the global object-list flag is not enabled and exited 5. The flag was not enabled.
- No elevated context was requested or used.

## B. Windows PostgreSQL service metadata

Read-only registry inspection of `HKLM\SYSTEM\CurrentControlSet\Services\postgresql-x64-18` established:

| Field | Value |
|---|---|
| Service key/name | `postgresql-x64-18` |
| Executable | `C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe` |
| Service mode | ImagePath contains `runservice` |
| Data directory | `C:\Program Files\PostgreSQL\18\data` |
| Startup type | Registry `Start=2` (Automatic) |
| Service account | `NT AUTHORITY\NetworkService` |
| Service type | `16` (own-process service) |

The matching `postgres.exe` exists under the PostgreSQL 18 installation; its product version is 18.4. The installed-service summary and registry key agree on the service name and data directory.

**Current service state and live service configuration could not be read.** `sc.exe queryex type= service state= all`, `sc.exe query postgresql-x64-18`, and `sc.exe qc postgresql-x64-18` returned access denied (exit 5). `Get-Service`, CIM service/process queries, and service registry enumeration were also denied. The exact service `ImagePath` executable and `-D` data-directory arguments were read from the specific key; no registry value was changed.

No second PostgreSQL service was observed in the bounded inspection. Because full service enumeration was denied/incomplete, another service or instance referencing the same data directory cannot be ruled out.

## C. Process and handle ownership

- `Get-Process` showed no visible process named `postgres`, `postmaster`, or `pg_ctl`.
- `postmaster.pid` records PID `12232`, data directory `C:/Program Files/PostgreSQL/18/data`, port `5432`, and a historical `ready` state. The file timestamp is 2026-11-30. `Process.GetProcessById(12232)` reports that PID is not running; treat this PID file as stale, and do not remove it.
- `tasklist` queries failed with “The user name or password is incorrect.” CIM process listing was denied. No current process executable, command line, parent PID, or start time for a handle owner is available.
- Sysinternals Handle/Process Explorer was not found in the searched locations. No handle owner was identified.
- No evidence identifies antivirus, backup software, indexing, file synchronization, or another process as the owner. Those possibilities are **not inferred**.

## D. WAL file and directory metadata

WAL file: `C:\Program Files\PostgreSQL\18\data\pg_wal\00000001000000000000000C`

- Size: 16,777,216 bytes (16 MiB).
- Created: 2026-08-10 14:36:29 +03:00.
- Last write: 2026-11-30 12:58:27 +02:00.
- Attributes: `Archive`.
- A single read-only open with `FileAccess.Read` and `FileShare.None` failed with `IOException`, HRESULT `0x80070020`, “being used by another process.” No hash, copy, rename, or write was attempted.
- Data directory: `C:\Program Files\PostgreSQL\18\data`; `PG_VERSION` is 18. `pg_tblspc` had zero entries when previously inspected; `pg_wal` is within the directory. No directory or WAL file was changed.

The sharing violation establishes a conflicting Windows handle at the time of the probe; it does not identify the owner or prove PostgreSQL owns it. This PowerShell process is Low Integrity, and process/SCM/handle inspection is restricted. We did not bypass those restrictions.

## E. Logs and connection failure

PostgreSQL logs are under `C:\Program Files\PostgreSQL\18\data\log`.

- The 2026-12-04, 2026-12-03, 2026-12-02, and 2026-12-01 log files inspected are zero bytes; no recent PostgreSQL startup/shutdown failure appears there.
- The latest non-empty PostgreSQL log inspected is from 2026-11-30. It records a prior database shutdown at 12:52:08 EET, later checkpoint activity at approximately 12:58, and a `FATAL` password-authentication failure for user `postgres` at 22:05:36 EET. That authentication failure is a client connection event, not evidence for the present no-listener state. No password value was logged or exposed.
- Windows System/Application event logs were inaccessible: `Get-WinEvent` returned `UnauthorizedAccessException`. No event-log diagnosis was possible.

Current probes:

| Command | Result |
|---|---|
| `C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe status -D C:\Program Files\PostgreSQL\18\data` | Exit 3: `pg_ctl: no server running`. |
| `C:\Program Files\PostgreSQL\18\bin\pg_isready.exe -h localhost -p 5432` | Exit 2: `localhost:5432 - no response`. |
| `netstat.exe -ano` filtered for `:5432` | No listener entry returned. |

Thus the **immediate connection failure** is established: no PostgreSQL server/listener is available. The **underlying service failure reason** is not established. The service could be stopped, failing to launch, or in another condition that cannot be distinguished without SCM/event-log access.

## F. Safe recovery and backup decision tree

1. **If an authorized, non-invasive handle tool identifies an owner:** record executable, PID, parent, start time, command line and service identity; do not close the handle or stop the process in this diagnostic. Ask the owning service/operator for a safe release window.
2. **If the owner is verified antivirus/backup/indexing software:** coordinate with that product owner. Do not disable, pause, or reconfigure it here. Re-check file ownership only after the owner confirms its operation has completed.
3. **If the owner is unknown or a critical process:** preserve PostgreSQL data/WAL unchanged and escalate to the system/database administrator. Do not terminate or suspend it.
4. **Filesystem backup is safe to consider only when** the PostgreSQL service is confirmed fully stopped, no PostgreSQL process or other process holds files in the data directory, no other instance references it, and all tablespaces are included. Make a new cold backup to a new path, verify file hashes and archive completeness, then separately test restore. A stale `postmaster.pid` is not proof that the directory is unlocked.
5. **Logical backup is safe to consider only when** the confirmed local server is running and accepting connections. Use PostgreSQL-native logical dump tooling and verify the dump/restore path. Do not copy a live data directory.
6. **Service recovery should be considered only after** the owner/operator confirms service state/config, resolves the WAL handle ownership safely, and a verified backup exists. Any start/recovery action is outside this read-only mission.

No process termination, service action, backup, migration, or recovery operation is necessary or justified by the evidence gathered here. No such action was performed.

## Exact commands and limitations

Read-only commands/probes used:

- `whoami.exe`; `whoami.exe /groups` filtered for Mandatory Label.
- `Get-Command` and bounded `Test-Path` checks for Sysinternals Handle/Process Explorer locations.
- `sc.exe queryex type= service state= all`; `sc.exe query/qc postgresql-x64-18` — denied, exit 5.
- Read-only `Get-ItemProperty` for the specific service registry key and `reg.exe query` for its `ImagePath`, `Start`, `ObjectName`, and `Type` values.
- `Get-Process` PostgreSQL-name search; `Process.GetProcessById(12232)`; `tasklist` — no visible PostgreSQL process, stale PID absent, tasklist unavailable due account error.
- `Get-WinEvent` System Service Control Manager query — unauthorized.
- Read-only file metadata, `postmaster.pid` text read, and one `File.Open` with `FileAccess.Read`/`FileShare.None` — sharing violation `0x80070020`.
- `pg_ctl.exe status`, `pg_isready.exe`, and `netstat.exe -ano` local listener check.
- `openfiles.exe /query` and a read-only Restart Manager probe — no owner list; no system flag changes.

No credentials or environment values were inspected or printed. No ACL, registry, service, process, PostgreSQL file, database, or environment change was performed.

## Prior backup note

The prior bootstrap task's unverified cold-copy directory remains at `C:\Users\mega tech\AppData\Local\JEASR\backups\postgresql18_cold_cluster_20261204_011440`. It was not accessed, modified, retried, or deleted here. It is not a verified recovery backup.

## Git preservation

Before this report: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 358 porcelain rows (190 tracked, 168 untracked), 0 staged. The only repository file intentionally created by this mission is this report. Expected after-report state: 359 rows (190 tracked, 169 untracked), 0 staged; same branch and HEAD.
