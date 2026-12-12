# JEASR FC-02 — Navigation and Institution Settings Audit

Date: 2026-12-03  
Status: `PARTIAL — BACKEND AUTHORIZATION REMEDIATION PASSED MOCK TESTS; FLUTTER VERIFICATION TIMED OUT`

## Scope and preservation

Reviewed the active institutional Flutter app/router, shared app shell, institution identity screen, authentication/tenant guards, admin membership lookup, settings/profile entry points, functional inventory, roadmap, FC-01 closure report, and the R23 organization-email audit. This remediation changed only institution-admin controller/service code, the related focused test files, the institution identity screen/widget test, and FC-02 documentation. It did not modify schema/migrations, R23/R24/R25 implementation, `users.controller.ts`, F-12, dependencies, or protected files.

The institutional app is a role-specific `MaterialApp.router` (`apps/mobile/lib/apps/institution/institution_app.dart:9`) using `institutionRouterStateProvider`. It starts at `/splash` (`institution_router.dart:27`); `/institution-settings` is registered (`:91`) and the router redirects authenticated non-admin roles to `/institution-login` (`:103` onward). This was a source review; the new widget tests were not executed in this environment.

## Findings and corrections

### FC02-NAV-01 — Settings screen had no active navigation entry

The existing `/institution-settings` route was present but no active institution-admin shell item linked to it. Added an admin-only drawer item, “بيانات المؤسسة”, in `apps/mobile/lib/packages/design_system/jeasr_app_shell.dart:304-311`. The shell restricts this group to `effectiveRole == UserRole.admin` (`:287-288`). The route itself also enforces role redirection server-independent on the client router.

### FC02-NAV-02 — Back action targeted an inactive route

The screen previously navigated to `/dashboard`, which is not registered in the institutional router. Changed it to `NavigationService.safeBack(context, ref)` (`apps/mobile/lib/features/institution/presentation/institution_screen.dart:39`); when opened as a top-level route, the service resolves institution pages to `/institution-home`.

### FC02-SET-01 — Screen identity came from client-side tenancy state

The previous screen read local `tenancyProvider`, which was not reliably initialized by the active institution login. The confirmed authorization gap is corrected with `GET /institution-admin/identity`. `InstitutionAdminController.getInstitutionIdentity` is guarded by `JwtAuthGuard`, `TenantScopeGuard`, and `RolesGuard`, and requires `Role.ADMIN`; the service accepts no client-supplied IDs, re-reads the authenticated actor's DB membership, verifies the DB role and institution match the authenticated tenant, and returns only `{id, name, slug}`. Missing, mismatched, or incomplete membership fails with `ForbiddenException`. The general `/users/profile` route/controller/service is unchanged so student/faculty profile behavior is preserved. The screen now calls the admin endpoint and validates all three fields before rendering. Loading, generic error/retry, invalid/missing data, and normal display states remain handled. No identity write control exists; no authorized write contract was identified.

### FC02-TEST-01 — Focused route/identity coverage added

Added `apps/mobile/test/institution_settings_fc02_test.dart`. It covers an admin opening the identity page from the drawer, display of server-provided institution data from `/institution-admin/identity`, authenticated request flag, return navigation to the institutional home, student redirect, loading, retry after error, and fail-closed missing fields. The request assertion matches the client's lowercase `auth=true` representation. **Flutter execution timed out before these assertions ran.**

## Settings and security analysis

### Finding disposition

