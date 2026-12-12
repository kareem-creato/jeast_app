# JEASR — Security and Release Blockers

Audit date: 2026-12-04  
Scope: defensive source review and current backend test/schema checks; no live system or production access.

## Summary

**Release decision: `NOT_READY_FOR_PRODUCTION`.** The highest-confidence open code defect is a schedule integrity race. Several medium-severity release blockers are verification/operations gaps, not proven vulnerabilities. No complete penetration test, exhaustive endpoint-by-endpoint BOLA/IDOR review, real PostgreSQL test, device test, provider test, or production deployment exercise was performed.

Severity counts in this register: **0 Critical; 1 High; 7 Medium; 1 Low.** The count includes confirmed defects and release-assurance blockers. The seven Medium entries are not seven confirmed security vulnerabilities.

## Findings

### PRA-DATA-01 — Concurrent reschedules can persist overlapping schedules

- **Severity:** High — data integrity; release blocker.
- **Classification:** Confirmed source defect; concurrent runtime outcome not executed.
- **Affected app/role:** Faculty and institution scheduling; authorized staff/administrator.
- **Affected path:** `apps/backend/src/modules/lecture/lecture.service.ts:782-839`, `rescheduleLecture`.
- **Precondition:** Two authorized requests concurrently reschedule different lectures into an overlapping faculty or room time window.
- **Technical root cause:** The service loads the lecture, calls `assertNoScheduleConflicts`, then calls `lecture.update` as a separate operation. The check and write are not enclosed in an atomic serialization protocol in this method. Two requests can both check before either writes. No database exclusion constraint or verified serializable/locking behavior is established by this audit.
- **Impact:** Conflicting room/faculty assignments can be accepted under concurrent use despite sequential conflict checks.
- **Evidence:** Current source check/read/write order at `lecture.service.ts:782-839`; existing schedule logic and unit tests are not real concurrent PostgreSQL evidence. The full backend suite passed in this audit, but it does not establish a database race test.
- **Safe reproduction:** In a disposable local PostgreSQL database, synchronize two concurrent reschedule requests after both conflict reads and before writes; assert at most one overlapping write commits. Do not run against shared/production data.
- **Recommended remediation:** Define the scheduling consistency invariant, then use an approved database-safe protocol (for example, serializable transaction with retry or scoped advisory lock plus recheck and write). Add concurrent PostgreSQL regression tests. Do not rely on client-side checks.
- **Dependencies:** Scheduling owner policy; disposable PostgreSQL; migration only if the chosen database constraint requires one.
- **Release blocker:** Yes.

### PRA-SEC-01 — Cross-tenant and resource-ID authorization not exhaustively established

- **Severity:** Medium — release assurance blocker, not a confirmed exploit.
- **Classification:** NOT_VERIFIABLE for the whole application.
- **Affected components:** All endpoints accepting IDs for institutions, users, courses, lectures, attendance, assessments, documents, and knowledge records.
- **Evidence:** Tenant context/Prisma enforcement, JWT/role guards, and service-level ownership checks are present in source and historical tests. The existing functional inventory and prior deployment audit identify raw-query escape hatches that require predicate discipline. This audit did not execute systematic two-tenant BOLA probes against an isolated database.
- **Impact if a gap exists:** Cross-institution data read/write or unauthorized resource mutation.
- **Safe reproduction:** Use two disposable institutions and users; for every ID-taking endpoint, substitute the other tenant’s IDs and assert deny/no side effect; include raw SQL paths.
- **Recommended remediation:** Build an endpoint/ID matrix, retain negative authorization tests, and execute it against isolated PostgreSQL before production.
- **Release blocker:** Yes, pending verification; no vulnerability is asserted by this entry.

### PRA-SEC-02 — Institution-admin student PII policy remains unresolved

- **Severity:** Medium — privacy/product decision and release blocker.
- **Classification:** Source behavior exists; policy acceptance NOT_VERIFIABLE.
- **Affected path:** `apps/backend/src/modules/institution-admin/institution-admin.service.ts:675-719` (`getStudents`); `apps/backend/src/modules/institution-admin/institution-admin.controller.ts:389-404` (endpoint). The service filters by authenticated administrator `institutionId` and selects student name, personal email, status, enrollment/course details; no pagination is visible in this method.
- **Evidence:** Current source shows the tenant filter and response allowlist. Prior source audit records this PII exposure. This task did not change behavior or make a privacy minimization decision. Authentication/tenant scoping does not decide whether each field is necessary for the admin role; an unbounded list may also increase exposure and load.
- **Impact:** Personal data may be broader than the approved role purpose if policy requires minimization.
- **Safe reproduction:** Compare response fields to an owner-approved role/data matrix in a disposable tenant fixture.
- **Recommended remediation:** Approve field-level purpose, pagination and retention policy; then test allowlisted response fields and tenant scope.
- **Release blocker:** Yes until product/privacy owner acceptance.

