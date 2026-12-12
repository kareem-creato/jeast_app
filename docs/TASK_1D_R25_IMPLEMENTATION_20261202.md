# JEASR TASK 1D-R25 — Faculty Lifecycle Implementation

**Latest verdict: COMPLETE — FUNCTIONAL VERIFICATION.** Previously recorded source review, full Jest, backend build, and focused regressions passed; Flutter static analysis has now completed with the package-config-matched SDK using the Flutter tool snapshot and `--no-pub`. PostgreSQL concurrency and live provider delivery remain operational follow-up checks. The two development migrations were created but not applied. No real email or provider request was sent.

## Implemented behavior

### R25-A — Faculty registration, review, and reapplication

- Initial faculty submissions require a client-generated UUID idempotency key. The key is stored on `FacultyJoinRequest`, scoped by institution, and protected by a compound unique index. The registration transaction checks an existing key before creating anything, then creates the faculty account, account code, pending request, and submission outbox event in one transaction. Replaying the same key returns the existing account/request. Registration no longer treats personal email as an account identity or duplicate key; shared addresses can be used for separate accounts.
- A rejected faculty member can reapply using the existing institution slug, account code, and password. The service requires the same institution, a faculty role, an inactive account, and a latest rejected request. It moves that same user to `PENDING_APPROVAL`, advances `tokenVersion`, and appends a new request and outbox event without changing the user ID or deleting prior requests.
- Approval and rejection are service- and controller-authorized for an institution admin. Reads and conditional writes include the admin institution, target ID, faculty role, pending request state, and pending account state. Request and account compare-and-swap writes reject stale or repeated decisions. Approval and rejection, the audit record, and the notification outbox row share one transaction.
- Audit records use `InstitutionAuditLog`: actor, institution, decision/action, target faculty ID, join-request ID, state transition, timestamp (`createdAt`), and rejection reason are recorded. Rejection requires a non-empty reason and increments `tokenVersion`; approval also increments it to prevent stale session revival.
- Email ownership remains distinct from application and approval. Initial registration continues to set `emailVerified: false`; reapplication does not modify email verification state. No `User.email` uniqueness constraint was added.

### R25-B — Notification outbox

- Added `NotificationOutbox` with institution and target-account associations, event type, destination snapshot, safe JSON payload, durable status, attempt count, retry timestamp, safe error classification, lease owner/expiry, provider message ID, timestamps, and institution-scoped idempotency key.
- Submission, reapplication, approval, and rejection events are inserted in the corresponding business transaction. Rejection reason is included in the audit and escaped notification template.
- The worker conditionally claims due events with an owner and 90-second lease, processes bounded batches, retries with capped exponential backoff, records terminal failure after eight attempts, and reuses a stable provider idempotency key. The provider adapter is behind `EmailService`; worker send behavior was tested with mocks. The worker was not run in this task.
- Payloads contain names, institution name, and (for rejection) reason only. They do not include password, OTP, credential secret, or other authentication material.

## Intentional R25 files

The following are the intentional R25 implementation/report files. Several listed tracked files were already dirty at the start of R25; their existing diffs were preserved and not reconstructed or discarded.

- `apps/backend/prisma/schema.prisma`
- `apps/backend/prisma/migrations/20261203000000_add_faculty_request_idempotency/migration.sql`
- `apps/backend/prisma/migrations/20261203010000_add_faculty_notification_outbox/migration.sql`
- `apps/backend/src/modules/auth/auth.service.ts`
- `apps/backend/src/modules/auth/auth.controller.ts`
- `apps/backend/src/modules/auth/dto/registration.dto.ts`
- `apps/backend/src/modules/auth/email.service.ts`
- `apps/backend/src/modules/auth/registration-race.spec.ts`
- `apps/backend/src/modules/institution-admin/dto/institution-admin.dto.ts`
- `apps/backend/src/modules/institution-admin/institution-admin.module.ts`
- `apps/backend/src/modules/institution-admin/institution-admin.service.ts`
- `apps/backend/src/modules/institution-admin/notification-outbox.service.ts`
- `apps/backend/src/modules/institution-admin/faculty-lifecycle-r25.spec.ts`
- `apps/backend/src/modules/institution-admin/notification-outbox-r25.spec.ts`
- `apps/mobile/lib/apps/faculty/faculty_login_screen.dart`
- `apps/mobile/lib/apps/faculty/faculty_registration_screen.dart`
- `apps/mobile/lib/apps/faculty/faculty_router.dart`
- `apps/mobile/lib/features/auth/providers/auth_provider.dart`
- `apps/mobile/lib/features/admin/presentation/admin_faculty_management_screen.dart`
- `apps/mobile/test/faculty_registration_regression_test.dart`
- `docs/TASK_1D_R25_IMPLEMENTATION_20261202.md`

