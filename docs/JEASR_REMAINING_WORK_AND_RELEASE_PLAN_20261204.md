# JEASR — Remaining Work and Release Plan

Audit date: 2026-12-04  
Current decision: **NOT_READY_FOR_PRODUCTION**  
This is a plan only. No remediation or production operation was performed.

## Exit criteria

Do not release until every P0 gate below is accepted with evidence. A source fix or mock test alone does not close a PostgreSQL, provider, device, infrastructure, or production-like criterion.

## Prioritized work

Effort ranges are engineering estimates for planning, not commitments. They exclude approval lead time and infrastructure provisioning.

| Order / task | Priority | Dependencies | Scope and owner | Acceptance criteria | Required tests/evidence | Estimate | Local vs external |
|---|---|---|---|---|---|---:|---|
| 1. Make rescheduling concurrency-safe | P0 release blocker | Scheduling owner chooses conflict invariant; isolated PostgreSQL available | Backend scheduling; DB/BE owner. Current check-then-update at `apps/backend/src/modules/lecture/lecture.service.ts:782-839`. | Simultaneous overlapping reschedules result in at most one commit; loser gets a stable conflict response; no lost update; tenant and faculty/room ownership retained. | Deterministic unit tests plus two-connection PostgreSQL concurrency test, retry/deadlock behavior, cross-tenant negative test. | 2–5 engineer-days | Code/test local; real race evidence requires disposable PostgreSQL.
| 2. Complete schema/migration acceptance | P0 release blocker | DBA-approved disposable PostgreSQL; ordered migration set; R23 additive schema authorization remains separate and must be preserved | Database/BE owner. | Fresh database replay and supported upgrade path both succeed; schema sync and migration status clean; R23/R25 models/indexes/FKs match; no destructive migration or personal-email uniqueness; backup before any later production migration. | `prisma validate` (already passed here), clean/upgrade migration replay, DB-gated suites, transaction/unique/CAS tests. | 1–3 engineer-days plus DBA time | Schema source can be reviewed locally; apply only to disposable DB, never production as part of this plan.
| 3. Complete mobile regression and close FC-02 | P0 release gate | Approved normal-integrity PowerShell access to SDK A cache; existing lockfile preserved; no dependency resolution | Mobile owner. | FC-02 focused widget test and `flutter analyze --no-pub` both exit 0 using `C:\flutter_suers\flutter`; run active student/faculty/institution test suites as agreed; no lockfile changes. | Capture exact command/output/exit; contract tests for authorized identity, back navigation, loading/error/missing profile. Then run all app tests/analyzers with the same package-config SDK. | 0.5–2 engineer-days, environment dependent | Test/source evidence local; current Codex low-integrity shell cannot perform Flutter startup. Use only an already approved execution context.
| 4. Establish production deployment and rollback controls | P0 release gate | Owner selects hosting and approves responsibility matrix | Platform/operations owner. | Reproducible production build/release procedure; secret provisioning without repo values; TLS/proxy/CORS validated; readiness/liveness wired; Swagger inaccessible in production; process supervision; migration gate; rollback steps documented and rehearsed. | Staging deployment, config review, health failure/recovery, graceful shutdown, rollback rehearsal. | 3–8 engineer-days | Requires external hosting/operations access; repository has static CI but no deployment workflow/manifests identified.
| 5. Backup and restore rehearsal | P0 release gate | DBA defines RPO/RTO and separate restore target | DBA/operations owner. | Encrypted off-host backup retained per policy; restore to separate target; app reaches ready; migration ledger and sampled data integrity checked; measured RPO/RTO documented. | Backup hash/manifest, restore rehearsal and recovery checklist. | 1–3 engineer-days plus scheduled rehearsal | Requires approved database and backup infrastructure; not run here.
| 6. Email/OTP/outbox acceptance | P1 before external users | Approved non-production provider account/domain and disposable recipients | Auth/operations owner. | Registration, login OTP, institution email, faculty approval/rejection/reapplication, and credential delivery land correctly; failure, bounce, retry, unknown outcome and deduplication are visible/recoverable; secrets/OTP/password are absent from logs/outbox payloads. | Mock tests plus sandbox provider acceptance; verify idempotency key behavior and failure recovery; no real user data. | 2–5 engineer-days plus provider setup | Adapters/tests local; delivery/bounce acceptance requires sandbox provider.
| 7. Define and verify file/storage lifecycle | P1 before document/recording reliance | Product selects object store, access model, retention/deletion | Documents/platform owner. | File bytes durable across process restart; private tenant-scoped access; validated content/size; safe download; delete/retention cleans metadata and objects; no untrusted arbitrary URL trust. | Mock storage contract, isolated bucket ACL/signed URL/deletion tests, restart check. | 3–7 engineer-days | Requires external storage sandbox for durability/ACL; source currently emphasizes URLs/metadata rather than a complete object lifecycle.
| 8. Run security and privacy acceptance | P1 before production | Approved role/data matrix; disposable multi-tenant dataset; protected-file governance respected | Security/product/privacy owner. | Every ID-taking endpoint has positive/negative role and tenant tests; no BOLA/IDOR; PII allowlists and pagination meet approved purpose; registration response/recovery is non-enumerating; secrets/log handling reviewed. | Endpoint-to-ID matrix, two-tenant tests, DTO tests, safe abuse/rate-limit tests, dependency scan/SBOM. | 3–8 engineer-days | Source/test work local; isolated DB and security owner review required. Do not edit protected files without separate authorized scope.
| 9. Resolve approved requirement gaps | P1/P2 by product decision | Product owner decisions for schedule windows/time zone, room/cohort conflicts, TA permissions, GPA, offline attendance, notifications, Graph, audit browsing | Product, mobile and backend owners. | Each approved capability has an acceptance statement, reachable role-appropriate UI/API, tenant/permission checks, durable state where required, and positive/negative tests. | Per-feature tests plus DB/device/provider as applicable. | 2–15+ engineer-days each; scope dependent | Mix of local implementation and external decisions/providers. Do not silently interpret policy.
| 10. Capacity and resilience validation | P1 before stated scale claims | SLOs, representative data, isolated staging and monitoring | Platform/BE owner. | Measured throughput/error/latency/resource use meets declared SLO for initial 10k and target concurrency scenarios; attendance spikes and outbox backlog recover; limits/pool/quotas are sized. | Load/soak, concurrency, failure injection and recovery report. | 3–7 engineer-days plus runtime | Requires isolated staging and monitoring. Do not claim 20,000 concurrent users without measured evidence.
| 11. Final release candidate verification | P0 immediately before release | Tasks 1–10 accepted; immutable candidate commit/artifact selected | Release owner | Candidate SHA receives full backend tests/build, all Flutter analysis/tests, migration rehearsal, dependency scan, config/security review, provider acceptance, and rollback sign-off; no unreviewed dirty changes. | CI evidence tied to exact SHA; deployment smoke test and owner sign-off. | 1–3 engineer-days | Requires CI, staging and release access. The current worktree is intentionally dirty; this audit did not stage or commit it.

