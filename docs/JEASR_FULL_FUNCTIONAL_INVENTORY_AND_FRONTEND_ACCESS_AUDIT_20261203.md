# JEASR Full Functional Inventory and Frontend Accessibility Audit

Audit date: 2026-12-03
Repository: C:\jeasr_App\jeasr
Method: repository source inspection only. No tests, build, analyzer, database access, migrations, provider calls, or device runs were performed.

## 1. Executive summary

The repository contains a NestJS/Prisma backend and three distinct Flutter app entry points: student, faculty, and institution administration. The active app route trees are separate. A legacy shared dashboard/router remains in the repository and some of its links do not resolve in the active routers.

The function inventory below contains 72 distinct capability entries, including user-facing and system functions. Corrected primary classification counts are in section 12 and sum from all 72 rows: ACCESSIBLE 23; PARTIALLY_ACCESSIBLE 32; HIDDEN 2; DEEP_LINK_ONLY 0; ROLE_BLOCKED 1; BACKEND_ONLY 8; DEAD_END 2; FRONTEND_ONLY 0; DISCONNECTED 0; NOT_IMPLEMENTED 4.

The previous 61%/67% weighted claim is withdrawn because the six per-row dimensions were not retained. Reproducible provisional unweighted row means are 67.60% implementation and 65.625% accessibility; these are not production readiness.
- Confidence: MEDIUM for inspected source paths, LOW for infrastructure-dependent operation.
- No test results are claimed for this audit. Existing specs are named as coverage evidence only.
- Historical audit claims were treated as a discovery index and checked against current source where discussed. In particular, current schedule save code passes academicYearId; the older contrary note is stale.

Requested scoring rubric: six dimensions weighted 25/20/20/20/10/5. The previous report stored only completion/access pairs, not the six dimension inputs. Therefore no weighted score can be reproduced; the replacement figures in section 12 are provisional unweighted row means. Accessibility remains separate. Do not interpret these estimates as empirical or production-readiness measures. Evidence labels: SOURCE_VERIFIED means the path was traced in source; TEST_VERIFIED, BUILD_VERIFIED, RUNTIME_VERIFIED, DATABASE_VERIFIED, and EXTERNAL_PROVIDER_VERIFIED are not claimed for this task.

## 2. Coverage

| Surface | Entry/routing | Main inspected capability groups | Limit |
|---|---|---|---|
| Student app | main.dart → JeasrStudentApp; main_student.dart; apps/student/student_router.dart | student auth, status, academics, lectures, attendance, AI, search, profile/settings | no runtime/device/provider verification |
| Faculty app | main.dart → JeasrFacultyApp; main_faculty.dart; apps/faculty/faculty_router.dart | faculty registration/reapply, dashboard, courses, schedule, lectures, assessments, search | no pending/rejected status center in active routes |
| Institution app | main.dart → JeasrInstitutionApp; main_institution.dart; apps/institution/institution_router.dart | account management, approvals, academics, scheduling, reports, knowledge upload, settings | certain backend admin routes have no active screen |
| Shared mobile | core network/auth/storage/tenancy, packages/design_system | HTTP, session state, route shell, profile/settings | legacy dashboard is not the active per-role router |
| Backend/system | apps/backend/src/modules, app module, Prisma schema | auth, academic structure, AI, assessments, attendance, documents, faculty, institution-admin, knowledge, learning identity, lecture, reports, student, users | source only; no PostgreSQL/provider execution |

Active route maps:
- Student: /splash, /student-login, /student-register, /change-password, /login-otp, /student-home, /student-learning-identity, /student-lectures, /student-knowledge-search, /student-ai-assistant, /ai-assistant, /profile, /settings. Source: apps/mobile/lib/apps/student/student_router.dart:23-100.
- Faculty: /splash, /faculty-login, /faculty-register, /change-password, /login-otp, /faculty-home, /faculty-courses, /faculty-courses/:id, /faculty-schedule, /faculty-lectures, /faculty-assignments, /faculty-assignments/:id, /faculty-knowledge-search, /student-knowledge-search alias, /profile, /settings. Source: apps/mobile/lib/apps/faculty/faculty_router.dart:26-103.
- Institution: /splash, /institution-login, /institution-register, /change-password, /login-otp, /institution-home, /institution-accounts, /central-scheduling, /admin-departments, /admin-levels, /admin-faculty, /admin-students, /admin-courses, /cohort-report, /knowledge-upload, /institution-settings, /profile, /settings. Source: apps/mobile/lib/apps/institution/institution_router.dart:28-102.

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

