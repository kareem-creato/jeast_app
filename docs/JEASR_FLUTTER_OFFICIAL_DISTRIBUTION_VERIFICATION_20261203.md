# JEASR — Official Flutter Distribution Verification (Phase 1)

Date: 2026-12-03  
Mode: forensic comparison with isolated temporary artifacts. No existing SDK or JEASR source was modified.

## Result

| SDK | Conclusion | Reason |
|---|---|---|
| SDK A — `C:\flutter_suers\flutter`, Flutter 3.41.7 | **VERIFICATION INCOMPLETE** | Exact official release identified, but the archive could not be obtained because DNS resolution for `storage.googleapis.com` failed. No archive SHA-256 or installed-file-to-archive comparison was possible. Local Git evidence confirms four tracked iOS test images are deleted from the worktree. |
| SDK B — `C:\src\flutter`, Flutter 3.47.7 | **VERIFICATION INCOMPLETE** | Exact official release identified, but the archive could not be obtained for the same DNS failure. No archive SHA-256 or installed-file-to-archive comparison was possible. Its detached HEAD and cached `[user-branch]` value are consistent. |

No conclusion of “official distribution match” or complete SDK integrity is made. A published archive digest identifies the official archive; it does not prove that installed files match it. The required archive comparisons were not reached.

## 1. Preservation checkpoint before verification

Project state recorded before the archive availability check:

- Branch: `feature/institution-account-flow`.
- HEAD: `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- Git porcelain status: 342 paths, 0 staged. Status-text SHA-256 (UTF-8, porcelain lines joined by LF plus final LF): `96AE2A8C6B519D1051F63F567E7B871073A23A248E0D91BAD9F55C0C545AB1DA`.
- `apps/mobile/pubspec.lock` SHA-256: `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`.
- SDK A: branch `stable`, HEAD `cc0734ac716fbb8b90f3f9db8020958b1553afa7`, four tracked deletions only.
- SDK B: HEAD `abaf9c523780a608bd46686fd5e53740a07077f8`; its detached state and clean tracked tree were confirmed in a direct follow-up check. The initial checkpoint shell did not return SDK B's branch/status lines before yielding, so the explicit detached-state observation was made after the two read-only HEAD requests. Those requests failed at DNS resolution and did not modify SDK/project state.

Critical installed-file hashes preserved from the preceding SDK forensic audit and rechecked after the connectivity check:

| File | SDK A SHA-256 | SDK B SHA-256 |
|---|---|---|
| `bin/cache/flutter_tools.snapshot` | `23F22A765785C69F81DA182B7144410E532CA6FA5E16BEB86317056113109239` | `85DEC209B3322B07316FFA618A6C2CF35CF62DB375002B654C43B277307D079F` |
| `bin/cache/dart-sdk/bin/dart.exe` | `44328B98B6BF981D8307F72EF38ACBB37B8067394916953CAA48B8B444525152` | `9033C8B5402F7D5B587311DDD4E9AB942ACFA79B66AA296EB84CBFEAC9D1CF23` |
| `bin/cache/flutter.version.json` | `DB38F41E1BD726DF1CF10688FB73FBAFA8D070C00D2A54FF464CDFC8B4694CFA` | `95C22D73FC795A5820301BD7089C9858DEC0F19CD6B8268933C88605867DAC76` |
| `bin/internal/engine.version` | `3CE516E27AE7B2AF9D72A1ACC03A6969C07CF2260FAD4096761B67AF9890537F` | `6D09A9ACC0210BC4727442FE79AE1120DA82D4285CFFA3A32C145884023A4935` |
| `bin/cache/engine.stamp` | Same as SDK A `engine.version` | Same as SDK B `engine.version` |
| `bin/cache/engine-dart-sdk.stamp` | Same as SDK A `engine.version` | Same as SDK B `engine.version` |

These are preservation fingerprints only. Without the verified official archives, they do not establish whether a file is expected for that release.

## 2. Exact official release metadata

The official Flutter Windows release manifest is [releases_windows.json](https://storage.googleapis.com/flutter_infra_release/releases/releases_windows.json). Exact framework-revision entries—not version-label approximations—were matched:

| Field | SDK A | SDK B |
|---|---|---|
| Channel / version | stable / `3.41.7` | stable / `3.47.7` |
| Exact framework revision | `cc0734ac716fbb8b90f3f9db8020958b1553afa7` | `abaf9c523780a608bd46686fd5e53740a07077f8` |
| Dart version | `3.11.5` | `3.13.5` |
| Release date (UTC) | `2026-04-16T18:33:14.614131Z` | `2026-10-08T23:29:50.802542Z` |
| Archive path in manifest | `stable/windows/flutter_windows_3.41.7-stable.zip` | `stable/windows/flutter_windows_3.47.7-stable.zip` |
| Exact archive URL | `https://storage.googleapis.com/flutter_infra_release/releases/stable/windows/flutter_windows_3.41.7-stable.zip` | `https://storage.googleapis.com/flutter_infra_release/releases/stable/windows/flutter_windows_3.47.7-stable.zip` |
| Published archive SHA-256 | `de17b513b740a931c5dbc3f96b5a659c1612dfe6b5e1f910c5ad954a8bac17ee` | `c2c875da25a1a1448d18ee4e8f398b2f6fce888b4775d8f9130538e16d826cb4` |
| Downloaded archive hash result | **NOT VERIFIED — download not reached** | **NOT VERIFIED — download not reached** |

The manifest entries match each local framework HEAD and version metadata. This confirms release identity, not the integrity of the unpacked installation.

