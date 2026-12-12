# JEASR Functional Completion & Deployment Roadmap

Date: 2026-12-03  
Repository: `C:\jeasr_App\jeasr`  
Purpose: dependency-ordered remediation plan; source implementation, automated verification, runtime, database, provider, device and production evidence are tracked separately.

## Governance and evidence rules

- Preserve the 72 function identities and all approved requirements. Closed R23, R24 and R25 remain closed.
- Every classification below is the audit's primary classification. Source presence does not equal runtime proof or completion.
- No production readiness claim follows from build/unit tests alone. Each release gate requires its own evidence.
- All likely file references below are investigation targets, not permission to edit protected or out-of-scope files. Each task must re-check current diffs before changes.
- `pubspec.lock` is protected from dependency resolution in this workstream; its observed SHA-256 at baseline is `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`.
## 3. Functional inventory and navigation

Percent format is completion/accessibility. Every row has one primary status: ACCESSIBLE, PARTIALLY_ACCESSIBLE, HIDDEN, DEEP_LINK_ONLY, ROLE_BLOCKED, DISCONNECTED, DEAD_END, BACKEND_ONLY, FRONTEND_ONLY, or NOT_IMPLEMENTED. "Accessible by source" in earlier wording is an evidence qualifier only, not a separate classification. All entries are SOURCE_VERIFIED; test execution is NOT_VERIFIED.

