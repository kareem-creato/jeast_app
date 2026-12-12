# Flutter SDK Anomaly Classification

Audit date: 2026-12-03  
Mode: strict read-only SDK and Git metadata inspection. No SDK repair, download, file restoration, dependency resolution, ACL/security change, or JEASR source change was performed.

## Executive classification

| Anomaly | Classification | Finding |
|---|---|---|
| Four missing SDK A iOS golden images | **UNEXPECTED BUT NON-BLOCKING** | They are Git-tracked development/test fixtures in the exact official 3.41.7 framework revision and are absent only from SDK A's working tree. They are not Flutter runtime or normal tool-launch dependencies. Their absence can affect the corresponding iOS engine UI golden tests. |
| SDK B cached channel `[user-branch]` with detached HEAD | **EXPECTED** | SDK B is detached at official tag 3.47.7. Flutter redacts detached/unknown branch names to `[user-branch]`; the cached channel matches this state. |
| Cross-SDK versioned file differences | **EXPECTED** | SDKs are different official Flutter releases (3.41.7 and 3.47.7), with distinct Dart, engine, tool snapshots, package configurations and framework source. Those differing hashes are expected and are not evidence of within-installation corruption. |

Neither SDK is declared fully healthy because complete archive-to-install comparison has not yet been completed, SDK A has four confirmed local tracked test-fixture deletions, and the earlier Flutter startup access-denied blocker remains. SDK B's channel value is consistent with its detached HEAD and is not an anomaly.

## SDK A — `C:\flutter_suers\flutter`

### Identity and official release comparison

- Git state: detached HEAD (`git status --branch` reports `HEAD (no branch)`; `git symbolic-ref --short -q HEAD` exits 1).
- HEAD: `cc0734ac716fbb8b90f3f9db8020958b1553afa7`.
- Exact tag: `3.41.7`.
- Local `flutter.version.json`: Flutter 3.41.7, channel `stable`, framework revision above, Dart 3.11.5, engine `59aa584fdf100e6c78c785d8a5b565d1de4b48ab`.
- `bin/internal/engine.version`, `engine.stamp`, and `engine-dart-sdk.stamp` agree on the engine revision.
- The official Windows release manifest lists the same revision as stable 3.41.7 with Dart 3.11.5: [Flutter Windows release manifest](https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json).

### Four deleted fixtures

All paths below are relative to SDK A. `git ls-tree HEAD` confirms each is tracked at the exact installed 3.41.7 revision. Each is absent from the worktree and appears as a tracked deletion in the SDK's local Git status.

| Exact path | Git blob at installed HEAD | Last content-changing commit / date | Classification |
|---|---|---|---|
| `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_clippath_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png` | `6bbb6e099afe20dbab7cc40414b011e136ec41e5` | `425d1bd258ec409ed4d916f44d1d35f63d117818` / 2025-03-18 | Development-only iOS engine golden test fixture |
| `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_cliprect_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png` | `caeb256b905e946fc2619a15e50b504428bc4246` | `425d1bd258ec409ed4d916f44d1d35f63d117818` / 2025-03-18 | Development-only iOS engine golden test fixture |
| `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_cliprrect_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png` | `902bf6057954caa1f343c32172e180a79fc68e40` | `425d1bd258ec409ed4d916f44d1d35f63d117818` / 2025-03-18 | Development-only iOS engine golden test fixture |
| `engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/ScenariosUITests/golden_platform_view_large_cliprrect_with_transform_multiple_clips_impeller_iPhone SE (3rd generation)_18.2_simulator.png` | `e5998b7cead3aab98b5926f76533765355935928` | `425d1bd258ec409ed4d916f44d1d35f63d117818` / 2025-03-18 | Development-only iOS engine golden test fixture |

For all four, the last committed revision at which the files are present is the installed HEAD `cc0734ac716fbb8b90f3f9db8020958b1553afa7`; the working-tree deletion is not a commit. The last content-changing commit is the commit in the table. `git show` describes it as “Update tests to use Xcode 16.2 and iOS 18.2 Simulator” and says it updates engine scenario golden files to iOS 18.2. It adds these four files.