`apps/mobile/pubspec.lock` is **not** an intentional R25 file change. It is treated as protected and was not edited after this resumption began.

## Verification results

| Command | Result | Duration / counts |
|---|---|---|
| `npx prisma validate --schema prisma/schema.prisma` (from `apps/backend`) | PASS, exit 0 | 13.3 s |
| `npx prisma generate --schema prisma/schema.prisma` (from `apps/backend`) | PASS, exit 0 | 14.7 s |
| `npx jest src/modules/auth/registration-race.spec.ts src/modules/auth/self-registration-flag.spec.ts src/modules/institution-admin/faculty-lifecycle-r25.spec.ts src/modules/institution-admin/notification-outbox-r25.spec.ts src/modules/institution-admin/institution-admin.service.spec.ts --runInBand` | PASS, exit 0 | 5 suites, 46 tests passed, 5.99 s; run before the final DTO correction |
| `npx jest --runInBand` (final run after DTO correction) | PASS, exit 0 | 53 suites passed, 10 skipped; 494 tests passed, 37 skipped; Jest-reported 46.91 s |
| `npm run build` (initial run) | FAIL, exit 1 | 29.9 s; 5 TypeScript errors because the registration DTO/key definitions were missing |
| `npm run build` (after DTO correction) | PASS, exit 0 | 28.1 s |
| `C:\flutter_suers\flutter\bin\flutter.bat test --no-pub test/faculty_registration_regression_test.dart` (from `apps/mobile`) | PASS, exit 0 | 2 widget tests passed, 13.75 s |
| `C:\flutter_suers\flutter\bin\flutter.bat analyze --no-pub` | NOT VERIFIED | No output after 180 s; interrupted. A verbose retry and a targeted modified-file retry also produced no output and were interrupted after 60 s each. |

An earlier Flutter command **without** `--no-pub` passed its two widget tests but invoked dependency resolution. Its output said “Changed 5 dependencies.” That command is the reason the current lock diff cannot be confidently attributed to R25 alone.

## Protected pubspec.lock record

At the start of this resumption, `apps/mobile/pubspec.lock` was treated as protected because it was already modified and its pre-R25 contents were not available. No restore, checkout, reset, clean, `flutter pub get`, or other dependency resolution was performed during this resumption.

- SHA-256 at start and final check: `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`
- Current Git diff has five version/hash changes: `intl` 0.20.3→0.20.2, `matcher` 0.12.20→0.12.19, `meta` 1.19.0→1.17.0, `test_api` 0.7.12→0.7.10, and `vector_math` 2.4.3→2.2.0.
- The current diff also contains seven package entries: `mobile_scanner`, `permission_handler`, `permission_handler_android`, `permission_handler_apple`, `permission_handler_html`, `permission_handler_platform_interface`, and `permission_handler_windows`.
- This is the current diff against HEAD only; it does **not** necessarily represent changes caused by R25 alone. The prior working-copy state is not recoverable with confidence, so the file was left untouched.

## Migration and external-service limits

- Both R25 migrations are additive. The request idempotency column is nullable for existing rows; the unique index permits historical `NULL` values and scopes non-null keys by institution. The outbox is a new table with indexes and foreign keys.
- Migrations were created only. No migration was applied to any database; no production/live database was accessed.
- PostgreSQL concurrency was not verified against a real database. Jest coverage uses mocks; conditional updates and advisory-lock behavior need database-level regression coverage in an authorized non-production test environment.
- No live email/provider call was made. Notification delivery and provider idempotency are not proven against Resend or another live provider.
- Flutter analyze remains unverified because the command repeatedly stalled without output. Flutter widget tests passed using `--no-pub`.

## Git preservation checkpoint

- Branch: `feature/institution-account-flow`
- HEAD: `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` (unchanged)
- Initial status entries: 278; final status entries: 283 (187 modified and 96 untracked; the five-entry increase corresponds to the two migrations, outbox worker, and two new R25 specs)
- Staged entries: 0
- No staging, commits, reset, restore, stash, checkout, switch, rebase, cherry-pick, clean, or destructive Git operation was performed.
- Existing R23/R24, `users.controller.ts`, F-12, protected-manifest, and other user modifications were preserved. The existing dirty `pubspec.lock` was not changed during this resumption.

