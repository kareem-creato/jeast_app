# JEASR Flutter SDK Integrity & Root-Cause Audit

Audit date: 2026-12-03  
Project: `C:\jeasr_App\jeasr`  
Mode: read-only forensic inspection. No Flutter tool, dependency resolution, SDK repair, download, ACL change, or project source change was performed in this audit.

## 1. Conclusion

**WINDOWS ACCESS BOUNDARY CONFIRMED; SDK INTEGRITY PARTIALLY VERIFIED.**

Both installed versions and framework revisions match official stable Windows release metadata, their bundled Dart versions are consistent with that release metadata, and the principal launcher, snapshot, runtime, framework and engine files inspected are present and nonzero. Both Dart executables run `--version` successfully. These facts do not prove complete SDK integrity or Flutter project execution.

Flutter startup remains blocked before it can execute a project command: the Flutter tool snapshot attempts SDK cache-lock access and receives Win32 error 5 (Access is denied) for the SDK lockfile. The SDKs are outside the approved writable workspace, and the process is at Low Mandatory Level. This same Windows access boundary explains the failure observed on both SDKs; it is not evidence by itself that either SDK is corrupted.

Integrity is only partial because (a) the configured SDK Git working tree contains four tracked deletions in engine iOS golden-test fixtures, (b) Flutter startup/project commands cannot be run to completion, and (c) neither installed SDK has yet been compared file-by-file with its official release archive. SDK B is detached at the 3.47.7 tag; its `[user-branch]` cached channel is consistent with Flutter's redaction of detached HEAD. No local file hashes can be compared to published archive contents without the archives; no SDK archive was downloaded.

## 2. Local SDK identity and Git state

All Git commands below used `git --no-optional-locks` and only read Git state.

| Item | Configured SDK: `C:\flutter_suers\flutter` | PATH SDK: `C:\src\flutter` |
|---|---|---|
| Git root | `C:/flutter_suers/flutter` | `C:/src/flutter` |
| HEAD / framework revision | `cc0734ac716fbb8b90f3f9db8020958b1553afa7` | `abaf9c523780a608bd46686fd5e53740a07077f8` |
| Exact tag | `3.41.7` | `3.47.7` |
| Branch | `stable` | Detached HEAD (`git status --branch`: `HEAD (no branch)`) |
| Git worktree | Four tracked deletions below; no other status entries observed | Clean; no modified, deleted or untracked entries observed |
| `flutter.version.json` cached channel | `stable` | `[user-branch]`, consistent with Flutter's redaction of the detached HEAD; other identity fields match HEAD/tag |

Configured SDK deletions (not changed by this audit):

- `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_clippath_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png`
- `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_cliprect_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png`
- `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_cliprrect_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png`
- `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_large_cliprrect_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png`

Those paths are engine iOS test golden images, not Flutter launcher, `flutter_tools`, Dart runtime, framework API or Windows engine artifacts. Their impact on Windows Flutter CLI startup is not indicated by the inspected path or the observed lock-access error. Their deletion means the configured SDK checkout is not pristine; the audit does not infer who deleted them or why.

### Version metadata and official release cross-check

Local facts were cross-checked against Flutter's official Windows release manifest at [releases_windows.json](https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json):

- Configured SDK: manifest lists stable `3.41.7`, framework hash `cc0734ac716fbb8b90f3f9db8020958b1553afa7`, Dart `3.11.5`, release date `2026-04-16`, Windows archive SHA-256 `de17b513b740a931c5dbc3f96b5a659c1612dfe6b5e1f910c5ad954a8bac17ee`. The local tag, Git HEAD, version JSON framework revision/version, Dart version and engine metadata agree with this record.
- PATH SDK: manifest lists stable `3.47.7`, framework hash `abaf9c523780a608bd46686fd5e53740a07077f8`, Dart `3.13.5`, release date `2026-10-08`, Windows archive SHA-256 `c2c875da25a1a1448d18ee4e8f398b2f6fce888b4775d8f9130538e16d826cb4`. The local tag, detached HEAD, version JSON framework revision/version, Dart version and engine metadata agree. Flutter's `version.dart` maps a detached HEAD to `[user-branch]` for the cached channel field.