| Finding | Status | Evidence / remaining work |
|---|---|---|
| FC02-NAV-01 — no active institution-settings entry | **Fixed but not yet tested** | Admin drawer item links to registered `/institution-settings`; focused widget test was authored but not run. |
| F-02 / FC02-NAV-02 — invalid `/dashboard` back target | **Fixed but not yet tested** | Uses `NavigationService.safeBack`; source fallback routes `/institution-*` to `/institution-home`. |
| F-12 / FC02-SET-01 — identity settings page and access | **Fixed and tested (mocked service/route metadata)** | Dedicated admin-only endpoint verifies authenticated DB membership and returns only id/name/slug. Unit tests cover admin, student/faculty denial, stale/cross-tenant membership, missing membership, and controller guard/role metadata. No live DB or HTTP integration run. Page remains display-only because no write contract was identified. |
| FC02-TEST-01 — focused navigation/identity coverage | **Fixed but not yet tested** | Flutter test source covers drawer, identity display, correct endpoint/auth flag, back route, student redirect, loading, retry, and missing fields. Latest Flutter invocation timed out without output and produced no test result. |
| F-03 — legacy dashboard shortcuts to absent routes | **Outside FC-02 active navigation scope** | Legacy dashboard is not the entry point of the role-specific institutional app. Inventory continues documenting the disconnected targets; no legacy route rewrite was made. |
| Organization-email linking/audit (R23) | **Outside FC-02 scope; implemented in separate source, not re-verified here** | See R23 boundary clarification below. No R23 source, schema, migration, or email flow was changed in this FC-02 review. |

- The shared settings screen remains responsible for user-level profile/preferences (including locally persisted theme/language settings); it is not an institution configuration editor.
- Institution name and slug are presented as identity information only. No institution name/slug write endpoint was found in the reviewed path, so no edit control or client-side mutation was introduced.
- The new identity endpoint has no query/body/path target parameter, and the service reads the persisted membership for the authenticated actor. It rejects DB role/tenant mismatches; it cannot select another institution through client input. The general user profile endpoint remains unchanged.
- The institution router redirect and drawer visibility remain client-side restrictions. The identity endpoint now independently uses `JwtAuthGuard`, `TenantScopeGuard`, `RolesGuard`, and `Role.ADMIN`. Unit tests cover service-level denials and controller guard metadata. No live database isolation or HTTP-level unauthorized request was exercised.
- The active profile screen exposes organization-email linking/verification controls for administrator accounts (`apps/mobile/lib/features/profile/presentation/user_profile_screen.dart:290-380, 622-633, 928`) through the OTP flow. This is separate from the institution identity screen.
- **R23 boundary clarification:** The prior R23 report's statement that separate authorization for an additive `InstitutionAuditLog` schema/migration was still required is superseded by the user's explicit approval. Current source contains the model (`schema.prisma:334-350`), development migration `20261202000000_add_institution_audit_log/migration.sql`, and an atomic organization-email update/audit transaction (`auth.service.ts:2055-2145`); `organization-email-management.spec.ts` contains mock coverage. This FC-02 task did not run that suite or apply the migration. R23 remains separate; its old report was not edited.
- Legacy dashboard links to routes absent from the active per-role routers remain documented as disconnected legacy targets in the functional inventory. The legacy dashboard is not the active institution-app entry point; those targets were not rewritten here.

## Verification

Source-level checks performed: route registration and client role redirect, drawer role condition, back-navigation fallback, new endpoint guards and DB membership checks, allowlisted response fields, unchanged general profile path, current R23 source/migration, and focused tests. Backend mock tests and build were executed. No live database, provider, device, or production action was taken.

Flutter SDK A was invoked by absolute path with `--no-pub` from `apps/mobile`. Both the focused test and analyzer produced no stdout/stderr for 90 seconds and were manually interrupted. These are timeouts, not passes or code/test failures. No Flutter/Dart process remained afterward. No dependency resolution was attempted. The current process did not provide Flutter verification evidence.

## Files changed for FC-02

- `apps/mobile/lib/features/institution/presentation/institution_screen.dart` — authenticated admin endpoint identity loading and safe back navigation.
- `apps/mobile/lib/packages/design_system/jeasr_app_shell.dart` — admin drawer entry to institution identity.
- `apps/mobile/test/institution_settings_fc02_test.dart` — focused route/access/identity test.
- `apps/backend/src/modules/institution-admin/institution-admin.controller.ts` — guarded `GET /institution-admin/identity` route.
- `apps/backend/src/modules/institution-admin/institution-admin.service.ts` — authenticated DB membership validation and minimal identity response.
- `apps/backend/src/modules/institution-admin/institution-identity-fc02.spec.ts` — focused service and guard metadata tests.
- `docs/JEASR_FC_02_NAVIGATION_INSTITUTION_SETTINGS_AUDIT_20261203.md` — this audit.
- `docs/JEASR_FUNCTIONAL_COMPLETION_AND_DEPLOYMENT_ROADMAP_20261203.md` — FC-02 checkpoint update.

