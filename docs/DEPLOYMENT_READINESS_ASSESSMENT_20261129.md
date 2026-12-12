# JEASR Deployment Readiness Assessment — Initial (Part A)

> **Superseded for execution status by `docs/DEPLOYMENT_READINESS_ASSESSMENT_20261130.md`.** This file remains the original finding inventory and evidence baseline.

- Preflight ID: `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3`
- Assessment date: 2026-11-29
- Repository: `C:\jeasr_App\jeasr`
- Branch / HEAD: `feature/institution-account-flow` / `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`
- Git baseline: porcelain `239`, staged `0`, modified `163`, untracked `76`, deleted `0`, renamed `0`
- Baseline status snapshot: `C:\Users\mega tech\AppData\Local\Temp\opencode\jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-status-porcelain.txt`
- Baseline status SHA-256: `31587a10012032911985a6091ef6df59e807ad3a605dc1f8c067967e7f9ef962`
- Critical-hash snapshot: `C:\Users\mega tech\AppData\Local\Temp\opencode\jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-critical-hashes.txt`

No Git history operation, staging, commit, reset, clean, checkout, switch, restore, rebase, or cherry-pick was performed. No secret value, `.env` content, API key, token, or encryption key was printed or inspected. No production/shared DB access, migration, deployment, DNS/certificate change, secret rotation, paid external API call, Docker install modification, or F-12 harness execution was performed.

## 1. Initial verdict

**NO-GO for production deployment.**

Static code quality is strong: backend build and default Jest suite pass, Flutter analyze and Flutter tests pass, and source-level tenancy/RBAC/AI-hardening is substantial. However, deployment readiness cannot be claimed because several release gates are unresolved or unverified:

1. F-12 final acceptance is blocked by protected-manifest drift and Docker executable ambiguity. No disposable harness run has been authorized or executed.
2. The protected-manifest expected hashes for two files do not match HEAD or any reachable commit; this is pre-existing governance drift, not something this mission may silently normalize.
3. Runtime/database deployment state, migrations, provisioning, backup/restore, TLS/proxy, process supervision, monitoring, and load behavior are unverified.
4. A high-severity readiness-probe defect is present: `/health/ready` returns HTTP 200 with an error body when the database is unavailable.
5. The documented Learning Identity degradation contract (`isAvailable:false` with DB-authoritative metrics) is not implemented; current code throws HTTP 503.
6. Live OmniRoute provider/model acceptance is unverified; the canonical provider prefix is not safe to assume from local docs alone.
7. CI is static-only; DB-gated, e2e, and dependency-scan paths are absent or skipped.
8. README release evidence and environment documentation contain stale/contradictory claims.

This verdict is intentionally conservative: it does not infer production readiness from passing local unit/static checks.

## 2. Verification evidence already executed

| Check | Command | Result | Evidence |
|---|---|---|---|
| Backend Jest | `npm test` (in `apps/backend`) | Exit `0`; 10 suites skipped, 46 passed / 56 total; 37 tests skipped, 414 passed / 451 total | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-npm-test.log` |
| Backend build | `npm run build` (in `apps/backend`) | Exit `0` | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-npm-build.log` |
| Flutter analyze | `flutter analyze --no-pub` (in `apps/mobile`) | `No issues found! (ran in 17.2s)` | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-flutter-analyze.log` |
| Flutter tests | `flutter test --no-pub` (in `apps/mobile`) | `All tests passed!` — 64 tests | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-flutter-test-full.log` |
| Protected manifest | Read-only check | Self-hash `9825f5cb02b76ebf19284fc1342d0b00d0df046fd6d3bc9b78e45501a55ebdf9`; 201 OK, 0 missing, 2 mismatches | Preflight evidence |
| Git integrity after phase work | `git status --porcelain=v1` | Porcelain `256`; staged `0`; modified `178`; untracked `78`; no lockfile or `.env` changes | Final capture at `2026-11-29T18:21:44Z` |

The Jest output contains expected simulated failure logs (OmniRoute timeouts/HTTP 500/invalid JSON, OTP warnings); overall command exit code was `0`.

## 3. Readiness matrix