These are identity checks against official release metadata, not file-by-file authenticity verification. The official SHA-256 values cover ZIP archives; they cannot be compared to individual files in an unpacked SDK. No release archive or external file was downloaded. No official per-file hashes were available in the inspected manifest.

## 3. Critical files and cache inventory

All paths were inspected under both SDK roots. `bin/flutter`, `bin/flutter.bat`, `bin/cache/flutter_tools.snapshot`, bundled `dart.exe`, analyzer snapshots, `bin/internal/engine.version`, cache stamps, `bin/cache/flutter.version.json`, `bin/cache/dart-sdk/version`, Flutter framework source (`packages/flutter/lib/src/widgets/framework.dart`), the Flutter tools package configuration, patched SDK files, and the Windows engine artifacts `flutter_tester.exe`, `gen_snapshot.exe`, and `flutter_windows.dll` exist and are nonzero.

| Component | Configured SDK | PATH SDK |
|---|---|---|
| `bin/flutter` | 2,370 bytes; SHA-256 `EBF74CFDCD1CB57787C6CEF8E6A8DFC1DEEB26E6E5E034538BDA16A184160C97` | 2,385 bytes; SHA-256 `7D486C33B30A0CF1EA5146231C68BB8F966CDB4E087C5CD8B37E14513F536E7D` |
| `bin/flutter.bat` | 3,080 bytes; SHA-256 `F83BFED7ECD10FD1AFD8CE19C0B0119D2C80E24FBF26F4FF4F63C1CC5F75DCD5` | 3,080 bytes; same SHA-256 `F83BFED7ECD10FD1AFD8CE19C0B0119D2C80E24FBF26F4FF4F63C1CC5F75DCD5` |
| `bin/cache/flutter_tools.snapshot` | 42,000,432 bytes; SHA-256 `23F22A765785C69F81DA182B7144410E532CA6FA5E16BEB86317056113109239` | 47,983,536 bytes; SHA-256 `85DEC209B3322B07316FFA618A6C2CF35CF62DB375002B654C43B277307D079F` |
| Bundled `dart.exe` | 5,277,696 bytes; SHA-256 `44328B98B6BF981D8307F72EF38ACBB37B8067394916953CAA48B8B444525152` | 5,366,272 bytes; SHA-256 `9033C8B5402F7D5B587311DDD4E9AB942ACFA79B66AA296EB84CBFEAC9D1CF23` |
| Dart runtime files | `dart.exe`, `dartaotruntime.exe`, `dartvm.exe`, `dartvm.lib`, `snapshots/` present | Same expected runtime entries present |
| Analyzer snapshots | `analysis_server.dart.snapshot` 71,014,096 bytes; AOT snapshot 25,557,656 bytes | `analysis_server.dart.snapshot` 76,822,272 bytes; AOT snapshot 26,788,944 bytes |
| `bin/internal/engine.version` | `59aa584fdf100e6c78c785d8a5b565d1de4b48ab` | `deb287481e3ce9468f3434937ced4240a70539ca` |
| `engine.stamp` / `engine-dart-sdk.stamp` | Both equal configured `engine.version` | Both equal PATH `engine.version` |
| Framework/cache Dart | `3.11.5` | `3.13.5` |
| Windows engine artifacts | `flutter_tester.exe`, `gen_snapshot.exe`, debug/release `flutter_windows.dll` and patched SDK artifacts present | Same classes present |

No `dartvm.dll` exists; the Windows Dart runtime in each SDK is packaged as `dart.exe`/`dartvm.exe` and `dartvm.lib`, so absence of a DLL with that name is not a missing component. The configured SDK's engine stamp was last written on 2026-12-02 but still contains the engine revision from its version metadata. PATH stamps likewise agree with PATH `engine.version`. Cache snapshots and artifacts are present, but their full validity cannot be executed/verified while Flutter startup is blocked. Dates later than the release date indicate cache use/build activity, not corruption by themselves.

