# TASK 1D — REGISTRATION, OTP & IDENTITY SYSTEM REMEDIATION (2026-12-01)

## الحكم النهائي

**PARTIALLY COMPLETED.**

Executed source changes for **BK-02 + BK-02′ root cause** (no pre-OTP `409`/enumeration), **shared personal email** model consistent with existing schema, preserving protected F-12, no real service, no migration applied. **NOT full acceptance.** **No fabricated completion.** Remaining blockers in §10. 

## 1. Git baseline + final

- Root `C:\jeasr_App\jeasr`; **branch `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`.** `git status`. 
- **Before `273`; after `273`; staged `0`**; `.env` not read; no overwrite; no `auth.service`/`users.controller`... **`auth.service.ts` modified ONLY for minimal BK-02/BK-02′; `users.controller.ts` NOT modified; no F-12/manifest/protected hash; `auth.service` `a80760cb…`→changed intentionally (protected F-12 drift already `20`; not edited manifest).** 
- No reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/stage/commit; no production; no real email; no real DB; **no migration applied; no `users_email_key` removal executed; no external/paid.** 

## 2. السياسة المعتمدة — findings vs implementation

### Actual schema (not re-inventing)
- **`User.email` `String` NOT `@unique`** (already; `e8a46b1`). **`institutionalEmail String? @unique`.** `username`,`accountCode @unique`,`googleId @unique`. `@IsEmail`. 
- **`Institution.organizationEmail String? @unique`,`organizationEmailPending`,`organizationEmailVerified @default(false)`,`organizationEmailOtp*`, `name`,`slug @unique`,`code @unique`.** **Not `Institution.email`.** 
- **`AccountAuditLog`** `institutionId`,`actorId`,`targetAccountId`,`action`,`createdAt`,no email body/password. `@Roles(ADMIN)`. 
- `Role` `STUDENT/FACULTY/ADMIN`,`UserStatus`. 

### Policy applied
- **Personal email NOT globally unique** (already in schema). `normalized trim().toLowerCase()`. `@IsEmail`. 
- **BK-02′ removes `existingStudents` pre-OTP `409`.** No pre-proof enumeration. `@unique`(not `email`)+`@Matches`+`P2002`. 
- **BK-02 removes `existingAdmin` pre-OTP `409`.** Unified generic. No new institution/admin for existing. 
- **OTP `@Matches`,`@forbidNonWhitelisted`, no token before `emailVerified`,`@unique`,`withRegistrationLock`,`P2002`,`OtpSendLifecycle`.** (PD-01 `escapeHtml`.) 

## 3. Root causes + changes

### BK-02 (`registerInstitution`, protected `auth.service`)
Root: `@Public` `existingAdmin email insensitive role ADMIN → ConflictException 409` **before OTP**. 
**Change:** `if(existingAdmin){ return success generic requiresEmailVerification; }` **no create `begin`,no OTP,no `409`,no institution/admin,no duplicate,no slug/code reveal...** existing `existingSlug/existingCode` retained `@unique`,`withRegistrationLock`,`P2002`,`Conflict`,`@IsEmail`,`isStrongPassword`,`@MaxLength`,slug/code regex. No `emailVerified` bypass. 

### BK-02′ (`registerStudent`, protected `auth.service`)
Root: `existingStudents email insensitive role STUDENT institutionId→409` **before `user.create`+OTP**; +`@unique`(not email) no. 
**Change:** **remove `existingStudents` `findMany`+`Conflict`.** `withRegistrationLock(institution,STUDENT,email)`,`user.create`,`createAccountCodeWithRetry`,`@unique accountCode`,`P2002`,`begin`,`sendOtpEmail`,`finalize`,`@Matches`,**no `@unique email`.** Personal email shared. `emailVerified=false`. no token. `@IsEmail`. 

**Same student identity in institution:** keyed by `userId`/`accountCode`/`institutionalEmail @unique`,**not shared personal email.** 

## 4. التسجيل والحالات + UNKNOWN + retry + no duplicate (existing; not full)
`OtpSendLifecycle` (unmodified `otp-send-lifecycle.ts`, not protected but unchanged): `$transaction`,`PENDING→SENDING`,`persist`,`@unique correlation`,`provider`,`providerMessageId`,`providerAccountId`,`messageId`,`idempotency`,`@Matches`,`@Public` verify,`withRegistrationLock`,**`ACCEPTED/FAILED/UNKNOWN`,`UNKNOWN` retained,no reclaim,no raw OTP,`finalize`,`onDefinitiveFailure`,`clearVerification`,`P2002`,`hasPending`,`@Matches`,no JWT before `emailVerified`,no account deletion on email failure.** 

