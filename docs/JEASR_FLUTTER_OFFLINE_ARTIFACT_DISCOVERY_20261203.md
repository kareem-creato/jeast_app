# JEASR — Flutter Offline Distribution Artifact Discovery

Date: 2026-12-03  
Mode: read-only local discovery; no network access, downloads, extraction, or SDK/project modification.

## Outcome

**No official Flutter release archive, extracted backup, or local official release manifest/checksum file was found in the scoped locations.** The two known installations themselves are present and their local Git/version metadata identify the requested releases, but that does not authenticate their installed contents against official archives. The two published official checksums are recorded in an earlier local audit report, but that report is not an independent local official checksum artifact; no raw official manifest or checksum sidecar was found locally in the searched scope.

| Requested release | Local official archive | Local independently trusted checksum artifact | Result |
|---|---|---|---|
| Flutter 3.41.7 / Dart 3.11.5 / revision `cc0734ac716fbb8b90f3f9db8020958b1553afa7` | Not found | Not found | No archive available locally in searched scope |
| Flutter 3.47.7 / Dart 3.13.5 / revision `abaf9c523780a608bd46686fd5e53740a07077f8` | Not found | Not found | No archive available locally in searched scope |

## Search scope and method

Searched likely user download, development, tool, cache, and archive locations by bounded filename queries for Flutter ZIPs, target version ZIPs, `flutter.version.json`, `releases_windows.json`, and Flutter-named checksum files. The scoped roots were:

- `C:\Users\mega tech\Downloads`
- `C:\Users\mega tech\Documents`
- `C:\Users\mega tech\Desktop`
- `C:\Users\mega tech\source`
- `C:\Users\mega tech\.cache`
- `C:\Users\mega tech\AppData\Local\Temp`
- `C:\Users\mega tech\AppData\Local\Dart`
- `C:\Users\mega tech\AppData\Local\Pub\Cache`
- `C:\Users\mega tech\AppData\Local\Packages`
- `C:\flutter_suers`
- `C:\src`
- `C:\tools`
- `C:\Projects`
- `C:\Work`
- `C:\Temp`
- `C:\tmp`