| # | Function / role | Actual path and integration evidence | Completion/access | Status; confidence |
|---:|---|---|---:|---|
| 1 | Student self-registration and academic selection / student | /student-register → form/OTP; auth register student, institutions, registration metadata, verify/resend; AuthService → User, account code, OTP | 79/90 | PARTIALLY_ACCESSIBLE; medium |
| 2 | Faculty first registration / faculty | /faculty-register → submit; POST auth/register/faculty; AuthService transaction → User, AccountCode, FacultyJoinRequest, NotificationOutbox; auth.service.ts:961-1094 | 88/90 | ACCESSIBLE; medium |
| 3 | Faculty reapplication / faculty | /faculty-register?mode=reapply; same User.id, new request/outbox; auth.service.ts:1101-1255 | 86/90 | ACCESSIBLE; medium |
| 4 | Institution registration and email verification / applicant | /institution-register → register/verify OTP; AuthService → Institution/User/OTP challenge | 77/90 | PARTIALLY_ACCESSIBLE; medium |
| 5 | Login, including institution admin login / all roles | role login screen → auth/login or auth/login/admin → AuthService/User/LoginEvent | 90/95 | ACCESSIBLE; medium |
| 6 | Login OTP verify/resend / all roles | login → /login-otp → verify/resend; AuthController/OtpLoginService/AuthOtpChallenge | 86/95 | PARTIALLY_ACCESSIBLE; medium |
| 7 | Logout / all roles | settings/profile → AuthProvider/secure storage; no dedicated server logout endpoint identified | 57/90 | PARTIALLY_ACCESSIBLE; medium |
| 8 | Session restore and role redirect / all roles | app startup → splash → secure storage/auth state → app router; /auth/me available | 79/90 | ACCESSIBLE; medium |
| 9 | Password change and forced change / all roles | router redirect → /change-password → POST auth/change-password; User tokenVersion | 86/90 | ACCESSIBLE; medium |
| 10 | Primary email verification / authenticated user | profile/settings action where exposed → auth/email send/verify OTP; User email fields | 68/55 | PARTIALLY_ACCESSIBLE; medium |
| 11 | Institutional email linking/verification / user | auth/email/institutional endpoints; no active UI entry confirmed | 50/0 | BACKEND_ONLY; medium |
| 12 | Organization email linking/verification / user | auth/email/organization endpoints; no active UI entry confirmed | 50/0 | BACKEND_ONLY; medium |
| 13 | Trusted device list/revoke / user | auth/trusted-devices endpoints; no active UI entry confirmed; TrustedDevice | 50/0 | BACKEND_ONLY; medium |
| 14 | Google sign-in/link/unlink / all roles | login Google action; auth/google and link/unlink; User.googleId; service is linked-identity behavior | 63/75 | PARTIALLY_ACCESSIBLE; medium |
| 15 | Admin activate/deactivate account / admin | /admin-students row actions → institution-admin status endpoint → User.status | 70/70 | PARTIALLY_ACCESSIBLE; medium |
| 16 | Student personal email change and credential resend / admin | /institution-accounts action → R24 service/controller; User + audit + credential job | 86/85 | ACCESSIBLE; provider not verified |
| 17 | Faculty decision transaction, durable audit and outbox / system | admin approve/reject endpoints → institution-admin.service.ts:155-405; pending-state transition, audit, tokenVersion and outbox in transaction | 89/0 | BACKEND_ONLY; medium |
| 18 | Faculty lifecycle email delivery/retry / system | notification outbox worker; notification-outbox.service.ts:28-188; provider acceptance not exercised | 62/0 | BACKEND_ONLY; medium |
| 19 | Faculty account create/import/credential delivery / admin | /institution-accounts → faculty create/import/resend; InstitutionAdmin controller/service → User, AccountCode, CredentialEmailJob | 83/85 | PARTIALLY_ACCESSIBLE; medium |
| 20 | Student home/status / student | /student-home → GET student/status; StudentService and enrollment/grade/attendance | 84/95 | ACCESSIBLE; medium |
| 21 | User profile/avatar / all roles | /profile → GET/PATCH users/profile, avatar POST/DELETE; User/avatar URL | 80/90 | PARTIALLY_ACCESSIBLE; storage not verified |
| 22 | Student course and academic standing / student | /student-home status; student/status → Enrollment/Grade/Course | 78/95 | PARTIALLY_ACCESSIBLE; medium |
| 23 | GPA display / student | student status screen → StudentService grade aggregation; Grade | 71/95 | PARTIALLY_ACCESSIBLE; policy not established |
| 24 | Course/subject discovery / student | status/course panels and academic lists → Course/Enrollment | 72/80 | PARTIALLY_ACCESSIBLE; medium |
| 25 | Assessment retrieval/submission / student | status panel → assessment detail/submit action; assessments routes → Assessment/Submission | 85/80 | ACCESSIBLE; tests not run |
| 26 | Lecture list/detail/schedule / student | /student-lectures → GET lectures and detail → Lecture | 79/90 | ACCESSIBLE; medium |
| 27 | Online lecture meeting link / student | lecture detail join action → meeting URL field; no Graph flow identified | 52/65 | PARTIALLY_ACCESSIBLE; medium |
| 28 | QR/passcode attendance / student | /student-lectures → scanner/manual dialog → challenge/check-in; AttendanceRecord | 86/90 | ACCESSIBLE; physical device not verified |
| 29 | Attendance heartbeat/history / student | lecture/attendance actions → heartbeat and student attendance routes | 74/75 | PARTIALLY_ACCESSIBLE; offline sync absent in inspected path |
| 30 | Learning identity analyze/history / student | /student-learning-identity → analyze/history → snapshot persistence and OmniRoute path | 80/90 | PARTIALLY_ACCESSIBLE; provider unverified |
| 31 | AI chat, sessions, quota, citations / student | /student-ai-assistant → chat/session/quota; AI service, RAG, ChatSession/usage | 83/95 | PARTIALLY_ACCESSIBLE; provider unverified |
| 32 | Discuss selected knowledge chunk / student | search result → AI discuss endpoint → scoped chunk retrieval | 77/75 | PARTIALLY_ACCESSIBLE; medium |
| 33 | Knowledge search / student | /student-knowledge-search → student-search → tenant/course scoped chunks | 80/90 | ACCESSIBLE; DB unverified |
| 34 | Student document upload/manage / student | backend documents create/delete are staff-only; no student upload route | 22/0 | ROLE_BLOCKED; medium |
| 35 | Student in-app notification inbox/read state / student | no list/read endpoint or active screen found | 0/0 | NOT_IMPLEMENTED; medium |
| 36 | Student settings/preferences / student | /settings; shared settings screen; preference persistence not fully evidenced | 48/85 | PARTIALLY_ACCESSIBLE; low |
| 37 | Faculty own application state/rejection reason / faculty | registration returns submission; no self-status screen/route in faculty router | 25/25 | DEAD_END; medium |
| 38 | Faculty dashboard/metrics / faculty | /faculty-home → faculty/dashboard and courses → service/records | 81/90 | ACCESSIBLE; medium |
| 39 | Faculty course list/details / faculty | /faculty-courses → detail → faculty course endpoints and Course | 78/90 | ACCESSIBLE; medium |
| 40 | Multiple lecturer/TA capability permissions / faculty | course detail action where exposed → faculty permissions endpoint → FacultyCourse | 68/60 | PARTIALLY_ACCESSIBLE; medium |
| 41 | Faculty lecture create/edit/delete/status / faculty | /faculty-lectures actions → lecture CRUD/status → Lecture | 85/90 | ACCESSIBLE; medium |
| 42 | Faculty schedule/reschedule / faculty | /faculty-schedule or lecture calendar → PATCH lectures/:id/reschedule; service check then update | 76/85 | PARTIALLY_ACCESSIBLE; concurrent integrity unverified |
| 43 | Faculty attendance mark/roster / faculty | /faculty-lectures actions → attendance mark/list routes → AttendanceRecord | 75/75 | PARTIALLY_ACCESSIBLE; medium |
| 44 | Faculty assessment create/grade / faculty | /faculty-assignments → detail/grade → assessment routes; permission checks; Assessment/Submission | 85/90 | ACCESSIBLE; medium |
| 45 | Faculty knowledge search / faculty | /faculty-knowledge-search or faculty alias → faculty-scoped search | 75/85 | ACCESSIBLE; medium |
| 46 | Faculty upload/delete course document / faculty | backend documents POST/DELETE permits faculty; no discoverable active upload route/action confirmed | 57/20 | HIDDEN; medium |
| 47 | Recording link registration / faculty | /faculty-lectures recording action → lectures/:id/recording; Lecture URL only | 59/70 | PARTIALLY_ACCESSIBLE; storage unverified |
| 48 | Teams meeting configuration / faculty | lecture meeting action → PATCH meeting; URL/provider fields, no Graph lifecycle | 53/65 | PARTIALLY_ACCESSIBLE; medium |
| 49 | Faculty notification inbox/read state / faculty | no active inbox/list/read API found | 0/0 | NOT_IMPLEMENTED; medium |
| 50 | Faculty AI chat API / faculty | backend chat/stream/quota permits faculty; no faculty AI route | 48/0 | BACKEND_ONLY; medium |
| 51 | Institution identity/settings screen / admin | /institution-settings → display-only InstitutionScreen; back action goes /dashboard | 27/35 | DEAD_END; medium |
| 52 | Academic years CRUD / admin | academic year admin screen/action → academic-years CRUD → AcademicYear | 72/65 | PARTIALLY_ACCESSIBLE; medium |
| 53 | Department CRUD / admin | /admin-departments → departments CRUD → Department | 83/90 | ACCESSIBLE; medium |
| 54 | Academic levels CRUD / admin | /admin-levels → levels CRUD → AcademicLevel | 83/90 | ACCESSIBLE; medium |
| 55 | Course CRUD / admin | /admin-courses → institution-admin courses CRUD → Course | 83/90 | ACCESSIBLE; medium |
| 56 | Student listing/search/filter / admin | /admin-students → institution-admin/students → User/Enrollment | 77/90 | PARTIALLY_ACCESSIBLE; medium |
| 57 | Student account/import creation / admin | /institution-accounts → create/import → User/AccountCode/CredentialEmailJob | 82/85 | PARTIALLY_ACCESSIBLE; delivery unverified |
| 58 | Student status/transfer/enrollments / admin | /admin-students row dialogs → status/transfer/enroll/list → User/Enrollment | 79/85 | ACCESSIBLE; medium |
| 59 | Faculty list/details / admin | /admin-faculty → faculty and details endpoints → User/JoinRequest/assignments | 77/85 | ACCESSIBLE; medium |
| 60 | Approve/reject faculty / admin | pending list → decision dialog → transaction/audit/outbox/tokenVersion | 89/85 | ACCESSIBLE; medium |
| 61 | Faculty academic assignment / admin | /admin-faculty → assignment action → faculty assignments endpoint → join relations | 76/70 | PARTIALLY_ACCESSIBLE; medium |
| 62 | Central generate/save schedule / admin | /central-scheduling → generate then batch save; academicYearId helper applies selected real ID; admin_central_scheduling_screen.dart:62-70, 292-300 | 77/90 | PARTIALLY_ACCESSIBLE; time slots fixed and TZ policy unclear |
| 63 | Schedule conflict detection / admin/faculty | generation/create/reschedule → service comparator checks faculty and room overlaps; lecture.service.ts:365-399,782-839 | 76/85 | PARTIALLY_ACCESSIBLE; cohort and concurrent overlap guarantees not established |
| 64 | Admin attendance oversight / admin | backend attendance list/mark roles include admin; no dedicated active admin UI found | 56/15 | HIDDEN; medium |
| 65 | Cohort report / admin | /cohort-report → report API/service → cohort academic records; PDF client rendering | 77/85 | PARTIALLY_ACCESSIBLE; device/provider not verified |
| 66 | Knowledge PDF upload and scope / admin | /knowledge-upload → upload/scope → KnowledgeDocument/DocumentChunk | 76/90 | PARTIALLY_ACCESSIBLE; source-file byte storage not established |
| 67 | AI quota policy/preview/history/usage / admin | institution-admin AI quota endpoints; no active screen/route found | 55/0 | BACKEND_ONLY; medium |
| 68 | Institution audit log browsing / admin | audit writes exist; no listing endpoint/screen found | 48/0 | BACKEND_ONLY; medium |
| 69 | Room/hall management / admin | no Room/Hall model or CRUD path identified; Lecture locationName string | 0/0 | NOT_IMPLEMENTED; medium |
| 70 | Admin notification inbox/manage / admin | outbox is worker delivery only; no admin inbox/read/manage UI | 0/0 | NOT_IMPLEMENTED; medium |
| 71 | Staff knowledge document listing/search / faculty/admin | faculty/admin routes → knowledge documents/search and document records | 73/80 | PARTIALLY_ACCESSIBLE; medium |
| 72 | JWT role/tenant/API validation system / system | guards, tenant context, Prisma extension and validation pipe; institutionId from identity claims | 86/85 | ACCESSIBLE; PostgreSQL isolation not verified |