## 4. End-to-end route and persistence summary

- Authentication forms call AuthProvider/API client, then auth endpoints and AuthService. Database entities include User, AccountCode, LoginEvent, AuthOtpChallenge, TrustedDevice, FacultyJoinRequest, and NotificationOutbox as appropriate. Frontend feedback is screen-specific. Real email and database behavior are unverified.
- Student academics call student status and assessment endpoints, which aggregate User, Enrollment, Grade, AttendanceRecord, Assessment and Submission. Student status widgets and assessment actions render results/errors. GPA semantics need policy confirmation.
- Student lecture flow calls lecture list/detail then challenge/check-in/heartbeat. Lecture/AttendanceRecord persist results. Camera and device behavior are unverified.
- AI/knowledge calls backend endpoints; retrieval uses institution-scoped knowledge records/chunks; AI service uses configured OmniRoute. Provider execution is not verified.
- Faculty teaching calls faculty/dashboard/course, lecture, attendance and assessment endpoints. Faculty permissions and service ownership checks exist in source. No real tenant DB execution was performed.
- Institution admin CRUD calls academic structure/institution-admin/lecture/report/knowledge endpoints, persisting their respective Prisma models. Some backend endpoints lack active UI.
- R25 faculty application and decision paths create/update request, user, audit, and outbox rows in transaction scope in source. Email delivery/provider behavior and PostgreSQL transaction semantics were not run.
- Files/recordings/avatars are primarily metadata or URL paths in the traced code. No full object storage byte lifecycle was verified.

## 5. Missing and disconnected functions

| Category | Findings |
|---|---|
| Backend-only | institutional/organization email management; trusted-device screen; faculty AI screen; AI quota administration; audit browsing; admin attendance UI; several document actions |
| Hidden | faculty document upload/delete; admin attendance oversight |
| Deep-link/legacy-only | legacy dashboard targets; assistant alias; faculty legacy knowledge-search alias |
| Dead ends | inventory rows 37 and 51: faculty has no application-status/history destination; institution settings back action targets /dashboard |
| Disconnected navigation observation (not an additional numbered function) | legacy dashboard targets /admin-scheduling, /knowledge-base, /lectures, /student-status are absent from the active role routers |
| Frontend-only/incomplete | institution settings shows context without edit flow; schedule time slots are hard-coded; notification delivery has no inbox UI |
| Not implemented in inspected repository | notification inbox/read state, room inventory, offline attendance queue/reconciliation, application-owned recording/file lifecycle, dedicated faculty application status center, Microsoft Graph/Teams management lifecycle |

These section 5 labels are descriptive secondary observations, not extra primary classifications. Rows 37 and 51 are DEAD_END only. The legacy navigation observation is not a numbered inventory function. Section 12 is the controlling mutually exclusive classification tally.

## 6. Approved requirements versus implementation

Closed R23/R24/R25 decisions are not reopened. Current schema has User.email as non-unique String with ordinary index; User.accountCode is unique, institutionalEmail is separately unique; no personal-email uniqueness was found in the inspected User model (schema.prisma:219-260). R25 implementation source includes faculty idempotency, same-account reapplication, transactional approval/rejection audit/outbox, tokenVersion increment, and notification worker; files include auth.service.ts:961-1255, institution-admin.service.ts:155-405, notification-outbox.service.ts:28-188, schema.prisma:514-585. Associated R25 tests exist, not run here.