The configured SDK cache lockfile is empty (0 bytes), created 2026-04-16, last written/accessed 2026-12-03 12:42:39 UTC. PATH SDK cache lockfile is empty (0 bytes), created 2026-10-28, last written/accessed 2026-12-01 17:07:46 UTC. Neither has the ReadOnly attribute. The zero-byte lockfiles alone are not treated as corruption. Prior read-only Windows probes found DACL Modify grants but Win32 write-open error 5; attribute-only exclusive opens succeeded, and no Flutter/Dart process was present at probe time.

## 4. Dart runtime and Flutter startup chain

### Dart runtime

| Command | Result |
|---|---|
| `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe --version` | Exit 0, 0.28 s; `Dart SDK version: 3.11.5 (stable) ... windows_x64`. |
| `C:\src\flutter\bin\cache\dart-sdk\bin\dart.exe --version` | Exit 0, 0.27 s; `Dart SDK version: 3.13.5 (stable) ... windows_x64`. |
| Configured Dart + harmless temp `runtime_probe.dart` outside project/SDKs | Not verified: execution failed before loading the source because the managed temporary path contains a literal `#!sandbox...` segment. Dart reported `Cannot extract a file path from a URI with a fragment component`; process exit `-1073741816`, 1.96 s. The temporary directory was removed. This diagnoses the temp-path URI representation, not a Dart binary failure. |
| PATH Dart + harmless temp source | Not tested after the configured SDK encountered the same malformed temporary-path representation. |

Dart executable startup is verified for both SDKs. Executing a source file in a valid non-project, non-SDK path is not verified in this environment. This result is not described as an SDK failure.

### Flutter startup stages

| Stage | Evidence/result |
|---|---|
| `flutter.bat` launcher | Static inspection shows the batch script identifies its own SDK root, checks Git/PowerShell, sources `bin/internal/shared.bat`, then invokes that SDK's `dart.exe` with `packages/flutter_tools/.dart_tool/package_config.json` and `flutter_tools.snapshot`. A prior `flutter --version`/launcher attempt emitted no output and timed out. Full launcher behavior remains BLOCKED. |
| Dart VM | Independently starts and reports its bundled version for each SDK (commands above). |
| Snapshot presence | `flutter_tools.snapshot`, and analyzer snapshots, exist and are nonzero in each SDK. |
| Snapshot execution | Prior direct command `dart.exe --packages=<SDK>\packages\flutter_tools\.dart_tool\package_config.json <SDK>\bin\cache\flutter_tools.snapshot --version` entered the tool and returned the explicit SDK lockfile error. Configured SDK: Win32 exit `-1073741816`, about 0.8 s. PATH SDK: same error, Win32 exit `-1073741816`, about 2.64 s. |
| Flutter initialization/cache lock | BLOCKED at SDK `bin\cache\lockfile`: `Flutter failed to open a file ... The flutter tool cannot access the file or directory ... read/write permissions for the current user.` Earlier direct Win32 `CreateFileW(GENERIC_WRITE, OPEN_EXISTING)` probes returned error 5 `Access is denied` for both files, despite DACL Modify grants. |
| Project command (analyze/test) | NOT REACHED by this startup path. No `flutter analyze`, Flutter test runner, or test compilation result is claimed by this audit. |

The shell launcher and Flutter cache must not be called again from this restricted context: the known cache acquisition operation is blocked, and it does not provide additional integrity evidence. There was no new Flutter startup execution during this audit.

## 5. Project and package compatibility

`apps/mobile/pubspec.yaml` requires Dart `^3.11.5`; lockfile records Dart `>=3.11.5 <4.0.0` and Flutter `>=3.38.4`. Thus Flutter 3.41.7 / Dart 3.11.5 satisfies the declared bounds, and Flutter 3.47.7 / Dart 3.13.5 also satisfies them. Version difference alone is not a compatibility failure.

