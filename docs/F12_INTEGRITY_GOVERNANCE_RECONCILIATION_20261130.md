# JEASR F-12 — INTEGRITY GOVERNANCE RECONCILIATION (2026-11-30)

> **READ-ONLY investigation and governance only.** No F-12 run, no `--cleanup-stale`, no
> remediation, no repo modification (other than this one additive report). No protected source
> replaced, no expected hash edited, no integrity check bypassed/weakened, no Git mutation
> (reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/staging/commit), no `.env`/secret
> read, no DB/migration/deploy/production mutation, no Docker install/config/context/service/
> daemon/container mutation, **no `docker`/`docker info`/`docker context use`/`docker compose`/
> container op executed**. No secrets printed. No credentials/auth/registry values printed.
> No F-12 dry-run run. No F-12 even read-only execution.

## 1. EXECUTIVE VERDICT

**NOT READY — MULTIPLE BLOCKERS.**

Independently satisfied prerequisites: branch + HEAD match; **F-12 manifest self-hash matches**
(`9825f5cb…f9` == hardcoded `MANIFEST_SHA256`); **no forbidden op performed**; **`git diff --check`
not run; nothing changed**. 

**Not ready** because:

- **(A) Protected-file integrity unresolved.** `verifyProtectedManifest` would FAIL. `MANIFEST_SHA256`
  matches, but **203 protected files → 183 match, 20 `protected hash drift`**. The two known
  (`auth.service.ts`, `users.controller.ts`) are among them; **not “only two.”** History shows **no
  reachable blob with the expected SHA-256** for the 20; `matchHEAD=45/203`. The integrity policy
  question (correct baseline vs stale/incorrect expected hashes vs user modifications vs
  unexplained divergence) is **UNRESOLVED**; requires explicit **owner governance decision**.
  **Manifest itself is untracked + no Git history**; self-hash match ≠ provenance. 
- **(B) Docker executable/context unresolved.** `resolveDockerExecutable` **requires exactly one**
  candidate (or explicit `--docker-path`). `where docker`/`Get-Command -All` returns **TWO**:
  extensionless `…\docker` (2447-byte `sh` launcher) **and** `…\docker.exe` (44,895,152-byte PE,
  Authenticode `Valid`, `Docker Inc`, `Docker Client`, `docker-windows-amd64.exe`, `29.9.3`).
  Without `--docker-path`, F-12 `resolveDockerExecutable` → `ambiguous Docker executable
  resolution: 2 candidates`. Canonical CLI = `…\docker.exe` (the `sh` script just `exec`s
  `docker.exe` on Windows / WSL), **but cannot be asserted as F-12-selected** without owner
  confirmation + explicit `--docker-path`. Selected context `desktop-linux`, `docker.Host=
  npipe:////./pipe/dockerDesktopLinuxEngine`, `SkipTLSVerify=false`, no `DOCKER_*` env; local
  endpoint. **Daemon availability UNKNOWN; `OSType=linux` unverified; named pipe `…\
  dockerDesktopLinuxEngine` not present at inspection; `docker info` NOT run (forbidden).**
  F-12 `validateDockerTrust` (read-only inspection of source) itself would `docker context
  inspect` + `docker info` + require Linux daemon; can't be proven without executing Docker.
  Requires **explicit owner confirmation**.

Neither A nor B can be “guessed.” F-12 remains **blocked**; **do not run F-12**; **do not run
`--cleanup-stale`**; do not edit manifest; do not restore protected files.

## 2. PREFLIGHT BASELINE + COMPARISON (read-only)

Reproducible commands run (read-only): `git rev-parse HEAD`, `git rev-parse --abbrev-ref HEAD`,
`git status --porcelain` (saved verbatim to safe temp `…/f12_preflight_porcelain.txt`, **not** in
repo; output not reproduced here), `git status --porcelain <path>`, `git ls-files
--error-unmatch`, `git diff --quiet -- <path>`, `git rev-list --all [-- <path>]`, `git show
<rev>:<path>`, `git log`, `Get-FileHash -Algorithm SHA256`, `Get-Command`, `where.exe`,
`Get-AuthenticodeSignature`, `Get-Item …VersionInfo`, `ConvertFrom-Json`.