| Requirement | Current evidence | State |
|---|---|---|
| Student emails may be shared; no User.email unique constraint | User.email is String, @@index email only | Source verified |
| R24 personal email changes and audit | R24 implementation/service/spec in worktree | Source exists; no tests run here |
| R25 idempotency and same-user reapplication | FacultyJoinRequest unique per institution/key; reapply operates on existing user and creates history row | Source verified; live concurrency not verified |
| Approval/rejection pending state, audit, notification, token invalidation | service transaction checks pending state; updateMany count checks; audit metadata and outbox creation; tokenVersion increments | Source verified; PostgreSQL behavior not runtime verified |
| Lifecycle notification retry | lease owner and attempt count, retry state and stable idempotency key passed to email adapter | Source verified; provider behavior and crash-after-provider edge not externally verified |
| Email verification separate from faculty approval | emailVerified and PENDING_APPROVAL are independent state | Source verified |
| Scheduling year identity | current UI applies selected real academic year id before batch save | Source verified |
| Room capacity, configurable permitted windows, offline sync, Graph integration | no corresponding full model/lifecycle located | Gap in inspected source; scope decision may be required |

## 7. Findings register

| ID | Severity | Function and impact | Evidence/root cause | Remediation direction |
|---|---|---|---|---|
| F-01 | HIGH | Faculty cannot inspect own pending/rejected state or rejection reason in active app | faculty_router.dart:37-41,49-103 has registration but no status destination; review API is admin-only | Add authenticated own-request status/history flow; test tenant/user isolation |
| F-02 | HIGH | Institution settings back button is a dead end | institution_screen.dart:21 navigates to /dashboard; institution_router.dart:28-102 has no such route | Navigate to valid institution route and test |
| F-03 | HIGH | Legacy dashboard shortcuts target inactive routes | dashboard_screen.dart:28-45,150-239; destinations absent in active routers | Remove from active flow or map to real role-specific destinations |
| F-04 | HIGH | Faculty reapplication exists as form mode but lacks rejection-status-led user journey | faculty_router.dart:37-41; backend reapply at auth.service.ts:1101-1255 | Connect status/history/reason to reapply action |
| F-05 | HIGH | Reschedule conflict check then update are separate; concurrent stale operations may overlap | lecture.service.ts:782-839 performs assert and subsequent update without serialized transaction in method | Add concurrency-safe write protocol and PostgreSQL race test |
| F-06 | MEDIUM | Schedule generator exposes fixed time windows and local-time serialization without institution TZ/DST contract | admin_central_scheduling_screen.dart:189-200,259-300 | Load approved windows; define TZ policy and boundary tests |
| F-07 | MEDIUM | Conflict comparator checks faculty/room, not cohort overlap | lecture.service.ts:365-399 | Decide cohort semantics and enforce if required |
| F-08 | MEDIUM | No durable offline attendance sync/reconciliation found | mobile attendance provider/API path has no persistent pending queue identified | Decide offline semantics; add pending/synced/rejected and replay controls if required |
| F-09 | MEDIUM | Recording/document paths do not establish application-managed object storage, signed access, deletion or retention | lecture controller recording route; documents endpoints and URL fields | Define storage lifecycle and test isolated bucket |
| F-10 | MEDIUM | No in-app notification inbox/read state; current outbox is lifecycle email delivery | no notification list/read API or app route found | Add only if approved inbox behavior is required |
| F-11 | MEDIUM | Trusted devices, email link management, AI quota admin and audit browsing have no confirmed active UI | backend routes/models without active route paths | Add role-scoped UI for approved functions |
| F-12 | MEDIUM | Institution identity screen is read-only and return path invalid | institution_screen.dart:21-70 | Fix route and determine if settings should edit or explicitly remain display-only |
| F-13 | MEDIUM | Teams is a meeting URL/provider field, not a verified Graph lifecycle | lecture service/DTO and mobile action; no Graph integration identified | Separate provider integration task and sandbox acceptance |
| F-14 | MEDIUM | GPA display semantics may imply cumulative GPA while aggregation is simple mean of grade averages | student service and status UI | Confirm academic policy; align formula and label |
| F-15 | LOW | Google API documentation suggests account creation beyond traced linked-account behavior | auth controller documentation and AuthService Google handling | Align contract or separately approve new account behavior |
| F-16 | LOW | AI model/provider, streaming runtime and external quota behavior not verified | ai-assistant.service.ts:25-54 and provider client | Sandbox verification without paid/live calls |
| F-17 | LOW | File byte persistence and retention not proven by URL/database metadata | knowledge upload parses buffer; records persist document/chunks/URLs | Establish storage acceptance and retention checks |
| F-18 | LOW | Screen-reader, keyboard/focus, text scaling and contrast were not manually assessed | static source audit only | Add semantics tests and manual accessibility acceptance |