`.dart_tool/package_config.json` is valid/readable (configVersion 2, 127 entries) and the `flutter` / `flutter_test` roots point to `file:///C:/flutter_suers/flutter/packages/...`; this matches the configured SDK, not PATH. Package config contains package language version 3.11 for `mobile` and 3.9 for Flutter framework packages, both supported by either bundled Dart version. The package config's URI is consistent with the configured SDK; the file does not cryptographically record which Flutter command generated it, so generator provenance cannot be proved.

Seven configured `packageUri: lib/` paths were inspected. Their roots and `pubspec.yaml` files are accessible; the paths below are absent, not inaccessible:

| Package | Path | Assessment |
|---|---|---|
| `cupertino_icons` 1.0.9 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\cupertino_icons-1.0.9\lib` | Incomplete cached package: root has assets/example/test/metadata but no expected Dart `lib`. No direct `package:cupertino_icons` import was found in inspected mobile `lib/` or `test/` sources, so its relevance to these specific FC-01 sources is not established. |
| `flutter_plugin_android_lifecycle` 2.0.35 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\flutter_plugin_android_lifecycle-2.0.35\lib` | Native-only Android plugin implementation; no Dart library is expected in the inspected package metadata/tree. |
| `flutter_secure_storage_linux` 1.2.3 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\flutter_secure_storage_linux-1.2.3\lib` | Native-only Linux implementation; no Dart library observed. |
| `flutter_secure_storage_macos` 3.1.3 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\flutter_secure_storage_macos-3.1.3\lib` | Native-only macOS implementation; no Dart library observed. |
| `permission_handler_android` 13.0.1 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\permission_handler_android-13.0.1\lib` | Native-only Android implementation; no Dart library observed. |
| `permission_handler_apple` 9.6.5 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\permission_handler_apple-9.6.5\lib` | Native-only iOS implementation; no Dart library observed. |
| `permission_handler_windows` 0.2.4 | `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted\pub.dev\permission_handler_windows-0.2.4\lib` | Native-only Windows implementation; no Dart library observed. |

No dependency resolution was run. The incomplete `cupertino_icons` cache entry is a separate project package-cache issue, not evidence explaining the Flutter SDK cache-lock error. Whether it affects a full app analyzer/build remains unverified.

## 6. Windows access boundary

The current process identity is `KAREEM\mega tech` and runs at Low Mandatory Level. Both SDK paths are outside the approved writable project root. Lockfiles exist and are not marked ReadOnly. The file and cache-directory DACLs grant `Authenticated Users` Modify, but actual Win32 write-open returns error 5 for each. Attribute-only exclusive opens succeeded, and no Flutter/Dart process was running at the time of process inspection. `openfiles /query` could not enumerate local handles because Windows local object-list tracking is disabled; no Handle/Process Explorer utility was available. The successful exclusive metadata open is evidence against a conflicting open handle at probe time; the captured error is Access Denied, not a sharing violation.

This access restriction explains why both SDKs fail at the same startup stage even though their version/revision metadata and core files are substantially consistent. No ACL, integrity, ownership, PATH, SDK or security setting was changed.

## 7. Comparative matrix

Evidence states: VERIFIED HEALTHY, VERIFIED DEFECT, PARTIALLY VERIFIED, BLOCKED, NOT TESTED.