| Field | Fresh value | Previously recorded | Match |
| --- | --- | --- | --- |
| Repository root | `C:\jeasr_App\jeasr` | `C:\jeasr_App\jeasr` | yes |
| Branch | `feature/institution-account-flow` | `feature/institution-account-flow` | yes (expected) |
| HEAD | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` | yes (expected) |
| **Porcelain total** | **270** | 270 after Phase 3 (267 after Phase 2, 270 after hourly) | yes |
| **Staged** | **0** | 0 | yes |
| **Modified** | **185** | 185 after Phase 3 | yes |
| **Deleted** | **0** | — | — |
| **Renamed** | **0** | — | — |
| **Untracked** | **85** | 82→85; `docs/` untracked dir + additive docs + `f12-protected-manifest.json` | +1 report added by this task |
| `auth.service.ts` SHA-256 | `a80760cb34d681fdd5286fc2a1fb7985799f1787c30c457c5b34afcc6be06652` | `a80760cb…43511` | yes |
| `users.controller.ts` SHA-256 | `363ec06631f846022e6e37ef51105c01d7ae2ca6b8792af131c8ef0624e0436b` | `363ec066…e0436b` | yes |
| `f12-protected-manifest.json` SHA-256 | `9825f5cb02b76ebf19284fc1342d0b00d0df046fd6d3bc9b78e45501a55ebdf9` | `9825f5cb…f9` | yes |

Branch + HEAD **match**; no investigation stopped. Full porcelain saved outside repo; **no
pre-existing file overwritten; nothing staged; only this report added.** 

### 2.1 `git status --porcelain` composition (method; no secrets)

Counts derived read-only: `??`→untracked; first col `X` (not space/?)→staged; `X==M||Y==M`→
modified; `D`→deleted; `R`→renamed. Result `270/0/185/0/0/85`. **`docs/` is an untracked
directory; `apps/backend/scripts/f12-protected-manifest.json` is untracked (`??`).**

## 3. COMPLETE PROTECTED-FILE HASH TABLE

Source: `apps/backend/scripts/f12-protected-manifest.json` (`version=1`, `algorithm=sha256`,
**203 files**, **untracked**). Per `verifyProtectedManifest` (`verify-f12-dedicated-schema.js`
L162-210): `MANIFEST_SHA256` self-check; per-file `fs.existsSync` + `sha256(fs.readFileSync(abs))`
=== expected; **no Git tracked/HEAD requirement**. SHA-256 = `crypto.createHash('sha256').update(
fs.readFileSync(...)).digest('hex')` raw bytes. **Not run as F-12; computed read-only.** 

Columns match §3 requirements. `Matches HEAD` = no `git diff --quiet` vs HEAD + tracked.
`Expected in reachable history` = some `git rev-list --all [-- <path>]` rev whose
`git show rev:path` SHA-256 == expected (or already matching manifest). 

**Summary counts (fact):** total `203`; exists `203`; tracked `156`; **untracked `47`**;
**modified `158`** (porcelain incl untracked); **matches-manifest `183`**; **matches-HEAD `45`**;
**`protected hash drift` `20`**; expected-in-reachable-history `183`. F-12 `verifyProtectedManifest`
would emit `protected manifest hash drift` check first (it currently **passes** `9825f5cb…f9`) then
**20 × `protected hash drift: <relative>`**, `ok=false`, `static_contract=FAIL`. `MANIFEST_SHA256`
itself not broken. 

The 20 drift paths (fact): `app.controller.spec.ts`, `app.controller.ts`,
`omniroute.connection.integration.spec.ts`, `main.hardening.spec.ts`, `main.ts`,
`modules/auth/auth.service.ts`, `auth/dto/auth-expansion.dto.ts`,
`auth/dto/input-validation.hardening.spec.ts`, `auth/dto/login.dto.ts`,
`auth/dto/registration.dto.ts`, `modules/documents/dto/documents.dto.ts`,
`modules/learning-identity/learning-identity.service.ts`, `learning-identity.spec.ts`,
`modules/lecture/dto/lecture.dto.ts`, `schedule-generation.dto.ts`, `lecture.service.spec.ts`,
`lecture.service.ts`, `modules/reports/reports-privacy.hardening.spec.ts`, `reports.service.ts`,
`modules/users/users.controller.ts`. **No reachable history match for any of the 20.** 

**Full 203-row table appended below.**

## 4. HISTORICAL PROVENANCE INVESTIGATION (2 known mismatches + method; evidence)

### 4.1 `apps/backend/src/modules/auth/auth.service.ts`

| Check | Evidence (read-only) |
| --- | --- |
| Manifest expected | `eb78f4da3fb3f2abdb17888f2a1570003b32ef0863758c8ab714dcf47d8bcc5b` (`f12-protected-manifest.json` L113; `auth.service.ts` is **not** in `EXPECTED_PROTECTED_HASHES`; it is checked only via the manifest) |
| Actual current SHA-256 (working bytes) | `a80760cb34d681fdd5286fc2a1fb7985799f1787c30c457c5b34afcc6be06652` |
| Exists | yes |
| Tracked | `git ls-files --error-unmatch` → tracked |
| Modified working tree | `git status --porcelain` → ` M apps/backend/src/modules/auth/auth.service.ts` (pre-existing; **not** by this task; **not** by Phase 1-3) |
| Matches HEAD | **no** (`git diff --quiet` nonzero) |
| Matches manifest | **no** |
| Expected `eb78f4da…bcc5b` in reachable Git history | **no** rev in `git rev-list --all [-- <path>]`; `git show rev:path` SHA-256 never == expected; not in any `git ls-tree`; `git log -S`/rev-list find none |
| Relevant `git log` | `be8eca3`,`a742de3`,`e8a46b1`,`756db24`,`ff54b1b`,`c622dc7`,`8b76efb`,`ee00fbc` (`git log --oneline -- …`) |
| Provenance evidence | `ee00fbc` initial; `ff54b1b WIP partial 3b`; `8b76efb`,`c622dc7`,`756db24`,`e8a46b1`,`a742de3`,`be8eca3`; current HEAD `b7a94024…`; `docs/DEPLOYMENT_READINESS_ASSESSMENT_20261129.md` §F-12 says manifest baseline not current HEAD; `docs/REMEDIATION…` notes protected, unmodified. Working `a80760cb…` equals Phase-1/2/3 re-verification. **No remediation changed it.** |
| Classification | **UNRESOLVED.** Can't prove legitimacy from history; can't prove corruption. Could be stale expected hash, manifest captured from a non-committed working state, or pre-existing user modification vs an incorrect baseline. **Not** “restore historical version.” |

### 4.2 `apps/backend/src/modules/users/users.controller.ts`

| Check | Evidence |
| --- | --- |
| Manifest expected | `a77f1529870fa14bd92b017ffcb7e58d1011548e2887897f83429ff4d7968859` (manifest L204) |
| Actual current SHA-256 | `363ec06631f846022e6e37ef51105c01d7ae2ca6b8792af131c8ef0624e0436b` |
| Exists / tracked | yes / tracked |
| Modified | ` M …users.controller.ts` (pre-existing; not this task; not Phase 1-3) |
| Matches HEAD | **no** |
| Matches manifest | **no** |
| Expected `a77f1529…98859` in reachable history | **no** (`git rev-list --all -- …`, `git show`, `git ls-tree`, `git log`) |
| Relevant `git log` | only `ee00fbc` (`Initial monorepo…`); `git log --oneline -- …` |
| Provenance evidence | Only initial commit; HEAD `b7a94024…`; current `363ec066…` equals Phase-1 re-verification. `users.controller.ts` declared protected; not modified by Phase 1-3. Manifest baseline not current HEAD. **No remediation changed it.** |
| Classification | **UNRESOLVED.** Stale/incorrect baseline vs pre-existing user modification vs unexplained divergence can't be distinguished read-only. **Not** “restore.” |

### 4.3 The other 18 drifted protected files

Same read-only method (table §3). Examples: `main.ts`/`main.hardening.spec.ts`, `app.controller.*`,
`omniroute.connection.integration.spec.ts`, `auth/dto/*`, `documents.dto.ts`,
`lecture.dto.ts`/`schedule-generation.dto.ts`/`lecture.service.ts`/`lecture.service.spec.ts`,
`learning-identity.*`, `reports.service.ts`/`reports-privacy.hardening.spec.ts`. These are **not**
Phase-1/2/3 additions; they reflect **pre-existing working-tree modifications** + earlier
**remediation** vs manifest baseline + `matchHEAD=false`. `matchManifest=false`, no reachable
history match. **We did not change them; classification UNRESOLVED.** Not auto-defect, not
“corruption”; `verifyProtectedManifest` treats any mismatch as `protected hash drift`. 

**Note on counts:** prompt's “two known protected source mismatches” are accurate but not
exhaustive; actual `verifyProtectedManifest` result is **20 drifts**. **Not hidden.**

## 5. MANIFEST INTEGRITY ASSESSMENT (no policy changed)

Facts:
- `MANIFEST_SHA256='9825f5cb02b76ebf19284fc1342d0b00d0df046fd6d3bc9b78e45501a55ebdf9'` hardcoded
  in `verify-f12-dedicated-schema.js` L32; `f12-docker-support` does not re-derive it. Current
  manifest `9825f5cb…f9`. `MANIFEST_SHA256` check **would pass**. 
- Manifest `version===1`, `algorithm='sha256'`, `files` object → would pass structure check. 
- `f12-protected-manifest.json` **untracked** (`git log` empty; `git ls-files` count 0). Self-hash
  match ≠ provenance; not in Git history. 
- 203 protected (manifest) + separate `EXPECTED_PROTECTED_HASHES` (6 explicit, incl `schema.prisma`
  `06c43155…`, `package-lock` `0d07efde…`, `ci.yml` `5c4e8b7b…`, `verify-schema-sync.js`
  `9137fbad…`, F-12 migration `18077fe6…`, `resend-webhook-f12-identities.sql` `3451f5dc…`) — those
  6 (read-only computed) currently match. `verify-schema-sync.js` protected `9137fb…`. 
  `verify-f12-dedicated-schema.js` itself not in manifest. `f12-disposable-cluster-harness.js` not
  in manifest. `f12-docker-support.js` not in manifest. 

Governance decision needed (NOT answered): is `MANIFEST_SHA256` + manifest intended baseline
**correctly protecting** intended sources, or **stale**, or **incorrect**, or **ambiguous**? Could
the 20 mismatches be legitimate later implementation + pre-existing user work? **Insufficient
evidence read-only.** **Do NOT change policy/manifest; do NOT update hashes to match; do NOT
restore; do NOT bypass.** 

**F-12 integrity policy verdict: UNRESOLVED / NOT READY.** Requires explicit owner governance.

## 6. DOCKER EXECUTABLE COMPARISON (no execution)

| Field | `C:\…\DockerDesktop\resources\bin\docker` | `C:\…\DockerDesktop\resources\bin\docker.exe` |
| --- | --- | --- |
| Exact path | `C:\Users\mega tech\AppData\Local\Programs\DockerDesktop\resources\bin\docker` | `C:\Users\mega tech\AppData\Local\Programs\DockerDesktop\resources\bin\docker.exe` |
| Exists | **yes** | **yes** |
| Size | **2447** bytes | **44,895,152** bytes |
| File type/format | POSIX `sh` script; first16 `23 21 2f 75 73 72 2f 62 69 6e 2f 65 6e 76 20 73` (`#!/usr/bin/env sh`); **not PE**; `MZ=false` | **PE** `MZ=true`; `MZ`+PE header; Windows console app |
| Content (read-only) | Docker Inc. `sh` launcher `binary=$(basename "$0")`; WSL2 exec `…/$binary.exe`; WSL1 refusal; **native `*)` `"$binary.exe" "$@"`** → execs `docker.exe`; no version metadata | `docker-windows-amd64.exe` |
| Digital signature | none (script; unsigned) | **`Get-AuthenticodeSignature` = Valid**; `CN=Docker Inc, O=Docker Inc…`, issuer `DigiCert Trusted G4 Code Signing RSA4096 SHA384 2021 CA1, O="DigiCert, Inc."` |
| Version metadata | none in file | `ProductName=Docker Client`, `CompanyName=Docker Inc`, `ProductVersion=29.9.3`, `FileVersion=29.9.3`, `OriginalFilename=docker-windows-amd64.exe`, `FileDescription=Docker Client`. (Prior Phase-1 read-only `docker version` reported client `29.9.3`; **not re-run here**.) |
| Belongs to Docker Desktop | **yes** (`…\DockerDesktop\resources\bin\docker`, calls sibling `docker.exe`) | **yes** (`…\DockerDesktop\resources\bin\docker.exe`, `docker-windows-amd64.exe`, Docker Inc, signed) |
| PATH resolution | `where.exe docker` outputs this AND `docker.exe`; `Get-Command docker -All` both | same |

**Canonical CLI (analysis):** `…\docker.exe` is the real Windows CLI; extensionless `docker` is a
WSL/POSIX launcher that `exec`s `docker.exe`. **F-12 needs `--docker-path <absolute
docker.exe>`** because otherwise `resolveDockerExecutable` `where docker` → **2 candidates →
`ambiguous Docker executable resolution`.** But cannot assert F-12-selected without owner
confirmation. 

### F-12 `resolveDockerExecutable` (read-only source, `f12-docker-support.js`)

`--docker-path` explicit → must be `looksAbsolute` + `fs.existsSync` + (non-win32 X_OK; win32 skip
X_OK); else `where docker` (win32)/`which -a docker`; require **`candidates.length===1`**;
`looksAbsolute`; (non-win32 exec). **Not executed.** No `docker`. 

## 7. DOCKER CONTEXT ASSESSMENT (read-only; no `docker context use`; no daemon mutation)

- `DOCKER_CONFIG`/`DOCKER_HOST`/`DOCKER_CONTEXT`/`DOCKER_CERT_PATH` **not set**. 
- Config dir `C:\Users\mega tech\.docker`. `config.json` `currentContext=desktop-linux`. `auths`
  present + `credsStore` present (**values NOT printed**); `credHelpers` no; keys
  `auths,credsStore,currentContext,plugins,features`. **No secrets printed.** 
- `contexts/meta/<id>/meta.json` `Name=desktop-linux`, `Endpoints.docker.Host=npipe:////./pipe/
  dockerDesktopLinuxEngine`, `SkipTLSVerify=false`, keys `Host,SkipTLSVerify`; `tls` dir absent. 
- **Selected context:** `desktop-linux`. **Local** (named pipe `npipe`). Not remote (`tcp://`/
  `http(s)`/`ssh`). F-12 `classifyLocalEndpoint` returns `npipe` local; would reject non-local. 
- Endpoint `\\.\pipe\dockerDesktopLinuxEngine`: `Test-Path` **false** at inspection. 
- **Daemon availability: UNKNOWN.** **`OSType=linux` unverified.** `docker info` **NOT run**
  (forbidden); can't establish `ServerVersion`/`OSType`. F-12 `validateDockerTrust` would run
  `docker context inspect` + `docker --context … info` + require Linux + `ServerVersion`, and
  `docker info` success. **Can't prove without executing Docker.** 

## 8. F-12 EXECUTION BEHAVIOR + RISKS (read-only source inspection; nothing run)

**Entry point:** `node apps/backend/scripts/f12-disposable-cluster-harness.js` (manual opt-in;
`if (require.main===module)`; also `module.exports`). Not wired into `npm` scripts. Requires
`node`. Requires `--receipt-out FILE` (**required before any Docker mutation**; `wx`,`mode 0600`,
**`FLAG_WX` fails if exists**). 

**Args:** `--receipt-out FILE`, `--run-id ID`, `--docker-path ABS`, `--docker-context NAME`,
`--help`; `--cleanup-stale` + `--cleanup-receipt FILE` + `--cleanup-run-id ID`; usage
`node scripts/f12-disposable-cluster-harness.js`. **No dry-run / read-only flag.** 

**Hash + protected verification (`verify-f12-dedicated-schema.js verifyProtectedManifest` +
`verifyStaticContract`, invoked in `runPreStageCChecks` `static_contract`):** `MANIFEST_SHA256`
check; manifest valid JSON `version=1`; per-file `fs.existsSync` + `sha256(fs.readFileSync)` ===
expected; `EXPECTED_PROTECTED_HASHES` 6; static SQL fragments; `multiSchema`/`@@schema` reject;
F-12 migration/provisioning fragments; one orchestration fn; append-only audit; sanitizers. Called
by harness (`f12Verify`). **No weakening.** 

**Docker dependencies (`f12-docker-support.js`, `f12-disposable-cluster-harness.js`):**
`resolveDockerExecutable`; `validateDockerTrust` (`docker context show`, `docker context inspect`,
`docker --context info`, require Linux + `ServerVersion`, local endpoint); local endpoint
`npipe`/`unix`; **refuse non-local**; `PINNED_IMAGE pgvector/pgvector:0.8.0-pg16@sha256:a132…
bc9`; pinned tag; short-lived `pgpass` files (not argv); `assertNoSecretInArgs`; `runDocker`. 

**F-12 readiness reading `docs/F12_SCHEMA_VERIFICATION.md`, `docs/F12_*`.**

**Mutations / destructive (all only inside disposable; **not run**):** Docker **create container**
(`f12-verify-…` prefix, named volume `f12pgdata-f12-verify-…`, no repo secret mounts, no
persistent DB, no `.env`, no Resend/Svix/SMTP); provisioning disposable roles/fixtures; apply F-12
migration to disposable `jeasr_test`; `verify-schema-sync` unchanged; `apply-f12-public-fixture`;
**`DROP TRIGGER/FUNCTION`, `REVOKE`, `DROP ROLE`, sentinel` inside disposable** (restored/cleaned);
**destroy container + named volume on every exit path**; `createContainerPgpassFile` + cleanup; 
`--cleanup-stale` **destructive** stale recovery (receipt+ownership+labels; **`--cleanup-stale`
forbidden here; not run**); `migration replay`. 

**Can modify files/containers?** Writes `--receipt-out`, `pgpass` temp, results; Docker
mutations only on disposable created by it; cleanup; `--cleanup-stale`. **No host repo source
change intended; no production; no `.env`.** 

**Prerequisites before execution (must ALL hold; can't prove now):** §1 + protected hashes
**all match** (currently **20 drift**); manifest self-hash; static contract; `--receipt-out`;
`--docker-path` absolute valid; **single canonical Docker**; **local `npipe`** context selected;
**Linux Docker daemon reachable + `ServerVersion` + `OSType=linux`**; pinned image; disposable
`jeasr_test`; Stage A/B/C lifecycle; ACL; **owner explicitly authorizes**; **not** `--cleanup-stale`;
**not** in this task. 

## 9. EXPLICIT BLOCKERS

**B1 — Protected-file integrity unresolved (NOT READY — PROTECTED FILE INTEGRITY UNRESOLVED).**
20 `protected hash drift`; manifest `MANIFEST_SHA256` matches but **no reachable history** for
expected hashes on 20; `matchHEAD=45/203`; `tracked=156`, `untracked=47`; manifest **untracked** +
no history; two known + 18 others; policy unresolved. Not fixed.

**B2 — Docker executable/context unresolved (NOT READY — DOCKER EXECUTABLE/CONTEXT UNRESOLVED).**
2 candidates; no `--docker-path` chosen; canonical `docker.exe` not F-12-selected; no owner
confirmation; daemon unknown; `OSType=linux` unknown; pipe absent; `docker info` not run.

**B3 — No explicit owner authorization for F-12** (and `--cleanup-stale` explicitly forbidden;
not run).

**Combined verdict: NOT READY — MULTIPLE BLOCKERS.** No F-12; no remediation; no manifest edit;
no restore; no hash bypass; no Docker mutation. 

## 10. EXACT OWNER DECISIONS REQUIRED

1. **Protected-integrity policy.** Choose & document: is manifest + `MANIFEST_SHA256` intended
   baseline correct? If 20 drifts are legitimate (later impl + pre-existing user work), what is
   the approved process to **re-baseline** (re-capture hashes in a *separate* owner-authorized
   step, NOT in this task)? OR are protected sources meant to match currently committed
   `matchHEAD`/a specific commit? OR is current working state meant to be restored to manifest
   matching version (`git show` historical, but expected SHA not reachable)? 
2. **Provenance.** Confirm source-of-truth commit/branch for protected files; resolve
   `auth.service.ts` `eb78f4da…bcc5b` vs `a80760cb…43511`; `users.controller.ts`
   `a77f1529…98859` vs `363ec066…e0436b`; +18 others. (Report cannot prove legitimacy vs
   corruption read-only.) 
3. **Protected `auth.service.ts` working modification + Phase-1 PD-01/BK-02 owner items** —
   these are pre-existing; not changed here; but F-12 protection requires decision. 
4. **Manifest governance.** `f12-protected-manifest.json` untracked + no history; `MANIFEST_SHA256`
   hardcoded `9825f5cb…f9`. Owner approves a separate governance change (NOT in this task); not
   edit manifest to pass. 
5. **Docker executable.** Explicitly choose canonical absolute `--docker-path
   C:\…\docker.exe` (vs `docker` sh); require `where` uniqueness otherwise; confirm installed
   Docker Desktop `29.9.3`, signed `Docker Inc`, `docker-windows-amd64.exe`. 
6. **Docker context + daemon.** Explicitly confirm `desktop-linux` `npipe:////./pipe/
   dockerDesktopLinuxEngine`, local only, `SkipTLSVerify=false`, no `DOCKER_*`; **Linux daemon**
   started + reachable + `ServerVersion` + `OSType=linux`; pinned image; (then owner-authorized
   `docker info` in a later task). 
7. **F-12 execution authorization.** Explicit later-task owner authorization; `--receipt-out`;
   `--docker-path`; `--docker-context`; confirm no `--cleanup-stale`; confirm disposable-only;
   confirm nothing pre-existing overwritten. 

## 11. SAFE NEXT STEP

1. **Owner reviews this report + §10.** 
2. Owner separately authorizes a **governance** task to reconcile manifest provenance + integrity
   policy (re-baseline in a controlled step if approved; **not** edit-to-pass; **not** restore
   protected; **not** in this task) producing `verifyProtectedManifest ok=true`. 
3. Owner separately confirms canonical Docker executable + context + Linux daemon (later task
   may run read-only `docker info`; nothing mutating) producing `validateDockerTrust` success. 
4. Only then a **separate explicitly-authorized** F-12 execution task (`--receipt-out`, `--docker-
   path`, `--docker-context`, `--run-id`; `node …/f12-disposable-cluster-harness.js`; disposable;
   no `.env`; no `--cleanup-stale`; no production). 
**Not in this task. Stop.**

## 12. FACTS vs INFERENCES vs UNRESOLVED

**Facts (command output / file inspection / source read):** §2, §3 table, §4 hashes/logs, §5,
§6, §7, §8 source, manifest `9825f5cb`, `MANIFEST_SHA256`, 203, 183/20, `tracked=156`,
`untracked=47`, `modified=158`, `matchHEAD=45`, `deleted=0`, `renamed=0`, `staged=0`, `270`→`271`,
branch/HEAD, `docker` sh 2447 content, `docker.exe` 44,895,152 + `MZ` + Authenticode + version,
`where`/`Get-Command` 2, `currentContext=desktop-linux`, `npipe`, `SkipTLSVerify=false`, no
`DOCKER_*`, pipe absent, `auths`/`credsStore` present (not printed), manifest untracked, F-12
source behavior, `MANIFEST_SHA256`, `PINNED_IMAGE`, args, no dry-run, `--receipt-out wx 0600`,
destructive cleanup in disposable, `EXPECTED_PROTECTED_HASHES`. 

**Inferences (labelled):** canonical `docker.exe` (script execs it); `sh` not PE; manifest
self-hash≠provenance; `matchManifest`⇒F-12 wouldn't flag that file; `matchHEAD` informational
(F-12 doesn't require); drift⇒F-12 `static_contract=FAIL`; `where`→2⇒`ambiguous`; pipe absent
*suggests* daemon not ready (not proof). 

**Unresolved:** B1 governance/provenance of 20; auth+users cause; `eb78f4da`/`a77f1529`
origin; `MANIFEST_SHA256` correctness; B2 canonical/`--docker-path`/owner; daemon/`OSType`/
`ServerVersion`; pipe; context correctness; F-12 auth; protected-hash match `ok=true`. 

## 13. FINAL VERIFICATION (read-only, after creating report)

- Branch `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3` **unchanged**. 
- **No staged changes** (`staged=0`). 
- **No pre-existing file overwritten**; no protected file changed; nothing deleted/renamed. 
- `auth.service.ts` `a80760cb…43511`; `users.controller.ts` `363ec066…e0436b`; manifest
  `9825f5cb…f9` **unchanged**. 
- `apps/backend/.env` **untouched/unread**. 
- **No Docker daemon/container/context/config mutation; no `docker` op; no F-12; no
  `--cleanup-stale`.** 
- **No forbidden Git op.** 
- **Only `docs/F12_INTEGRITY_GOVERNANCE_RECONCILIATION_20261130.md` added**; full porcelain
  temp saved **outside repo**. `git status --porcelain docs/F12_INTEGRITY_GOVERNANCE_RECONCILIATION_20261130.md` → `??`. 
- **Git porcelain:** preflight **`270`** → final **`270`** with default `git status --porcelain`
  (`docs/` is a single untracked directory entry `?? docs/`; preflight `docs/` already counted;
  **+1 file added inside untracked `docs/`**). With `--untracked-files=all`: `282`→`283` (+1).
  **No pre-existing change; no deletion; no staged.** (Earlier header note “270→271” corrected:
  normal-mode count unchanged because `docs/` is collapsed; the +1 file is visible per-path /
  `--untracked-files=all`.) 

## 14. STOP

Report complete. **Do not execute F-12. Do not start remediation. Wait for owner review +
explicit authorization.** 

---
## APPENDIX — COMPLETE PROTECTED-FILE HASH TABLE (203 rows; read-only; no secrets)
| # | Manifest path | Expected SHA-256 | Actual SHA-256 | Exists | Tracked | Modified | Matches HEAD | Matches manifest | Expected in reachable history |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | `.github/workflows/ci.yml` | `5c4e8b7b71e4a1663dd2d53f15f578cfa222d18dd7f9f1fca4bdcb4d1cc849d1` | `5c4e8b7b71e4a1663dd2d53f15f578cfa222d18dd7f9f1fca4bdcb4d1cc849d1` | yes | no | yes | no | yes | yes |
| 2 | `apps/backend/package-lock.json` | `0d07efde6ab5ba3482712d8c001b6b1d8d3f83ec51dd78719bbb368cd3e0ecb0` | `0d07efde6ab5ba3482712d8c001b6b1d8d3f83ec51dd78719bbb368cd3e0ecb0` | yes | yes | no | yes | yes | yes |
| 3 | `apps/backend/prisma/migrations/20260827173647_add_user_status/migration.sql` | `02d644d20ca1cf17ad8689d083ef8b7fbc9fe6435f98769ba299e26f625813db` | `02d644d20ca1cf17ad8689d083ef8b7fbc9fe6435f98769ba299e26f625813db` | yes | yes | no | yes | yes | yes |
| 4 | `apps/backend/prisma/migrations/20261014120000_update_learning_identity_model_default/migration.sql` | `105385a236abb045a5bf7bbf463b854612d000f37f548d2e0060121bbaea408c` | `105385a236abb045a5bf7bbf463b854612d000f37f548d2e0060121bbaea408c` | yes | yes | no | yes | yes | yes |
| 5 | `apps/backend/prisma/migrations/20261014150000_add_account_identity_emails/migration.sql` | `b929671fb678d5d6fce649c3986039e08d72d8df510e33f4ffbd656c402c791d` | `b929671fb678d5d6fce649c3986039e08d72d8df510e33f4ffbd656c402c791d` | yes | yes | no | yes | yes | yes |
| 6 | `apps/backend/prisma/migrations/20261014170000_knowledge_pdf_sources/migration.sql` | `e82d501ea85f4268ab9d6917841ae1b332c928bddd29f95e965fd0e39623eef1` | `e82d501ea85f4268ab9d6917841ae1b332c928bddd29f95e965fd0e39623eef1` | yes | yes | no | yes | yes | yes |
| 7 | `apps/backend/prisma/migrations/20261015090000_faculty_course_roles/migration.sql` | `6977c181408528632aaad2e3a29aea2cb4c8b5cbbfc8eae8e9e519c790ebc3ab` | `6977c181408528632aaad2e3a29aea2cb4c8b5cbbfc8eae8e9e519c790ebc3ab` | yes | yes | no | yes | yes | yes |
| 8 | `apps/backend/prisma/migrations/20261016100000_account_codes_and_login_events/migration.down.sql` | `dc7776b92417c0667851b9357de719a4da64373a0030f677b14d2c32df925322` | `dc7776b92417c0667851b9357de719a4da64373a0030f677b14d2c32df925322` | yes | yes | no | yes | yes | yes |
| 9 | `apps/backend/prisma/migrations/20261016100000_account_codes_and_login_events/migration.sql` | `83d5a21fb346f50f7bb3eb81f01220e7cfdd44b44c59ad0260318756b8a06808` | `83d5a21fb346f50f7bb3eb81f01220e7cfdd44b44c59ad0260318756b8a06808` | yes | yes | no | yes | yes | yes |
| 10 | `apps/backend/prisma/migrations/20261017100000_institution_account_creation/migration.down.sql` | `3b7cbf580ecfdca84d9f71217ee2426185d870ea1d70b42206b62df6d20a3a14` | `3b7cbf580ecfdca84d9f71217ee2426185d870ea1d70b42206b62df6d20a3a14` | yes | yes | no | yes | yes | yes |
| 11 | `apps/backend/prisma/migrations/20261017100000_institution_account_creation/migration.sql` | `0c8b043b5d17b22bed1bf3ebeea5ed0c9e8ad3a25f08ca8857a06e78114af7eb` | `0c8b043b5d17b22bed1bf3ebeea5ed0c9e8ad3a25f08ca8857a06e78114af7eb` | yes | yes | no | yes | yes | yes |
| 12 | `apps/backend/prisma/migrations/20261017120000_session_token_version/migration.down.sql` | `341e4fe36e6007442d789b4d895e78308fee15eed49c569618e64b4bbb7a90b5` | `341e4fe36e6007442d789b4d895e78308fee15eed49c569618e64b4bbb7a90b5` | yes | yes | no | yes | yes | yes |
| 13 | `apps/backend/prisma/migrations/20261017120000_session_token_version/migration.sql` | `e030c0c66141d8d187118eb8d759e11b014bfb32dcf99931eabaa186261e6d83` | `e030c0c66141d8d187118eb8d759e11b014bfb32dcf99931eabaa186261e6d83` | yes | yes | no | yes | yes | yes |
| 14 | `apps/backend/prisma/migrations/20261017123000_google_auth_columns/migration.down.sql` | `80fae6174685fa2b16daf6a8f32e8830f8176becf210da9ee013dba1a3d6db74` | `80fae6174685fa2b16daf6a8f32e8830f8176becf210da9ee013dba1a3d6db74` | yes | yes | no | yes | yes | yes |
| 15 | `apps/backend/prisma/migrations/20261017123000_google_auth_columns/migration.sql` | `857729dd7e3f11ee4d66fe83048bcc36b3d7187aa846fa7576e00ddf6d32a282` | `857729dd7e3f11ee4d66fe83048bcc36b3d7187aa846fa7576e00ddf6d32a282` | yes | yes | no | yes | yes | yes |
| 16 | `apps/backend/prisma/migrations/20261017130000_login_event_types/migration.down.sql` | `a52fa08c9af799ef720cbe367cb1305fe02bbe5f0468917698b1c7317436ab94` | `a52fa08c9af799ef720cbe367cb1305fe02bbe5f0468917698b1c7317436ab94` | yes | yes | no | yes | yes | yes |
| 17 | `apps/backend/prisma/migrations/20261017130000_login_event_types/migration.sql` | `a14fcebd8c5d76895848f737e03db16934a119fe355372ea1df1b6eba0ccfba3` | `a14fcebd8c5d76895848f737e03db16934a119fe355372ea1df1b6eba0ccfba3` | yes | yes | no | yes | yes | yes |
| 18 | `apps/backend/prisma/migrations/20261017150000_user_personal_email_contract/migration.down.sql` | `ae3496eeff0f476c64b82e018d61b1e78a1799838035cb43ade1f8b345758930` | `ae3496eeff0f476c64b82e018d61b1e78a1799838035cb43ade1f8b345758930` | yes | yes | no | yes | yes | yes |
| 19 | `apps/backend/prisma/migrations/20261017150000_user_personal_email_contract/migration.sql` | `d1f46f556b6b5c0d937398b0f9f6b8521c32ce94cd61208dc980fdbd8d59703d` | `d1f46f556b6b5c0d937398b0f9f6b8521c32ce94cd61208dc980fdbd8d59703d` | yes | yes | no | yes | yes | yes |
| 20 | `apps/backend/prisma/migrations/20261017170000_credential_email_queue/migration.down.sql` | `bbbb94ebcee1c9e3bce19afebae73326d593227be53525da8c2317f7c48097a8` | `bbbb94ebcee1c9e3bce19afebae73326d593227be53525da8c2317f7c48097a8` | yes | yes | no | yes | yes | yes |
| 21 | `apps/backend/prisma/migrations/20261017170000_credential_email_queue/migration.sql` | `635876d1bf43944234ec2a4f3789f4794d24f9d3f3b595a1b37f8d7e4b07aeea` | `635876d1bf43944234ec2a4f3789f4794d24f9d3f3b595a1b37f8d7e4b07aeea` | yes | yes | no | yes | yes | yes |
| 22 | `apps/backend/prisma/migrations/20261018110000_reconcile_prisma_schema/migration.down.sql` | `987e0a6a83fc50f92807925ee9ae445b490973d9b4302582de07d933775d4d2e` | `987e0a6a83fc50f92807925ee9ae445b490973d9b4302582de07d933775d4d2e` | yes | yes | no | yes | yes | yes |
| 23 | `apps/backend/prisma/migrations/20261018110000_reconcile_prisma_schema/migration.sql` | `f6651ceffd357aa15b3bc8b567eb569d6e96e464a91da81bd7d3cfcab0c6c941` | `f6651ceffd357aa15b3bc8b567eb569d6e96e464a91da81bd7d3cfcab0c6c941` | yes | yes | no | yes | yes | yes |
| 24 | `apps/backend/prisma/migrations/20261018130000_login_otp_trusted_devices/migration.down.sql` | `1456bf5244dfcf3b9f4cc34f9cc07998c5fc5631293d4029d95a88b552d62827` | `1456bf5244dfcf3b9f4cc34f9cc07998c5fc5631293d4029d95a88b552d62827` | yes | yes | no | yes | yes | yes |
| 25 | `apps/backend/prisma/migrations/20261018130000_login_otp_trusted_devices/migration.sql` | `c9e039a1f5fa0fa174c07a3fbc7650434d49353b4a0618e8d3ad67d6197fe530` | `c9e039a1f5fa0fa174c07a3fbc7650434d49353b4a0618e8d3ad67d6197fe530` | yes | yes | no | yes | yes | yes |
| 26 | `apps/backend/prisma/migrations/20261020120000_ai_quota_costing/down.sql` | `31e3d1cd85dc122d79e11d84c5fb39c465b29bc538d333e647d0b86c42286915` | `31e3d1cd85dc122d79e11d84c5fb39c465b29bc538d333e647d0b86c42286915` | yes | yes | no | yes | yes | yes |
| 27 | `apps/backend/prisma/migrations/20261020120000_ai_quota_costing/migration.sql` | `c9eaa8a24c73c788912c5798dd1afed708e5750cf92592ac1452675d354cfd20` | `c9eaa8a24c73c788912c5798dd1afed708e5750cf92592ac1452675d354cfd20` | yes | yes | no | yes | yes | yes |
| 28 | `apps/backend/prisma/migrations/20261021170000_student_document_search/down.sql` | `756061f606318fe630d923e5e1b6df93453591bc51636e4aace85d0f2710e3a8` | `756061f606318fe630d923e5e1b6df93453591bc51636e4aace85d0f2710e3a8` | yes | no | yes | no | yes | yes |
| 29 | `apps/backend/prisma/migrations/20261021170000_student_document_search/migration.sql` | `6dc30de531c6f9a50520d93a55b0b0fec3d9ae2842ad7f613d628b683bd82814` | `6dc30de531c6f9a50520d93a55b0b0fec3d9ae2842ad7f613d628b683bd82814` | yes | no | yes | no | yes | yes |
| 30 | `apps/backend/prisma/migrations/20261126000000_add_rate_limit_counters/migration.sql` | `28360db5bae79574b8c2b7dfe77cd7b6eb7589319833a5b0f5a97b86aca3862f` | `28360db5bae79574b8c2b7dfe77cd7b6eb7589319833a5b0f5a97b86aca3862f` | yes | no | yes | no | yes | yes |
| 31 | `apps/backend/prisma/migrations/20261126010000_harden_lecture_attendance/migration.sql` | `44e7d3d94e53ef6b09a51fc83e76a356dae6fd8691927c4eb985cfb2ea13e382` | `44e7d3d94e53ef6b09a51fc83e76a356dae6fd8691927c4eb985cfb2ea13e382` | yes | no | yes | no | yes | yes |
| 32 | `apps/backend/prisma/migrations/20261126020000_tenant_query_indexes/migration.sql` | `663b7c69013f87875c75b3f336dcb5ef513e404f11a482c83380b8cf8a4f11aa` | `663b7c69013f87875c75b3f336dcb5ef513e404f11a482c83380b8cf8a4f11aa` | yes | no | yes | no | yes | yes |
| 33 | `apps/backend/prisma/migrations/20261127000000_add_otp_recovery_proof_foundation/migration.sql` | `1310c8c1f6e69be3a5e1f4157dbded2221c59b5834cf512352f8b55cf489ffd8` | `1310c8c1f6e69be3a5e1f4157dbded2221c59b5834cf512352f8b55cf489ffd8` | yes | no | yes | no | yes | yes |
| 34 | `apps/backend/prisma/migrations/20261127010000_add_otp_send_fencing/migration.sql` | `8a99e4d857cb03bc9d89f21cde88fd59a6196eca18fb0e98c02f815f85041fe2` | `8a99e4d857cb03bc9d89f21cde88fd59a6196eca18fb0e98c02f815f85041fe2` | yes | no | yes | no | yes | yes |
| 35 | `apps/backend/prisma/migrations/20261127020000_add_otp_provider_message_uniqueness/migration.sql` | `3af9d777af0d44edca0a2e4c5c3b03330fb965404eed054c27b8183fad6351b6` | `3af9d777af0d44edca0a2e4c5c3b03330fb965404eed054c27b8183fad6351b6` | yes | no | yes | no | yes | yes |
| 36 | `apps/backend/prisma/migrations/20261127030000_add_otp_correlation_token/migration.sql` | `9079032730fe41935854106f08f7c3768c538c87cfb16a33d7eb9f14e0cdea60` | `9079032730fe41935854106f08f7c3768c538c87cfb16a33d7eb9f14e0cdea60` | yes | no | yes | no | yes | yes |
| 37 | `apps/backend/prisma/migrations/20261127100000_add_resend_webhook_f12_foundation/migration.sql` | `18077fe6b16fd040808602109138698afa6ce7973de81cf31a172b2850b2b299` | `18077fe6b16fd040808602109138698afa6ce7973de81cf31a172b2850b2b299` | yes | no | yes | no | yes | yes |
| 38 | `apps/backend/prisma/migrations/migration_lock.toml` | `0b31557132059fe8acfa113635faaf57221a983fcc90ef2221bc35ca5308fa70` | `0b31557132059fe8acfa113635faaf57221a983fcc90ef2221bc35ca5308fa70` | yes | yes | no | yes | yes | yes |
| 39 | `apps/backend/prisma/provisioning/otp-recovery-identities.sql` | `1541e742d487840f870fd6bd011fd496aedae18dce5067c5ea79b75f8dd667c4` | `1541e742d487840f870fd6bd011fd496aedae18dce5067c5ea79b75f8dd667c4` | yes | no | yes | no | yes | yes |
| 40 | `apps/backend/prisma/provisioning/resend-webhook-f12-identities.sql` | `3451f5dc38ffc6c9ba5e893e742afe495aca55a44ba100312176373208e56924` | `3451f5dc38ffc6c9ba5e893e742afe495aca55a44ba100312176373208e56924` | yes | no | yes | no | yes | yes |
| 41 | `apps/backend/prisma/schema.prisma` | `06c431553150408db2039942c49c9c7ba5dc752d599b99789cf36f9dda172378` | `06c431553150408db2039942c49c9c7ba5dc752d599b99789cf36f9dda172378` | yes | yes | yes | no | yes | yes |
| 42 | `apps/backend/scripts/verify-schema-sync.js` | `9137fbada13d7b3e38b1a62991fb17c9bd9f1ee2beb2abf9d9f8e1aca8b62239` | `9137fbada13d7b3e38b1a62991fb17c9bd9f1ee2beb2abf9d9f8e1aca8b62239` | yes | yes | yes | no | yes | yes |
| 43 | `apps/backend/src/app.controller.spec.ts` | `071eacb8ff315a0a9db0fb8922ae07f63f8b015f3c868055b6e261503d91581b` | `f4cf924dab63a58621a39064ff7ba4a7b15908fe2c0018908102ce1b7d4dfea3` | yes | yes | yes | no | no | no |
| 44 | `apps/backend/src/app.controller.ts` | `8378ee5947c42af257bd569567a4a8d1ad96fd3dc14e1289a69dfd5c8c296b97` | `ae78a7cf4dbca65e237dae0da36d5b64e83bc4c4ce4ae4575d31fe458da0eb0e` | yes | yes | yes | no | no | no |
| 45 | `apps/backend/src/app.module.ts` | `e5573b09f7605767615c83c5146461a7c4dd1069bdeda2c6a2fa6d68428ffcd7` | `e5573b09f7605767615c83c5146461a7c4dd1069bdeda2c6a2fa6d68428ffcd7` | yes | yes | yes | no | yes | yes |
| 46 | `apps/backend/src/app.service.ts` | `5d4242d50092a353e5ab1f06663a89dbc714c7d9d70072ea03c83c5b14750f05` | `5d4242d50092a353e5ab1f06663a89dbc714c7d9d70072ea03c83c5b14750f05` | yes | yes | no | yes | yes | yes |
| 47 | `apps/backend/src/core/ai/omniroute.client.spec.ts` | `596f0e97b83f13c0ed985d63a96eb790d8aa872d76061040de4dda6ffa3357fd` | `596f0e97b83f13c0ed985d63a96eb790d8aa872d76061040de4dda6ffa3357fd` | yes | yes | yes | no | yes | yes |
| 48 | `apps/backend/src/core/ai/omniroute.client.ts` | `bd036826577426a3bf7d6ec26f74eb5dba79948e9285e1b6dddad104c1ad5b57` | `bd036826577426a3bf7d6ec26f74eb5dba79948e9285e1b6dddad104c1ad5b57` | yes | yes | yes | no | yes | yes |
| 49 | `apps/backend/src/core/ai/omniroute.connection.integration.spec.ts` | `62d1bbb96e1537fbaefcfea2ee7c7e4bc121196bc12c0bba8d66d4c88b1e9f40` | `98a8bab1c40ac2fdcbe7dbb753e5f34f24b68f0510726c01ce4505603f2235f8` | yes | yes | yes | no | no | no |
| 50 | `apps/backend/src/core/database/prisma.module.ts` | `56eed47991f93a6fac300aef66519a13705d5c4feaae11c82e2ac21c09fc0463` | `56eed47991f93a6fac300aef66519a13705d5c4feaae11c82e2ac21c09fc0463` | yes | yes | yes | no | yes | yes |
| 51 | `apps/backend/src/core/database/prisma.service.ts` | `c5edf63263473b3b31b38b74d551fc15d41e3d44a6579d61da97c7e61e733f22` | `c5edf63263473b3b31b38b74d551fc15d41e3d44a6579d61da97c7e61e733f22` | yes | yes | yes | no | yes | yes |
| 52 | `apps/backend/src/core/security/abuse-rate-limit.hardening.spec.ts` | `19d5d77f8bb1bc5bbfd0d45ae387811bfb96dfe83455ec5383e86b834cf2ab30` | `19d5d77f8bb1bc5bbfd0d45ae387811bfb96dfe83455ec5383e86b834cf2ab30` | yes | no | yes | no | yes | yes |
| 53 | `apps/backend/src/core/security/abuse-rate-limit.middleware.ts` | `013e8acd158beeb49c0415004ae496249243802ae1fd8da878170200d642699e` | `013e8acd158beeb49c0415004ae496249243802ae1fd8da878170200d642699e` | yes | no | yes | no | yes | yes |
| 54 | `apps/backend/src/core/security/bcrypt-rounds.spec.ts` | `b68827fc66a73a4f1e3331825287291588d492665b26b1f3322308ca470522b0` | `b68827fc66a73a4f1e3331825287291588d492665b26b1f3322308ca470522b0` | yes | yes | yes | no | yes | yes |
| 55 | `apps/backend/src/core/security/bcrypt-rounds.ts` | `1449c657ce44996b3f9c1048907d96ddbd3ef44e86f2397e04f53e0ea87ae69e` | `1449c657ce44996b3f9c1048907d96ddbd3ef44e86f2397e04f53e0ea87ae69e` | yes | yes | no | yes | yes | yes |
| 56 | `apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts` | `c172284892b66f5ff78c8b88c8af7062c5c9f8bb18b56448ed8346b173db6d46` | `c172284892b66f5ff78c8b88c8af7062c5c9f8bb18b56448ed8346b173db6d46` | yes | yes | yes | no | yes | yes |
| 57 | `apps/backend/src/core/tenancy/tenancy.middleware.ts` | `6a2807024c7bcd8899bcdf7eca3830f1e62327ceb284c92bb6638dcbb7f25998` | `6a2807024c7bcd8899bcdf7eca3830f1e62327ceb284c92bb6638dcbb7f25998` | yes | yes | yes | no | yes | yes |
| 58 | `apps/backend/src/core/tenancy/tenant-context.service.ts` | `882f673d4429b5a71643f8ceb60954bf9db846989b2356041d51629b0a11765a` | `882f673d4429b5a71643f8ceb60954bf9db846989b2356041d51629b0a11765a` | yes | yes | yes | no | yes | yes |
| 59 | `apps/backend/src/core/tenancy/tenant-enforcement.spec.ts` | `9d2f27e8a62373f8f61a1a8727a212efb0e75f102c25e76dca3e674b4b2ff110` | `9d2f27e8a62373f8f61a1a8727a212efb0e75f102c25e76dca3e674b4b2ff110` | yes | no | yes | no | yes | yes |
| 60 | `apps/backend/src/core/tenancy/tenant-scope.guard.ts` | `6ec4eed08a6665b3f704940af97edd953dda366e5dad3b9e0698d2ef5ef88466` | `6ec4eed08a6665b3f704940af97edd953dda366e5dad3b9e0698d2ef5ef88466` | yes | yes | yes | no | yes | yes |
| 61 | `apps/backend/src/core/tenancy/tenant.extension.ts` | `1978cbc2d2c7258bd1509c04cf2a53ee363be5f75eae14e444441ebcff8fb6c8` | `1978cbc2d2c7258bd1509c04cf2a53ee363be5f75eae14e444441ebcff8fb6c8` | yes | yes | yes | no | yes | yes |
| 62 | `apps/backend/src/main.hardening.spec.ts` | `53088c8e8e507912388854070667108d669c884735ac9c4a774f60ae338f6634` | `b8d97dd37cf2dc90fcbe5ddbf7c4c1aad22c426804fdc4b9801f0ccec851130c` | yes | no | yes | no | no | no |
| 63 | `apps/backend/src/main.ts` | `311c8ea653a477ff9f178ff190b0ce971e6d8ffa219334c297eb059128782a4d` | `e20eb3b3f3abbf11caa508861a308362e7c76aa416d02498b7d07d4a5350e714` | yes | yes | yes | no | no | no |
| 64 | `apps/backend/src/modules/academic-structure/academic-levels.controller.ts` | `fdc874f74afe45b629e786382d5b4c765573a4a10922e3d12529033a8be8d132` | `fdc874f74afe45b629e786382d5b4c765573a4a10922e3d12529033a8be8d132` | yes | yes | yes | no | yes | yes |
| 65 | `apps/backend/src/modules/academic-structure/academic-levels.service.ts` | `fba504b6988a39e7a9986ba574adc44be12347ba471d079e0a488d187fe36ffb` | `fba504b6988a39e7a9986ba574adc44be12347ba471d079e0a488d187fe36ffb` | yes | yes | yes | no | yes | yes |
| 66 | `apps/backend/src/modules/academic-structure/academic-structure-hardening.spec.ts` | `8fbd4eb194dc7e8853c300126d4f740980d0f72e39342996924edaef56c72ca0` | `8fbd4eb194dc7e8853c300126d4f740980d0f72e39342996924edaef56c72ca0` | yes | no | yes | no | yes | yes |
| 67 | `apps/backend/src/modules/academic-structure/academic-structure.module.ts` | `c3c89747fb752389e040d1d5c08993bec660739c2270a44d7053ab8aa588c8fb` | `c3c89747fb752389e040d1d5c08993bec660739c2270a44d7053ab8aa588c8fb` | yes | yes | yes | no | yes | yes |
| 68 | `apps/backend/src/modules/academic-structure/academic-years.controller.ts` | `ad9dd6499ccf11f939e7cbf8e274e07b2eef2a2b5518afcbeb4194426bac08c1` | `ad9dd6499ccf11f939e7cbf8e274e07b2eef2a2b5518afcbeb4194426bac08c1` | yes | yes | yes | no | yes | yes |
| 69 | `apps/backend/src/modules/academic-structure/academic-years.service.ts` | `0b4e5eb8d4dab8a4434ed705fa7e5874f2d292d8a74e52b6653986c5297d2328` | `0b4e5eb8d4dab8a4434ed705fa7e5874f2d292d8a74e52b6653986c5297d2328` | yes | yes | yes | no | yes | yes |
| 70 | `apps/backend/src/modules/academic-structure/departments.controller.ts` | `69b2d7bd37955dc2c4ac1c22970178415ada61b91f9b4128cb0efc739de7c76c` | `69b2d7bd37955dc2c4ac1c22970178415ada61b91f9b4128cb0efc739de7c76c` | yes | yes | yes | no | yes | yes |
| 71 | `apps/backend/src/modules/academic-structure/departments.service.ts` | `a7f443a659050e4fefda7cbd89c5c1051da797bc8464f5858ca123d627b38182` | `a7f443a659050e4fefda7cbd89c5c1051da797bc8464f5858ca123d627b38182` | yes | yes | yes | no | yes | yes |
| 72 | `apps/backend/src/modules/academic-structure/dto/academic-level.dto.ts` | `ade243a02d4e70ae06b059e61c99babed59bb1c96a7f1f2903c1fb419c0e6a3a` | `ade243a02d4e70ae06b059e61c99babed59bb1c96a7f1f2903c1fb419c0e6a3a` | yes | yes | yes | no | yes | yes |
| 73 | `apps/backend/src/modules/academic-structure/dto/academic-year.dto.ts` | `b97257d1a78b6d1b4ea054624c657c2b8d5f119f9a1a61ef6338bf95711741d4` | `b97257d1a78b6d1b4ea054624c657c2b8d5f119f9a1a61ef6338bf95711741d4` | yes | yes | yes | no | yes | yes |
| 74 | `apps/backend/src/modules/academic-structure/dto/department.dto.ts` | `6aa43401c3c9e5084d66dc84f1fb1af000e666fca54f54d6edac9d9961ab2f4d` | `6aa43401c3c9e5084d66dc84f1fb1af000e666fca54f54d6edac9d9961ab2f4d` | yes | yes | yes | no | yes | yes |
| 75 | `apps/backend/src/modules/ai-assistant/ai-assistant-privacy.guard.ts` | `b8e79b321d425a687e118ddb6d3aa872a645f8d4641a44fb8494ae10fb870e23` | `b8e79b321d425a687e118ddb6d3aa872a645f8d4641a44fb8494ae10fb870e23` | yes | yes | yes | no | yes | yes |
| 76 | `apps/backend/src/modules/ai-assistant/ai-assistant.controller.ts` | `b3b78dd4a3e23cdfde633277139bb15bfa6129819987a3cc26912a8d8e740241` | `b3b78dd4a3e23cdfde633277139bb15bfa6129819987a3cc26912a8d8e740241` | yes | yes | yes | no | yes | yes |
| 77 | `apps/backend/src/modules/ai-assistant/ai-assistant.module.ts` | `df2e6232e394a313adf9ffbb115d4326b32b345686f3a2d8d9a9182db0b12efe` | `df2e6232e394a313adf9ffbb115d4326b32b345686f3a2d8d9a9182db0b12efe` | yes | yes | yes | no | yes | yes |
| 78 | `apps/backend/src/modules/ai-assistant/ai-assistant.service.spec.ts` | `5166bcdf481b34b5ff4ebf25935ca46c0e4319adf1885b68f78b110a15a0982f` | `5166bcdf481b34b5ff4ebf25935ca46c0e4319adf1885b68f78b110a15a0982f` | yes | yes | yes | no | yes | yes |
| 79 | `apps/backend/src/modules/ai-assistant/ai-assistant.service.ts` | `34ed9c1b7968dfad70d3151ed856a05546a6961c519f01c62c5a8d93f5dc7c90` | `34ed9c1b7968dfad70d3151ed856a05546a6961c519f01c62c5a8d93f5dc7c90` | yes | yes | yes | no | yes | yes |
| 80 | `apps/backend/src/modules/ai-assistant/ai-quota.integration.database.spec.ts` | `be44e19578bf064db867222a1775de2257a32b07d9685c8b70eeb830a59cfdee` | `be44e19578bf064db867222a1775de2257a32b07d9685c8b70eeb830a59cfdee` | yes | yes | yes | no | yes | yes |
| 81 | `apps/backend/src/modules/ai-assistant/ai-quota.service.spec.ts` | `d770735d60efea7d077b3e931392f69e25115481416c38c679cb7e56368096f8` | `d770735d60efea7d077b3e931392f69e25115481416c38c679cb7e56368096f8` | yes | no | yes | no | yes | yes |
| 82 | `apps/backend/src/modules/ai-assistant/ai-quota.service.ts` | `ed4a969088a030dc4da4d7ddb0193e005762fdf296fdcdb9ab30f1b7b5a87515` | `ed4a969088a030dc4da4d7ddb0193e005762fdf296fdcdb9ab30f1b7b5a87515` | yes | yes | yes | no | yes | yes |
| 83 | `apps/backend/src/modules/ai-assistant/dto/ai-assistant.dto.ts` | `1e0259b307bd949e7bc51ddf39d3c373b9ce451a98bdc5329b9fc31c7aa8a580` | `1e0259b307bd949e7bc51ddf39d3c373b9ce451a98bdc5329b9fc31c7aa8a580` | yes | yes | yes | no | yes | yes |
| 84 | `apps/backend/src/modules/ai-assistant/dto/ai-quota.dto.ts` | `369ba726aeeda8f9e16fd1f8cad00d52b5fe195d39ff6da5246a709a27a85f73` | `369ba726aeeda8f9e16fd1f8cad00d52b5fe195d39ff6da5246a709a27a85f73` | yes | yes | yes | no | yes | yes |
| 85 | `apps/backend/src/modules/assessments/assessment-hardening.spec.ts` | `51829d5acf4f590479336a893e7668c2d9869ffc3787020d804081a7689d87a5` | `51829d5acf4f590479336a893e7668c2d9869ffc3787020d804081a7689d87a5` | yes | no | yes | no | yes | yes |
| 86 | `apps/backend/src/modules/assessments/assessments.controller.ts` | `4a6bc55c2ff1a950b8df14016672685d13ef14428cb871b9958407b5c5f75c98` | `4a6bc55c2ff1a950b8df14016672685d13ef14428cb871b9958407b5c5f75c98` | yes | yes | yes | no | yes | yes |
| 87 | `apps/backend/src/modules/assessments/assessments.module.ts` | `b884856167b116ddbc633a81ef64e52c377dda0833f93fbbe036377f881d0de3` | `b884856167b116ddbc633a81ef64e52c377dda0833f93fbbe036377f881d0de3` | yes | yes | no | yes | yes | yes |
| 88 | `apps/backend/src/modules/assessments/assessments.service.ts` | `fae0fff50a4653cf873ea5671fef432240fe2d525964ff38ddbdfefffa57d644` | `fae0fff50a4653cf873ea5671fef432240fe2d525964ff38ddbdfefffa57d644` | yes | yes | yes | no | yes | yes |
| 89 | `apps/backend/src/modules/assessments/dto/assessments.dto.ts` | `534087718992bfe87abb7ba654717d72047b346f2a9bed621b1ef37d6d3276dc` | `534087718992bfe87abb7ba654717d72047b346f2a9bed621b1ef37d6d3276dc` | yes | yes | yes | no | yes | yes |
| 90 | `apps/backend/src/modules/attendance/attendance.controller.ts` | `9da0bf14c82a14e1491bab8317be6d887e4733603d73ec29b2e5c8654756476f` | `9da0bf14c82a14e1491bab8317be6d887e4733603d73ec29b2e5c8654756476f` | yes | yes | yes | no | yes | yes |
| 91 | `apps/backend/src/modules/attendance/attendance.module.ts` | `afb56d0f478f1b4a3483761d3667654ea1694de3d84b66dec8c8d562dd090b50` | `afb56d0f478f1b4a3483761d3667654ea1694de3d84b66dec8c8d562dd090b50` | yes | yes | no | yes | yes | yes |
| 92 | `apps/backend/src/modules/attendance/attendance.service.spec.ts` | `e8c80a54c0acc546d51a79b08cc48fcbd0ea6cb2deb55cf1a20c153368315a0e` | `e8c80a54c0acc546d51a79b08cc48fcbd0ea6cb2deb55cf1a20c153368315a0e` | yes | no | yes | no | yes | yes |
| 93 | `apps/backend/src/modules/attendance/attendance.service.ts` | `30d6f9b0ddbd5ee902a99ac0d8b13fffb49c61ece2bf6020431447fce308e92f` | `30d6f9b0ddbd5ee902a99ac0d8b13fffb49c61ece2bf6020431447fce308e92f` | yes | yes | yes | no | yes | yes |
| 94 | `apps/backend/src/modules/attendance/dto/attendance.dto.ts` | `5d3f8bf9acb0d6d2e3289c3893e0a141e063eacd4b24fe705e75c0296385dbfb` | `5d3f8bf9acb0d6d2e3289c3893e0a141e063eacd4b24fe705e75c0296385dbfb` | yes | yes | yes | no | yes | yes |
| 95 | `apps/backend/src/modules/auth/account-code-migration.spec.ts` | `eb08e1b253481a071e2a49e0be0e6ae5b183470ad840c0ca269efb52ecbb7c47` | `eb08e1b253481a071e2a49e0be0e6ae5b183470ad840c0ca269efb52ecbb7c47` | yes | yes | yes | no | yes | yes |
| 96 | `apps/backend/src/modules/auth/account-code-migration.ts` | `f042fb94276841fd9dc1f25c3c3fec20726ac7d74f569017fe6b589610e83722` | `f042fb94276841fd9dc1f25c3c3fec20726ac7d74f569017fe6b589610e83722` | yes | yes | yes | no | yes | yes |
| 97 | `apps/backend/src/modules/auth/account-code.database.spec.ts` | `ca4c3544e8a6bd865af9298421af892f6bd338713965e3c36c3b12c663dc2dcd` | `ca4c3544e8a6bd865af9298421af892f6bd338713965e3c36c3b12c663dc2dcd` | yes | yes | yes | no | yes | yes |
| 98 | `apps/backend/src/modules/auth/account-code.spec.ts` | `f6a8d76bcaa04bee2446aa8b213972d827d7d21baa4d3dd7f4d3dba3d63880d0` | `f6a8d76bcaa04bee2446aa8b213972d827d7d21baa4d3dd7f4d3dba3d63880d0` | yes | yes | yes | no | yes | yes |
| 99 | `apps/backend/src/modules/auth/account-code.ts` | `d28aa05d1279b535d3ffabc5ad2783c2284d92ecf5bf61a22b69a161141206ba` | `d28aa05d1279b535d3ffabc5ad2783c2284d92ecf5bf61a22b69a161141206ba` | yes | yes | yes | no | yes | yes |
| 100 | `apps/backend/src/modules/auth/auth-account.spec.ts` | `92f6ffa14304f2d88bcec09b2750818093be4c7d4f183787ab55f7edea26e876` | `92f6ffa14304f2d88bcec09b2750818093be4c7d4f183787ab55f7edea26e876` | yes | yes | yes | no | yes | yes |
| 101 | `apps/backend/src/modules/auth/auth-expansion.spec.ts` | `a5b7bf4bbebc5665d9702ff4ef895749588e4c41a380822f7cfafc9bf22a283d` | `a5b7bf4bbebc5665d9702ff4ef895749588e4c41a380822f7cfafc9bf22a283d` | yes | yes | yes | no | yes | yes |
| 102 | `apps/backend/src/modules/auth/auth-limits.spec.ts` | `67e699f3fdd29fdb635d7992c3a695e096dc4617469bb4295f4bdd3b1c7c2876` | `67e699f3fdd29fdb635d7992c3a695e096dc4617469bb4295f4bdd3b1c7c2876` | yes | yes | yes | no | yes | yes |
| 103 | `apps/backend/src/modules/auth/auth-limits.ts` | `97511dd124cd7322b57aeedc0484abccfc45ffb5a44d43ca27263ed95a616c29` | `97511dd124cd7322b57aeedc0484abccfc45ffb5a44d43ca27263ed95a616c29` | yes | yes | yes | no | yes | yes |
| 104 | `apps/backend/src/modules/auth/auth-otp.integration.database.spec.ts` | `e88879ce55b7c175e63cd537c20968af7cd95d9787d0196430e7e02e7db1226f` | `e88879ce55b7c175e63cd537c20968af7cd95d9787d0196430e7e02e7db1226f` | yes | yes | yes | no | yes | yes |
| 105 | `apps/backend/src/modules/auth/auth-stage3b.database.spec.ts` | `b7bc783d62dc8cd6dd9089c470c1900ba28051fcd11e1181f65195c09e9c0b51` | `b7bc783d62dc8cd6dd9089c470c1900ba28051fcd11e1181f65195c09e9c0b51` | yes | yes | no | yes | yes | yes |
| 106 | `apps/backend/src/modules/auth/auth-stage3b.spec.ts` | `524ea076583ea5ffbbd0d04897f5bce4d1ec70ce9aab17d1c29c8ac21f2e48f6` | `524ea076583ea5ffbbd0d04897f5bce4d1ec70ce9aab17d1c29c8ac21f2e48f6` | yes | yes | yes | no | yes | yes |
| 107 | `apps/backend/src/modules/auth/auth.controller.ts` | `f2777ce51f2bd91af37c674d182babb255b73a676851841544b3ffa3b3d28cc7` | `f2777ce51f2bd91af37c674d182babb255b73a676851841544b3ffa3b3d28cc7` | yes | yes | yes | no | yes | yes |
| 108 | `apps/backend/src/modules/auth/auth.module.ts` | `59e10e3cd902dc757a0b2aea4f2779542af4cf8c1138b10b6d9ce6e9b4aa873e` | `59e10e3cd902dc757a0b2aea4f2779542af4cf8c1138b10b6d9ce6e9b4aa873e` | yes | yes | yes | no | yes | yes |
| 109 | `apps/backend/src/modules/auth/auth.service.ts` | `eb78f4da3fb3f2abdb17888f2a1570003b32ef0863758c8ab714dcf47d8bcc5b` | `a80760cb34d681fdd5286fc2a1fb7985799f1787c30c457c5b34afcc6be06652` | yes | yes | yes | no | no | no |
| 110 | `apps/backend/src/modules/auth/contract-email.database.spec.ts` | `8367cc695b839632efe89ee309614f40d4543c93b707fee04aeea3c148898765` | `8367cc695b839632efe89ee309614f40d4543c93b707fee04aeea3c148898765` | yes | yes | yes | no | yes | yes |
| 111 | `apps/backend/src/modules/auth/dto/auth-expansion.dto.ts` | `f260eee0c0ee8ebfcb8826bd466e145c63cf663878215f52591a45647efdb5c1` | `8f50843e1325aaddf1040a08576aa8c36eadcc194379e75634ab64bbe927540b` | yes | yes | yes | no | no | no |
| 112 | `apps/backend/src/modules/auth/dto/input-validation.hardening.spec.ts` | `5620f177eb242b10fae2734bb30d5e51869dbbbc74b1ef8fbd4c4d57d802fdf4` | `ae09accd9d1b52db20e4310c37853b8a15e7289f325e9f75df79d46b52f2e7dd` | yes | no | yes | no | no | no |
| 113 | `apps/backend/src/modules/auth/dto/login.dto.ts` | `f7085ca0c60172828244abd7b7183f5959d5567e29f6cf0f0ac062af1984747a` | `12d9db829c7d21cc50fc288f0057b77c55fa9d2aaa188d88810382930bd9237f` | yes | yes | yes | no | no | no |
| 114 | `apps/backend/src/modules/auth/dto/registration.dto.ts` | `a1c1daea394bfc27f5806b9075dc2fd767d4f99d83688c82f8166d93b6ee98b1` | `a2da7e3522859888cd295c68b4c5fc5b6c3902f6492fb01b578d1cd32d2c6292` | yes | yes | yes | no | no | no |
| 115 | `apps/backend/src/modules/auth/email-verification-state.ts` | `d54aad21cfbf6e59dead2edb785d7a2ca17e5d4f2c49ef31430a7f03acab70b9` | `d54aad21cfbf6e59dead2edb785d7a2ca17e5d4f2c49ef31430a7f03acab70b9` | yes | no | yes | no | yes | yes |
| 116 | `apps/backend/src/modules/auth/email.service.spec.ts` | `aeac84b2f6346e2f142ca6e622db62074b099ac5bf01ee60429badc9d6ad4101` | `aeac84b2f6346e2f142ca6e622db62074b099ac5bf01ee60429badc9d6ad4101` | yes | yes | yes | no | yes | yes |
| 117 | `apps/backend/src/modules/auth/email.service.ts` | `b81432a8e050e984e0162c74a40a33e16c536868b37b0105c9bc690f64afe350` | `b81432a8e050e984e0162c74a40a33e16c536868b37b0105c9bc690f64afe350` | yes | yes | yes | no | yes | yes |
| 118 | `apps/backend/src/modules/auth/jwt-auth.guard.ts` | `7368e1b53d81393edf323154927c32136849cd679a2a977dc73ec1d80bfc7ca0` | `7368e1b53d81393edf323154927c32136849cd679a2a977dc73ec1d80bfc7ca0` | yes | yes | yes | no | yes | yes |
| 119 | `apps/backend/src/modules/auth/jwt-config.ts` | `0350ea87e04e9cb631009b1acb4599d7014b5538a72cea7d5da1083243f5fc06` | `0350ea87e04e9cb631009b1acb4599d7014b5538a72cea7d5da1083243f5fc06` | yes | no | yes | no | yes | yes |
| 120 | `apps/backend/src/modules/auth/jwt.strategy.ts` | `de1863ed80c8a1fbbc1612e0e88b28382c8d31e4ea83b8c1350fc01ec843b2c9` | `de1863ed80c8a1fbbc1612e0e88b28382c8d31e4ea83b8c1350fc01ec843b2c9` | yes | yes | yes | no | yes | yes |
| 121 | `apps/backend/src/modules/auth/login-event-retention.spec.ts` | `a938d4914a62101fd694e69a9d0103c111a6863d2d8e960019f2dc58586f8124` | `a938d4914a62101fd694e69a9d0103c111a6863d2d8e960019f2dc58586f8124` | yes | yes | yes | no | yes | yes |
| 122 | `apps/backend/src/modules/auth/login-event-retention.ts` | `ebb8544f0421aa4e4a11b47082b9712981c7ea2101f8ad4650e61e2e8b1b3e96` | `ebb8544f0421aa4e4a11b47082b9712981c7ea2101f8ad4650e61e2e8b1b3e96` | yes | yes | yes | no | yes | yes |
| 123 | `apps/backend/src/modules/auth/otp-login.service.ts` | `4879a962a8708fd8bda747dc6e105c10ef079f29080388d21a205841e7db9075` | `4879a962a8708fd8bda747dc6e105c10ef079f29080388d21a205841e7db9075` | yes | yes | yes | no | yes | yes |
| 124 | `apps/backend/src/modules/auth/otp-proof-identity.ts` | `78094f1e0c47f40d7eb95c78c28d86e0656f56a23d07de29f646837cfa7bcafe` | `78094f1e0c47f40d7eb95c78c28d86e0656f56a23d07de29f646837cfa7bcafe` | yes | no | yes | no | yes | yes |
| 125 | `apps/backend/src/modules/auth/otp-rate-limits.ts` | `89d79c10e998f5e0578226b839ed0ea445a0f2e190874f7359afb33a825a9a38` | `89d79c10e998f5e0578226b839ed0ea445a0f2e190874f7359afb33a825a9a38` | yes | no | yes | no | yes | yes |
| 126 | `apps/backend/src/modules/auth/otp-recovery-database.service.spec.ts` | `85cdb8eeb460ea8185639f1bc4ee3ce1f4d50b3f5e1971de5f015defbc8b2adc` | `85cdb8eeb460ea8185639f1bc4ee3ce1f4d50b3f5e1971de5f015defbc8b2adc` | yes | no | yes | no | yes | yes |
| 127 | `apps/backend/src/modules/auth/otp-recovery-database.service.ts` | `db703b90c8163a891caf36273dc7ba91515d116d9f5927a75fb77829bd9d2a71` | `db703b90c8163a891caf36273dc7ba91515d116d9f5927a75fb77829bd9d2a71` | yes | no | yes | no | yes | yes |
| 128 | `apps/backend/src/modules/auth/otp-recovery-proof.service.spec.ts` | `8884daff4541c92548a2c8f58cce64e96c25a7ef49c5b331bd1c9d8c044ec307` | `8884daff4541c92548a2c8f58cce64e96c25a7ef49c5b331bd1c9d8c044ec307` | yes | no | yes | no | yes | yes |
| 129 | `apps/backend/src/modules/auth/otp-recovery-proof.service.ts` | `4ac61330e67a3d5b529d78dcd53bca1332ac9011acff48f84cbcc09d3a0aa810` | `4ac61330e67a3d5b529d78dcd53bca1332ac9011acff48f84cbcc09d3a0aa810` | yes | no | yes | no | yes | yes |
| 130 | `apps/backend/src/modules/auth/otp-reservation-lifecycle.spec.ts` | `ec7a3286472ea365620a36bc8e444871760293d0089ef2d4a8ff5fff3d9fb6e1` | `ec7a3286472ea365620a36bc8e444871760293d0089ef2d4a8ff5fff3d9fb6e1` | yes | no | yes | no | yes | yes |
| 131 | `apps/backend/src/modules/auth/otp-send-lifecycle.spec.ts` | `7673358373d91ebd99d01ae6f49fa65f45f64437a6e90d4697932cbd7c264dc5` | `7673358373d91ebd99d01ae6f49fa65f45f64437a6e90d4697932cbd7c264dc5` | yes | no | yes | no | yes | yes |
| 132 | `apps/backend/src/modules/auth/otp-send-lifecycle.ts` | `a02d30616a41502c4fee6a90c12e9dfe30265b32d84fc1e073a49bb5ae1ec5f0` | `a02d30616a41502c4fee6a90c12e9dfe30265b32d84fc1e073a49bb5ae1ec5f0` | yes | no | yes | no | yes | yes |
| 133 | `apps/backend/src/modules/auth/password-policy.ts` | `2b250d6d6bdb5ffb7b5e68fd5116ae990f3d25212b4d2c9e4f95f70187676f38` | `2b250d6d6bdb5ffb7b5e68fd5116ae990f3d25212b4d2c9e4f95f70187676f38` | yes | yes | yes | no | yes | yes |
| 134 | `apps/backend/src/modules/auth/registration-metadata.hardening.spec.ts` | `45f70dc7507499513e3c8621352daa940e5ab8b5fe48fe5f1e6a099f72a0b1c4` | `45f70dc7507499513e3c8621352daa940e5ab8b5fe48fe5f1e6a099f72a0b1c4` | yes | no | yes | no | yes | yes |
| 135 | `apps/backend/src/modules/auth/registration-otp-cas.spec.ts` | `40993d419899817aaba344cadf7de962c03e9ba5682c410c648dcce2bdeac8c4` | `40993d419899817aaba344cadf7de962c03e9ba5682c410c648dcce2bdeac8c4` | yes | no | yes | no | yes | yes |
| 136 | `apps/backend/src/modules/auth/registration-race.spec.ts` | `a18987f3323369331cc9d4e1788f3bf6e236a5006a94ace2bdca653a526dfac7` | `a18987f3323369331cc9d4e1788f3bf6e236a5006a94ace2bdca653a526dfac7` | yes | no | yes | no | yes | yes |
| 137 | `apps/backend/src/modules/auth/resend-email.adapter.spec.ts` | `accd12822c8f3381365a313fbd3346028b5b6aa03e2f610374cc849fe156cd63` | `accd12822c8f3381365a313fbd3346028b5b6aa03e2f610374cc849fe156cd63` | yes | no | yes | no | yes | yes |
| 138 | `apps/backend/src/modules/auth/resend-email.adapter.ts` | `e37f65b1c81b9896eb2dd02fc6727c198328e51b01a812997e51cc8c695d5c8c` | `e37f65b1c81b9896eb2dd02fc6727c198328e51b01a812997e51cc8c695d5c8c` | yes | no | yes | no | yes | yes |
| 139 | `apps/backend/src/modules/auth/resend.config.ts` | `99fab3ad63c020a6a06b997035a2101695247c0b30fd6a8722a6183a799bd48b` | `99fab3ad63c020a6a06b997035a2101695247c0b30fd6a8722a6183a799bd48b` | yes | no | yes | no | yes | yes |
| 140 | `apps/backend/src/modules/auth/roles.decorator.ts` | `431637c9e71c9135bfb308fbdaae2531e079b45c0576a36f2a48431e1f8c4fda` | `431637c9e71c9135bfb308fbdaae2531e079b45c0576a36f2a48431e1f8c4fda` | yes | yes | no | yes | yes | yes |
| 141 | `apps/backend/src/modules/auth/roles.guard.ts` | `a1429013c23e2a87845119f8c3a7f6de985848dbe20140813a0525ed22aed47f` | `a1429013c23e2a87845119f8c3a7f6de985848dbe20140813a0525ed22aed47f` | yes | yes | yes | no | yes | yes |
| 142 | `apps/backend/src/modules/auth/self-registration-flag.spec.ts` | `87cac99ac8c463d946fbab37794586a10dd1fadc22c5769f79b01418ae292488` | `87cac99ac8c463d946fbab37794586a10dd1fadc22c5769f79b01418ae292488` | yes | yes | yes | no | yes | yes |
| 143 | `apps/backend/src/modules/auth/student-registration-otp.spec.ts` | `5c12088071be89841c604340e31afe3ae0103bb1ce0d808d189f579edad23e96` | `5c12088071be89841c604340e31afe3ae0103bb1ce0d808d189f579edad23e96` | yes | no | yes | no | yes | yes |
| 144 | `apps/backend/src/modules/documents/documents-hardening.spec.ts` | `9499f705623a529d8c1b62a2e5f085345e710cb348607ef8c23c2e5e407cc0c5` | `9499f705623a529d8c1b62a2e5f085345e710cb348607ef8c23c2e5e407cc0c5` | yes | no | yes | no | yes | yes |
| 145 | `apps/backend/src/modules/documents/documents.controller.ts` | `1802be0bf72fb143c30692f651fb9434f0ee6e8caac82fec511134da636a880a` | `1802be0bf72fb143c30692f651fb9434f0ee6e8caac82fec511134da636a880a` | yes | yes | yes | no | yes | yes |
| 146 | `apps/backend/src/modules/documents/documents.module.ts` | `ec809f030e0b9712a3333159eee712af494215305988f7b3cefd732cf8bf8078` | `ec809f030e0b9712a3333159eee712af494215305988f7b3cefd732cf8bf8078` | yes | yes | no | yes | yes | yes |
| 147 | `apps/backend/src/modules/documents/documents.service.ts` | `67e704916d1b188936cad9af32d123e452ff9142bd6a90851ad98be4fdd29572` | `67e704916d1b188936cad9af32d123e452ff9142bd6a90851ad98be4fdd29572` | yes | yes | yes | no | yes | yes |
| 148 | `apps/backend/src/modules/documents/dto/documents.dto.ts` | `07e9a9c214c9f7cb01dd8b453d7c4bed3a0971e358a027793cecfeda5c0f4924` | `82a233b0bcbd79cf0a798513b57dc601b29ff6f825d01e62cdbcee05ca87ef1b` | yes | yes | yes | no | no | no |
| 149 | `apps/backend/src/modules/faculty/faculty-dashboard.controller.ts` | `86d3859baed1c24388404cbdb9b4f30c5e86630492661b220dc0211a73369cad` | `86d3859baed1c24388404cbdb9b4f30c5e86630492661b220dc0211a73369cad` | yes | yes | yes | no | yes | yes |
| 150 | `apps/backend/src/modules/faculty/faculty-dashboard.service.spec.ts` | `56c7577bc293dd2defdb9f244c7f7af6ca74d31058c1d85a9b0599579ab77322` | `56c7577bc293dd2defdb9f244c7f7af6ca74d31058c1d85a9b0599579ab77322` | yes | yes | yes | no | yes | yes |
| 151 | `apps/backend/src/modules/faculty/faculty-dashboard.service.ts` | `fbcb5be14a7dda695be8fd577ec23d427122cea87c8efb98f73f69605b77fac4` | `fbcb5be14a7dda695be8fd577ec23d427122cea87c8efb98f73f69605b77fac4` | yes | yes | yes | no | yes | yes |
| 152 | `apps/backend/src/modules/faculty/faculty.module.ts` | `76fb3ecc7eb3a0eb263d4d8231861563fa34882ded3dabfbd0cb7477a26304c5` | `76fb3ecc7eb3a0eb263d4d8231861563fa34882ded3dabfbd0cb7477a26304c5` | yes | yes | no | yes | yes | yes |
| 153 | `apps/backend/src/modules/institution-admin/credential-email-retention.spec.ts` | `59b1eb1adb2aabb26b018fe4f3faed7bad4771f504c8e8a8232199244982310c` | `59b1eb1adb2aabb26b018fe4f3faed7bad4771f504c8e8a8232199244982310c` | yes | yes | yes | no | yes | yes |
| 154 | `apps/backend/src/modules/institution-admin/credential-email-retention.ts` | `1a651ac0cfae0955a1a4a8cbf323471b002669dc6dcce727524148f91d0d67ba` | `1a651ac0cfae0955a1a4a8cbf323471b002669dc6dcce727524148f91d0d67ba` | yes | yes | yes | no | yes | yes |
| 155 | `apps/backend/src/modules/institution-admin/dto/create-institution-account.dto.ts` | `fec981cd80a1d2b04273099f5217a1c9a19f0a05133800b1546307b63e1c7727` | `fec981cd80a1d2b04273099f5217a1c9a19f0a05133800b1546307b63e1c7727` | yes | yes | yes | no | yes | yes |
| 156 | `apps/backend/src/modules/institution-admin/dto/institution-admin.dto.ts` | `d6c454dfb24e4d2c648681c886e077f464158f11f026c45635f112edec9902f1` | `d6c454dfb24e4d2c648681c886e077f464158f11f026c45635f112edec9902f1` | yes | yes | yes | no | yes | yes |
| 157 | `apps/backend/src/modules/institution-admin/dto/resend-credentials.dto.ts` | `1c750327505c195809450d811c09173f5f42eae72b62fbcee6f11c08304d6f13` | `1c750327505c195809450d811c09173f5f42eae72b62fbcee6f11c08304d6f13` | yes | yes | no | yes | yes | yes |
| 158 | `apps/backend/src/modules/institution-admin/dto/update-account-email.dto.ts` | `442741978c84ef15bd0a7118a8c345c41696989f26884db8ef4fddc9697b710d` | `442741978c84ef15bd0a7118a8c345c41696989f26884db8ef4fddc9697b710d` | yes | yes | yes | no | yes | yes |
| 159 | `apps/backend/src/modules/institution-admin/enrollment-tenant-hardening.spec.ts` | `c9636f2b0995a838b69dbd162a71a13841a9100ca4b14d87fef3dc936dabafe8` | `c9636f2b0995a838b69dbd162a71a13841a9100ca4b14d87fef3dc936dabafe8` | yes | no | yes | no | yes | yes |
| 160 | `apps/backend/src/modules/institution-admin/institution-accounts.database.spec.ts` | `572bbed91a626f8f46188d6b3046cd37c466e79294f5fb85ca82d0079936a364` | `572bbed91a626f8f46188d6b3046cd37c466e79294f5fb85ca82d0079936a364` | yes | yes | yes | no | yes | yes |
| 161 | `apps/backend/src/modules/institution-admin/institution-accounts.service.spec.ts` | `6bd916354515743df7ff23d7c5a76276257f65de38283b6a64bb6d2558fb33d3` | `6bd916354515743df7ff23d7c5a76276257f65de38283b6a64bb6d2558fb33d3` | yes | yes | yes | no | yes | yes |
| 162 | `apps/backend/src/modules/institution-admin/institution-accounts.service.ts` | `1f2692ab9ef6b9f8dc759a75ebb7b5a214898e5c91ee066a9f7b2db8995ebbd3` | `1f2692ab9ef6b9f8dc759a75ebb7b5a214898e5c91ee066a9f7b2db8995ebbd3` | yes | yes | yes | no | yes | yes |
| 163 | `apps/backend/src/modules/institution-admin/institution-admin.controller.ts` | `c6756fc76af7790adc2764cec59ae837153a9b91f57ace2c0cc736c09f71982c` | `c6756fc76af7790adc2764cec59ae837153a9b91f57ace2c0cc736c09f71982c` | yes | yes | yes | no | yes | yes |
| 164 | `apps/backend/src/modules/institution-admin/institution-admin.module.ts` | `7a81b1f7c4fd3abe42f2e4e0973b7864fc844d307f5c8eb2dbaf7c4366f19c2e` | `7a81b1f7c4fd3abe42f2e4e0973b7864fc844d307f5c8eb2dbaf7c4366f19c2e` | yes | yes | yes | no | yes | yes |
| 165 | `apps/backend/src/modules/institution-admin/institution-admin.service.spec.ts` | `910de7ebd9056a7fab891d3d2b0bdbb342031994e15863826aea9519c1d97127` | `910de7ebd9056a7fab891d3d2b0bdbb342031994e15863826aea9519c1d97127` | yes | yes | yes | no | yes | yes |
| 166 | `apps/backend/src/modules/institution-admin/institution-admin.service.ts` | `217f2f6894b18e9a365a0d4d8d340a35d9de4c9e869753328bd6fb9ad6a82b9d` | `217f2f6894b18e9a365a0d4d8d340a35d9de4c9e869753328bd6fb9ad6a82b9d` | yes | yes | yes | no | yes | yes |
| 167 | `apps/backend/src/modules/institution-admin/institution-credentials.database.spec.ts` | `8fdc146015cf56ebb182c01a0dfad7baa52d6cde8a6401ada699aaebbfc3ab78` | `8fdc146015cf56ebb182c01a0dfad7baa52d6cde8a6401ada699aaebbfc3ab78` | yes | yes | yes | no | yes | yes |
| 168 | `apps/backend/src/modules/knowledge-base/dto/knowledge-base.dto.ts` | `0293c684c142744326fe7afae5492535e1cc45d7fda902f84f9f2acc27d417a7` | `0293c684c142744326fe7afae5492535e1cc45d7fda902f84f9f2acc27d417a7` | yes | yes | yes | no | yes | yes |
| 169 | `apps/backend/src/modules/knowledge-base/knowledge-base.controller.ts` | `829ccc79dbedfc9c2d8af14b26e32d04eb42ccf903812e78919763e29031cdae` | `829ccc79dbedfc9c2d8af14b26e32d04eb42ccf903812e78919763e29031cdae` | yes | yes | yes | no | yes | yes |
| 170 | `apps/backend/src/modules/knowledge-base/knowledge-base.limits.ts` | `43d0c620d0fd5ec6b59e5066b57066956d1d5b0bb56e1ea82337d1d82519e2da` | `43d0c620d0fd5ec6b59e5066b57066956d1d5b0bb56e1ea82337d1d82519e2da` | yes | yes | no | yes | yes | yes |
| 171 | `apps/backend/src/modules/knowledge-base/knowledge-base.module.ts` | `d1d87f0cebc5e212a6600a3101786f5106df246341e74f31b3a4fee103221405` | `d1d87f0cebc5e212a6600a3101786f5106df246341e74f31b3a4fee103221405` | yes | yes | no | yes | yes | yes |
| 172 | `apps/backend/src/modules/knowledge-base/knowledge-base.service.spec.ts` | `8e92120a8e16947b51696e7cded88df39a5c9165fc72708a28c91bbb288c61ae` | `8e92120a8e16947b51696e7cded88df39a5c9165fc72708a28c91bbb288c61ae` | yes | yes | yes | no | yes | yes |
| 173 | `apps/backend/src/modules/knowledge-base/knowledge-base.service.ts` | `81fb643df6086307926a8ffeaf4fbb644d9fed901a402667d74a97e18d66a1e3` | `81fb643df6086307926a8ffeaf4fbb644d9fed901a402667d74a97e18d66a1e3` | yes | yes | yes | no | yes | yes |
| 174 | `apps/backend/src/modules/knowledge-base/pdf-upload.interceptor.ts` | `a40ca91cbe88ecbb824e4ca227e2a842ea5809ad6a8e8f844ce3185e01c58cfc` | `a40ca91cbe88ecbb824e4ca227e2a842ea5809ad6a8e8f844ce3185e01c58cfc` | yes | yes | no | yes | yes | yes |
| 175 | `apps/backend/src/modules/knowledge-base/student-search-hardening.spec.ts` | `492951e0084cac0d1266f4d1c290bdb9c5583cd67bca444b7cb383deced92c37` | `492951e0084cac0d1266f4d1c290bdb9c5583cd67bca444b7cb383deced92c37` | yes | no | yes | no | yes | yes |
| 176 | `apps/backend/src/modules/knowledge-base/student-search.database.spec.ts` | `151f84627e79ff6b7e8954648b887bfdafcaadaede5d28de7fd7784ec1ff57c2` | `151f84627e79ff6b7e8954648b887bfdafcaadaede5d28de7fd7784ec1ff57c2` | yes | no | yes | no | yes | yes |
| 177 | `apps/backend/src/modules/learning-identity/dto/learning-identity.dto.ts` | `66a420cc370338fd8335bf38c56426be5db38080ff846fd213a9fbdacc91629c` | `66a420cc370338fd8335bf38c56426be5db38080ff846fd213a9fbdacc91629c` | yes | yes | yes | no | yes | yes |
| 178 | `apps/backend/src/modules/learning-identity/learning-identity.controller.ts` | `3be4e24137ee939ac8316d45300099acdcb14267b90940eeb508f61595a0e16c` | `3be4e24137ee939ac8316d45300099acdcb14267b90940eeb508f61595a0e16c` | yes | yes | yes | no | yes | yes |
| 179 | `apps/backend/src/modules/learning-identity/learning-identity.module.ts` | `413de8dad553013bf7602e26004828bcfb8ceb303b5dfb3855d941d7f3a6eb61` | `413de8dad553013bf7602e26004828bcfb8ceb303b5dfb3855d941d7f3a6eb61` | yes | yes | no | yes | yes | yes |
| 180 | `apps/backend/src/modules/learning-identity/learning-identity.service.ts` | `fb075422d9bb6b11e69a147a706d321014d3a553bbf264a3f23d1259344c06ad` | `d56a2d5f31a9163d6e2d189a71b1feeb304aec55838d10ecf7dc04d0d58a6e59` | yes | yes | yes | no | no | no |
| 181 | `apps/backend/src/modules/learning-identity/learning-identity.spec.ts` | `b25435087777eca9bed60b4a56caaa974af0d7bed945012aa4596d92f6f206af` | `eed0f8f6d561a1e13b44dcefa5f9c5d2feb47c162a7fe2827edd5fdd604d1ce3` | yes | yes | yes | no | no | no |
| 182 | `apps/backend/src/modules/lecture/dto/lecture.dto.ts` | `f0e3825a5000a98d34098da81048e7ad721d163bb473e6ae48c17358f8213d83` | `496755baffcd61f47f02964369f100851a609d9fee3a518100953a4e0b9cd8a6` | yes | yes | yes | no | no | no |
| 183 | `apps/backend/src/modules/lecture/dto/schedule-generation.dto.ts` | `c307cc51a586324c8203bd4f44122a3100f7ac59e6a432b65f54656c5e6f22b7` | `19c4f62c4d217f3f86eed1c0cd4a4d845dcff29dbcbed89c28b6f1c25f0a55d1` | yes | yes | yes | no | no | no |
| 184 | `apps/backend/src/modules/lecture/lecture.controller.ts` | `397f4353f133d61335d50109eae74ec8cacd6e2a63a568aeb9d49c61a6438d55` | `397f4353f133d61335d50109eae74ec8cacd6e2a63a568aeb9d49c61a6438d55` | yes | yes | yes | no | yes | yes |
| 185 | `apps/backend/src/modules/lecture/lecture.module.ts` | `be44f0dbb9d110b438618e75d4bd717bba1f6088e9ce6e1be4e700c8cece7684` | `be44f0dbb9d110b438618e75d4bd717bba1f6088e9ce6e1be4e700c8cece7684` | yes | yes | no | yes | yes | yes |
| 186 | `apps/backend/src/modules/lecture/lecture.service.spec.ts` | `1bb61ce6e7d52ef2d2380ebb5abb5ef680f18d3b422f1bf30ab189abba12960f` | `52f0517051e044f9f4d1a2281203badbed982f441af44c5dc53dcfa7893f6ec8` | yes | no | yes | no | no | no |
| 187 | `apps/backend/src/modules/lecture/lecture.service.ts` | `2d10de9ab9242478d1a7ead51a43e9c74dbe50d92b35e234bf5ffbec9ed96ed6` | `a715c2dc8d20e52c490ff8014e93d5a071826b60ac67ff4a3cc711bac02881a7` | yes | yes | yes | no | no | no |
| 188 | `apps/backend/src/modules/reports/dto/cohort-report.dto.ts` | `38648ece954ef98b7f5efbc2fe228687a9b6e4f8739d5240de11aaadf331f21c` | `38648ece954ef98b7f5efbc2fe228687a9b6e4f8739d5240de11aaadf331f21c` | yes | yes | yes | no | yes | yes |
| 189 | `apps/backend/src/modules/reports/reports-privacy.hardening.spec.ts` | `5ea4a7d7f8ae191a59aca799ba672a3870bf1dcf96820f99450859984f31b269` | `cafb8c404f0ec412bd6250ae1e1f5266845f7a03978518f705fbfcde7918b79f` | yes | no | yes | no | no | no |
| 190 | `apps/backend/src/modules/reports/reports.controller.ts` | `4ae81671bf4bf932487955be21f8633faf5a98e53e683fc20bf20db0dac94ee6` | `4ae81671bf4bf932487955be21f8633faf5a98e53e683fc20bf20db0dac94ee6` | yes | yes | yes | no | yes | yes |
| 191 | `apps/backend/src/modules/reports/reports.module.ts` | `c0e3fc357d8915232a11d5079e50b3171cf3763c30090204eed2ea9af2377dfd` | `c0e3fc357d8915232a11d5079e50b3171cf3763c30090204eed2ea9af2377dfd` | yes | yes | no | yes | yes | yes |
| 192 | `apps/backend/src/modules/reports/reports.service.ts` | `7480587e90fa6f4399a4973387605c0f1436490ee4adaedec56f800d36da8e1a` | `dbd55f776b6edaf501396071e4c5e06b97ef6183dd67346207a65060ae922ad3` | yes | yes | yes | no | no | no |
| 193 | `apps/backend/src/modules/student/dto/student-status.dto.ts` | `a5f1194cf3f456895a9d63022acd64205ba1a67a8722983c3863ea77e0fd7380` | `a5f1194cf3f456895a9d63022acd64205ba1a67a8722983c3863ea77e0fd7380` | yes | yes | no | yes | yes | yes |
| 194 | `apps/backend/src/modules/student/student.controller.ts` | `21be4467b82e52270d0a6ce6f0220d7a415277fa390c1c075615e4f52cfa7430` | `21be4467b82e52270d0a6ce6f0220d7a415277fa390c1c075615e4f52cfa7430` | yes | yes | yes | no | yes | yes |
| 195 | `apps/backend/src/modules/student/student.module.ts` | `5a157677a08fff5d8b5f0b635b325340e4ac1b6f2edf77bc2b4ae7f26669d26e` | `5a157677a08fff5d8b5f0b635b325340e4ac1b6f2edf77bc2b4ae7f26669d26e` | yes | yes | no | yes | yes | yes |
| 196 | `apps/backend/src/modules/student/student.service.spec.ts` | `ea47625b9060f84ed4d99e7daac9399d89b2a9581bb0c4e2921c266a042923e5` | `ea47625b9060f84ed4d99e7daac9399d89b2a9581bb0c4e2921c266a042923e5` | yes | no | yes | no | yes | yes |
| 197 | `apps/backend/src/modules/student/student.service.ts` | `290ca74f6da0896dceb13f21fcb46a1e54e72d9a4452d136607bf53c663561a9` | `290ca74f6da0896dceb13f21fcb46a1e54e72d9a4452d136607bf53c663561a9` | yes | yes | yes | no | yes | yes |
| 198 | `apps/backend/src/modules/users/dto/update-profile.dto.ts` | `4aba8feb339f0bd20b51b812db46d671e0ddba23a862a16bf4b54cb5a76b1923` | `4aba8feb339f0bd20b51b812db46d671e0ddba23a862a16bf4b54cb5a76b1923` | yes | yes | yes | no | yes | yes |
| 199 | `apps/backend/src/modules/users/users-auth.integration.database.spec.ts` | `192ff5371d42a0011af58cb0b7665eccfde97c1c17b53d370d87c5d73c5389cf` | `192ff5371d42a0011af58cb0b7665eccfde97c1c17b53d370d87c5d73c5389cf` | yes | yes | yes | no | yes | yes |
| 200 | `apps/backend/src/modules/users/users.controller.ts` | `a77f1529870fa14bd92b017ffcb7e58d1011548e2887897f83429ff4d7968859` | `363ec06631f846022e6e37ef51105c01d7ae2ca6b8792af131c8ef0624e0436b` | yes | yes | yes | no | no | no |
| 201 | `apps/backend/src/modules/users/users.module.ts` | `19ff6e335cf5a64247219c3b159f634ee882823897844d348f02572bddca48f1` | `19ff6e335cf5a64247219c3b159f634ee882823897844d348f02572bddca48f1` | yes | yes | no | yes | yes | yes |
| 202 | `apps/backend/src/modules/users/users.service.ts` | `63b39aa04c808564cd7db2afed75596280c8a22d87b9bd56d9112b5f09684735` | `63b39aa04c808564cd7db2afed75596280c8a22d87b9bd56d9112b5f09684735` | yes | yes | yes | no | yes | yes |
| 203 | `apps/backend/src/modules/users/users.spec.ts` | `724dcff86498346bb50f1c3c564f7d5ababeff04874641031a6e676572112dd5` | `724dcff86498346bb50f1c3c564f7d5ababeff04874641031a6e676572112dd5` | yes | yes | yes | no | yes | yes |