## 8. Scorecards

The scores below are arithmetic means of function rows, rounded; because row-level scores are source estimates, these are estimates too.

| Application/module | Rows | Implementation | Accessibility | Confidence |
|---|---:|---:|---:|---|
| Authentication endpoints and lifecycle | 14 | 72.07% | 67.86% | Provisional |
| Admin account lifecycle | 5 | 78.00% | 48.00% | Provisional |
| Student application | 17 | 67.71% | 75.88% | Provisional |
| Faculty application | 14 | 61.79% | 60.36% | Provisional |
| Institution administration | 20 | 64.65% | 61.75% | Provisional |
| AI/knowledge/shared system | 2 | 79.50% | 82.50% | Provisional |
| Overall | 72 | 67.60% | 65.625% | Provisional |

## 9. Remediation roadmap (recommendations only)

| Task | Functions | Prerequisites/dependencies | Expected result / acceptance | Tests | Schema/migration |
|---|---|---|---|---|---|
| AUD-01 | faculty status, rejection, reapply | preserve closed R25 policy; authenticated own-request scope | faculty sees request history/status/reason; reapply uses same User.id | API tenant/user tests and Flutter route/widget tests | likely no change; verify before approval |
| AUD-02 | broken active/legacy navigation | active role-router decision | every visible action lands on registered role route | route destination tests | no |
| AUD-03 | schedule concurrency/cohort conflicts | define cohort overlap policy; disposable PostgreSQL | concurrent schedule edits cannot persist overlaps under approved rules | PostgreSQL concurrent integration tests | may require constraint/migration |
| AUD-04 | schedule windows/timezone | institution time-zone and permitted windows policy | server-persisted schedule matches displayed local time and year | DTO/service and DST tests | may require migration |
| AUD-05 | offline attendance | decide replay/validity rules | durable pending/synced/rejected reconciliation | service and device offline tests | likely schema |
| AUD-06 | file and recording lifecycle | choose object store, ACL, retention | authorized upload/download/delete and retention | mock adapter plus isolated bucket tests | likely schema |
| AUD-07 | notifications/admin hidden paths | confirm approved UI scope | approved backend capabilities discoverable and role scoped | authorization/UI tests | inbox likely schema |
| AUD-08 | Teams/Graph | provider tenant/app registration | meeting lifecycle and attendance reconciled | mock plus non-production Graph tests | possibly config/token persistence |
| AUD-09 | GPA | academic policy decision | formula, label and weighting match approved rules | weighted/incomplete/empty grade tests | possible |
| AUD-10 | Google auth contract | decision: linked-only vs account creation | UI/docs match backend behavior | linked and unlinked OAuth cases | no |
| AUD-11 | accessibility | target platforms and acceptance criteria | keyboard, semantics, contrast and text scaling for journeys | widget semantics and manual device/browser review | no |

## 10. Verification limitations

Not verified without:
- Real PostgreSQL: schema application, actual transaction/isolation/unique conflict/concurrency behavior.
- Real devices: camera, secure key store, app lifecycle, printing/sharing, physical accessibility.
- External AI providers: inference, model routing, quota, latency and streaming.
- Email delivery: live OTP/credential/faculty lifecycle email, bounce, provider idempotency and inbox delivery.
- Microsoft Graph/Teams: meeting provisioning, user consent, join lifecycle and attendance.
- Object storage: bytes, ACL, signed URLs, deletion, retention and tenant bucket isolation.
- Production infrastructure: TLS/proxy/CORS, secret deployment, backups, restore, observability and deployment.
- Multi-user load testing: no load/soak/concurrent-user testing.
No tests/build/analyzer were run for this audit. No secret values or .env contents were inspected. No migrations or provider operations were performed.