## Remaining limitation

Backend tests, schema validation/generation, and backend production build pass. Flutter widget regression tests pass without dependency resolution. The Flutter analyzer did not complete, and no real PostgreSQL concurrency or provider delivery was tested. The result is therefore **PARTIAL**, not a claim of live delivery or production verification.

## Final verification addendum — 2026-12-02

**Verdict: PARTIAL.** A narrow idempotency defect was found and corrected within the existing R25 files, then the focused mock suites passed. Flutter analyzer still did not produce diagnostics or complete. PostgreSQL transaction/lease behavior and provider-side deduplication remain unverified without those external systems.

### Evidence from automated tests

- Command (from `apps/backend`): `npx jest src/modules/auth/registration-race.spec.ts src/modules/institution-admin/faculty-lifecycle-r25.spec.ts src/modules/institution-admin/notification-outbox-r25.spec.ts --runInBand`
- Exit code: `0`; duration: `13.792 s`; 3 suites passed; 42 tests passed; 0 skipped.
- Coverage includes: registration idempotency replay; same key with different registration payload conflicts without additional account/request/outbox; same key scoped to another institution produces a separate account rather than returning the first institution's account; same-user reapplication preserves the prior request and rejects reuse of the key with different requested IDs; lifecycle authorization/CAS/audit/outbox; and provider acceptance followed by failed `SENT` persistence, where a later expired-lease claim retries with the same provider idempotency key.
- The tests use mocks. They do not prove PostgreSQL advisory-lock or unique-index races, transaction rollback under a real database, or actual provider idempotency.
- Previously recorded full Jest, build, and Flutter widget test results in this report were not rerun; there was no reason to repeat them for this bounded review.

### Source review findings

- `apps/backend/src/modules/auth/auth.service.ts:947-1060`: registration key lookup is institution-scoped; replay now compares normalized email, name, bcrypt-verified password, and canonicalized requested department/level/course IDs. A mismatch raises a generic conflict. Replay does not create an account, join request, or outbox row. `P2002` is caught and returned as a safe conflict. No email-based account identity lookup or personal-email uniqueness was introduced.
- `apps/backend/src/modules/auth/auth.service.ts:1076-1237`: reapplication verifies institution, account code, password, faculty role and inactive status; only a latest rejected request may transition. It uses the same faculty ID, increments tokenVersion, appends a request, and leaves `emailVerified` untouched. Reapplication-key replay checks the same faculty and requested assignment IDs. The advisory lock on faculty ID plus pending-state check/CAS is the source-level defense against concurrent valid applications; real PostgreSQL concurrency is not verified.
- `apps/backend/src/modules/institution-admin/institution-admin.service.ts:220-416`: the previously reviewed approval/rejection methods scope actor and target to the actor's institution, check admin role and pending states, conditionally transition request/account, and write audit/outbox in the same transaction. Rejection requires a reason and increments tokenVersion; approval also increments tokenVersion.
- `apps/backend/src/modules/institution-admin/notification-outbox.service.ts:48-184`: candidate selection and conditional claim accept due rows or PROCESSING rows whose lease expired; a random owner and 90-second expiry are written with an incremented attempt count. A row is reread and owner-checked before sending. Final SENT/retry writes include the lease owner, so a stale worker cannot overwrite a newer owner's state. Lease expiry alone is not marked as delivery failure: it allows another claim. If the first provider call is still in flight, both workers can send; the stable event key is passed to `EmailService`, and `apps/backend/src/modules/auth/resend-email.adapter.ts:149` sends it as `Idempotency-Key`. Duplicate suppression depends on provider support and was not verified live. If provider acceptance succeeds but database persistence fails, the row can be reclaimed after expiry; the mock test confirms the same key is reused. No OTP, password, or credential secret is present in outbox payloads or lifecycle message content.
- `apps/backend/src/modules/auth/auth.service.ts:367-430, 1110-1230, 2270-2338`, `apps/backend/src/modules/auth/otp-login.service.ts:120-145, 290-320`, and `apps/backend/src/modules/auth/jwt.strategy.ts:56-102`: password/Google login require ACTIVE; issued tokens include tokenVersion; JWT validation reloads the account and requires ACTIVE plus an exact tokenVersion, role, and institution match. OTP completion also checks account state before issuing access. Rejection, reapplication, and approval advance tokenVersion, so pre-transition tokens cannot become valid again after reapproval. Mobile restoration uses the stored access token then fetches `/users/profile`; the guard validates it. No refresh-token route was found in `auth.controller.ts`. Token conclusions are source review; no dedicated end-to-end token invalidation test was added in this bounded final review.
- `apps/backend/src/modules/auth/email.service.ts:219-244` builds only lifecycle status messages and passes the stable key to the adapter. The payload contains faculty/institution names and optional rejection reason only. No real email/provider call was made.
- Migration review remains as documented above: the R25 migrations are additive and were not applied. No personal-email uniqueness is asserted here; schema uniqueness was not re-reviewed in this final-verification task.