| Area | Status | Evidence | Gap / next gate |
|---|---|---|---|
| Backend compile + default unit tests | PASS | `npm run build` exit `0`; `npm test` exit `0`, 414 passed | Does not prove runtime DB, HTTP bootstrap, production env, or e2e behavior |
| Flutter static analysis + tests | PASS | `flutter analyze --no-pub`: no issues; `flutter test --no-pub`: 64 passed | No release build, HTTPS release URL test, native keystore, device, or store-build proof |
| Multi-tenancy / RBAC static hardening | PARTIAL PASS | Unit specs and source guards; controller-level `@Roles` present in multiple modules | No DB-gated integration proof; protected drift around auth/users files; runtime route-level proof incomplete |
| AI integration local hardening | PARTIAL PASS | Exact per-job model IDs, no fallback models, tenant-scoped prompts, backend-only calls, production HTTPS/key checks | Live provider/model unverified; learning-identity degradation contract mismatch; quota/cost config and policy gaps |
| Database schema / migrations | PARTIAL | 24 migration directories; F-12 foundation model/migration/provisioning artifacts present | No applied-state proof; no disposable DB run; 14 of 24 migrations lack down scripts; backup/restore unverified |
| F-12 controlled verification | BLOCKED | Fail-closed harness/verifier present | Two protected hash mismatches + ambiguous Docker executable; no harness run, no cleanup, no manifest change |
| Deployment topology / TLS / proxy | NOT VERIFIED | Source-level HSTS, CORS, body limits, proxy-hop validation exist | No Dockerfile/service, reverse proxy, TLS termination, restart policy, resource limits, or monitoring config |
| Health probes | FAIL (readiness) | Liveness is DB-independent; readiness checks DB but returns 200 on failure via normal return | Must return 503 on DB failure; source file is protected |
| Release documentation | FAIL | README badge + sections claim stale test counts and inconsistent env values | Must be regenerated from retained execution evidence and aligned to code |
| Operational recovery | NOT VERIFIED | Some guarded down scripts exist | No verified backup, checksum, restore rehearsal, rollback boundary, or load baseline |

## 4. Dependency-ordered remediation backlog

IDs are ordered by dependency. Items marked **BLOCKED** require explicit owner/operator approval or an external gate and were not executed in this mission. Items marked **SAFE NOW** were eligible for execution in Part B.

### P0 — Governance and release gates

| ID | Item | Dependencies | Acceptance criteria | Status |
|---|---|---|---|---|
| G-01 | Resolve F-12 protected-manifest drift without weakening the manifest or discarding user work. Expected hashes for `auth.service.ts` (`eb78f4da…d8bcc5b`) and `users.controller.ts` (`a77f1529…d7968859`) do not match current worktree hashes (`a80760cb…be06652`, `363ec066…e0436b`) or HEAD/history blobs. | Owner governance decision | Approved baseline chosen; protected check reports 0 mismatches; all user changes preserved or explicitly re-approved | BLOCKED |
| G-02 | Resolve Docker executable ambiguity. Two different files resolve from `where docker`: `docker` (2,447 bytes, SHA-256 `E0406EB2…17B`) and `docker.exe` (44,895,152 bytes, SHA-256 `326FC371…7F4CC1`). | Operator confirmation of trusted CLI | Harness preflight resolves exactly one executable/context; no ambiguous-resolution error | BLOCKED |
| G-03 | Execute F-12 final acceptance only after G-01/G-02. Use documented `--docker-path`/`F12_DOCKER_PATH` disambiguation if approved. | G-01, G-02 | Three consecutive successful disposable runs on unchanged approved protected hashes; all 8 categories PASS; cleanup PASS; receipts retained | BLOCKED |
| G-04 | Verify live OmniRoute provider/model IDs with owner approval and secret-manager-managed credentials. | Owner approval; exact contracted model IDs | Approved staging test passes using exact configured IDs; no alias/fallback; no secret printed | BLOCKED |
| G-05 | Select deployment topology, TLS termination, secret manager, proxy hop count, and approved CORS origins. | Owner decision | Documented target config; HTTPS enforced; secrets injected at runtime; probes wired | BLOCKED |