## 11. Repository integrity

Before inspection:
- Branch: feature/institution-account-flow
- HEAD: b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3
- Before the audit report was created: git status --short had 283 entries, including 96 collapsed untracked status entries; the recorded file enumeration was 397 tracked + 144 untracked files = 541. The report file did not yet exist at that checkpoint.
- apps/mobile/pubspec.lock SHA-256: BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677.
- Existing modifications/untracked work included backend and mobile source/tests/config/schema/migrations, R23/R24/R25 work, F-12 artifacts, docs, and unusual root filenames; none were edited or restored.

After creating the report, branch and HEAD remained unchanged. git status --short remained 283 entries because the new report is under the already-collapsed untracked docs/ directory; modified tracked entries remained 187 and untracked status entries 96. Enumerated untracked files became 145 (397 tracked + 145 untracked = 542), including this report. Staged/deleted/renamed remained zero. No staging, commit, destructive Git command, migration, database mutation, or external operation occurred.


## 12. Validation correction and final accounting

This section supersedes the classification totals, score claims, and incomplete approved-requirements table earlier in this report.

### Inventory rows and overlap decisions

All 72 numbered rows were individually reviewed against the active role-router definitions, primary status, stated responsibility, and cited source path where available. This is not a claim that every callback was exercised or that every row received a fresh independent runtime trace. All remain SOURCE_VERIFIED only; no test was executed.

Rows 17 and 60 are retained as distinct audit dimensions, not two equivalent user-facing functions: row 17 covers the backend decision transaction, state transition, audit, and outbox; row 60 covers the institution-admin screen path and review action. Row 19 is narrowed to faculty account create/import/credential delivery; row 57 covers student account create/import. Rows 15, 56, and 58 are distinct write-status, list/search, and transfer/enrollment functions. Rows 37 and 3 are distinct missing status/history access versus reapplication submission. Rows 31/32 distinguish general AI chat from selected-chunk discussion; rows 33/71 distinguish student from staff/admin knowledge search. No legitimate function was removed.

### Corrected primary classification counts

Recounted from exactly one primary classification field per numbered row:

| Primary classification | Count |
|---|---:|
| ACCESSIBLE | 23 |
| PARTIALLY_ACCESSIBLE | 32 |
| HIDDEN | 2 |
| DEEP_LINK_ONLY | 0 |
| ROLE_BLOCKED | 1 |
| BACKEND_ONLY | 8 |
| DEAD_END | 2 |
| FRONTEND_ONLY | 0 |
| DISCONNECTED | 0 |
| NOT_IMPLEMENTED | 4 |
| Total | 72 |

Rows 37 and 51 are classified DEAD_END only. Legacy dashboard links remain documented as disconnected navigation targets, but DISCONNECTED has zero numbered primary classifications; no extra function rows are counted.

### Recalculation status

The report did not record six dimension scores for each function. Consequently the required weighted formula (25%, 20%, 20%, 20%, 10%, 5%) cannot be recalculated or audited from the previous per-row completion/access pair. The earlier claim that 61% and 67% were weighted results is withdrawn.

The six non-overlapping scorecard group counts sum to 72: 14 + 5 + 17 + 14 + 20 + 2 = 72. The final Overall row is an aggregate summary and is excluded from that sum. The reproducible arithmetic means of the per-row values already present are:

| Group | Rows | Mean listed completion estimate | Mean listed accessibility estimate |
|---|---:|---:|---:|
| Authentication endpoints and lifecycle, rows 1-14 | 14 | 72.07% | 67.86% |
| Student, rows 20-36 | 17 | 67.71% | 75.88% |
| Admin account lifecycle, rows 15-19 | 5 | 78.00% | 48.00% |
| Institution administration | 20 | 64.65% | 61.75% |
| AI/knowledge/shared system | 2 | 79.50% | 82.50% |
| Overall | 72 | 67.60% | 65.625% |