### Approved requirements coverage matrix

Approval references: docs/TASK_1A_JEASR_ARCHITECTURE_DEPENDENCY_AUDIT_20261201.md sections 5-10; faculty lifecycle decisions in docs/TASK_1D_R25_FACULTY_REGISTRATION_APPROVAL_AUDIT_20261202.md; implementation evidence and limitations in docs/TASK_1D_R25_IMPLEMENTATION_20261202.md. Requirements are not considered implemented merely because a related model or URL exists. TEST SOURCE means a test file exists; no tests were run in this validation.

| Requirement | Rows | Current source evidence | State | Frontend/test/external | Acceptance criterion |
|---|---|---|---|---|---|
| Multiple permitted time windows per weekday | 62 | admin_central_scheduling_screen.dart:189-200 uses fixed slots | PARTIALLY_IMPLEMENTED | screen accessible; no test run | configurable multiple periods per weekday drive generation |
| Institution-configurable weekly availability | 62 | no SchedulingPeriod model identified; fixed UI slots | NOT_IMPLEMENTED | no configuration UI | tenant-scoped periods can be created, edited, disabled, validated |
| Manual/native date-time selection | 41,62 | faculty lecture create flow; admin central scheduling uses period presets; Task 1B documents single-lecture picker | PARTIALLY_IMPLEMENTED | not run here | exact selected date/time reaches API and end is after start |
| Room identity/building/floor/capacity/type/equipment | 63,69 | Lecture location string; no Room/Hall model found | NOT_IMPLEMENTED | no room UI/test | tenant-owned room CRUD and suitability validation |
| Faculty conflicts including lecturers and TAs | 63 | lecture.service.ts:365-399 compares facultyId | PARTIALLY_IMPLEMENTED | source only | every assigned participant considered; concurrent overlap rejected |
| Student conflicts by enrollment/cohort/subject | 63 | comparator does not query enrollments/cohorts | NOT_IMPLEMENTED | no test | reject overlap for affected enrolled students under approved rules |
| Room capacity and suitability | 63,69 | no capacity model/validation identified | NOT_IMPLEMENTED | no test | server checks capacity and equipment/type suitability |
| Online versus in-person lectures | 27,47,48,62 | Lecture type/provider/link fields in schema.prisma:689-722 | PARTIALLY_IMPLEMENTED | link UI exists; Graph not verified | distinct rules and authorization for online and physical sessions |
| Server-authoritative concurrency-safe scheduling | 42,63 | lecture.service.ts:782-839 reads conflicts before separate update | PARTIALLY_IMPLEMENTED | no PostgreSQL concurrency run | atomic/serialized conflict check and write; concurrent test passes |
| Current-year GPA and cumulative GPA | 23 | student.service aggregation; no distinct current-year/CGPA contract evidenced | PARTIALLY_IMPLEMENTED | displayed aggregate; not tested | separately calculate current-year and cumulative values |
| Institution grading scale and weights | 23,44 | no grading-scale model identified | NOT_IMPLEMENTED | no config screen/test | approved scale and weights applied consistently |
| Historical cumulative GPA import | 19,23,57 | no dedicated historical GPA import path found | NOT_IMPLEMENTED | no UI/test | auditable historical import with provenance and period |
| Forward GPA from recorded grades | 23,25,44 | Grade/Submission sources feed aggregate | PARTIALLY_IMPLEMENTED | source only | finalized persisted grades drive formula under approved policy |
| Same User.id on faculty reapplication | 3,17 | auth.service.ts:1101-1255 operates on existing faculty user | IMPLEMENTED_SOURCE | R25 test source; no run/PG | same identity retained; no duplicate account |
| Preserve application and review history | 3,17,60 | FacultyJoinRequest rows; schema.prisma:514-535 | IMPLEMENTED_SOURCE | admin review UI; no faculty history UI | all requests and decisions retained and visible by authorized role |
| Separate email ownership and approval | 1-4,17 | User emailVerified and account status are separate | IMPLEMENTED_SOURCE | registration UI; provider not verified | verification and approval transition independently |
| Lecturer/TA distinction and permissions | 40,61 | no distinct TA role/model; Task 1A sections 5,9 flag unresolved implementation | NOT_IMPLEMENTED | no TA UI/test | explicit role and permission matrix enforced server-side |
| Multiple lecturers per course | 40,61 | FacultyCourse relation supports multiple faculty-course links | PARTIALLY_IMPLEMENTED | assignment path exists | authorized assignments retained; all participants used for conflicts |
| Lecturer-controlled TA assignment | 40,61 | no TA assignment model/path found | NOT_IMPLEMENTED | none | only authorized lecturer can assign, with tenant scope and audit |
| Platform/link scoped by year/cohort/lecture | 27,48 | Lecture provider/link and academicYearId; no cohort-specific link policy evidenced | PARTIALLY_IMPLEMENTED | link UI; Graph not tested | only eligible cohort/year participants can access meeting |
| In-app join for eligible enrolled students | 27 | lecture detail/link path; enrollment enforcement not end-to-end verified | PARTIALLY_IMPLEMENTED | source only | enrolled student joins; non-enrolled student is denied |
| Teams evidence and multiple intervals | 48,64 | no Graph attendance interval ingestion model/path identified | NOT_IMPLEMENTED | external Graph absent | import auditable identity/time intervals from provider |
| Explicit Teams evidence states | 48,64 | no UNVERIFIED/VERIFIED/REVIEW_REQUIRED/NO_TEAMS_RECORD lifecycle found | NOT_IMPLEMENTED | no UI/test | persist and display explicit evidence state |
| Missing Teams record never auto-absence | 29,64 | no Teams reconciliation path to assess | NOT_VERIFIABLE | requires policy/provider | missing record produces review/no-record, not automatic absence |
| Durable offline attendance and synchronization | 29 | no durable mobile sync queue identified | NOT_IMPLEMENTED | requires device validation | durable pending queue syncs idempotently and exposes reconciliation state |
| Attendance idempotency/reconciliation | 28,29 | unique lecture/student record and server challenge/check-in routes, schema.prisma:586-609 | PARTIALLY_IMPLEMENTED | source/tests exist, not run | retries do not duplicate; conflict/reconciliation is explicit |
| Durable file-byte storage | 46,47,66,71 | upload buffer parsed; metadata/URL persistence; no object lifecycle found | NOT_IMPLEMENTED | storage provider not verified | bytes survive process restart in tenant-owned object storage |
| Tenant-aware file access | 46,66,71 | role and tenant service paths; external object ACL not established | PARTIALLY_IMPLEMENTED | DB/storage not run | every operation verifies tenant, owner and permissions |
| Authorized upload/download/delete | 46,66,71 | documents controller routes and knowledge upload exist | PARTIALLY_IMPLEMENTED | KB upload UI; faculty document action hidden | authorized bytes upload/download/delete, with denial tests |
| Retention/deletion lifecycle | 46,47,66 | no storage retention worker/lifecycle identified | NOT_IMPLEMENTED | no test | retention and deletion propagate to stored objects |
| Knowledge scope/retrieval isolation | 33,45,66,71 | KB tenant-scoped routes/search and scope updates | IMPLEMENTED_SOURCE | DB behavior unverified | cross-tenant/scope tests prove no unauthorized retrieval |
| Stable institution identity despite display rename | 51,72 | Institution ID and slug model; no rename lifecycle established | PARTIALLY_IMPLEMENTED | display-only screen; no DB test | stable immutable identity preserves all foreign references on rename |
| Multiple concurrent admin sessions/devices | 13,72 | JWT and TrustedDevice model; no active device UI; tokenVersion is account-wide | PARTIALLY_IMPLEMENTED | no runtime tests | approved concurrent devices work; revoke behavior is explicit |
| Admin-only audited personal email change; shared emails | 16,19,57 | R24 route/service/audit; schema User.email non-unique with index, schema.prisma:219-260 | IMPLEMENTED_SOURCE | R24 tests historical only | tenant admin only, atomic audit/CAS, shared email remains allowed |
| Faculty request idempotency | 2,3 | auth.service.ts:961-1255; unique institution/key in schema.prisma:534 | IMPLEMENTED_SOURCE | test source exists; PG not tested | same key/payload replays; changed payload conflicts; no duplicate under race |