| Dimension | Configured SDK | PATH SDK |
|---|---|---|
| Flutter version | VERIFIED HEALTHY — 3.41.7 tag/version metadata matches official commit | VERIFIED CONSISTENT — 3.47.7 tag/revision matches official; detached HEAD is represented as `[user-branch]` |
| Dart version | VERIFIED HEALTHY — 3.11.5 matches local metadata and official manifest | VERIFIED HEALTHY — 3.13.5 matches local metadata and official manifest |
| Framework revision | VERIFIED HEALTHY — HEAD matches 3.41.7 official release hash | VERIFIED HEALTHY — HEAD matches 3.47.7 official release hash |
| Engine revision | VERIFIED HEALTHY — engine.version, stamps and version JSON agree | VERIFIED HEALTHY — engine.version, stamps and version JSON agree |
| Git integrity | VERIFIED DEFECT — four tracked engine iOS golden PNGs deleted; core Flutter tool files unmodified by status | VERIFIED HEALTHY — clean status |
| Critical files | PARTIALLY VERIFIED — inspected launchers, snapshots, Dart runtime, framework and Windows engine artifacts exist; no archive-to-files comparison | PARTIALLY VERIFIED — same critical classes exist; no archive-to-files comparison |
| Cache consistency | PARTIALLY VERIFIED — stamps/snapshots/version metadata align; lock access blocked | PARTIALLY VERIFIED — stamps align and cached channel matches detached HEAD representation; lock access blocked |
| Dart runtime | PARTIALLY VERIFIED — `--version` succeeds; harmless source probe not loaded due temp-path URI fragment | PARTIALLY VERIFIED — `--version` succeeds; harmless source probe not run |
| Flutter startup | BLOCKED — snapshot startup fails at SDK cache lock | BLOCKED — snapshot startup fails at SDK cache lock |
| Lockfile access | BLOCKED — Win32 error 5 Access Denied | BLOCKED — Win32 error 5 Access Denied |
| Project compatibility | VERIFIED HEALTHY for declared SDK bounds; configured package root matches this SDK | PARTIALLY VERIFIED — declared version bounds fit, but package config references the other SDK root; runtime/tool contract not executed |
| Overall SDK integrity | PARTIALLY VERIFIED | PARTIALLY VERIFIED |

## 8. Final root cause

**WINDOWS ACCESS BOUNDARY CONFIRMED; SDK INTEGRITY PARTIALLY VERIFIED.**

Evidence: both SDKs have official release-matching framework revisions and internally agreeing Dart/engine metadata; Dart version commands succeed; inspected critical files and engine artifacts exist. The common Flutter startup failure is Win32 Access Denied on each SDK cache lockfile, under a Low Mandatory Level process and outside the workspace write boundary. There is no sharing-violation evidence. The configured SDK has four tracked test-fixture deletions; SDK B is detached at the official 3.47.7 tag and its cached `[user-branch]` value is the expected redacted channel for detached HEAD. No Flutter project command can run, the harmless source probe is not verified, and official archive hashes cannot be compared to unpacked files here. Therefore SDKs are not declared fully healthy or fully verified.

## 9. Commands, scope and integrity

Read-only commands used in this audit include:

- `git --no-optional-locks -C <SDK> rev-parse --show-toplevel`
- `git --no-optional-locks -C <SDK> rev-parse HEAD`
- `git --no-optional-locks -C <SDK> describe --tags --exact-match`
- `git --no-optional-locks -C <SDK> branch --show-current`
- `git --no-optional-locks -C <SDK> status --short --untracked-files=all`
- `Get-Item`, `Get-Acl`, `icacls`, `whoami /user`, `whoami /groups`, `Get-Process`, `openfiles /query`, file hashes and direct reads of version/stamp/launcher/package metadata.
- `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe --version` — exit 0, 0.28 s.
- `C:\src\flutter\bin\cache\dart-sdk\bin\dart.exe --version` — exit 0, 0.27 s.
- Temporary Dart source run with configured SDK — exit `-1073741816`, 1.96 s, failed on the sandbox temp path's `#` URI fragment before source load; temporary directory removed.
- Official metadata read only: `https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json`.

No `flutter --version`, `flutter doctor`, Flutter analyze, Flutter test, dependency resolution, SDK download, migration, database, provider, staging, commit, destructive Git operation, ACL/ownership/security modification or deployment was performed in this audit. Earlier known Flutter snapshot errors are cited as evidence; they were not retried.