### PRA-DB-01 — Runtime database and migration state is unknown

- **Severity:** Medium — release blocker.
- **Classification:** NOT_VERIFIABLE.
- **Affected components:** Prisma/PostgreSQL, all persisted journeys, including R23/R25 additive migrations.
- **Evidence:** `apps/backend/prisma/schema.prisma` validates successfully. R23/R25 migration files exist in the working tree. No database connection, `migrate status`, migration application, clean-database replay, schema drift check, foreign-key check, or transaction/concurrency run occurred in this audit. The R23 development migration was not applied.
- **Impact:** Deployed schema may not match generated client/source; transaction and constraint assumptions may fail operationally.
- **Safe reproduction:** Apply the complete ordered migration set only to a disposable isolated PostgreSQL instance, run schema sync/status and DB-gated tests, and preserve logs without credentials.
- **Recommended remediation:** DBA-reviewed migration plan and clean/upgrade-path rehearsal; separately test concurrent account/schedule/outbox operations.
- **Release blocker:** Yes.

### PRA-TEST-01 — Flutter verification is incomplete for FC-02 and current mobile tree

- **Severity:** Medium — release assurance blocker.
- **Classification:** NOT_VERIFIABLE in this execution environment.
- **Affected paths:** `apps/mobile/test/institution_settings_fc02_test.dart`; institution screen/router and shared app shell.
- **Evidence:** FC-02 reports backend identity endpoint tests/build passing. Flutter test/analyzer stalls before tool startup because the approved SDK A bootstrap lock is inaccessible to the current Low Mandatory Level process. The restriction was not bypassed. The current audit did not invoke Flutter. FC-01 has earlier user-reported Flutter 3.41.7 test (2 passed) and analyzer (exit 0), but this does not verify FC-02 or all three app experiences.
- **Impact:** Client routing, state/error rendering, and frontend/backend contract remain unverified for the current mobile tree.
- **Safe reproduction:** In an already approved normal-integrity Windows PowerShell context, invoke SDK A by absolute path with `--no-pub`, serially; capture output/exit codes. Do not alter ACLs or lock files.
- **Recommended remediation:** Complete FC-02 focused test and analyzer; then run active student/faculty/institution suites against the approved lock without dependency resolution.
- **Release blocker:** Yes.

### PRA-EXT-01 — Provider and storage acceptance is not verified

- **Severity:** Medium — release blocker.
- **Classification:** SOURCE_VERIFIED for adapters/contracts where recorded; real-provider behavior NOT_VERIFIABLE.
- **Affected dependencies:** Resend/SMTP email and OTP; OmniRoute AI; Google OAuth Console; Microsoft Graph/Teams; external file/object storage; PDF/device-specific operations.
- **Evidence:** Backend mock tests exercise provider success/failure branches. Faculty lifecycle uses a durable outbox and stable idempotency keys in source. Teams functionality is represented by meeting/provider URL metadata in the audited flow; no complete Graph meeting/attendance lifecycle was identified. File upload paths record metadata/URLs; durable byte storage, object ACL, retention, and deletion lifecycle are not established. No live calls were made.
- **Impact:** OTP/credential/approval notification delivery, AI responses, OAuth redirects, meeting lifecycle, and uploaded-file persistence may differ from mocks/source assumptions.
- **Safe reproduction:** Sandbox/test-domain and isolated provider accounts only; private disposable bucket; no production recipients or paid calls without separate authorization.
- **Recommended remediation:** Provider-by-provider contract, failure, retry, idempotency, bounce, permission, ACL, and deletion acceptance checklist in non-production.
- **Release blocker:** Yes.

### PRA-OPS-01 — Production deployment and recovery controls are not demonstrated