## C. Dependency-ordered remediation phases

### Phase 1 — FC-01 Faculty application status/history and reapplication access — CLOSED
- Entry: approved R25 same-account reapplication, immutable prior applications/reviews, outbox and token-version decisions; current source verified. **Access constraint:** faculty pending/rejected accounts cannot hold/use an ordinary JWT. A narrow, credential-proven, read-only status capability must be designed and tested without granting application privileges before a status page or authenticated endpoint is added.
- Tasks: define restricted status access; expose own records by authenticated/stable account identity and institution; add status/history UI; render timestamps and durable rejection reason; server-derived reapply eligibility; retain same User.id; test isolation, history, pending/rejected/approved states and retry.
- Likely files: `apps/backend/src/modules/faculty/faculty-dashboard.controller.ts`, `faculty-dashboard.service.ts`, a scoped DTO/service only if needed; `apps/backend/src/modules/auth/jwt.strategy.ts` only if separately authorized and strictly necessary; `apps/mobile/lib/apps/faculty/faculty_router.dart`, a new faculty status screen, `faculty_home_dashboard_screen.dart`, auth/API provider only where contract requires; focused backend/mobile tests. No R23/R24 or protected edits.
- Dependencies: access design is a security gate; no schema change anticipated because requests and decision reason audit metadata already exist.
- Acceptance: own records only, same User.id, previous decisions preserved, rejection reason and timestamps shown, reapply only when server permits, pending not duplicated, no privilege escalation.
- Verification: mocked auth/tenant tests, widget/route tests, backend focused tests/build and Flutter analyze/widget tests. PostgreSQL concurrency and live mail remain separate operational evidence.
- Exit: accepted API/UI contract and tests pass; blocked if safe restricted access cannot be established without reopening protected auth work.