### P1 — High-severity functional fixes (all touch protected files)

| ID | Item | Evidence | Acceptance criteria | Status |
|---|---|---|---|---|
| R-01 | Make `/health/ready` return HTTP 503 when DB check fails. | `apps/backend/src/app.controller.ts:32-43` normal-returns error body; `app.controller.spec.ts` asserts body only. Liveness must remain 200. | DB up → 200; DB down → 503 with same body; liveness remains 200; unit + staging simulation pass | BLOCKED (protected file) |
| R-02 | Implement documented Learning Identity graceful degradation: return HTTP 200 with `isAvailable:false`, DB-authoritative metrics, no AI narrative, and no snapshot write on gateway failure. | `learning-identity.service.ts:207-209,335-342`; docs require `isAvailable:false`; current tests codify 503. Flutter already handles 503 but not the documented 200 shape. | Simulated 500/timeout returns 200 + `isAvailable:false` + metrics; no fallback model; no fake snapshot; Flutter renders metrics | BLOCKED (protected file) |
| R-03 | Allowlist/trim/cap Reports AI `executiveSummary` and `recommendations` before API/PDF rendering. | `reports.service.ts:611-635`; Flutter PDF renders raw arrays. | Non-string/oversized entries dropped; valid output unchanged; `isAvailable:false` path retained | BLOCKED (protected file) |
| R-04 | Add explicit opt-in for live OmniRoute test so default `npm test` can never make an external call merely because a key is exported. | `omniroute.connection.integration.spec.ts:6-7` gates only on key presence; `jest.setup.js` does not load `.env`. | Default suite network-free; live test requires explicit `RUN_OMNIROUTE_LIVE_TEST=true` plus key | BLOCKED (protected file) |
| R-05 | Add CI jobs for disposable DB integration, e2e smoke, and dependency scanning. | `.github/workflows/ci.yml` is static-only; DB-gated suites skipped; `test/**` excluded from Jest. | Lockfile-based scans; isolated disposable DB; explicit passed/skipped reporting; no production secrets | BLOCKED (protected file / environment) |

### P2 — Documentation-only corrections

| ID | Item | Evidence | Acceptance criteria | Status |
|---|---|---|---|---|
| S-01 | Correct README stale test counts/badges, API-key requirement wording, SMTP-vs-Resend env list, and Node version claim; replace fixed counts with evidence-linked values. | `README.md:10,1745-1751,1762-1768,1798,1803-1807`; fresh logs show 414 Jest passed / 64 Flutter passed. | Every count tied to retained log; env table matches code consumers; no "PASSED" without evidence | SAFE NOW |
| S-02 | Document command-level Docker disambiguation (`--docker-path`, `F12_DOCKER_PATH`, `--docker-context`) in F-12 runbook; explicitly state it does not authorize a run by itself. | CLI supports flags at harness lines 1782-1815; docs prerequisite only says "exactly one resolvable executable"; doc is not manifest-protected. | Runbook matches CLI; no weakening of trust preflight; no harness execution implied | SAFE NOW |

### P3 — Operational readiness (require environment access/approval)

| ID | Item | Acceptance criteria | Status |
|---|---|---|---|
| O-01 | Deployment manifests: container/service definition, restart policy, CPU/memory limits, log shipping, probe wiring. | Clean staging deploy; forced-kill restart; health probes control traffic; resource limits present | BLOCKED |
| O-02 | TLS/reverse proxy/correct `TRUST_PROXY_HOPS`/CORS config. | HTTPS only; allowed/disallowed origin preflight; rate limiter sees real client IP | BLOCKED |
| O-03 | Backup, restore, and rollback rehearsal on isolated target with checksums. | `pg_dump -Fc`, SHA-256, `pg_restore --list`, rehearsed restore, migration ledger verified; production untouched | BLOCKED |
| O-04 | Apply/verify migrations on an approved disposable DB; document authoritative 24-migration chain. | `prisma validate`, `migrate status`, `migrate diff`; no drift; F-12 categories PASS | BLOCKED |
| O-05 | Persistent upload storage/ACLs. | Uploaded avatar survives restart; unauthorized access denied; multi-replica behavior defined | BLOCKED |
| O-06 | Load/capacity baseline with explicit SLOs. | Retained p95/max latency, errors, timeouts, resource use; README updated from measurements | BLOCKED |
| O-07 | Dependency vulnerability scanning with documented exception process. | High/critical findings resolved or time-boxed accepted; lockfile-based evidence retained | BLOCKED |