The repository already contained extensive unrelated modified and untracked work before these FC-02 changes; this list identifies only the files intentionally changed for FC-02.

### Git preservation checkpoint

At the FC-02 starting checkpoint: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 347 porcelain path rows (188 tracked worktree changes, 159 untracked, 0 staged). Final check: same branch and HEAD, 351 rows (190 tracked worktree changes, 161 untracked, 0 staged). The exact four added status entries are:

| Path | Status | Classification |
|---|---|---|
| `apps/mobile/lib/features/institution/presentation/institution_screen.dart` | ` M` | FC-02 intentional change: profile identity fetch and safe back/error handling. |
| `apps/mobile/lib/packages/design_system/jeasr_app_shell.dart` | ` M` | FC-02 intentional change: admin drawer entry. |
| `apps/mobile/test/institution_settings_fc02_test.dart` | `??` | FC-02 intentional focused test. |
| `docs/JEASR_FC_02_NAVIGATION_INSTITUTION_SETTINGS_AUDIT_20261203.md` | `??` | FC-02 intentional audit report. |

The roadmap was already an untracked status entry at the starting checkpoint, so editing it did not add a fifth row. No generated artifact or unexplained row accounts for the increase. `apps/mobile/pubspec.lock` SHA-256 remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. `git diff --check` passed for tracked FC-02 edits. No staging, commit, destructive Git operation, dependency resolution, migration, database change, or external provider call was performed.

## Remaining work and verdict

FC-02 remains **PARTIAL — FLUTTER VERIFICATION REMAINS**. Backend authorization is implemented and its focused mock/service/metadata tests and build pass. Actual SDK A results for the focused Flutter test and analyzer are still required; both current attempts timed out without output. No live PostgreSQL authorization/isolation was tested. R23's additive schema/migration design was authorized and current source contains an atomic audit implementation; this task neither modified nor operationally verified R23.

## Backend remediation and verification results

- Endpoint: `GET /institution-admin/identity`; it accepts no body, query, path ID, tenant ID, or user ID. Response allowlist: `{ id, name, slug }` only.
- Controller: `JwtAuthGuard`, `TenantScopeGuard`, `RolesGuard`, and `@Roles(Role.ADMIN)`.
- Service: derives actor and tenant from the authenticated principal, re-reads the actor's persisted membership, requires DB role `ADMIN` and matching tenant IDs, and rejects missing/mismatched membership. Tests use mocks; they do not prove live PostgreSQL isolation.
- Flutter uses the new endpoint. The test fake supplies deterministic identity data and injects `MockClient` to avoid constructing a real `HttpClient`. The request expectation uses the correct lowercase `auth=true`. Loading, retry-after-error, and missing-field handling have focused widget coverage in source.

| Command | Result |
|---|---|
| `npm test -- --runInBand institution-identity-fc02.spec.ts` (from `apps/backend`) | Exit 0; 1 suite, 6 tests passed; Jest 8.132 s, command elapsed about 17.9 s. |
| `npm run build` (from `apps/backend`) | Exit 0 (`nest build`). |
| `npm test -- --runInBand institution-admin.service.spec.ts` (from `apps/backend`) | Exit 0; 1 suite, 3 tests passed; Jest 3.072 s, command elapsed about 12.3 s. |
| `C:\flutter_suers\flutter\bin\flutter.bat test --no-pub test/institution_settings_fc02_test.dart` (from `apps/mobile`) | No output for 90 seconds; manually interrupted; exit 1 from interruption. No test result/count. |
| `C:\flutter_suers\flutter\bin\flutter.bat analyze --no-pub` (from `apps/mobile`) | No output for 90 seconds; manually interrupted; exit 1 from interruption. No analyzer result. |

The earlier `auth=True` assertion mismatch was corrected to `auth=true`; the latest Flutter invocation timed out before confirming it. An analyzer PASS reported before these source changes does not verify the current version.

## Latest Git checkpoint