- **Severity:** Medium — release blocker.
- **Classification:** NOT_VERIFIABLE.
- **Affected components:** Deployment, TLS/reverse proxy, secrets, supervision, logs/metrics, backup/restore, rollback.
- **Evidence:** `.github/workflows/ci.yml` is a static build/test workflow, not a deployment workflow. A bounded repository scan found no Docker/Compose, hosting, reverse-proxy, Terraform, Kubernetes, or rollback manifests. Backend source has production fail-fast checks, allowlist CORS, proxy configuration, Swagger-off, health/readiness and shutdown hooks, but no evidence proves the external values or ingress. No backup/restore or rollback exercise was run.
- **Impact:** Safe startup, recovery from outage, data recovery, operational visibility, and rollback cannot be assured.
- **Safe reproduction:** Signed staging configuration review; disposable backup and restore to a separate database; readiness and controlled restart checks.
- **Recommended remediation:** Select/approve target infrastructure; document environment contract, health routing, process supervision, alerting, backup retention/RPO/RTO, restore and rollback.
- **Release blocker:** Yes.

### PRA-OPS-02 — Capacity and dependency security are unmeasured

- **Severity:** Medium — release blocker for stated scale target.
- **Classification:** NOT_VERIFIABLE.
- **Affected areas:** 10,000 initial students; 20,000+ concurrent-account target; attendance bursts; schedule writes; AI quota; large documents.
- **Evidence:** No load/soak test or resource telemetry was run. The repo has no recorded dependency vulnerability scan/SBOM result. The 505 passing Jest tests are not load or dependency-security evidence.
- **Impact:** Pool exhaustion, latency/error spikes, queue backlog, cost/quota overruns, or known dependency vulnerabilities cannot be ruled out.
- **Safe reproduction:** Authorized isolated environment with representative data; establish SLOs and run controlled load/soak; generate SBOM and vulnerability report without exposing secrets.
- **Recommended remediation:** Capacity plan, Prisma pool sizing, rate-limit/queue tests, dependency scan and remediation policy.
- **Release blocker:** Yes for the stated concurrency target; the target itself is not verified.

### PRA-FUNC-01 — Institution registration duplicate-admin response needs contract review

- **Severity:** Low — user journey/contract concern, not an asserted security vulnerability.
- **Classification:** SOURCE_VERIFIED; UX consequence NOT_VERIFIABLE.
- **Affected path:** `apps/backend/src/modules/auth/auth.service.ts:702-721`.
- **Evidence:** For an already registered administrator email, the service returns the generic “if valid, a code will be sent” response before starting a new send. This is intentional anti-enumeration behavior; the existing account is expected to use its separate OTP resend/recovery path. The Flutter navigation/recovery experience for this exact branch was not executed in this audit.
- **Impact:** A user may interpret the generic response as a new email being sent when this branch itself queues none; recovery may be confusing if the UI does not route them to the existing-account flow.
- **Safe reproduction:** Mock existing-admin and new-admin registration cases; assert same public response shape and assert the existing-account screen provides an explicit resend/login recovery path.
- **Recommended remediation:** Confirm product contract and test the generic response plus recovery UX without revealing account existence.
- **Release blocker:** No by itself; include in registration acceptance.

## Controls rechecked and not reported as open defects

- **Student personal-email uniqueness:** `User.email` is `String` with `@@index([email])`, not `@unique`; unique constraints apply to account identifiers such as `accountCode`, `institutionalEmail`, and scoped username. Shared personal-email behavior is preserved (`schema.prisma:219-281`). No uniqueness change was made.
- **Institution registration email response:** Current `registerInstitution` has a generic pre-proof response for an existing admin (`auth.service.ts:702-721`); the former BK-02 distinct pre-OTP 409 finding is not repeated as an open current-source vulnerability. Timing/channel equivalence has not been measured.
- **Student shared email:** `registerStudent` does not pre-reject a personal email collision; comments identify account identity as generated account/user ID rather than email (`auth.service.ts:1265-1320`).
- **OTP email HTML:** `sendOtpEmail` escapes `userName` with `escapeHtml` (`email.service.ts:25-37, 98-112`); prior PD-01 issue is corrected in current source.
- **R25 faculty decision:** source transaction checks a pending request, conditionally transitions status, increments tokenVersion, creates audit record and outbox event in transaction scope (`institution-admin.service.ts:155-405`). Mock suite passed; actual PostgreSQL atomicity/isolation and provider idempotency remain unverified.
- **Health/security boot controls:** `main.ts` production fail-fast checks, CORS allowlist, Swagger disabled in production, shutdown hooks; `app.controller.ts` reports readiness only after DB probe. Configuration and infrastructure behavior remain external.

## Scope limits

This is not a penetration test, legal/privacy review, exhaustive source proof for every endpoint, dependency audit, or production-configuration review. No secrets were read or included. No live DB, migration, provider, device, deployment, or load environment was used. Findings are limited to the evidence stated above.