Project preservation checkpoint: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; `apps/mobile/pubspec.lock` SHA-256 `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`; no staged files. No JEASR source, dependency declaration, package configuration, SDK, cache, lockfile, ACL or environment setting was modified. This requested audit report and a reference in the FC-01 report are the only intended repository documentation edits.

### Before/after Git checkpoint

The preceding FC-01 checkpoint recorded 340 individual status paths with status-text SHA-256 `635DFE055DDEDE799E2886E5708F13C44858835D26FB5BA1D668D3A643633F4C` (188 modified tracked files, 152 untracked paths). After this audit, status has 341 paths with SHA-256 `3FF54FFF6522911B67770D73277E8A1A574E05803B88272CF307253A7E7BD55C` (188 modified tracked files, 153 untracked paths). The one-path increase is the new SDK audit report. There are 0 staged files. Branch and HEAD are unchanged. The FC-01 report content was updated as requested; its path was already untracked at the checkpoint, so it does not add a separate Git status path.

Final hashes: `apps/mobile/pubspec.lock` remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`; `.dart_tool/package_config.json` remains `09EE8C6DB3198CBFA29E879AE2E2B899416BAA0C7883FA74B7F36A8659B610A8`. Both SDK lockfiles remain zero bytes (SHA-256 `E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855`). No Dart/Flutter processes or temporary diagnostic directories remain.

### Final read-only recheck

At final recheck: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 341 porcelain status paths (188 tracked worktree paths, 153 untracked entries), 0 staged paths, and the required `pubspec.lock` SHA-256 still matches. For a reproducible current fingerprint, SHA-256 was computed over UTF-8 bytes of `git -c core.safecrlf=false status --porcelain=v1 --untracked-files=all` lines joined with LF plus a final LF: `9980862CABF067469EE98D5F4C7765FBEDA8D0444830FDEBD4EF50A9AE2B1C22`. The earlier recorded status-text fingerprint used an undocumented serialization, so its value is retained as historical evidence and is not directly comparable to this explicitly defined fingerprint. The only new status path relative to the 340-path checkpoint is this audit report; the FC-01 report was already an untracked path. The audit report and FC-01 report are the only intentional documentation updates for this investigation.

## Follow-up: SDK anomaly classification

A read-only follow-up classified the two previously noted anomalies in [`docs/JEASR_FLUTTER_SDK_ANOMALY_CLASSIFICATION_20261203.md`](JEASR_FLUTTER_SDK_ANOMALY_CLASSIFICATION_20261203.md).

- **SDK A's four missing files — UNEXPECTED BUT NON-BLOCKING.** Each is a Git-tracked iOS engine golden-test image present at the installed official Flutter 3.41.7 HEAD. The last content-changing commit is `425d1bd258ec409ed4d916f44d1d35f63d117818`, which updated Xcode/iOS scenario golden assets. The current local worktree deletion is not an expected difference in the official Git revision. These are development test resources and not Flutter runtime/tool launch dependencies. No file was restored.
- **SDK B's cached channel — EXPECTED.** A follow-up direct Git check established SDK B is detached at tag `3.47.7` (`git status --branch` reports `HEAD (no branch)`; `git symbolic-ref --short -q HEAD` exits 1). Flutter's `getBranchName(redactUnknownBranches: true)` maps detached/unknown branches to `[user-branch]`, and the framework revision, version, Dart version, engine revision and official release channel all agree. The earlier statement that the current branch was `stable` was incorrect and is superseded by this direct check. No metadata was rewritten.
- **Cross-SDK snapshot/source hash differences — EXPECTED.** The two SDKs are distinct official releases; their Dart executables, tool snapshots, package configurations, framework source and engine revisions differ accordingly. The detailed report records the exact hashes. No archive was downloaded, so archive-level inclusion of engine test fixtures is not asserted.

Neither SDK is designated fully healthy. The prior conclusion remains: Windows cache-lock access is blocked, and SDK integrity is only partially verified. This follow-up made no SDK or project source changes and did not rerun Flutter commands.