Top-level directory names under `C:\` and the user profile were inspected to find likely archive/backup roots. Only filesystem drive `C:` was available; the additional `Temp:` PSDrive maps to the same free space and is not another physical/local volume. No unrestricted full-disk scan was run. A broad Pub-cache enumeration was stopped after it began returning numerous package hash sidecars; a narrower exact-name scan across that cache and the target roots completed. No Flutter SDK archive or release manifest was among the results.

## Candidates found

### Existing installation A — extracted SDK, not a backup

- Directory: `C:\flutter_suers\flutter`
- Git branch / HEAD / tag: `stable` / `cc0734ac716fbb8b90f3f9db8020958b1553afa7` / `3.41.7`.
- Git worktree: four tracked deletions (listed in the SDK anomaly classification report); no archive was found alongside this installation in the searched roots.
- Local `flutter.version.json` identifies Flutter 3.41.7, channel `stable`, framework revision `cc0734ac716fbb8b90f3f9db8020958b1553afa7`, Dart 3.11.5, and engine `59aa584fdf100e6c78c785d8a5b565d1de4b48ab`.
- Candidate classification: **existing extracted installation; exact release identity supported by local Git/version metadata; distribution authenticity not independently verified**.

### Existing installation B — extracted SDK, not a backup

- Directory: `C:\src\flutter`
- Git state: detached HEAD at tag `3.47.7`, revision `abaf9c523780a608bd46686fd5e53740a07077f8`; tracked worktree clean.
- Local `flutter.version.json` identifies Flutter 3.47.7, framework revision `abaf9c523780a608bd46686fd5e53740a07077f8`, Dart 3.13.5, and engine `deb287481e3ce9468f3434937ced4240a70539ca`. Its `[user-branch]` channel is expected for detached HEAD under Flutter's branch-redaction logic.
- Candidate classification: **existing extracted installation; exact release identity supported by local Git/version metadata; distribution authenticity not independently verified**.

### Metadata and critical files for the two installation candidates

The paths below were statted and hashed. File timestamps are UTC. SDK A and SDK B are existing installed SDKs, not discovered backups.

| Exact file path | Size | Created UTC | Modified UTC | SHA-256 |
|---|---:|---|---|---|
| `C:\flutter_suers\flutter\bin\cache\flutter.version.json` | 559 B | 2026-04-21T16:23:15.9369784Z | 2026-04-21T16:23:15.9369784Z | `DB38F41E1BD726DF1CF10688FB73FBAFA8D070C00D2A54FF464CDFC8B4694CFA` |
| `C:\flutter_suers\flutter\bin\cache\dart-sdk\version` | 8 B | 2026-04-15T17:51:14.0000000Z | 2026-04-21T15:39:31.2369298Z | `8824746295E47C8BE9C2F2B86F74D6DE10CB478177D6CBF8D2FFF2D16983F16C` |
| `C:\flutter_suers\flutter\bin\internal\engine.version` | 42 B | 2026-04-16T09:18:18.0000000Z | 2026-04-21T15:39:44.9254185Z | `3CE516E27AE7B2AF9D72A1ACC03A6969C07CF2260FAD4096761B67AF9890537F` |
| `C:\flutter_suers\flutter\bin\cache\flutter_tools.snapshot` | 42,000,432 B | 2026-04-21T16:23:18.2228443Z | 2026-04-21T16:23:18.3036710Z | `23F22A765785C69F81DA182B7144410E532CA6FA5E16BEB86317056113109239` |
| `C:\flutter_suers\flutter\bin\cache\dart-sdk\bin\dart.exe` | 5,277,696 B | 2026-04-15T17:51:14.0000000Z | 2026-04-21T15:39:31.2942212Z | `44328B98B6BF981D8307F72EF38ACBB37B8067394916953CAA48B8B444525152` |
| `C:\src\flutter\bin\cache\flutter.version.json` | 566 B | 2026-10-28T16:13:33.5458481Z | 2026-10-28T16:13:33.5458481Z | `95C22D73FC795A5820301BD7089C9858DEC0F19CD6B8268933C88605867DAC76` |
| `C:\src\flutter\bin\cache\dart-sdk\version` | 8 B | 2026-10-28T16:13:02.8726481Z | 2026-10-07T07:42:00.0000000Z | `D7D7DBCE2874CBCAC948BC8DB4CC29D07959351BD30BC2ED3CBC3BF9DE8B6060` |
| `C:\src\flutter\bin\internal\engine.version` | 42 B | 2026-10-15T15:24:31.8353169Z | 2026-10-16T15:32:26.3411869Z | `6D09A9ACC0210BC4727442FE79AE1120DA82D4285CFFA3A32C145884023A4935` |
| `C:\src\flutter\bin\cache\flutter_tools.snapshot` | 47,983,536 B | 2026-10-28T16:13:33.7984447Z | 2026-10-28T16:13:34.1126132Z | `85DEC209B3322B07316FFA618A6C2CF35CF62DB375002B654C43B277307D079F` |
| `C:\src\flutter\bin\cache\dart-sdk\bin\dart.exe` | 5,366,272 B | 2026-10-28T16:13:02.8799865Z | 2026-10-07T07:42:00.0000000Z | `9033C8B5402F7D5B587311DDD4E9AB942ACFA79B66AA296EB84CBFEAC9D1CF23` |

The per-release differences in these files are expected candidates for version-specific differences, but cannot be called expected-release files or modifications until compared with authenticated archives. Cached version metadata is descriptive, not a cryptographic authenticity proof.

### Package-manager hash sidecars — false positives, not SDK checksums

The Pub cache search returned `.sha256` sidecars under `C:\Users\mega tech\AppData\Local\Pub\Cache\hosted-hashes\pub.dev\` for Dart packages with names containing `flutter` (for example `flutter_lints-6.0.0.sha256`, `flutter_bloc-9.1.1.sha256`, and `flutter_secure_storage-9.2.4.sha256`). These are package-cache hashes, not checksums for Flutter Windows SDK ZIPs. They were excluded from SDK artifact candidates. No local `releases_windows.json`, Flutter SDK checksum manifest, or Flutter ZIP was found in the scoped search.

A generic checksum-name search also found this unrelated temporary project-status sidecar; its payload is a single status digest, not Flutter release metadata:

| Exact path | Size | Created / modified UTC | Sidecar file SHA-256 | Classification |
|---|---:|---|---|---|
| `C:\Users\mega tech\AppData\Local\Temp\opencode\jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-status-sha256.txt` | 69 B | 2026-11-29T17:36:17.1772694Z / same | `EE2E22E930D42E1716273DDB8AA4BFDED1944FB1D60E21534B8D25467A43638C` | Unrelated project Git-status checksum; not an SDK checksum |

The 64-character payload digest is `31587a10012032911985a6091ef6df59e807ad3a605dc1f8c067967e7f9ef962`. Its path and content do not identify either Flutter archive and provide no distribution authenticity evidence.

## Candidate classification summary

| Candidate category | Findings |
|---|---|
| Exact release archive with trusted checksum | None found |
| Exact release archive without trusted checksum | None found |
| Extracted backup | None found in searched roots |
| Different Flutter release archive | None found |
| Unidentified Flutter distribution artifact | None found |
| Existing extracted installation | SDK A and SDK B above; exact version/revision metadata matches requested release identities, authenticity vs distribution unverified |
| Package-manager checksum sidecars | Present in Pub cache, but package-specific and not SDK release checksums |

Previous local reports contain the published archive digests (`de17b513b740a931c5dbc3f96b5a659c1612dfe6b5e1f910c5ad954a8bac17ee` and `c2c875da25a1a1448d18ee4e8f398b2f6fce888b4775d8f9130538e16d826cb4`) and cite the official release manifest. They are historical audit documentation, not an independently present official manifest or checksum file; no offline trust anchor was discovered.

## Preservation verification

Before search: JEASR branch `feature/institution-account-flow`, HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, 343 status paths, 0 staged paths, and `pubspec.lock` SHA-256 `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`.

Both original SDKs remain at their recorded HEADs. SDK A retains the same four pre-existing tracked deletions; SDK B remains detached at the same revision with a clean tracked worktree. No SDK, project source/dependency file, configuration, lockfile, ACL, or security setting was changed. No archive or extraction artifact was created. Only this requested report was created in this discovery pass; no staging, commit, reset, clean, stash, checkout, restore, dependency resolution, network request, or deployment occurred.

## Limitations

This was a bounded filename search, not a full-disk scan. It covered common user, development, tool/cache, temporary, archive/backup-like, and local-project roots on the only available local filesystem drive. Artifacts under arbitrary unsearched directory names may exist. No offline local artifact in the searched scope can currently authenticate either installed SDK against its official release distribution.

### Final post-report checkpoint

After report creation: JEASR branch remains `feature/institution-account-flow`, HEAD remains `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`, status contains 344 paths (188 tracked modifications and 156 untracked entries), and staged count is 0. The one-path increase from the pre-search 343 is this requested report. Final porcelain status SHA-256 (UTF-8, LF-joined lines plus final LF): `7193518C63FA5CB0CDBC780AEC35E32324F0928D464D3249BE54F196E58118A4`. The required `pubspec.lock` hash remains `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. SDK A remains at HEAD `cc0734ac716fbb8b90f3f9db8020958b1553afa7` with the same four tracked deletions; SDK B remains at HEAD `abaf9c523780a608bd46686fd5e53740a07077f8`, detached, with a clean tracked worktree. Critical SDK hashes match the recorded values. No archive or extraction artifact was created.