`engine/src/flutter/testing/ios_scenario_app/ios/Scenarios/Scenarios.xcodeproj/project.pbxproj` refers to each image as a file reference and includes it in the iOS test app's Resources (lines 54–81, 240–267, 432–447, 636–660). Related scenario names and test launch arguments are in `ios_scenario_app/lib/src/scenarios.dart` and `ios/Scenarios/ScenariosUITests/PlatformViewUITests.m`. Searches found no references from Flutter framework/runtime or `flutter_tools` code. This establishes test-fixture use, not a runtime dependency.

The Git evidence disproves that these files are absent from the official 3.41.7 source revision. An official packaged archive was not downloaded or inspected, so whether an archive packaging rule independently excludes engine test assets is **not verified**. Regardless of archive policy, deleting tracked files in this checkout is a local worktree anomaly, not an expected change in the Git revision.

**Conclusion: UNEXPECTED BUT NON-BLOCKING.** Not required to launch Flutter or execute ordinary application code; potentially relevant to the named iOS engine UI golden tests. No files were restored.

## SDK B — `C:\src\flutter`

### Branch, revision, and cache evidence

- Current branch: `stable`.
- HEAD and exact tag: `abaf9c523780a608bd46686fd5e53740a07077f8` / `3.47.7`.
- SDK Git working tree: clean.
- `bin/cache/flutter.version.json` says Flutter 3.47.7, framework revision `abaf9c523780a608bd46686fd5e53740a07077f8`, Dart 3.13.5, and engine `deb287481e3ce9468f3434937ced4240a70539ca`; its only discrepant identity field is `channel: [user-branch]`.
- The official Windows release manifest identifies this exact framework revision as stable 3.47.7 and Dart 3.13.5: [Flutter Windows release manifest](https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json).
- `bin/cache/flutter.version.json` is not Git-tracked; `git check-ignore` identifies `.gitignore:45:/bin/cache/` as the reason it is ignored. Its observed last-write timestamp is 2026-10-28 16:13:33Z as reported by the filesystem API.
- Read-only reflog evidence records checkout to 3.47.7 on 2026-10-16; the current checkout remains detached at that tag. The cached JSON last-write timestamp is 2026-10-28, consistent with generation while detached, though the exact write event is not recorded.

### Source behavior behind the cached field

In SDK B's `packages/flutter_tools/lib/src/version.dart`:

- `kUserBranch` is `[user-branch]` (line 29).
- Official channels are the known set `master`, `main`, `beta`, `stable` (lines 37–50).
- `getBranchName(redactUnknownBranches: true)` returns `[user-branch]` if the branch name is not recognized (around lines 423–438).
- The Git-backed `channel` getter uses that redacted branch name (around lines 675–684), and `toJson()` serializes it under `channel` (around lines 292–305).
- The cache parser reads `channel` from `flutter.version.json` (around lines 539–565). When this existing cache parses, the factory uses it instead of comparing it with the current Git symbolic branch (around lines 79–94). Its cache-backed `ensureVersionFile()` does not rewrite the cached JSON (around lines 620–624).

Therefore `[user-branch]` is a valid value Flutter itself can generate when the cache is produced while on a non-official branch. It is not the official release channel for this revision, and it does not match the current Git branch. The cache is ignored and has no tracked-file diff; that rules out a committed source change but cannot rule out local editing of the ignored file.

The previous version of this audit incorrectly described SDK B as being on branch `stable`. A direct check now shows detached HEAD at tag `3.47.7`; `git status --short --branch` prints `## HEAD (no branch)`, and `git symbolic-ref --short -q HEAD` exits 1. The reflog records checkout to `3.47.7` on 2026-10-16. Flutter's `getBranchName(redactUnknownBranches: true)` maps detached/unknown branch names to `[user-branch]`. The local cached channel therefore matches Flutter's expected representation of the current detached checkout. The version, framework revision, Dart and engine fields also agree with the official stable 3.47.7 release.