### Phase 2 — FC-02 Broken navigation and institution settings dead end — IN PROGRESS
- Entry: phase 1 status route contract stable.
- Source work completed: added an admin-only institution identity entry to the active institutional shell; changed the institution settings back action to the role-home safe fallback; added `GET /institution-admin/identity` with JWT, tenant-scope and ADMIN guards plus database membership verification; switched the screen to that minimal endpoint; added backend and focused Flutter coverage with deterministic mock HTTP.
- Scope notes: legacy dashboard links remain documented as disconnected targets because the legacy dashboard is not the active role-app entry point. Institution name/slug remain display-only because no authorized write API was identified. The existing profile screen already has organization-email OTP controls. The additive `InstitutionAuditLog` schema/migration was authorized, and current R23 source writes its audit atomically; FC-02 does not modify R23 or determine its final verification status.
- Verification: backend focused test (6/6) and institution-admin service regression (3/3) pass; backend build passes. Previous SDK A focused Flutter test and analyzer attempts produced no output and were interrupted. On the 2026-12-04 retry, the current PowerShell identity was Low Mandatory Level; opening the existing `flutter.bat.lock` for write without writing was denied (`0x80070005`). Per safety rules, no Flutter command was run in that retry and no permission workaround was attempted. Flutter test/analyzer results remain unavailable.
- Exit: focused Flutter test and analyzer pass; backend mock/service tests and controller guard metadata cover role denial and missing membership; add HTTP integration coverage if a test harness is available. No live PostgreSQL isolation claim.
- Blockers: no approved normal-integrity PowerShell window was available, and this process cannot write-open the SDK cache lock. FC-02 stays partial until the focused Flutter test and analyzer execute successfully from an already approved writable context. R23's additive audit schema/migration is authorized and implementation source exists under the separate R23 scope; FC-02 does not change it.