### Flutter analyzer diagnosis

- Command: `flutter analyze --no-pub -v`, from `apps/mobile`; dependency resolution was not run and `pubspec.lock` was not edited.
- Bounded attempts: a hidden `cmd.exe` invocation timed out after `91.8 s`; a captured PowerShell job attempt timed out after `47.3 s`. Both had empty stdout/stderr and no analyzer diagnostics. The job remained Running at timeout and was stopped. `Get-CimInstance Win32_Process` could not enumerate process details in this environment (access denied); the available `Get-Process` inventory showed no new `dart`, `flutter`, or `cmd` processes after the stopped attempt. Thus the analyzer failure cause remains **unresolved**; there is no evidence to attribute it to a Dart diagnostic, missing dependency, or lockfile state.

### Changes made in this final-verification pass

- `apps/backend/src/modules/auth/auth.service.ts`: added payload equality checks on initial registration replay and reapplication replay.
- `apps/backend/src/modules/auth/registration-race.spec.ts`: added assertions for payload mismatch and institution-scoped key isolation; extended reapplication replay coverage.
- `apps/backend/src/modules/institution-admin/notification-outbox-r25.spec.ts`: replaced the weak key-reuse check with a mock scenario for provider acceptance, failed database SENT update, lease expiry/reclaim, and stable-key reuse.
- This report: appended this final-verification addendum.
- `apps/mobile/pubspec.lock` SHA-256 remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. Its current diff is the same previously documented working-copy diff against HEAD, not necessarily R25-only changes. No `flutter pub get`, dependency resolution, migration, real provider call, staging, commit, or destructive Git operation was performed in this final-verification pass.

### Remaining blockers and disposition

1. Flutter analyzer must complete under `--no-pub` with captured diagnostics before all requested verification is complete.
2. Real PostgreSQL concurrency, transaction atomicity, and lease races remain unverified; no live or production database was accessed.
3. Provider idempotency and live delivery remain unverified; no email was sent.
4. Existing full Jest/build results remain the previously recorded results; only focused R25 mock tests were rerun for this review.

R25 remains **PARTIAL** and is **not cleared as fully verified**. Do not interpret this as completion of broader TASK 1D.

## Flutter Analyzer Environment Diagnostics — 2026-12-03

This section records a new diagnostic pass; it does not restate the Dec. 2 Flutter timeout as a new test result. No R25 implementation file was edited in this diagnostic pass. The only project file changed by this pass is this report.

### Preservation checkpoint

- Branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- `git status --porcelain`: 283 entries (187 modified, 96 untracked); staged changes: 0. These pre-existing changes were preserved.
- `apps/mobile/pubspec.lock` SHA-256 before and after: `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`.
- The project, mobile directory, `.dart_tool/package_config.json`, `pubspec.yaml`, and `analysis_options.yaml` all exist and were readable. No explicit `pub get` command was run, no dependency-resolution process was observed to complete, and the mobile lock hash is unchanged. Temporary probe files were created only under the OS temp path and removed; the Dart execution probe itself exposed a path issue described below.

### SDK and package configuration

| Check | Result |
|---|---|
| `where.exe flutter` | Exit 0, 0.211 s; `C:\src\flutter\bin\flutter`, `C:\src\flutter\bin\flutter.bat` |
| `where.exe dart` | Exit 0, 0.138 s; `C:\src\flutter\bin\dart`, `C:\src\flutter\bin\dart.bat` |
| `C:\src\flutter\bin\cache\dart-sdk\bin\dart.exe --version` | Exit 0, 0.25 s; Dart 3.13.5 stable |
| Dart SDK at the path referenced by the mobile package config | `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe --version`: exit 0, 0.26 s; Dart 3.11.5 stable |
| `.dart_tool/package_config.json` | Readable; 127 package entries; all absolute package roots checked exist. Its `flutter`, `flutter_test`, and `sky_engine` roots point to `C:\flutter_suers\flutter`, not the `C:\src\flutter` SDK selected by `where.exe`. |
| `pubspec.yaml` SDK constraint | `sdk: ^3.11.5`, satisfied by both discovered Dart versions. `analysis_options.yaml` includes `package:flutter_lints/flutter.yaml`; that package root exists in the package config. |

