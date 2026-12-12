# JEASR Deployment Readiness Assessment — 2026-11-30

> Supersedes the execution status in `docs/DEPLOYMENT_READINESS_ASSESSMENT_20261129.md`.
> The earlier document remains the source of the original finding inventory.

## 1. Verdict

| Scope | Verdict | Rationale |
| --- | --- | --- |
| Production deployment | **NO-GO** | F-12 schema verification is still blocked by protected-hash drift, and live AI/email/OAuth/storage/TLS/DB/backup/load acceptance remains externally unverified. |
| Controlled staging / UAT | **CONDITIONAL GO** | Backend build and 466-test suite pass, Flutter analyze is clean and 64 widget/flow tests pass. Conditions are listed in §6. |
| Irreversible privacy/product changes | **BLOCKED** | Student-PII exposure, GPA policy, role matrix, and public-registration email enumeration require documented owner approval. |

No source change was committed, staged, reset, cleaned, stashed, checked out, rebased, or cherry-picked. No production database, migration, Docker resource, F-12 run, DNS/TLS, or paid external AI call was executed.

## 2. Git baseline comparison

| Snapshot | Branch | HEAD | Porcelain | Staged | Modified | Untracked |
| --- | --- | --- | --- | --- | --- | --- |
| Fresh baseline `2026-11-30T17:37:30Z` | `feature/institution-account-flow` | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` | 256 | 0 | 178 | 84 expanded files |
| After remediation | `feature/institution-account-flow` | `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` | 259 | 0 | 179 | 80 entries / 90 files |

The `84` baseline untracked entries were an expanded view of the same directories counted as `78` collapsed entries in the prior snapshot; no files were deleted. Branch and HEAD are unchanged.

Protected-file hashes are unchanged from the baseline:

```text
apps/backend/src/modules/auth/auth.service.ts
  a80760cb34d681fdd5286fc2a1fb7985799f1787c30c457c5b34afcc6be06652
apps/backend/src/modules/users/users.controller.ts
  363ec06631f846022e6e37ef51105c01d7ae2ca6b8792af131c8ef0624e0436b
apps/backend/scripts/f12-protected-manifest.json
  9825f5cb02b76ebf19284fc1342d0b00d0df046fd6d3bc9b78e45501a55ebdf9