At this remediation task's start: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 351 porcelain path rows (190 tracked worktree changes, 161 untracked, 0 staged). Final: same branch and HEAD; 352 rows (190 tracked worktree changes, 162 untracked, 0 staged). The one new status entry is `apps/backend/src/modules/institution-admin/institution-identity-fc02.spec.ts` (`??`), an intentional FC-02 test. Controller/service and mobile screen were already dirty at this task's start; their existing work was preserved and edits applied in place. `apps/mobile/pubspec.lock` SHA-256 remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. No staging, commit, destructive Git operation, dependency resolution, migration, DB mutation, deployment, or provider call occurred.

## Flutter Verification Stall Diagnosis

### Separate assessments

- **Focused test:** The Flutter command did not reach the Flutter tool snapshot, test discovery, compilation, or test execution. Therefore there is no evidence that the test itself hangs. The confirmed stall point is before the test runner starts.
- **Flutter analyzer:** `flutter analyze --verbose --no-pub` stalls at the same Flutter launcher/bootstrap step before the analyzer command is dispatched. Running SDK A's Dart analyzer directly on the focused screen/test completed successfully with `No issues found!` (about 60 seconds, exit 0); this demonstrates that the Dart analyzer itself can finish independently of Flutter's wrapper.
- **Common bootstrap root cause:** SDK A's `bin/internal/shared.bat` first enters `:acquire_lock` and attempts to open `bin\cache\flutter.bat.lock` for write using redirection (`9> ...flutter.bat.lock`) in a retry loop. Only after this succeeds does it enter `:subroutine` and eventually invoke `dart.exe` with `packages\flutter_tools\.dart_tool\package_config.json` and `bin\cache\flutter_tools.snapshot`. That snapshot was not reached in the stalled Flutter commands.

### Evidence captured

- Before testing, `Get-Process -Name flutter,dart,dartaotruntime` returned no processes.
- `where.exe flutter` and `where.exe dart` resolve to SDK B (`C:\src\flutter`) on PATH. The test commands in this task explicitly invoked SDK A, matching `apps/mobile/.dart_tool/package_config.json` (`C:\flutter_suers\flutter\packages\flutter` and `...\flutter_localizations`).
- SDK A metadata reports Flutter `3.41.7`, Dart `3.11.5`; `flutter.bat`, `bin\cache\dart-sdk\bin\dart.exe`, and `bin\cache\flutter_tools.snapshot` exist. The snapshot is 42,000,432 bytes. `flutter.version.json` records framework revision `cc0734ac716fbb8b90f3f9db8020958b1553afa7`, engine revision `59aa584fdf100e6c78c785d8a5b565d1de4b48ab`, Flutter `3.41.7`, and Dart `3.11.5`.
- The current process identity reports `Mandatory Label\Low Mandatory Level` (`S-1-16-4096`). The SDK A `flutter.bat.lock` file exists, is zero bytes, and its ACL lists `Authenticated Users: Modify`; a read-only `File.Open` request with `ReadWrite` access and exclusive sharing failed with `UnauthorizedAccessException`, HRESULT `0x80070005` (`Access denied`). This is consistent with the Low Integrity process being unable to acquire the SDK cache write lock despite the discretionary ACL. It is an access/integrity failure, not a reported sharing-violation error.
- No Flutter/Dart process was visible before or after the diagnostics. During a stalled invocation, `Get-Process` showed only the diagnostic PowerShell process. `Get-CimInstance Win32_Process` was denied by the environment and `tasklist` returned an account error, so an OS handle owner/process tree could not be independently enumerated. No competing Flutter/Dart process was observed; an unseen handle owner cannot be ruled out absolutely.
- Standalone `dart.exe --version` succeeded in 1.49 seconds and printed `Dart SDK version: 3.11.5 (stable) ... windows_x64`.

### Commands and captured results

Each Flutter command was run separately from `apps/mobile`, using the absolute SDK A path. When it exceeded its diagnostic window, process state was checked before the command was interrupted. Interruption exit code 1 is not a Flutter/test/analyzer result.