### Phase 3 — Scheduling completeness and integrity
- Entry: confirm scheduling policy, time zone, availability, rooms, cohorts and participants.
- Tasks: configurable weekly periods; room identity/capacity/equipment; lecturer/TA and student/cohort conflict checks; transaction-safe conflict enforcement; online/in-person distinctions.
- Likely files: backend `lecture`, `academic-structure`, institution-admin DTO/service/controller, Prisma schema/migration if required; mobile central scheduling and faculty lecture screens/tests.
- Acceptance: deterministic policy validation and conflict denial; no overlapping persisted schedule under concurrency.
- Verification: unit tests then isolated disposable PostgreSQL concurrent integration and time-zone/DST cases.
- Exit: policy tests, DB migration verification and client contract pass.
- Blockers: policy decisions, schema/migration review, disposable DB.

### Phase 4 — GPA and academic grading
- Entry: approved formula, grade scale, credit weighting, rounding, incomplete/withdrawal rules.
- Tasks: current-year and cumulative GPA separation; scale/weight configuration; historical GPA import with provenance; derive from finalized grades.
- Likely files: student/assessment backend services and DTOs, academic configuration, student status model/provider/screen, tests and possibly migration.
- Acceptance: deterministic fixtures match approved policy; historical imports are auditable.
- Verification: service and DB tests on disposable DB; UI contract tests.
- Exit: academic owner signs policy and data results.
- Blockers: grading policy and legacy data mapping.

### Phase 5 — Offline attendance and synchronization
- Entry: replay, validity window, device identity, conflict and correction rules approved.
- Tasks: durable local pending queue; idempotent sync; explicit pending/confirmed/rejected states; reconciliation UI and audit.
- Likely files: attendance backend, mobile attendance provider/storage/lecture screens, schema migration if needed, tests.
- Acceptance: retries do not duplicate; offline state never displays as confirmed before server acknowledgment.
- Verification: unit, device offline/online tests and disposable DB replay/race tests.
- Exit: device lifecycle and reconciliation scenarios pass.
- Blockers: device testing and replay policy.

### Phase 6 — Durable file and recording storage
- Entry: object-store choice, tenant ACL, retention and size/type policy.
- Tasks: durable object bytes, upload/download/delete, signed access, metadata lifecycle, orphan cleanup and retention.
- Likely files: documents/knowledge services/controllers, storage adapter/config, mobile upload/download UI, tests; schema migration only if required.
- Acceptance: tenant and owner authorization on every operation; bytes survive process restart; deletion/retention propagate.
- Verification: mocked adapter, isolated storage sandbox and disposable DB.
- Exit: ACL, lifecycle, restore and retention evidence.
- Blockers: provider sandbox and infrastructure credentials/approval.