**Conclusion: EXPECTED.** This is not evidence of stale or locally modified metadata. No metadata was rewritten.

## Cross-SDK comparison

| Artifact / identity | SDK A — 3.41.7 | SDK B — 3.47.7 | Interpretation |
|---|---|---|---|
| Branch / framework revision | `stable` / `cc0734ac716fbb8b90f3f9db8020958b1553afa7` | `stable` / `abaf9c523780a608bd46686fd5e53740a07077f8` | Different official stable releases, expected |
| Dart | 3.11.5; `dart.exe` SHA-256 `44328B98B6BF981D8307F72EF38ACBB37B8067394916953CAA48B8B444525152` | 3.13.5; `dart.exe` SHA-256 `9033C8B5402F7D5B587311DDD4E9AB942ACFA79B66AA296EB84CBFEAC9D1CF23` | Expected versioned difference |
| Engine revision | `59aa584fdf100e6c78c785d8a5b565d1de4b48ab` | `deb287481e3ce9468f3434937ced4240a70539ca` | Expected versioned difference; each SDK's stamps agree internally |
| `flutter_tools.snapshot` | 42,000,432 bytes; SHA-256 `23F22A765785C69F81DA182B7144410E532CA6FA5E16BEB86317056113109239` | 47,983,536 bytes; SHA-256 `85DEC209B3322B07316FFA618A6C2CF35CF62DB375002B654C43B277307D079F` | Expected versioned AOT snapshot difference; present in both |
| Flutter tools package config | 21,105 bytes; SHA-256 `A36B417025F8A15D5039006104D882476B890EE0359635A8918C4842514E73B8` | 21,133 bytes; SHA-256 `C78C1A0E5F85DED464E66BA7CC1149C7A09534E2E2EB85BE42082FC11D66F0F7` | Expected SDK-specific package roots/versions |
| Flutter framework `widgets/framework.dart` | 314,548 bytes; SHA-256 `30DB928D0D6526EA368924C220FE10FC96F661D7E928F7704DF2B13A9A798877` | 315,528 bytes; SHA-256 `D0919A0A87C776D0AF883E1681E31502906635451495452DFEDCACCDFE92DE99` | Expected source difference across framework revisions |
| Git working tree | Four tracked iOS test fixture deletions | Clean | SDK A local anomaly; SDK B clean at tracked-file level |
| Cached channel | `stable` | `[user-branch]` | SDK B is detached; Flutter redacts that state to `[user-branch]` |

No cross-release binary hash equality is expected. The inspected binaries, package configurations, and framework source have different versions and sizes; their hash differences alone do not indicate corruption. SDK B's channel value is consistent with detached HEAD.

## Scope, integrity and limitations

- No SDK files, cache metadata, project files, dependencies, ACLs or security settings were changed.
- No files were restored or deleted; no downloads or dependency resolution occurred.
- No tests, builds, Flutter commands, database operations, provider calls, staging, commits, or destructive Git operations were performed.
- SDK A is not declared fully healthy because its working tree has four confirmed deletions of tracked iOS test assets.
- SDK B is not declared fully healthy because no exact official archive comparison has been completed and Flutter startup remains blocked; its cached channel value is consistent with detached HEAD.
- The existing Windows cache-lock access-denied condition remains a separate environment blocker. This follow-up does not retry Flutter startup or change that condition.
- Git commit and official release metadata verify that the four files belong to the 3.41.7 source revision. The exact contents of the published archive were not downloaded, so archive-level inclusion/exclusion is not asserted.

## Repository preservation checkpoint

Before creating this report: branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 341 porcelain status paths (188 tracked worktree paths, 153 untracked entries), 0 staged paths. Status-text SHA-256 using UTF-8, LF-joined porcelain lines plus final LF: `9980862CABF067469EE98D5F4C7765FBEDA8D0444830FDEBD4EF50A9AE2B1C22`. `apps/mobile/pubspec.lock` SHA-256 remained `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. The new anomaly report is the only additional repository path created by this follow-up; the main SDK integrity report was already present and untracked.