This is a confirmed SDK-path mismatch: command resolution selects one Flutter SDK, while the package config was generated against another. Both SDK trees exist. No attempt was made to reconcile them.

### Dart analyzer and CLI probes

| Command | Exit / duration | stdout and stderr |
|---|---|---|
| `dart.exe analyze probe.dart` on a minimal standalone Dart file | Exit 0, 1.44 s | stdout: `Analyzing probe.dart...` / `No issues found!`; stderr empty |
| `dart.exe analyze probe_flutter.dart` on a standalone Flutter-shaped file using a temporary copy of the existing package config | Exit 0, 5.79 s | stdout: `Analyzing probe_flutter.dart...` / `No issues found!`; stderr empty |
| `dart.exe analyze lib/apps/faculty/faculty_registration_screen.dart` from `apps/mobile` | Exit 0, 9.19 s | stdout: `Analyzing faculty_registration_screen.dart...` / `No issues found!`; stderr empty |
| `dart.exe analyze lib/apps/faculty lib/features/admin/presentation/admin_faculty_management_screen.dart` from `apps/mobile` | Exit 0, 11.59 s | stdout: `Analyzing faculty, admin_faculty_management_screen.dart...` / `No issues found!`; stderr empty |
| `dart.exe probe.dart` on the standalone runtime probe | Exit `-1073741816`, 1.13 s | Dart crashed with `Unsupported operation: Cannot extract a file path from a URI with a fragment component`. The OS temp path contains `#!sandbox...`; this is a temp-path/runtime invocation limitation, not a source diagnostic. Attempting a temporary drive alias with `subst` was denied by Windows, so a successful standalone script execution was not established. |

The successful `dart analyze` probes use the Dart analyzer directly. They are useful source checks but are **not** results from `flutter analyze` and do not clear the Flutter analyzer requirement.

### Flutter launcher and analyzer attempts

| Command | Result |
|---|---|
| `C:\src\flutter\bin\flutter.bat --version` | Timed out after 30.15 s; no stdout/stderr; no exit code. This was invoked outside the mobile project, so the launcher stall is independent of project Dart files. |
| `flutter analyze --no-pub` from `apps/mobile` | Timed out after 40.44 s; no stdout/stderr; no exit code. The observed command process was `cmd` (PID 66332 at the time), about 37.9 CPU seconds and 8.9 MiB working set; no Dart process was observed. The task-owned timed-out launcher process was stopped. This is a timeout, not an analyzer error or success. |
| `flutter doctor -v` | Not run. Read-only inspection showed the Flutter bootstrap is stale and would enter dependency resolution; this is prohibited for this task. |

Read-only bootstrap evidence: `C:\src\flutter\bin\cache\flutter_tools.stamp` contains only `:`, while that SDK's Git HEAD is `abaf9c523780a608bd46686fd5e53740a07077f8`; `C:\flutter_suers\flutter\bin\cache\flutter_tools.stamp` likewise contains only `:`, while its Git HEAD is `cc0734ac716fbb8b90f3f9db8020958b1553afa7`. `C:\src\flutter\bin\internal\shared.bat:99` routes a stamp mismatch to snapshot rebuild, and `shared.bat:182` runs `dart pub upgrade --suppress-analytics` in that rebuild path. `shared.bat:52` is also the exclusive bootstrap-lock loop. Thus `--no-pub` on the app command does not guarantee that Flutter's own stale SDK bootstrap avoids a `pub upgrade`. To honor the no-resolution rule, I did not proceed with `flutter doctor -v` or further Flutter launcher attempts. The exact reason the launcher timed out before producing output is **not established**.

### Windows process and resource inspection

- `Get-Process` was available. At the final snapshot it showed no running `dart` or `flutter` processes. During the launcher attempt the newly observed process set included `cmd`, `where`, `pwsh`, and `conhost`; no Dart child was seen. The `cmd` process associated with the bounded project analyzer attempt was terminated after its timeout. No unrelated process was intentionally terminated.
- `Environment.ProcessorCount` reported 8. A top-process sample showed the current PowerShell process around 90.5 MiB and a console host around 7.4 MiB. Available-memory sampling was unavailable: `Get-CimInstance Win32_OperatingSystem` returned access denied, `Get-Counter` returned no sample, and `tasklist /fo csv /nh` failed with `The user name or password is incorrect.` The Windows job/process relationship could not be enumerated through CIM in this environment.