```

## 3. Remediation executed in this pass

### 3.1 Backend security and correctness

| # | Finding | Change | Files |
| --- | --- | --- | --- |
| B1 | Readiness endpoint returned success while the database was down | `/health/ready` now throws HTTP 503 with `{status:'error', database:'unavailable'}`; liveness unchanged | `src/app.controller.ts`, `src/app.controller.spec.ts` |
| B2 | Default suite could call live OmniRoute | Live test now runs only when `RUN_OMNIROUTE_LIVE_TEST==='true'` **and** `OMNIROUTE_API_KEY` is present | `src/core/ai/omniroute.connection.integration.spec.ts` |
| B3 | Learning Identity failed with 503 and lost authoritative metrics | Documented degradation contract: HTTP 200, `isAvailable:false`, `snapshotId:null`, DB metrics returned, no AI narrative, no snapshot write, no fallback model | `src/modules/learning-identity/learning-identity.service.ts`, `learning-identity.spec.ts` |
| B4 | AI report text was trusted verbatim | Allowlisted/trimmed/bounded AI fields; missing/oversized/non-string required fields degrade to `isAvailable:false` with DB-derived report | `src/modules/reports/reports.service.ts`, `reports-privacy.hardening.spec.ts` |
| B5 | Production started without proxy and credential-encryption configuration; Swagger could be published | Production fail-fast for explicit `TRUST_PROXY_HOPS` and 32-byte-hex `CREDENTIAL_EMAIL_ENCRYPTION_KEY`; Swagger is never mounted in production, even if `SWAGGER_ENABLED=true` | `src/main.ts`, `src/main.hardening.spec.ts` |
| B6 | Document/lecture URLs accepted arbitrary schemes, credentials, private hosts, and any allowlisted target | New `IsSafeHttpsUrl` constraint: HTTPS only, no userinfo, rejects loopback/private/link-local literal hosts, optional `UPLOAD_URL_ALLOWED_HOSTS` suffix allowlist. Wired to `CreateCourseDocumentDto`, `CreateLectureDto`, `UploadRecordingDto`, `UpdateMeetingDto`, `BatchCreateLectureItemDto` | `src/core/validation/safe-https-url.validator.ts`, `.spec.ts`, `documents/dto/documents.dto.ts`, `lecture/dto/lecture.dto.ts`, `lecture/dto/schedule-generation.dto.ts` |
| B7 | Auth DTOs were weaker than the service policy | `deviceId` is genuinely optional but still length-checked; OTP DTOs require exactly six digits; registration/login passwords use the service password regex | `auth/dto/login.dto.ts`, `registration.dto.ts`, `auth-expansion.dto.ts`, `input-validation.hardening.spec.ts` |
| B8 | Batch schedule save bypassed all conflict checks; generator compared exact times only and ignored rooms/persisted bookings | Shared overlap-based `scheduleConflictReason`; batch inserts now validate each row inside the transaction (including earlier rows); generator compares partial overlaps, rooms, and persisted tenant lectures projected onto the reference week | `lecture/lecture.service.ts`, `lecture/lecture.service.spec.ts` |

### 3.2 Flutter client

| # | Finding | Change | Files |
| --- | --- | --- | --- |
| F1 | Learning Identity screen auto-triggered a paid AI analysis on every open and treated 503 as the only failure | History (cheap DB read) loads on open; analysis runs only on explicit button tap; renders DB metrics plus an `isAvailable:false` notice | `lib/features/student/presentation/learning_identity_screen.dart` |
| F2 | Recording upload prefilled a guessed R2 URL and showed success even when the request failed | No prefilled URL; provider returns success/failure; snackbar reflects the real server result | `lib/features/admin/providers/admin_lecture_provider.dart`, `lib/features/admin/presentation/faculty_lectures_screen.dart` |
| F3 | Engagement tiles fell back to fabricated `38 / 52 / 91` values | Missing engagement renders `—`; real `LectureEngagement` values are shown when present | `lib/features/admin/presentation/faculty_lectures_screen.dart` |
| F4 | Assessment "submit" only mutated local state | Submission dialog collects the real text, calls `POST /assessments/:id/submit`, reloads authoritative status, and surfaces a sanitized error on failure | `lib/features/student/providers/student_status_provider.dart`, `lib/features/student/presentation/student_status_screen.dart` |
| F5 | QR dialog claimed camera scanning and showed a decorative camera frame | Explicitly labelled manual token entry; fake preview removed; server validation unchanged | `lib/features/lecture/presentation/widgets/qr_scanner_dialog.dart` |
| F6 | Arabic PDF export downloaded Google Fonts at runtime | Bundled SIL-OFL Noto Naskh Arabic Regular/Bold in `assets/fonts` and loaded them with `rootBundle`; offline export no longer depends on a CDN | `lib/features/admin/presentation/cohort_status_report_screen.dart`, `pubspec.yaml`, `assets/fonts/*` |
| F7 | Central schedule preview showed weekday/time but saved every lecture at the same fabricated "tomorrow 08:00" slot; raw errors leaked to the snackbar | Persists each slot's real weekday/start/end for the upcoming academic week, sanitizes errors, and disables saving while conflicts are present | `lib/features/admin/presentation/admin_central_scheduling_screen.dart` |
| F8 | No drag-and-drop rescheduling surface despite an existing provider method | Lecture cards are long-press draggable onto weekday targets; dropping calls the conflict-checked `/lectures/:id/reschedule` endpoint and reports the real result | `lib/features/admin/presentation/faculty_lectures_screen.dart` |
| F9 | One remaining screen interpolated a raw backend error into a snackbar | Uses the shared `sanitizeApiError` helper with a user-facing fallback | `lib/features/faculty/presentation/faculty_course_details_screen.dart` |

## 4. Verification evidence

All commands were run from `apps/backend` or `apps/mobile`.

### Backend

```text
npm run build
BUILD_EXIT=0
```

```text
npx jest --runInBand        # equivalent to `npm test`, whose script is `jest`
Test Suites: 10 skipped, 47 passed, 47 of 57 total
Tests:       37 skipped, 429 passed, 466 total
Snapshots:   0 total
TEST_EXIT=0
```

Focused evidence collected during the pass:

- `src/modules/lecture/lecture.service.spec.ts`: 12/12 passed, including the new batch-conflict and partial-overlap/room tests.
- `src/main.hardening.spec.ts` + `src/core/validation/safe-https-url.validator.spec.ts` + `src/modules/auth/dto/input-validation.hardening.spec.ts`: rerun together, `3` suites / `14` tests passed, including the DTO-binding case for `CreateLectureDto` and `UpdateMeetingDto`.
- The full suite above is the authoritative final result.

### Flutter

```text
flutter analyze --no-pub
No issues found! (final run after the last source change)
```

```text
flutter test --no-pub
00:13 +64: All tests passed!
```

### Evidence classification

- **Source-verified:** every file listed in §3 contains the described change.
- **Test-verified:** backend build, 466 backend tests, Flutter analyze, 64 Flutter tests.
- **Locally runtime-verified:** none beyond the automated test harness. No server was started against a real database, SMTP, OmniRoute, OAuth, or object storage.
- **Externally verified:** none.
- **Unverified:** all production infrastructure and third-party integrations listed in §6.

## 5. F-12 schema verification status — BLOCKED

F-12 was **not executed**. The existing block remains:

1. `apps/backend/scripts/f12-protected-manifest.json` expects different hashes for `auth.service.ts` (`eb78f4da…d8bcc5b`) and `users.controller.ts` (`a77f1529…d7968859`) than the current files (`a80760cb34d681fdd5286fc2a1fb7985799f1787c30c457c5b34afcc6be06652` and `363ec06631f846022e6e37ef51105c01d7ae2ca6b8792af131c8ef0624e0436b`) or any reachable history.
2. Docker executable/context selection is ambiguous and has not been confirmed by the owner.

Required before any F-12 run:

- Owner-approved reconciliation of the manifest with the actual protected sources (never edit the manifest just to make hashes pass).
- Explicit trusted Docker executable and context selection, documented and reproducible.
- A clean protected-hash comparison captured immediately before the run.

`--cleanup-stale` must not be used while drift remains.

## 6. Unresolved risks, external dependencies, and owner decisions

### Production infrastructure and integrations (externally unverified)

- PostgreSQL migration state, runtime schema, and pgvector behavior.
- OmniRoute live gateway, configured model identifiers, quotas, latency, and failure behavior.
- Resend/SMTP real delivery, bounce handling, and idempotency.
- Google OAuth client configuration and redirect URIs.
- Cloudflare R2 / AWS S3 ACLs, CORS, signed URLs, and object lifecycle.
- TLS termination, reverse-proxy hop count, CORS origin list, and HSTS at ingress.
- Backup/restore and disaster recovery.
- Load, soak, and concurrency testing.
- Production secret provisioning (`JWT_SECRET`, `LOGIN_EVENT_HASH_SECRET`, `CREDENTIAL_EMAIL_ENCRYPTION_KEY`, `UPLOAD_URL_ALLOWED_HOSTS`).

### Code/product gaps still open

- **BK-02 — public registration email enumeration:** `POST /auth/register/institution` returns a distinct 409 before OTP proof, revealing whether an admin email exists. A correct fix needs an atomic uniqueness check after OTP verification and a generic accepted response; this changes the registration contract and requires owner approval. `auth.service.ts` was not modified.
- **Institution-admin student PII:** `getStudents` still returns student name, email, and enrollment details. Restricting or masking this is a product/privacy decision that must be approved before changing the institution workflow.
- **GPA calculation policy and role-matrix policy:** unchanged; owner decision required.
- **Drag-and-drop scheduling UI:** weekday drag targets now move an existing lecture through the conflict-checked reschedule endpoint. The institution central scheduler is still a generate/table/save flow without a time-grid drag surface; dragging into a specific hour is not implemented.
- **Real QR camera scanning:** the app documents manual token entry and no longer shows a fake camera preview. Adding camera scanning requires a scanner dependency, platform permissions, and a physical-device acceptance test.

### Deployment conditions for a future GO

1. Resolve the F-12 protected-hash governance block and run F-12 with owner-approved Docker selection.
2. Execute the external integration acceptance checklist in a non-production environment.
3. Provide documented owner decisions for the privacy/product items above.
4. Re-run `npm run build`, `npm test`, `flutter analyze`, and `flutter test` on the final commit.
5. Obtain a signed production configuration review (secrets, proxy hops, CORS, TLS, Swagger-off).

## 7. Final workspace record

Recorded after this document was created (see the repository for live values):

- Branch and HEAD unchanged: `feature/institution-account-flow` / `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`.
- Final porcelain: `259` entries, `0` staged, `179` modified, `80` untracked entries (`90` expanded files).
- No staged changes, commits, stashes, resets, clean operations, or branch switches.
- Pre-existing modified and untracked user work was preserved.
- New untracked artifacts from this pass are limited to the validator, the added regression specs, the bundled font files with their OFL license, and this assessment.
- `apps/backend/.env` was never read, printed, or modified.

---

## 8. Phase-1 addendum (2026-11-30) — unverified-item investigation

Full evidence: `docs/PHASE1_VERIFICATION_MATRIX_20261130.md`. Phase 1 was **read-only**; nothing in §1–§7 changed; no fix applied.

### 8.1 Updated readiness verdict

| Scope | Verdict (Phase-1 update) | Rationale |
| --- | --- | --- |
| Production deployment | **NO-GO** (unchanged) | All external acceptance in §6 remains unverified; F-12 still blocked; one confirmed Low defect + protected confirmed defects + owner-decision blockers. |
| Controlled staging / UAT | **CONDITIONAL GO** (unchanged) | Code-level + test evidence stands; conditions §6 + Phase-1 §5 order; staging still needs disposable DB/provider/sandbox. |
| Irreversible privacy/product changes | **BLOCKED** (unchanged) | BK-02, institution-admin PII, GPA, role matrix require documented owner approval; protected files. |

### 8.2 Classification summary (Phase 1)

- **CONFIRMED DEFECT:** PD-01 `sendOtpEmail` unescaped `userName` HTML injection (Low); **BK-02** `POST /auth/register/institution` 409-before-OTP admin-email enumeration (Medium, protected); **BK-02′** `POST /auth/register/student` 409-before-OTP enumeration (Low/Medium, protected).
- **CONFIGURATION ISSUE:** production secrets/proxy/CORS/`TRUST_PROXY_HOPS`/`CORS_ORIGINS` provisioning unverified (`.env` unreadable by policy); **F-12** protected-hash drift + Docker selection. (Code-side fail-fast is `VERIFIED`.)
- **EXTERNAL DEPENDENCY:** live OmniRoute/Gemini inference; real Resend/SMTP + bounce; Google Console; R2/S3 ACL/signed-URL/lifecycle (app uses external HTTPS URLs, no S3 SDK); TLS/reverse-proxy/HSTS at ingress; disposable-PostgreSQL runtime/migration state; backup/restore rehearsal; measured load capacity; dependency audit; log sink; process supervision.
- **TEST NOT EXECUTED:** disposable-DB migration/schema-sync + OTP/tenancy concurrency; F-12; backup restore; `npm audit`; live provider; load/soak; DB-integration suites (skipped without `TEST_DATABASE_URL`); QR physical-device; cross-version client contract.
- **POTENTIAL RISK:** Google `role`/"create-account" doc mismatch; no external object ACL + app-only URLs; unsized Prisma pool; optional URL allowlist + literal-only host checks; raw-`$queryRaw` tenant-predicate discipline; AI output relies on provider honesty + unbounded `recommendation`; no log scrubber; **pgvector `vector` created but unused / "semantic search"=trigram**; stale `Gemini 3.3`; stale README claims; strict `forbidNonWhitelisted` client contract.
- **VERIFIED — NOT A DEFECT:** OmniRoute model mapping + no-fallback + 60s/no-retry/manual-redirect + sanitized errors + degradation contracts; Resend config + single-POST + idempotency + typed outcomes + no retry + durable OTP fencing + no secret logging; OTP lifecycle/concurrency (code); Google ID-token verification + audience + `email_verified` + no tokeninfo + linking + sanitization; production TLS/HSTS/CORS-allowlist/Swagger-off/fail-fast + header hardening (code); tenant isolation (code+tests); upload access controls; AI sanitization/prompt-injection framing; URL/SSRF validation; strict DTO + client compatibility; health/readiness semantics; graceful shutdown hooks; env fail-fast; no secrets logged; app uses no S3 SDK; avatar hardening; migration/`verify-schema-sync` **tooling** (not runtime state).
- **OWNER DECISION REQUIRED:** BK-02; BK-02′; institution-admin PII; GPA; role matrix; Google signup semantics; R2/S3 policy; pgvector-vs-trigram; F-12 governance; backup RPO/RTO; paid/external authorization; PD-01 approval; stale-doc corrections.

### 8.3 Phase-1 confirmed-defect remediation order (recommended; not executed)

1. Owner policy resolution (8.2) incl. protected-file governance.
2. **PD-01** escape `userName` + test (Low, not protected).
3. **BK-02/+′** post-proof uniqueness + generic response + tests (after protected-file + owner approval).
4. Disposable external acceptance (§3 E1–E10) + F-12 (blocked) in later phases.
5. Re-run `npm run build`, `npm test`, `flutter analyze`, `flutter test` on final commit.

### 8.4 Phase-1 protections re-confirmed

`.env` never read; no secrets exposed; no protected/manifest change; no stage/commit/reset/clean/stash/checkout/restore/rebase/cherry-pick; no branch switch; no DB/prod/shared access; no migration; no Docker mutation; no paid external call; no DNS/TLS change; no secret rotation; no F-12; no QR camera; no hour-level scheduling. Baseline porcelain `259`, staged `0`, protected hashes unchanged. Only additive docs: this addendum + `docs/PHASE1_VERIFICATION_MATRIX_20261130.md`.