## Explicit functional gaps and acceptance decisions

These findings extend beyond the 72-row baseline and must not be hidden by its feature count:

- Institution-configurable schedule availability and robust timezone/DST behavior.
- Room/hall identity, building/floor/capacity/equipment and suitability validation.
- Student/cohort conflict enforcement, in addition to faculty/room overlap.
- Durable offline attendance queue and reconciliation state.
- Durable file/recording bytes, access control, retention and deletion lifecycle.
- Microsoft Graph/Teams provisioning and attendance evidence lifecycle; current meeting/provider URL metadata is not equivalent.
- Lecturer/TA distinctions and lecturer-controlled TA assignment, after role policy approval.
- Student/faculty/admin notification inbox and read state, distinct from email outbox delivery.
- Institution audit log browsing and approved retention/access policy.
- GPA scale, weighting, and cumulative/historical import rules.
- Google account linking versus account-creation contract and console configuration.
- Accessibility acceptance criteria/manual review for target platforms.

The 35 approved-requirement entries in the older inventory overlap the numbered features. They are not additive counts. Product must approve scope and a denominator before any completeness percentage is meaningful.

## Evidence gates before changing status

- A source diff is not a passing test.
- A mock test is not PostgreSQL isolation or provider delivery.
- Prisma validation checks schema syntax, not migration state or live database compatibility.
- Backend Jest success is not Flutter verification or end-to-end reliability.
- FC-01 user-reported Flutter success does not close FC-02.
- No production readiness percentage is assigned until required capabilities and verification categories have defined denominators and acceptance owners.

## Work deliberately not performed

No source fixes, tests edits, schema/migration edits, migration application, dependency changes, SDK/ACL operations, live provider/database calls, deployment, staging, commit, or destructive Git operation was performed. Existing R23/R24/R25/FC-01 work remains preserved; FC-02 remains partial.