### 4.1 Reconciled specialist findings (blocked, not executed)

All six read-only specialist assessments are now reconciled. The following additional findings do not change the NO-GO verdict; they expand the blocked backlog. Most require protected-file changes, backend/client contract decisions, product/privacy policy decisions, or deployment configuration. The client-only raw-error-text portion of FL-02 was later corrected in §8.1; the remaining items stayed blocked.

| ID | Severity | Finding | Minimum correction / acceptance criteria | Status |
|---|---|---|---|---|
| BK-01 | High | Institution admin student list returns student `name`, `email`, and enrollments (`institution-admin.controller.ts:351-393`, `institution-admin.service.ts:515-566`), and the Flutter institution app searches/displays those fields. This conflicts with the documented student-privacy boundary. | Product decision plus pseudonymous opaque-ID DTO and client update. Response must contain no name/email/avatar/OTP/AI fields; transfer/enroll still work by opaque ID. | BLOCKED (policy + backend/client contract) |
| FL-01 | High | Flutter shows fabricated analytics (`38`, `52`, `91`), reports recording save success without server confirmation, prefills a guessed `r2.cloudflare.com` URL, and marks assessment submission locally without calling the real endpoint. | Wire real `LectureEngagement`, recording result, and `POST /assessments/:id/submit`; no magic defaults; failures never shown as success. | BLOCKED (backend/client contract) |
| BK-02 | Medium | Public `POST /auth/register/institution` leaks global admin-email existence via distinct 409 before OTP proof (`auth.service.ts:687-698`). | Generic accepted response for new/existing email before proof; atomic uniqueness check after OTP verification. | BLOCKED (auth behavior change) |
| BK-03 | Medium | Document `fileUrl`, lecture `meetingUrl`, and `recordingUrl` accept arbitrary schemes/hosts (`documents.dto.ts:24-31`, `lecture.dto.ts:146-163`). | HTTPS `@IsUrl` plus approved-host allowlist; reject userinfo/private-literal hosts; no server-side fetch introduced. | BLOCKED (allowlist owner + tests) |
| BK-04 | Medium | `TRUST_PROXY_HOPS` defaults to `0` without production fail-fast; `SWAGGER_ENABLED=true` can publish `/api/docs` in production. | Set exact trusted hop count; block docs at ingress; production config review and smoke test. | BLOCKED (deployment config) |
| BK-05 | Medium | `CREDENTIAL_EMAIL_ENCRYPTION_KEY` is not validated at bootstrap; account creation can commit while credential delivery is unusable (`main.ts:35-62`, `institution-accounts.service.ts:611-626,926-933`). | Fail startup on missing/malformed key or refuse account commit when encryption is unavailable. | BLOCKED (secret/config + code) |
| FL-02 | Medium | Mobile QR "scan" is manual token entry; central scheduling has no drag-and-drop and can discard generated day/time; cohort PDF fonts are fetched at runtime; release builds require an HTTPS `JEASR_API_BASE_URL`; default `main.dart` exposes an app chooser; several screens show raw error text. | Implement or rename each claim; bundle Arabic PDF font; pin the three release targets and HTTPS define; sanitize errors. | BLOCKED (dependencies + release config) |
| DTO-01 | Low | Optional `deviceId` fields lack `@IsOptional()`; two OTP DTOs lack `^\\d{6}$`; registration DTO passwords use `@MinLength(6)` while the service policy is stronger. | Align DTO validation with service policy; add `plainToInstance`/`validateSync` regression cases. | BLOCKED (code/test change) |
| OTP-01 | Low | OTP evidence authenticator is not registered and recovery fails closed. | Keep disabled unless a real trusted provider-evidence verifier is supplied; do not derive auth from client evidence. | BLOCKED (feature decision) |

## 5. F-12 blocker analysis