| Command | Window / captured output | Result |
|---|---|---|
| `& 'C:\flutter_suers\flutter\bin\flutter.bat' --version` | 60 seconds; no stdout/stderr. No Flutter/Dart child visible; CIM process query unavailable. | Manually interrupted, exit 1; wrapper had not printed version. |
| `& 'C:\flutter_suers\flutter\bin\flutter.bat' doctor -v` | 20 seconds; no stdout/stderr. | Manually interrupted, exit 1; doctor did not start. |
| `& 'C:\flutter_suers\flutter\bin\flutter.bat' test --verbose --no-pub test/institution_settings_fc02_test.dart` | 20 seconds; no stdout/stderr. | Manually interrupted, exit 1; no discovery/compile/test output. |
| `& 'C:\flutter_suers\flutter\bin\flutter.bat' analyze --verbose --no-pub` | 20 seconds; no stdout/stderr. | Manually interrupted, exit 1; Flutter analyzer command did not start. |
| `& 'C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe' --version` | 1.49 seconds; `Dart SDK version: 3.11.5 (stable) (Wed Apr 15 00:36:32 2026 -0700) on "windows_x64"`. | Exit 0. |
| `& 'C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe' analyze test/institution_settings_fc02_test.dart lib/features/institution/presentation/institution_screen.dart` | About 60 seconds; `Analyzing institution_settings_fc02_test.dart, institution_screen.dart...` followed by `No issues found!`. | Exit 0. |

### Test source review

The FC-02 widget test injects `MockClient`; its overridden `get` method serves deterministic local data and does not send requests. The sole pending `Completer<Object>` in the loading-state test is completed before the final `pumpAndSettle`. Other profile responses are immediate success, a local error, or missing-field data. The test contains no explicit `Timer` or `Future.delayed`, and its setup does not await an external HTTP response. No test-source hang is confirmed. The mock client has no live socket; it is not explicitly closed, but that does not explain the launcher stall because the tool never reached test execution.

No source or SDK changes were made during this diagnostic task. No `pub get`, dependency resolution, cache cleanup, ACL change, or global configuration change was performed.

### Smallest safe next action

Run Flutter SDK A from an already approved normal-integrity Windows PowerShell process that can write to the existing SDK cache, without changing ACLs or bypassing security controls. Then rerun the focused test and analyzer with `--no-pub` and capture their actual outputs. Until then, keep FC-02 `PARTIAL — REMEDIATION OR VERIFICATION REMAINS`.

## Approved PowerShell Retry — Stopped at Context Check

This retry did not proceed to Flutter because the current shell failed the required execution-context and lock-access preflight. No elevated process or alternate execution context was requested or started.

- Current identity: `kareem\mega tech`; `whoami /groups` reports `Mandatory Label\Low Mandatory Level` (`S-1-16-4096`). This is not the required approved normal-integrity PowerShell context.
- `where.exe flutter` / `where.exe dart` still resolve to SDK B on PATH. SDK A executables exist at `C:\flutter_suers\flutter\bin\flutter.bat` and `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe`; no command was run in this retry.
- `C:\flutter_suers\flutter\bin\cache\flutter.bat.lock` was readable and remained zero bytes with recorded modification time `2026-12-03 23:23:55`. Opening it with `FileMode.Open` + `FileAccess.Write` + `FileShare.ReadWrite` (no data written and no truncation) failed with `UnauthorizedAccessException`, HRESULT `0x80070005` (`Access denied`). The file was not changed.
- No Flutter or Dart process was visible. No open PowerShell window was present in the desktop window inventory. An incompatible lock-handle owner was not observable; this retry did not try to bypass that limitation.
- Because the required context and write-open preflight failed, `flutter --version`, `flutter doctor -v`, the widget test, and Flutter analyzer were **not run in this retry**. Earlier direct Dart analyzer success and earlier Flutter launcher stalls remain historical evidence only.

Retry checkpoint: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 352 status rows (190 tracked worktree changes, 162 untracked), 0 staged. `apps/mobile/pubspec.lock` SHA-256 remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. No source, SDK, cache, ACL, lockfile content, dependency, or Git-index change was made. The safe next step remains: use an already approved normal-integrity PowerShell session where the existing SDK cache lock opens normally, then run the requested commands serially with `--no-pub`.