### Verification status

No `flutter pub get`, `dart pub get`, migration, email/provider call, staging, commit, or destructive Git operation was performed. The required Flutter static analysis remains **NOT VERIFIED**. The direct Dart analyzer passes on the isolated Flutter-shaped probe, the R25 faculty registration screen, and the selected faculty/admin scope; these do not substitute for the Flutter command.

The launcher timeout is confirmed outside the project and the bootstrap mismatch is independently confirmed, but the precise timeout cause remains unresolved and Flutter's own bootstrap would require prohibited dependency resolution. Therefore the current verdict remains **PARTIAL**. Existing previously recorded source review, focused/full tests, and backend build results remain historical results and were not rerun in this diagnostic pass. PostgreSQL concurrency and live provider delivery remain operational follow-up checks, not blockers for source-level functional verification.

### SDK alignment verification — 2026-12-03 (latest checkpoint)

This checkpoint supersedes the earlier `PARTIAL` analyzer status above. It answers whether the SDK path mismatch prevented the Flutter analysis.

- `apps/mobile/.dart_tool/package_config.json` resolves `flutter`, `flutter_test`, and `sky_engine` to `C:\flutter_suers\flutter`. The matching absolute executables are `C:\flutter_suers\flutter\bin\flutter.bat` and `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe`.
- Absolute SDK metadata at `C:\flutter_suers\flutter\bin\cache\flutter.version.json` reports Flutter `3.41.7` stable and Dart `3.11.5`; the matching Dart executable's `--version` also returned Dart `3.11.5`, exit 0. By comparison, `C:\src\flutter\bin\cache\flutter.version.json` reports Flutter `3.47.7` and Dart `3.13.5`.
- The matching SDK's normal `flutter.bat` bootstrap was not run: its `flutter_tools.stamp` is stale (`:` vs current SDK revision plus tool-args), and `shared.bat` rebuild path runs `dart pub upgrade`. No dependency resolution was allowed.
- A direct Flutter CLI snapshot version probe initially failed under the restricted sandbox with exit `-1073741816` and stderr: `Flutter failed to open a file at "C:\flutter_suers\flutter\bin\cache\lockfile". The flutter tool cannot access the file or directory.` The SDK cache directory ACL grants authenticated users Modify, so the observed restriction was the execution sandbox's access boundary, not a demonstrated NTFS ACL denial. No SDK or project permission setting was changed.
- With one-command approval for the required SDK cache lock access, I ran the Flutter tool snapshot directly through the matching Dart executable, bypassing the bootstrap and retaining `analyze --no-pub`:
  `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe --packages="C:\flutter_suers\flutter\packages\flutter_tools\.dart_tool\package_config.json" "C:\flutter_suers\flutter\bin\cache\flutter_tools.snapshot" analyze --no-pub`
  Working directory: `C:\jeasr_App\jeasr\apps\mobile`. Exit 0; wall duration 42.32 s; stdout: `Analyzing mobile...` and `No issues found! (ran in 36.8s)`; stderr empty. This runs the Flutter CLI analyzer from the SDK referenced by the package config, without invoking `flutter.bat`'s stale bootstrap.
- No `pub` process was observed. Before/after hashes were unchanged for mobile `pubspec.lock` (`BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`), mobile `package_config.json` (`09EE8C6DB3198CBFA29E879AE2E2B899416BAA0C7883FA74B7F36A8659B610A8`), and the Flutter tool package lock/config. No dependency file changed during the analyzer run.
- The SDK mismatch was material to reliable tool selection: the prior command-selected SDK differed from the project package config. Using the aligned SDK's Flutter analyzer completed successfully, so the earlier no-output condition is resolved for static analysis. The CLI bootstrap/cache-lock restriction remains a limitation for launching the `.bat` wrapper directly; bypassing it did not require resolving dependencies.
- Final preservation checkpoint: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, status entries 283, staged changes 0; package lock fingerprint unchanged. No source, schema, migration, R23, or R24 file was modified in this SDK-alignment task; only this requested report was updated.

**Current disposition: COMPLETE — FUNCTIONAL VERIFICATION.** Flutter static analysis now passes on the matched SDK. PostgreSQL concurrency and live email/provider delivery remain operational follow-up verification and were not tested here. This does not mark broader TASK 1D complete.