- Protected-manifest check found 201 OK, 0 missing, 2 mismatches.
- Worktree drift diff is substantive, not cosmetic:
  - `users.controller.ts` adds `RolesGuard`/`@Roles(Role.STUDENT)` to `GET /users/student-status` and reformats imports/decorators. This is a security hardening change.
  - `auth.service.ts` adds OTP lifecycle/rate-limit/resend/verification logic and tenant-scoped transaction handling (approximately +1,026/−257 lines across both files).
- HEAD blob SHA-256 values (`70298ae1…` and `4e6f5dd5…`) and all reachable historical blob hashes do not match the manifest expected values. Therefore the manifest baseline is not the current HEAD and cannot be restored by a safe checkout.
- Docker ambiguity is real: two distinct executables with different byte sizes and hashes. The harness supports explicit absolute `--docker-path` and `F12_DOCKER_PATH`, but selecting the trusted binary is an operator decision. The runbook does not currently document this disambiguation.
- No `--cleanup-stale`, resource discovery beyond pre-existing read-only prefix filters, manifest edit, protected-file overwrite, or harness execution was performed.

## 6. Scope compliance

- Preserved repository exactly: no destructive Git operation and no staging/commit/branch change.
- Recomputed Git baseline before relying on counts; post-test status remained unchanged.
- Did not inspect or print secrets; only key names and presence/prefix classifications from read-only reports were used.
- Did not access production/shared DB, run migrations, deploy, alter DNS/certs, rotate secrets, make paid external API calls, modify Docker installation, or run F-12 harness.
- Part A was produced before any Part B code/documentation remediation.

## 7. Reconciliation note

All six specialist read-only assessments were completed and reconciled: AI integrations, database/F-12 blockers, deployment/tests, backend/security, Flutter apps, and product completeness. They agree on the initial NO-GO verdict, which is driven by unresolved P0 gates, protected-file drift, deployment/runtime proof gaps, and the additional blocked findings in §4.1.

## 8. Part B execution record and final verification

### 8.1 Executed safe remediation

Work proceeded in dependency order: documentation truthfulness first, then client-only/defect fixes that do not touch protected F-12 files, backend contracts, CI, or deployment configuration. No protected source file, manifest, CI file, lockfile, `.env` content, Docker resource, database, or deployment target was modified.

**Documentation phase**

| ID | Files | Change | Verification |
|---|---|---|---|
| S-01 | `README.md` | Corrected verification badge; removed hardcoded Gemini model badge; replaced SMTP/Nodemailer claims with Resend; updated test counts to the 2026-11-29 retained logs; corrected API-count warning; corrected Feature 8 role matrix; narrowed multi-tenancy/privacy claims; marked unverified platform targets; updated env table and status matrix; removed stale test-count comments. | Focused stale-string scan: `51/51=0`, `33/33=0`, `89 verified=0`, `SMTP_HOST=0`, hardcoded Gemini model `=0`; `git diff --check` exit `0`. |
| S-02 | `docs/F12_SCHEMA_VERIFICATION.md` | Documented supported `--docker-path`, `F12_DOCKER_PATH`, and `--docker-context` disambiguation, with an explicit note that operator selection does not bypass trust preflight or authorize a run. | Focused grep confirms both flags documented; `git diff --check` exit `0`. |
| A-01 | `docs/DEPLOYMENT_READINESS_ASSESSMENT_20261129.md` | Added this initial/final assessment and dependency-ordered backlog before any remediation began. | File created; repository status compared before/after. |

**Flutter client hardening phase**