### Phase 7 — Teams meeting and attendance evidence lifecycle
- Entry: Microsoft tenant sandbox and consent; approved identity matching and missing-record policy.
- Tasks: scoped meeting lifecycle; Teams attendance interval ingestion; explicit UNVERIFIED/VERIFIED/REVIEW_REQUIRED/NO_TEAMS_RECORD states; never infer absence solely from missing evidence.
- Likely files: lecture/attendance modules, integration adapter/config, faculty/student/admin UI, tests; possibly schema migration.
- Acceptance: auditable provider intervals, correct cohort/year scope, missing evidence routes to review.
- Verification: mock adapter then non-production Graph sandbox.
- Exit: sandbox evidence and reconciliation tests.
- Blockers: tenant/app registration and external provider approval.

### Phase 8 — Missing administrative capabilities and notification access
- Entry: confirm inbox scope and administrator visibility/retention rules; R25 outbox remains closed.
- Tasks: expose already-approved backend-only capabilities, add role-scoped notification inbox/read state only if policy/schema allows, surface hidden attendance/document actions.
- Likely files: institution-admin/faculty/attendance/notification modules and institution/faculty UI/tests; migration only when necessary.
- Acceptance: each surfaced action has backend authorization, tenant tests, empty/error/loading state and audit where required.
- Verification: focused API/widget tests, isolated DB if persistence added.
- Exit: approved operations are discoverable without widening roles.
- Blockers: inbox policy and any schema need.

### Phase 9 — Trusted-device and audit browsing capabilities
- Entry: define device/session visibility, revocation, actor access and audit retention.
- Tasks: own-device list/revoke screen; institution audit browsing with strict tenant/role/pagination and redaction.
- Likely files: auth trusted-device APIs, institution audit service/controller, mobile settings/admin screens, tests.
- Acceptance: only authorized owner/admin scopes; revocation takes effect immediately; secrets are redacted.
- Verification: auth/session and tenant tests; runtime DB check on disposable DB.
- Exit: revocation and audit access tests pass.
- Blockers: policy and retention decision.

### Phase 10 — Accessibility and critical journeys
- Entry: stable journeys in phases 1-9.
- Tasks: semantics, labels, focus order, keyboard navigation, contrast, text scaling, localization and error feedback for registration, approval, academics, attendance and settings.
- Likely files: relevant mobile widgets/design system and widget tests.
- Acceptance: automated semantics/route tests plus manual assistive-technology review on agreed devices.
- Verification: Flutter tests/analyze and real-device accessibility review.
- Exit: journey checklist and device evidence complete.
- Blockers: supported device/platform matrix and owner acceptance.

## D. Deployment-readiness workstream (separate from feature implementation)

| Checklist | Evidence class | Gate / limitation |
|---|---|---|
| PostgreSQL schema and migrations on isolated disposable DB | Disposable database | No production migration; verify clean install and upgrade path. |
| Backup and restore rehearsal | Infrastructure owner approval | Demonstrate recovery point and integrity. |
| Environment configuration validation without revealing values | Local + owner approval | Validate presence/type only; never print secrets. |
| Production-safe configuration defaults | Local source review | Fail closed; no development defaults. |
| HTTPS/TLS, reverse proxy and trusted proxy | Infrastructure owner approval | Verify headers, redirects and client IP handling. |
| CORS and Swagger production restrictions | Local + runtime | Verify production profile behavior. |
| Durable object storage and tenant ACLs | External sandbox + owner approval | Verify bytes, ACL, signed URLs, deletion and retention. |
| Email provider configuration and delivery | External sandbox | Test bounce/retry/idempotency; no real user mail in development. |
| OmniRoute/AI provider | External sandbox | Validate auth, quotas, latency, streaming and privacy. |
| Microsoft Graph/Teams | External sandbox | Validate consent, meetings, roster and attendance evidence. |
| Lifecycle, graceful shutdown, health/readiness | Local + deployment rehearsal | Verify startup, drain, readiness and dependency failures. |
| Logging, monitoring, error tracking, resource limits | Infrastructure owner approval | Redact secrets/PII and alert on actionable failures. |
| CI, dependency/security checks and regression gates | Local/CI | Reproducible checks on protected branch. |
| Flutter release builds for all three apps | Local + device | Correct API URL, signing and branding per environment. |
| Multi-user concurrency/load testing | Disposable environment | Test realistic load and database contention. |
| Rollback and deployment rehearsal | Infrastructure owner approval | Rehearse rollback with backup and migration compatibility. |

