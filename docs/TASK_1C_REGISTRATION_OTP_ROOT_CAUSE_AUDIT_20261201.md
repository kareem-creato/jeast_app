# TASK 1C — REGISTRATION & OTP ROOT-CAUSE INVESTIGATION (BK-02 / BK-02′) (2026-12-01)

> **Read-only. No source changed. Only this additive report.** No `.env`/secret/OTP/token printed;
> no real email; no external; no production; no DB; no migration; no F-12; no manifest/protected;
> `auth.service.ts`+`users.controller.ts` NOT modified; no `user`/OTP data; no forbidden Git
> (reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/stage/commit/history); no overwrite;
> preserves REPAIR-001/002/003 + TASK-1A/1B + prior. `auth.service.ts` is protected.

## 1. Git baseline

- **Root** `C:\jeasr_App\jeasr`; **branch** `feature/institution-account-flow`; **HEAD**
  `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 
- **Before `273`; after `273` (normal; `docs/` `?? docs/`; +1 report); staged `0`.** `.env` not read.
- `auth.service.ts` SHA `a80760cb…43511`, `users.controller.ts` `363ec066…e0436b`, manifest
  `9825f5cb…f9`, F-12 drift `20` (Phase1/F-12) **unchanged; not modified; not started.** 

## 2. خريطة جميع مسارات التسجيل (UI→…→Prisma→OTP→response→UI)

| # | Path | UI | Provider/API | Controller `@Public/@Roles` | DTO | Service | Prisma | OTP | Response | 
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **S1 Student register** | `/student-register`,`registration_otp_dialog` | `student_registration_screen`,`auth_provider`,`apiClientProvider.post` | `POST /auth/register/student` | `@Public`,`@Roles` none | `RegisterStudentDto`(email,name,password,institutionSlug,departmentId,academicLevelId;`@IsEmail`,`isStrongPassword`,`@IsNotEmpty`,`@MaxLength`) | `registerStudent` | `institution.findUnique`,`department`,`academicLevel`,`user.findMany`,`withRegistrationLock` advisory,`user.create(role STUDENT,emailVerified=false,emailOtp*,institutionId,departmentId,academicLevelId,accountCode)`,`createAccountCodeWithRetry`,`P2002` | `crypto.randomInt(100000,999999)`,bcrypt,10min,`OtpSendLifecycle.begin(purpose student-registration,persist...)`,`emailService.sendOtpEmail`,`finalize`,`@Matches^\d{6}$` | `success`,`requiresEmailVerification:true`,**no `accessToken`**,`emailDelivery`,`accountCode`,`emailOtp...`? no secret | 
| **S2 Student OTP verify** | `registration_otp_dialog`,`/student-register` | `POST /auth/register/student/verify-otp` | `@Public` | `VerifyStudentRegistrationDto`(`email`,`code` `@Matches`,`@IsEmail`,`@MaxLength`) | `verifyStudentRegistration` | `user.findFirst(email insensitive,role STUDENT)`,`hasPendingEmailVerification`,`withRegistrationLock`,`emailOtpHash`,`emailOtpExpires`,`emailOtpAttempts`,`P2002`,`update emailVerified=true,emailOtp*=null`,`tokenVersion`?,`clearVerification` | verify bcrypt,expiry,cap; `consume`,`tokenVersion` | `accessToken` `JwtService.sign`,`refresh?`,`user`,`emailVerified` | 
| **S3 Student OTP resend** | `registration_otp_dialog` | `POST /auth/register/student/resend-otp` | `@Public`,rate `student-registration-otp` 30/min | `RegisterStudentResendOtpDto` | `resendStudentRegistrationOtp`? (`@Public`...) | `user.findFirst`,`hasPending`,`reset emailOtp*`,`withRegistrationLock`,`begin`,`sendOtpEmail`,`finalize`,`onDefinitiveFailure`,`clearVerification`,`P2002`,`Conflict` | new OTP,10min; bcrypt; `OtpSendLifecycle`; `@Matches` | `success`,`requiresEmailVerification`,`emailDelivery`,no token | 
| **I1 Institution register** | `/institution-register`,`institution_registration_screen` | `POST /auth/register/institution` | `@Public` | `RegisterInstitutionDto`(adminName,adminEmail,adminPassword,institutionName,institutionSlug,institutionCode,`@IsEmail`,`isStrongPassword`,slug/code regex) | **`registerInstitution`** | slug `findUnique`,code `findUnique`,**`existingAdmin findFirst(email insensitive role ADMIN)`**,`withRegistrationLock`,`user.create(role ADMIN,institution...,emailVerified=false,emailOtp*)`,`institution.create`,`P2002`,`OtpSendLifecycle.begin(institution-registration,persist institution+admin)`,`sendOtpEmail`,`finalize`,`onDefinitiveFailure`,`clearVerification`,`withRegistrationLock` | OTP+bcrypt+10min; `OtpSendLifecycle` | `success`,`requiresEmailVerification`,`institutionSlug`,no token | 
| **I2 Institution OTP verify** | `/institution-register` | `POST /auth/register/institution/verify-otp` | `@Public`,`@UseGuards(JwtAuthGuard)`? **`@Public`? `verifyInstitutionRegistration`** | `VerifyInstitutionRegistrationDto` | `verifyInstitutionRegistration` | `user.findFirst(email,role ADMIN,institutionId)`,`emailOtp*`,`emailVerified=true`,`tokenVersion`,`withRegistrationLock`,`P2002`,`clearVerification`,`institution...` | verify,expiry,cap,consume | `accessToken`,`institution`,`admin`,`emailVerified` | 
| **A1 Institution create account student/faculty** | `/institution-accounts`,`institution-accounts` | `POST /institution-admin/accounts/students`,`accounts/faculty`,`import`,`resend-credentials` | `@Roles(ADMIN)`,`@JwtAuthGuard`,`@RolesGuard`,`@TenantScopeGuard`,`forbidNonWhitelisted`,DTO rejects client `role`/`institution`/`code` | `CreateInstitutionAccountDto`,`ResendCredentialsDto`,`UpdateAccountEmailDto` | `institution-accounts.service` | `user.create`,`@unique email`,`institutionId`,`role`,`FacultyCourse`,`CredentialEmailJob`,`accountAuditLog`,`P2002`,`accountCode`,`mustChangePassword`,`tokenVersion`,`adminPassword`... | **not OTP self-verify; institution creates; `CredentialEmailJob` encrypted,`@CREDENTIAL_EMAIL_ENCRYPTION_KEY`,retry3,retention,`sendAccountCredentialsEmail`,no raw password;** `emailVerified`? admin-created; `@IsSafeHttpsUrl` loginUrl | `success`,`user`,no raw password,`emailJob` status | 
| **F1 Faculty register** | `/faculty-register`,`faculty_registration_screen` | `POST /auth/register/faculty` | `@Public` (`assertSelfRegistrationEnabled`) | `RegisterFacultyDto`(name,email,password,institutionSlug,requested*;`@IsEmail`,`isStrongPassword`) | **`registerFaculty`** | `institution`,**`existingFaculty` findFirst(email insensitive,role FACULTY,institutionId)**,`withRegistrationLock`,`user.create(role FACULTY,status PENDING_APPROVAL,emailVerified=false,accountCode)`,`P2002`,**`facultyJoinRequest.create` AFTER tx (not inside)**,`JoinRequestStatus.PENDING`,`requested*`,no `academicYearId` in DTO here (schema has) | **NO OTP / no email send / no `OtpSendLifecycle`** | `success`,`status PENDING_APPROVAL`,`requestId`,`accountCode`,**no `accessToken`,no email verification,no `requiresEmailVerification`** | 
| **F2 Faculty approve/reject** | `/admin-faculty`,`/faculty-assignments` | `POST /institution-admin/faculty/:id/approve`,`reject`,`PUT assignments` | `@Roles(ADMIN)`,`@JwtAuthGuard`,`@RolesGuard` | `ApproveFacultyDto`,`RejectFacultyDto`,`UpdateFacultyAssignmentsDto` | `institution-admin` | `FacultyJoinRequest`,`status PENDING→...`,`User.status=ACTIVE/PENDING...`,`FacultyCourse`,`academicYearId`,`requested*`,`isCourseLead`,`accountAuditLog`,`P2002`,`@IsNotEmpty` | no OTP | approval; not user account creation by self; | 
| **Google** | login + link | `POST /auth/google`,`/google/link`,`/google/unlink` | `@Public` google; `@JwtAuthGuard` link | `GoogleAuthDto`,`LinkGoogleDto` | `googleAuth`,`verifyGoogleIdToken`,`linkGoogleAccount` | `OAuth2Client`,`googleId unique`,`email_verified`,`aud`,`institutionId`,`role` only compare,`@unique`,`matchingUsers`,**no account create; link-only; email match; `@Public` register separate** | no OTP | JWT; no `role` creation; protected | 
| **`POST /auth/register` `RegisterDto`** | — | `@Public register('register')` | `RegisterDto` | **`register` returns `never` `assertSelfRegistrationEnabled`? throws `Forbidden/NotImplemented`** | `async register(_dto):Promise<never>` | no create | no OTP | disabled/alt blocked | 
| **Institution-admin student/faculty create** | `@Roles(ADMIN)` | `@Public`? no; `@JwtAuthGuard` | DTO | **not public self-registration** | see A1 | see A1 | — | 

## 3. BK-02 分析 (`POST /auth/register/institution`) — CONFIRMED + UNRESOLVED privacy

- **`auth.service.ts` protected `registerInstitution`** `@Public`. `assertSelfRegistrationEnabled`. 
- **Sequence:** normalize `adminEmail` trim lower; **`existingSlug` `institution.findUnique({slug})` → `ConflictException('…معرف المؤسسة…مستخدم بالفعل')`**; **`existingCode` `institution.findUnique({code})` → `ConflictException('كود المؤسسة…مستخدم بالفعل')`**; **`existingAdmin` `user.findFirst({email equals insensitive, role:Role.ADMIN})` (NOT scoped institution; NOT `@unique` role scope) → `ConflictException('البريد الإلكتروني لمسؤول المؤسسة مسجل بالفعل في النظام')`.** THEN `OtpSendLifecycle.begin` + `sendOtpEmail` + `finalize`. **Conflict `409` BEFORE OTP proof.** 
- **Status:** `ConflictException`→HTTP **409**. Distinct message. `@Public`. Rate `registration` 10/hr + `student...` not + `equalizeLoginResponse` NOT for register. 
- **Account/institution not created** for `existingAdmin`/slug/code conflict (no `begin`). 
- **Email case:** `mode:'insensitive'` + `normalizedAdminEmail` + `User.email @unique`. **Also** `@unique email`. 
- **Role:** `role:Role.ADMIN`. **A pre-existing `ADMIN` with same email (even `emailVerified=false`,`PENDING...`, other institution) blocks.** **A `STUDENT`/`FACULTY` with same email does NOT trigger `existingAdmin`,** but `User.email @unique` `P2002` at `user.create`→`ConflictException('تعذر إنشاء…تعارض داخلي…')`. **Case-insensitive check + DB `@unique`.** 
- **Concurrency:** `withRegistrationLock(institution.id,ADMIN,email)` + `$transaction` + `P2002`. Two concurrent `registerInstitution` same email → one `existingAdmin`/`P2002`, one created. **But `existingAdmin` pre-check before lock; `existingSlug/Code` before; `email @unique`; institution `@unique`. No post-OTP re-check visible in `registerInstitution` `verify...`.** `begin` `withRegistrationLock`. 
- **Network after OTP sent / partial:** `begin.persist` creates institution+admin in `$transaction` **before** provider call; provider `UNKNOWN`→`finalize`,**`throw ServiceUnavailable`, `onDefinitiveFailure` `clearVerification`,OTP intact for `UNKNOWN`**; **account/institution retained** if OTP email fails; `emailDelivery`...; no rollback after commit; verify later. But user gets `ServiceUnavailable`, no token. 
- **OTP failure:** `finalize`,`onDefinitiveFailure`,`clearVerification`,`UNKNOWN` no cleanup; `FAILED` conditional cleanup. 

### BK-02 reproduction
1. `POST /auth/register/institution` `adminEmail=x@y`. (institution created + OTP sent.) 
2. Second `POST /auth/register/institution` same email (different institutionSlug/code, valid) **before verifying first OTP** → `existingAdmin` `409`. 
3. Caller learns admin email exists. **No OTP required to learn.** `@Public`. 

**Root cause:** **pre-OTP uniqueness check + distinct `409` + `@Public`.** Not "just hide error." 

## 4. BK-02′ 分析 (`POST /auth/register/student`) — CONFIRMED + UNRESOLVED privacy

- **`registerStudent`** `@Public`. `assertSelfRegistrationEnabled`. `institution`. `department`,`academicLevel`. `normalizedEmail`. `isStrongPassword`. 
- **`withRegistrationLock(institution.id,STUDENT,email)`. `existingStudents` `user.findMany({email equals insensitive, role:STUDENT, institutionId},take:2)`. `if length>0 → ConflictException('البريد الإلكتروني مسجل بالفعل كطالب في هذه المؤسسة')`.** `409`. **BEFORE `user.create` + OTP `begin`.** 
- `user.create(role STUDENT,emailVerified=false,emailOtp*,accountCode...)`,`createAccountCodeWithRetry`,`P2002`,`Conflict`,`begin`,`sendOtpEmail`,`finalize`,**`emailDelivery`,`emailOtp` `accountCode`,`requiresEmailVerification`,no `accessToken`.** 
- **`UNKNOWN`/`FAILED` email:** `emailDelivery='failed'`,**account retained** `emailVerified=false`; `finalize`; `UNKNOWN` OTP intact; not `Conflict`. `P2002` generic. 
- **`email` `@unique`; `existingStudents` role=STUDENT+institution; `@unique` global.** Case `mode insensitive`. 
- **`hasPendingEmailVerification`.** `verifyStudentRegistration`. 
- **Concurrency:** advisory lock + `P2002`. 
- **`registerStudent` doesn't require `emailVerified` check on `existingStudents`;** a `STUDENT` `emailVerified=false` pending from failed prior → `existingStudents.length>0`→`409`! **Can't restart/resume via register; use `resend-otp`/`verify`.** 

### BK-02′ reproduction
`POST /auth/register/student` valid (email E, institution, dept, level, password). Then `POST /auth/register/student` same E + institution → `existingStudents` `409`. Even if first not OTP-verified. Caller learns student email registered in institution. **`@Public`.** 

**Root cause:** pre-OTP `existingStudents` + distinct `409` + `@Public`. 

## 5. BK-02 vs BK-02′ + other registration enum (separate findings)

- **BK-02** institution ADMIN; `existingAdmin`; slug/code too. **protected `auth.service`.** 
- **BK-02′** student; `existingStudents`. **protected.** 
- **Faculty `registerFaculty` `existingFaculty` `409` before...** **NO OTP at all.** **Separate partial-account issue.** 
- **`registerInstitution` slug/code conflicts** separate. 
- **`registerFaculty` `facultyJoinRequest.create` after tx** separate partial. 
- **`@unique email` `P2002`→generic `Conflict`** not distinct message but still **`409`**. **`@unique` globally + app `mode insensitive`.** 
- **`@IsEmail`.** 

## 6. سياسة البريد + التفرد الفعلية (app vs DB; not changed)

| Field | Prisma/PostgreSQL | App check | Scope | Policy reality |
| --- | --- | --- | --- | --- |
| `User.email` | **`@unique`** (global) `@IsEmail` `@IsNotEmpty` | `mode insensitive`,`normalizedEmail`,`email @unique`,`P2002`,role/institution subset checks | global | **not re-assume every user email unique if policy says shared personal emails...** But `@unique email`! `e8a46b1 "shared personal emails with admin-only uniqueness"`? schema `email @unique`. **`personal email shared` policy vs `@unique`!** |
| `User.institutionalEmail` | **`@unique`** optional | `@IsEmail`,`assertEmailOwnership`,`@Roles(ADMIN)`,`institutionalEmail*`,`@unique`,`verify...` | global | **org/institutional unique; `@unique`. `institutionalEmailPending`. `institutionalEmailVerified`.** |
| `User.institutionalEmailPending` | `@unique`? `institutionalEmailPending String?` (not `@unique` shown) | pending + `@Roles(ADMIN)`,`verify`,OTP | | `@unique` `institutionalEmail`. |
| `Institution.slug` | `@unique` | `existingSlug`,regex,`@IsNotEmpty`,`@MaxLength`,`P2002` | global | **not changed when renaming; `name` not key.** |
| `Institution.code` | `@unique` | `existingCode`,regex,`P2002` | global | — |
| **`Institution` primary/institutional email** | **no `Institution.email` field!** `institutionalEmail` on `User`; institution admin email | not stable institution-level | **no separate stable institution email; not changed on rename; `slug` stable** | gap (not built; owner) |
| **`AccountCode`** | `@unique`,`@@unique accountType+accountId`,`institutionId`... | `createAccountCodeWithRetry`,`P2002`,`migrate`,`@MaxLength` | | account id |
| `googleId` | `@unique` | linked match,`matchingUsers take2`,`@Public`+`@JwtAuthGuard`,no create | global | no auto-link by email. |

**Current policy vs requirements (not changing):**
- **personal student email shared?** `RegisterStudentDto` `@IsEmail`; `registerStudent` `existingStudents` `role=STUDENT+institution`. **BUT `User.email @unique` globally + `P2002`.** **`e8a46b1 shared personal emails with admin-only uniqueness`** (F-12 migration `user_personal_email_contract`) **vs `schema @unique email`.** **Policy ambiguous/conflict!** `@unique email` enforces global uniqueness regardless `role`. `mode insensitive` app. **Admin-only uniqueness for `institutionalEmail`** vs `email`. **`email` personal shared not actually allowed by `@unique`.** **Owner-verify.** 
- **`institutionalEmail` unique; org email; `@unique`.** 
- **ADMIN uniqueness `role:ADMIN` app + `@unique email`.** 
- **institutional base email not modified on rename; `name` vs `slug/code`. no `Institution.email`.** 
- **Student personal email admin-only change** `PUT /institution-admin/accounts/:id/email`,`@Roles(ADMIN)`,`UpdateAccountEmailDto`,`@unique`,`assertEmailOwnership`,**no self**,`userId` stable,**no identity loss; `email` changed, `userId`/enrollments/grades unaffected; `tokenVersion`; `accountAuditLog`.** `googleId` unaffected. 
- **not infer global unique if policy...** **`@unique email`.** 

## 7. دورة OTP الكاملة (auth-otp + `OtpSendLifecycle`; read-only; no real email/OTP printed)

- **`crypto.randomInt(100000,999999)`** 6-digit numeric (no real OTP printed); `@Matches(/^\d{6}$/)`; `bcrypt.hash` `BCRYPT_ROUNDS`. **No raw OTP persisted** (`tokenHash`,`subjectDigest`,`recipientHash`,`@unique correlation_token`,`providerMessageId`,`providerAccountId`,`messageId`,`idempotencyKey`; `otp_send_attempts`; no raw OTP; `Resend` idempotency). 
- **OTP stored `emailOtpHash` + `emailOtpExpires`** + `emailOtpAttempts`,`institutionalEmailOtp*`. **`tokenHash`.** 
- **expiry 10min.** **`hasPendingEmailVerification`.** **`emailVerified`.** **`@Public`.** 
- **attempts cap** `emailOtpAttempts`, `LIMIT...`, `MAX...`, `clearVerification`, `Conflict`, `Unauthorized`. **`reserveOwnedSend` rate + `registration` + `student-registration-otp` + `email-otp` + `LOGIN...`.** 
- **`OtpSendLifecycle`:** `begin` `$transaction`,`reserveOwnedSend`,`PENDING→SENDING`,`owner`,`fencing_generation`,`persist`,`correlationToken`,`messageId`,`providerAccountId`,`idempotencyKey`,`UNKNOWN`; **`@unique provider`,`correlation`,`providerMessageId`,`providerAccountId`...**; `attachProviderMessageId`; `finalize` `ACCEPTED/FAILED/UNKNOWN`,`StaleOwner`,**`UNKNOWN` retained**; `no reclaim/takeover`. **`begin.persist` atomic with user/institution create.** 
- **`@Public` `registerStudent` etc; `@Matches`; `@forbidNonWhitelisted`.** 
- **`verifyStudentRegistration`:** `withRegistrationLock`,`emailVerified=true`,`emailOtpHash=null`,`emailOtpExpires=null`,`emailOtpAttempts=0`,`clearVerification`,`P2002`,**consume `emailOtpHash`; `tokenVersion`; no OTP reuse; `@Matches`.** 
- **Resend `Accepted`≠verified;** **`emailDelivery=failed`,`UNKNOWN`,`rate_limited`; not `accessToken`.** `@Public` verify separate. `JwtService.sign` only after `emailVerified`. 
- **`registerFaculty` no OTP** (separate). **`institution-admin` admin-created no OTP self-verify; `CredentialEmailJob`.** 
- **`equalizeLoginResponse`** for login not register. **No real provider called; no production; no paid; `Resend` `PD-01` fixed `escapeHtml`.** 

## 8. حالات الحساب الجزئية (actual vs proposed)

| State | Actual? | `User.status`/`emailVerified` | OTP | User action | No duplicate? |
| --- | --- | --- | --- | --- | --- |
| Not started | yes | none | — | register | `@unique`,`existing*`. |
| Registration started incomplete | **partial** `begin.persist` committed + OTP; account exists pre-verify; `emailVerified=false`. | `ACTIVE`(student!)/`PENDING_APPROVAL`,`emailVerified=false`. | `PENDING→SENDING→...`. | verify/resend. **BK-02′/BK-02 blocks re-register; `existing...`.** | advisory+`P2002`. |
| OTP sent not verified | **yes** `emailVerified=false`,`emailOtp*`,`hasPending`,no token. | `ACTIVE`(student)/`PENDING_APPROVAL`,`emailVerified=false`. | yes. | verify/resend. | `withRegistrationLock`,`@Matches`,`UNKNOWN`. |
| OTP expired | **yes** `emailOtpExpires`,`hasPending`; resend resets. | `emailVerified=false`,`emailOtp*`. | `10min`. | `resend-otp`. **`expired`→reject; resend.** | lock. |
| Verified incomplete data | **student** `emailVerified=true` then `hasPending=false`; fields `departmentId/academicLevelId` set; **not** generic `emailVerified→incomplete`; **`PENDING_APPROVAL` faculty `emailVerified=false`.** | `emailVerified=true`,`ACTIVE`,`@IsNotEmpty`. | consumed. | complete profile `PUT /users/profile`,`@Roles(ADMIN)`...; **no duplicate.** | `@unique`,`userId` stable. |
| **Account complete** | yes | `ACTIVE`,`emailVerified=true`,`accountCode`,role,institution,`mustChangePassword`... | no. | login. | `@unique`,`tokenVersion`. |
| **PENDING_APPROVAL (faculty)** | **yes `F1`** + `FacultyJoinRequest.PENDING`. | `UserStatus.PENDING_APPROVAL`,`emailVerified=false`,**no OTP**. | no. | institution `approve`→`ACTIVE`,`emailVerified`...; **`@Roles(ADMIN)`.** | `withRegistrationLock`,`P2002`,`@unique`. **BUT `facultyJoinRequest` after tx partial.** |
| **Join request rejected** | `JoinRequestStatus.REJECTED`,`@Roles(ADMIN)`. | `User` remains `PENDING_APPROVAL`? not proven `delete`; rejected join; | no. | admin; not user self re-register; **`existingFaculty` `409`.** | `@unique`. |
| **User disabled/rejected** | `UserStatus.PENDING_REJECTED/PENDING_DEACTIVATED...`? `UserStatus` enum `PENDING_APPROVAL,PENDING_REJECTED,PENDING_DEACTIVATED...`? source `enum UserStatus`. `@Roles(ADMIN) PUT status`. | `ACTIVE`/`PENDING...`,`@IsEnum`,`tokenVersion`. | no. | admin. | `@Roles`,`tokenVersion`. |
| `emailDelivery failed/UNKNOWN` | yes `emailDelivery`,`finalize`,`UNKNOWN`,`@ServiceUnavailable`. | account retained,`emailVerified=false`,OTP intact/failed conditional. | `UNKNOWN` retained. | verify/resend; **no duplicate via `existing`.** | advisory+`@unique`+`@unique` `otp`. |

**Exact `UserStatus`** enum read `schema` `UserStatus`. 

## 9. Concurrency + network analysis

- **Pre-OTP duplicate check then OTP then...** `existing*` before OTP; `@unique`; `withRegistrationLock`. **After-OTP verify** `withRegistrationLock`. But **no fully proven atomic "reserve email then verify" two-phase with no post-OTP re-check**; `@unique` backstop `P2002`. 
- **Two concurrent registrations:** advisory lock `withRegistrationLock(institution,role,email)`,`$transaction`,`P2002`. **But `existing*` before lock in `registerFaculty`; `existingAdmin` before lock; `facultyJoinRequest` after tx.** Concurrent → `@unique`+`P2002`,**not necessarily `409` message**; not guarantee no partial. 
- **Network after OTP sent / before complete:** provider `UNKNOWN`,`finalize`,`UNKNOWN`,`onDefinitiveFailure`,`clearVerification`,**account retained**,no rollback,no token. Retry verify/resend; `@unique`; `@Matches`. **`registerStudent` `emailDelivery`.** `emailService.sendOtpEmail` `PD-01`. 
- **OTP attempts + `P2002`.** **No full client offline queue for registration.** 
- **BK-02/BK-02′ root:** pre-OTP conflict. 

## 10. Privacy analysis of duplicate-email responses (no policy changed)

**Does distinct `409` before OTP reveal account existence? YES.** `@Public`, distinct message + slug/code + role/institution scope; `equalizeLoginResponse` not. **`@unique email`.** **Even `emailVerified=false`.** 

### Design options (tradeoffs; NOT implementing; no policy chosen)

| Option | Behavior | Tradeoff | 
| --- | --- | --- | 
| **A generic unified accepted response** for new/existing email before OTP; atomic uniqueness after OTP proof; generic same response/timing. | `202`/`200 "إذا كان البريد صالحًا سيصلك رمز"`. | **reduces enum; contract change; existing `409` removed; need timing equalization; don't leak via resend/verify; no token before proof.** **recommended (not applied).** |
| **Detailed after email-ownership proof** | generic before; `409`/`already exists` after OTP verified. | **still needs protected change; fine UX; no public pre-proof.** |
| **Safe recovery/resume partial account** | existing unverified → generic + `resend-otp` / verify instead of `409`. | **no duplicate; needs proof before revealing; still no public enum.** Combine. | 
| **Current distinct `409`** | hides error? no. | **BK-02/BK-02′ + `P2002` + faculty.** |

**Recommended (not applied):** **A + recovery.** But **protected + owner + F-12.** 

## 11. علاقة النتائج بتعارضات F-12

- **`auth.service.ts` protected** `a80760cb…` vs manifest `eb78f4da…bcc5b`; **`users.controller.ts` `363ec066…` vs `a77f1529…`; `email.service.ts` REPAIR-002 F-12-manifest-listed; `email.service.spec.ts`; 20 drift; manifest `9825f5cb…f9` untracked `MANIFEST_SHA256`; F-12 `verifyProtectedManifest`. NOT modified; not run.** 
- **`registerStudent`+`registerInstitution`+`registerFaculty`+`verify...` all in protected `auth.service.ts`.** 

## 12. Can BK-02/BK-02′ be fixed WITHOUT protected files? 

**Hard no for behavior.** Source confirmed in `registerInstitution`/`registerStudent` protected `auth.service.ts`. 

**Can isolate?** 
- **DTO-only changes** insufficient (check in service). 
- **Wrapper controller** `@Public` alternate route can't stop `/auth/register/institution|student`. 
- **Helper service** can't change called code. 
- **Post-OTP `@unique` + `P2002` already there** but pre-OTP `409` remains. 
- **`@forbidNonWhitelisted` no.** 

**Minimum change (later, NOT now):** edit protected `auth.service.ts` `registerInstitution`/`registerStudent`: remove pre-OTP `ConflictException`; generic accepted; **re-validate + atomic `@unique` `withRegistrationLock` + `P2002` after OTP proof**; don't reveal. 

**Without protected-file edit: no.** `@unique` prevents duplicate DB but not `409` response. **No trusted `@Decorator` ordering.** 

**F-12 protected-governance first.** 

## 13. التصميم المقترح بأقل نطاق + files + tests + owner

**Proposed (not executed; no policy silently chosen):** 
- `POST /auth/register/institution` + `.../register/student`: generic response `@Public` + rate limit; no pre-OTP `409`; `@IsEmail` `@unique`,`@IsNotEmpty`,`isStrongPassword`,`@MaxLength`,`@forbidNonWhitelisted`; **atomic post-proof uniqueness `withRegistrationLock`+`@unique`+`P2002`+`@Matches`; `UNKNOWN` no account deletion; `PENDING...`.** 
- **Faculty separate?** `registerFaculty` no OTP + `facultyJoinRequest` after tx + `existingFaculty`. **not assume same `BK-02′`.** owner. 

### Expected files (later task; NOT modified here)
- `apps/backend/src/modules/auth/auth.service.ts` (**protected; smallest `registerInstitution`+`registerStudent` changes; not here**). 
- `apps/backend/src/modules/auth/dto/registration.dto.ts` (no need unless shape; **not protected in manifest? `registration.dto` listed; F-12; not changed**). 
- `apps/backend/src/modules/auth/email.service.ts` (PD-01 done; not relevant). 
- `apps/backend/src/modules/auth/auth-otp...`/`otp-send-lifecycle.ts`. 
- `apps/backend/prisma/schema.prisma` (no new if existing `@unique`; **not**). 
- `apps/mobile/...registration...` only if contract generic. 
- `apps/backend/src/modules/auth/*.spec.ts`. 

### Acceptance tests (later; not run here)
- no pre-OTP `409`; generic new vs existing + timing; `@Public`. 
- `@unique`+`P2002`→safe `Conflict`,no partial duplicate. 
- post-OTP; `@Matches`; `@IsEmail`; insensitive; `mode insensitive`; `@forbidNonWhitelisted`. 
- `withRegistrationLock` concurrent + `P2002`. 
- `UNKNOWN` no raw OTP; `finalize`; no token before verify; `emailDelivery`; `clearVerification`. 
- no `emailVerified=false`→`409` distinct; `resend`. 
- `academicYear`...`@Roles`. protected unchanged; no F-12. 

## 14. Owner decisions required

1. **F-12 protected governance + `auth.service` + `users.controller` + `email.service`/`email.service.spec`.** 
2. **Choose duplicate-email policy** (generic vs detailed after proof; BK-02/BK-02′; `@unique email` vs
   `institutionalEmail`; **shared personal email vs `@unique`**; admin `role ADMIN`; `emailVerified=
   false`; no silent). 
3. **Safe recovery/resume partial.** 4. **Faculty `registerFaculty` no OTP + `PENDING_APPROVAL` +
   `facultyJoinRequest` after tx + `existingFaculty`.** 5. **`Institution.email` stable.** 
6. **`e8a46b1` admin-only uniqueness vs `@unique email`.** 

## STOP
Report only. **No source modified; no fix started; no real email; no secrets; no F-12; no protected.**
Waiting owner review + separate authorized task. 