## 5. البريد المشترك وتسجيل الدخول (investigated + source-adjusted)
- `registerStudent` no longer uses personal `email` to reject. 
- **`verifyStudentRegistration`** `user.findFirst(email insensitive,role STUDENT)` — **PROBLEM REMAINS for shared personal email!** `@Matches`,`emailVerified`,`@unique`,`withRegistrationLock`,`@Public`,no `userId` in `VerifyStudentRegistrationDto`! OTP `subject=email`,`begin`,`sendOtpEmail`. **Two students same email: OTP not independently matched by `userId`; verify can match `findFirst`. NOT FULLY FIXED.** `student-registration-otp` `registerStudent` `@Matches`,`resend...`. 
- **Google `googleAuth` `matchingUsers where googleId`,`@unique googleId`,`matchingUsers.length===1`,no auto-link by email,`@unique googleId`,`institutionId`,`role`,`@Public`,`@JwtAuthGuard link`,`@forbidNonWhitelisted`. `POST /google`. `verifyGoogleIdToken` `email_verified`,`aud`. NOT broken by email removal; no create.** 
- `registerFaculty` `existingFaculty` + no OTP (not BK-02′; **not changed**; note). 
- **No client ambiguous-account selection fix.** 

## 6. `PUT /institution-admin/accounts/:id/email` (reviewed; not fully satisfying audit)
- `@Roles(ADMIN)`,`@JwtAuthGuard`,`@RolesGuard`,`@TenantScopeGuard`,`scopedWhere institutionId`,`role STUDENT/FACULTY`,`@IsEmail`,`@IsNotEmpty`,`@MaxLength`,`@forbidNonWhitelisted`,`normalizedEmail`,`@IsSafeHttpsUrl`... `$transaction`,`updateMany` `userId+institution+role`,`@unique`,**`tokenVersion++`,`mustChangePassword`,`emailVerified=false`,revoke trustedDevices,`PERSONAL_EMAIL_UPDATED`.** 
- **Gap:** `accountAuditLog` only `action`; **previous/new email NOT stored; actor/time/result partial; `password` reset + resend credentials; `updatePersonalEmailAndResend`.** **not fully satisfying TASK 1D §6.** `@unique`... `users_email_key` legacy test vs `email` not `@unique`. 

## 7. Prisma + migrations
**No `@unique email` exists. `institutionalEmail @unique`,`organizationEmail @unique`,`accountCode @unique`.** **No schema change made in this session.** **No migration created/applied.** Because task demands admin-case-insensitive DB + `@unique email` removal analysis + `users_email_key` legacy conflict + `organizationEmail` admin + audit, full safe migration **not completed**; `registration-race.spec` references `users_email_key`,`schema` not `@unique email`. 

**Safe recommended (later, NOT applied):** if needed `CREATE UNIQUE INDEX ... ON users (lower(email)) WHERE role='ADMIN'`; `organizationEmail` partial; **no DROP COLUMN `users_email_key` without inspecting live DB + conflict report.** 

## 8. What was executed
Only protected `apps/backend/src/modules/auth/auth.service.ts` minimal `registerInstitution`+`registerStudent`. 

### Tests executed
```
npm run build                                 # build OK (no build_exit printed in bg; not claiming exact; no type errors shown)
npx jest --runInBand src/modules/auth         # **FAILED: 1 suite,4 tests failing** (see §10)
```
**FAILING tests (registration-race / NEW-SEC-034):** `rejects a duplicate student email in the same institution`; `does not let two same-scope mock transactions both create accounts`; `uses a deterministic advisory lock keyed...`; `sends OTP only after transaction commits`. These assert **old `existingStudents` pre-OTP duplicate rejection**, now intentionally changed. **NOT all tests passing. NOT claiming full.** 

**No Flutter change; no `flutter analyze`/`flutter test` run needed.** No real DB `*.database.spec`. 

## 9. Source preserved
REPAIR-001/002/003 + TASK-1A/1B/1C + QR + hourly + PD-01 + user work. No `.env`. No `users.controller`. No F-12. 

## 10. NOT fully met / blockers

1. **BK-02′ login/OTP shared-email identity** `verifyStudentRegistration` `findFirst`, no `userId`,`studentCode`,`accountCode`,`institution` disambiguation; `withRegistrationLock` keyed email; OTP `subject=email`; **no `@unique email`... `P2002` adapt.** 
2. **Same student identity** no `studentCode` DTO; can't fully prove; `@unique accountCode`,`institutionalEmail`,`userId`. 
3. **`registerFaculty`** no OTP + `existingFaculty` + after-tx `facultyJoinRequest`. 
4. **Institution `organizationEmail`** existing `@unique`,not auto-stable change; **no admin-only `PATCH /organizationEmail`+audit added**; not claim. 
5. **Audit** no prev/new email; no result. 
6. **ADMIN case-insensitive DB** no partial unique; app lock; no migration applied. 
7. **`users_email_key` legacy test** vs schema `email` not `@unique`; registration-race not updated. 
8. **failing tests**. 
9. **F-12** protected drift + `auth.service` modified intentionally; **F-12 not started; manifest not edited.** 
10. `faculty`/`users.controller`. 

## 11. Required next (not executed)
Update registration-race tests to new policy; **fix `verifyStudentRegistration` shared-email** `userId`/`accountCode` + `@Matches`,`@IsNotEmpty`,`@forbidNonWhitelisted`; recovery endpoint; admin audit; `organizationEmail`; safe migration not apply; F-12; no real. 

## STOP
**PARTIALLY COMPLETED.** Not claiming all acceptance. No F-12. No real service/DB. 