These are PROVISIONAL arithmetic means, not weighted scores, measured success, or production readiness. A defensible weighted score remains NOT_VERIFIABLE until six evidence-based dimensions are added per row. No tests were run. Presence of test source does not earn test-pass evidence. Complete counts for test-source coverage, incomplete persistence, and incomplete end-to-end wiring are NOT_VERIFIABLE because those dimensions were not captured row-by-row in the previous inventory. External-provider candidates from source are rows 1, 4-6, 14, 16, 18-19, 27, 30-32, 47-48, 65-66, 71; device-dependent candidates include rows 21, 28, 36, 47, 65. None was externally/device verified.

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

### Prioritized remediation roadmap

| Order | Task | Dependencies | Acceptance |
|---|---|---|---|
| 1 | Faculty application status/history/reason and reapply entry | Keep closed R25 decisions; self-scope API from authenticated user and tenant | own history only, pending cannot reapply, rejected can reapply using same User.id |
| 2 | Fix institution settings return and legacy navigation targets | Use each active role router | every visible action resolves to a registered role-appropriate route |
| 3 | Scheduling periods, rooms, capacity/suitability, participant/cohort conflict and atomicity | Approved requirements; no re-decision; timezone representation may need clarification | configurable periods; server enforces room and participant constraints under concurrency |
| 4 | Current/cumulative GPA, grading scale and historical import | Approved academic requirements; clarify only unspecified rounding details | separately calculated values from persisted grades/credits with auditable import |
| 5 | Teams meeting and attendance evidence lifecycle | Microsoft tenant sandbox/consent | scoped join, interval evidence, explicit four states, no auto-absence on missing record |
| 6 | Offline attendance synchronization | durable local store and approved replay/security constraints | pending differs from confirmed; idempotent sync and reconciliation |
| 7 | Durable file/recording storage lifecycle | object-store sandbox and retention policy | tenant-protected byte storage, authorized download/delete and retention |
| 8 | Hidden admin capabilities and notification access surfaces | confirm inbox scope; do not reopen R25 email outbox | approved operations discoverable with role guard and recovery UI |
| 9 | Device administration/audit browsing | define visibility and revocation semantics | scoped sessions/audits with regression tests |
| 10 | Accessibility acceptance for critical journeys | target platforms and assistive-tech baseline | semantics, focus, contrast, keyboard and text scaling verified |

### Verification separation

- Source inspection: performed for current routes, selected controllers/services/models, and all 72 row boundaries/statuses.
- Test source: some relevant spec files exist; no complete row-to-test map exists.
- Test execution/build: none in this validation.
- Runtime/database: none.
- Real-device: none.
- External providers: none.
- Production readiness: not assessed or claimed.

### Repository integrity checkpoint

| Measure | Before | After |
|---|---|---|
| Branch | feature/institution-account-flow | feature/institution-account-flow |
| HEAD | b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3 | b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3 |
| git status --short entries | 283 | 283 |
| Modified tracked entries | 187 | 187 |
| Untracked status entries | 96 | 96 |
| Untracked files enumerated separately, excluding ignored files | 145 | 145 |
| Staged/deleted/renamed | 0/0/0 | 0/0/0 |
| pubspec.lock SHA-256 | BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677 | BA81CDE1B2F89B405877E8F269392CF8650241A648DBB4AFCD7B6C38BC4BE677 |

The historical 144 untracked-file count is recorded from the pre-report checkpoint; the report itself was created after that checkpoint. The current 145 enumerated untracked files include this audit report exactly once. Enumeration uses git ls-files --others --exclude-standard and excludes ignored files. git status --short shows 96 untracked status entries because it collapses untracked directories; git status --short --untracked-files=all reports 145 individual untracked paths. This is a granularity difference, distinct from the one-file historical delta. Only this report was modified. No application file, test, schema, migration, dependency, protected file, Git history or index was changed. No database, migration, email, OTP, external provider, staging, commit, or destructive Git action occurred.