| ID | Files | Change | Verification |
|---|---|---|---|
| C-01 | `apps/mobile/lib/apps/faculty/faculty_router.dart`, `faculty_login_screen.dart`, new `test/faculty_registration_regression_test.dart` | Faculty registration is reachable for unauthenticated sessions; login screen links to it; production router (not a duplicated test router) is regression-tested. | Focused test passed; full suite passed. |
| C-02 | `apps/mobile/lib/core/router/app_router.dart`, `test/widget_test.dart`, new `test/legacy_router_role_isolation_test.dart` | Added role guards to the legacy combined router and changed the smoke test to exercise all three shipped entrypoints instead of the chooser shell. | Focused test passed; full suite passed. |
| C-03 | `apps/mobile/lib/features/auth/providers/auth_provider.dart`, `test/auth_flow_test.dart` | Role-only secure-storage re-save now preserves `mustChangePassword` and `otpPending` instead of silently clearing security gates. | Focused regression test passed. |
| C-04 | `apps/mobile/lib/features/ai_assistant/providers/ai_assistant_provider.dart`, `features/knowledge_base/presentation/student_knowledge_search_screen.dart`, `test/student_search_chat_flow_test.dart` | Search deep links now carry `docTitle`/`contextText`, and the protected `/ai-assistant/chat` request includes those non-empty fields. No client-side model or fallback was introduced. | Flow test asserts both fields; full suite passed. |
| C-05 | 13 admin/faculty/institution/student presentation screens | Replaced raw `e.toString()`/`'Error: $err'` UI text with `sanitizeApiError(...)`. The two raw strings retained in faculty detail screens are used only for internal 403 detection and are not displayed. | `grep` shows only sanitizer-internal and non-display occurrences remain; analyze and full suite passed. |

All client changes are local to Flutter. Backend source, protected files, the F-12 manifest, tests outside Flutter, CI, and deployment configuration were left untouched.

### 8.2 Final verification commands

| Check | Command | Result | Log |
|---|---|---|---|
| Backend Jest | `npm test` | Exit `0`; 46 suites passed / 10 skipped; 414 tests passed / 37 skipped / 451 total | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-npm-test.log` |
| Backend build | `npm run build` | Exit `0` | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-npm-build.log` |
| Flutter analyze | `flutter analyze --no-pub` | Exit `0`; `No issues found! (ran in 17.2s)` | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-flutter-analyze.log` |
| Focused Flutter tests | `flutter test --no-pub <5 affected files>` | Exit `0`; 16 tests passed | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-focused-tests-rerun.log` |
| Full Flutter tests | `flutter test --no-pub` | Exit `0`; `All tests passed!` — 64 tests | `jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-flutter-test-full.log` |

Earlier documentation-phase logs remain retained with the `-final-*` suffix. The Jest output again contains expected simulated failure logs (OmniRoute timeout/HTTP 500/invalid JSON, OTP send/counter cleanup warnings, raw escape-hatch warnings); overall exit code remained `0`.

### 8.3 Final repository integrity

- Final capture: `2026-11-29T18:21:44Z`; branch `feature/institution-account-flow`; HEAD unchanged at `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- Porcelain `256`, staged `0`, modified `178`, untracked `78`, deleted `0`, renamed `0`.
- Set comparison against the baseline snapshot reports `ADDED_COUNT=17` and `REMOVED_COUNT=0`. The 17 added entries are exactly the 15 Flutter files that changed from clean to modified and the 2 new regression test files; 8 already-modified user files were further edited with targeted changes. No baseline entry was removed, staged, committed, or rearranged.
- `git diff --check` across documentation and `apps/mobile` exited `0`; only CRLF normalization warnings were emitted, with no whitespace errors.
- No lockfile or `.env` content was changed. The only notable pre-existing change remains `M apps/backend/.env.example`, which was left untouched.
- Protected F-12 files and manifest were not edited. Rechecked hashes remain `a80760cb…be06652` for `auth.service.ts`, `363ec066…e0436b` for `users.controller.ts`, and `9825f5cb…55ebdf9` for the manifest; the two pre-existing hash mismatches and Docker ambiguity remain unchanged.

### 8.4 Final verdict

**NO-GO remains the final deployment verdict.** The documentation and client-hardening phases corrected stale claims and several real client defects, and all available static/build/unit gates pass. They did not and cannot close the unresolved P0 gates: protected-manifest governance, Docker disambiguation/authorization, three successful F-12 disposable runs on unchanged approved hashes, live AI provider acceptance, deployment/TLS/secret/proxy configuration, database migration/runtime state, backup/restore, and the blocked backend/privacy findings in §4.1 (including fabricated engagement metrics, false recording/assessment success, institution student-data exposure, AI degradation, readiness `503`, and CI hardening). A production-ready claim would exceed the evidence.