**Work classification:** locally implementable: source/config validation, unit tests, local builds, CI definitions. Disposable DB: schema/migration upgrade, transactional/concurrency and recovery rehearsal. External sandbox: email, OmniRoute, Graph, object storage. Infrastructure owner approval: production secrets, TLS/proxy, observability, backups, deployment/rollback. Prohibited until explicit production authorization: production/live DB mutations or migrations, real email/provider traffic, deployment, paid APIs, production load tests.

## E. Release gates

| Gate | Required evidence to pass |
|---|---|
| Functional completion | Every approved function acceptance criterion and no unresolved critical dead end. |
| Backend automated tests | Relevant and full CI test suites pass with failures/skips reported. |
| Flutter analysis and tests | Matching SDK, `--no-pub` where lock protection applies, analyzer and app/widget tests pass. |
| API/client contract | DTO, auth, error and pagination contracts match all three apps. |
| Database/migration | Clean install + upgrade + rollback/recovery on disposable PostgreSQL; no production claim from mocks. |
| Security/tenant isolation | Cross-role/cross-tenant denial tests and review of identifiers, tokens, files and audit access. |
| External integrations | Sandbox evidence from each provider; no live claims from mocks. |
| Device testing | Supported-device journey, offline, secure storage, camera and accessibility evidence. |
| Load/reliability | Concurrent/load/soak results in disposable environment with limits and recovery. |
| Deployment rehearsal | Approved staging deployment, monitoring, backup/restore and rollback evidence. |

A gate remains NOT VERIFIED until its listed evidence exists. No production deployment is authorized by this roadmap.

## Current work checkpoint

FC-01 adds a credential-proven, read-only status query using institution slug + existing unique accountCode + password; it derives the target user from those verified credentials and never accepts a client-supplied user ID. It creates no JWT/session and cannot grant ordinary faculty privileges. The existing registration/reapplication code and R25 transaction/audit/outbox flows were not changed.

**FC-01 changes:** `apps/backend/src/modules/faculty/faculty-dashboard.service.ts`, `apps/backend/src/modules/faculty/faculty.module.ts`, new `apps/backend/src/modules/faculty/faculty-application.controller.ts`, new `apps/backend/src/modules/faculty/dto/faculty-application-status.dto.ts`, new `apps/backend/src/modules/faculty/faculty-application-status.fc01.spec.ts`, new `apps/mobile/lib/apps/faculty/faculty_application_status_screen.dart`, `apps/mobile/lib/apps/faculty/faculty_router.dart`, `apps/mobile/lib/apps/faculty/faculty_registration_screen.dart`, `apps/mobile/lib/apps/faculty/faculty_login_screen.dart`, `apps/mobile/lib/features/faculty/presentation/faculty_home_dashboard_screen.dart`, and new `apps/mobile/test/faculty_application_status_fc01_test.dart`. Reports: this roadmap and `docs/JEASR_FC_01_FACULTY_APPLICATION_STATUS_20261203.md`.

**Verification:** using Flutter SDK A (`C:\flutter_suers\flutter\bin\flutter.bat`, Flutter 3.41.7 / Dart 3.11.5) from `apps/mobile`, `flutter test --no-pub test/faculty_application_status_fc01_test.dart` passed: 2 tests passed, exit 0; `flutter analyze --no-pub` reported `No issues found`, exit 0. Earlier runs failed on a stale shader format/missing asset and an exact-text assertion; the final run passed without reproducing the shader exception. Backend focused Jest previously passed (1 suite, 4 tests, exit 0) and backend production build passed (exit 0). No production/live integration is implied.

**Integrity:** branch `feature/institution-account-flow` and HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3` remain unchanged. At the closure checkpoint, all-file status had 347 rows (188 tracked worktree modifications, 159 untracked files), with 0 staged. `apps/mobile/pubspec.lock` SHA-256: `BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677`. Existing modifications and untracked work remain preserved. No schema or migration was applied, and there was no live provider, database, deployment, staging, commit or destructive Git operation.

**Status and next task:** FC-01 is **CLOSED — VERIFIED SOURCE + FLUTTER TESTS** based on the focused test and analyzer results above. Physical-device, live database, provider, production, and broader integration verification remain outstanding. FC-02 backend authorization remediation, backend tests, and build are complete; Flutter test/analyzer verification remains unavailable. The 2026-12-04 retry stopped at preflight because the current PowerShell process was Low Integrity and could not write-open the existing SDK lock. FC-02 remains **PARTIAL — IN PROGRESS** pending successful SDK A test/analyzer results from an already approved normal-integrity context. See `docs/JEASR_FC_02_NAVIGATION_INSTITUTION_SETTINGS_AUDIT_20261203.md`. R23's additive audit schema/migration is authorized and source implementation is present under the separate R23 scope. FC-03 remains the next planned task after FC-02 verification/closure; it has not been started here.