## 3. Archive acquisition attempt and stop condition

Neither exact archive was found in the temporary directory's top-level file listing. A bounded PowerShell `Invoke-WebRequest -Method Head -TimeoutSec 20` was issued to each exact official archive URL. Both failed before receiving an HTTP response:

- SDK A URL: `No such host is known. (storage.googleapis.com:443)`.
- SDK B URL: `No such host is known. (storage.googleapis.com:443)`.

Because DNS resolution failed, no GET/download was attempted, no archive bytes or hash were obtained, and no extraction/comparison directory was created. Per the stop condition, acquisition was not retried. No downloaded binary was executed.

## 4. Local evidence available without archive comparison

### SDK A — `C:\flutter_suers\flutter`

- Git branch/HEAD/tag: `stable` / `cc0734ac716fbb8b90f3f9db8020958b1553afa7` / `3.41.7`.
- `flutter.version.json`: version 3.41.7, channel `stable`, matching framework revision, Dart 3.11.5, engine `59aa584fdf100e6c78c785d8a5b565d1de4b48ab`.
- Engine version file and engine stamps agree with that engine revision.
- Git reports exactly four tracked deletions; their exact paths are listed in the [SDK anomaly classification report](JEASR_FLUTTER_SDK_ANOMALY_CLASSIFICATION_20261203.md). Git's official-revision tree contains them, added by `425d1bd258ec409ed4d916f44d1d35f63d117818`. They are iOS engine scenario golden images referenced by the test Xcode project, not ordinary Windows runtime files. This establishes a local worktree deletion and test-only role; exact archive presence and archive packaging exclusions remain unverified.
- No archive-based comparison was possible for framework source, Flutter tool source/snapshot, Dart runtime, engine artifacts, caches, or extra files. Exact missing/modified/extra distribution-file inventory is therefore **NOT VERIFIED**.

### SDK B — `C:\src\flutter`

- Git state: detached HEAD (`git status --short --branch` prints `## HEAD (no branch)`); `git symbolic-ref --short -q HEAD` exits 1. HEAD and exact tag are `abaf9c523780a608bd46686fd5e53740a07077f8` / `3.47.7`.
- Git working tree is clean.
- `flutter.version.json`: version 3.47.7, framework revision matching HEAD, Dart 3.13.5, engine `deb287481e3ce9468f3434937ced4240a70539ca`, and channel `[user-branch]`.
- Flutter `packages/flutter_tools/lib/src/version.dart` redacts detached/unknown branch names to `[user-branch]`; therefore this cached channel is consistent with the present detached checkout, not evidence of a mismatch. The previous audit's description of SDK B as currently on branch `stable` was incorrect and has been corrected in the related SDK audit reports.
- Engine version file and stamps agree with the engine revision.
- No archive-based comparison was possible for framework source, Flutter tool source/snapshot, Dart runtime, engine artifacts, caches, or extra files. Exact missing/modified/extra distribution-file inventory is therefore **NOT VERIFIED**.

### Cross-SDK comparison status

The two installations are distinct official stable releases, so their framework, Dart, engine, Flutter tool snapshot, package configuration, and generated cache hashes are expected to differ. The hash values above establish what was present at the start and end, not whether they match the official archives. SDK A has four confirmed local tracked deletions. SDK B's tracked working tree is clean, but ignored/generated files are not exhaustively compared against the official archive. No full file inventory comparison was completed for either SDK.

## 5. Final preservation check

After the failed HEAD requests and report preparation:

- JEASR branch remains `feature/institution-account-flow` and HEAD remains `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- JEASR staged path count remains 0.
- `apps/mobile/pubspec.lock` still has SHA-256 `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`.
- Both SDK HEADs and critical-file hashes match the pre-checkpoint values above; SDK A still has the same four tracked deletions, and SDK B remains detached/clean.
- No archive or extraction directory was created; no source, dependency, SDK, metadata, ACL, or configuration file was modified by the verification. The only intended repository modifications are documentation reports.
- No dependency resolution, Flutter command, migration, deployment, database operation, provider call, staging, commit, or destructive Git operation occurred.

## 6. Overall limitations and conclusion

The exact official release entries and published archive digests are identified, but network DNS failure prevented obtaining either archive. Therefore there is no verified archive hash and no installed-file comparison against the official distribution. Archive-level inclusion of SDK A's test images, complete missing/extra-file inventories, and binary/source equivalence are not established.

**SDK A: VERIFICATION INCOMPLETE.** Local Git evidence confirms four missing development test fixtures from the worktree, but archive-level comparison is unavailable.  
**SDK B: VERIFICATION INCOMPLETE.** Local version metadata is internally consistent with the official release and detached HEAD, but archive-level comparison is unavailable.

No SDK has been declared an official distribution match or fully healthy.

### Final post-report preservation values

The final read-only check after writing the documentation reports found: project branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 343 porcelain status paths, 188 tracked modifications, 155 untracked entries, and 0 staged paths. The status-text SHA-256 using UTF-8, LF-joined porcelain lines plus final LF is `FD47670CCBE100777F679E5436A8C4F7633BD06EA78738C5ED19BC251D6E420C`. The increase from 342 to 343 paths is the new official-distribution report; edits to the two already-untracked SDK audit reports did not add status paths. `apps/mobile/pubspec.lock` remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. Both SDKs' critical hashes match the pre-documentation values above; SDK A still reports only the four known deletions, while SDK B remains detached at the same revision with a clean tracked tree. No archives or extraction directories were created.
