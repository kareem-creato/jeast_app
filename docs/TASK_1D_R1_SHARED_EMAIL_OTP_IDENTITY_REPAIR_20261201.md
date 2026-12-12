# TASK 1D-R1 — SHARED-EMAIL OTP IDENTITY BINDING & REGISTRATION RECOVERY (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Core `registerStudent` + `verifyStudentRegistration` + `resendStudentRegistrationOtp`
shared-email OTP identity binding executed. **NOT full.** `organizationEmail`, admin audit, `registerFaculty`,
full `registration-race` update, Flutter contract, BK-02 no-blocked-path hardening not all done. **No fabricated.**

## Git baseline + final
Root `C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. 
**staged 0.** `.env` not read. No forbidden Git; no `users.controller`; no F-12/manifest/protected hash; no
`auth.service` historical restore; `auth.service` modified in-scope. No real email/OTP/token; no production; no real DB;
no migration applied. `@forbidNonWhitelisted`. 

## Pre-investigation (register→OTP→Prisma)
`registerStudent`→`verifyStudentRegistration`→`resendStudentRegistrationOtp`; `registerInstitution`→`verifyInstitutionRegistration`; `OtpSendLifecycle`; `AccountCode`; registration UI. 
- `registerStudent` (TASK1D no `existingStudents`) creates independent `user`,`accountCode`,`emailOtpHash`,`@unique accountCode`,`P2002`,`withRegistrationLock`,`begin(subject=email)`. 
- **`verifyStudentRegistration` was `findMany(email...)take2 if length!==1`; `assertOtpAttempts('student-registration',email)`.** 
- `OtpSendAttempt` has `attemptId`,`tokenHash`,`subjectDigest`,`recipientHash`,`aggregateKey`,`purpose`,`provider`,`providerAccountId`,`messageId`,`providerMessageId`,`correlationToken`,`@unique`,`owner`,`fencing`,`idempotency`,**NOT `userId`.** OTP `emailOtpHash` per `User`. `@Matches`. 
- `accountCode` generated inside `begin.persist`, returned after; not a registration-challenge. 
- `withRegistrationLock(institution,STUDENT,email)` keyed email. 

## Registration reference design
**`registrationReference`** (safe, unguessable `User.id` uuid; returned in `registerStudent` response; already `user.id`; NOT expose secret; targets THIS account; no account takeover by editing `email`/`institutionSlug`.) 
- `VerifyStudentRegistrationDto.registrationReference? @IsOptional @IsString @IsNotEmpty @MaxLength128`. 
- `ResendStudentRegistrationOtpDto.registrationReference?`. 
- `@IsEmail` `email`,`@Matches^\d{6}$`,`@IsNotEmpty`,`@forbidNonWhitelisted`. 

## OTP binding (no `findFirst`; no arbitrary shared-email)
**`verifyStudentRegistration`:** if `registrationReference`, `user.findUnique({id})` + `role STUDENT`,`!emailVerified`,`user.email==email`,`institution`,**OTP `emailOtpHash`,`emailOtpExpires`,`@Matches`,`failedAttempts`,`assertOtpAttempts`,`@unique`,`tokenVersion`,`@transaction updateMany({id,institutionId,role,emailVerified=false,emailOtpHash,emailOtpExpires>now,tokenVersion})` consume `emailOtpHash=null`,`emailOtpExpires=null`,`tokenVersion++`,`emailVerified=true`.** `P2002`. `clearOtpAttempts(...dto.registrationReference ?? email)`. **No JWT before `emailVerified`.** 
- `assertOtpAttempts('student-registration', dto.registrationReference ?? email)`. 
- **Legacy without reference:** `findMany` `take2 if length!==1`,**never `findFirst`/arbitrary on shared email.** (backward compatible.) 
- `resendStudentRegistrationOtp`: `registrationReference` `findUnique` + checks, else `matches length===1`, generic; `@Matches`,`@unique`,`@transaction updateMany`,`emailOtpHash`; `UNKNOWN`; `begin`/`finalize`; no arbitrary. 

## OTP independence + concurrency
Two students shared email: independent `user`,`emailOtpHash`,`emailOtpExpires`,`accountCode`,`tokenVersion`,`@unique`. OTP for A can't activate B. `registrationReference`. `P2002`. **Honest gap:** `OtpSendAttempt.subject=email`,`aggregateKey`,`withRegistrationLock` keyed email,`assertOtpAttempts` legacy `email`,`recipient=email`,**not fully switched `subject=userId`.** `registerStudent` `begin subject=email`. `resend` `begin subject=email`. `@unique`. **No real concurrent DB test run.** `@forbidNonWhitelisted`. 

## BK-02 `registerInstitution` recovery (partial)
Existing `existingAdmin` → generic no 409; no create. **But no actual OTP verify/resend on existing `registrationReference`/institution for `registerInstitution`; safe recovery not fully wired.** `registerStudent` `registrationReference`. `@unique slug/code`,`withRegistrationLock`,`P2002`. `verifyInstitutionRegistration`. 

## Files
`auth.service.ts`(protected, in-scope): `registerStudent` `registrationReference`; `verifyStudentRegistration`; `resendStudentRegistrationOtp`. 
`registration.dto.ts`: `registrationReference`. `MaxLength`. 
**Not** `registerFaculty`,`organizationEmail`,`users.controller`,`otp-send-lifecycle`,`schema`,migration. 
**Not Flutter** (registration provider/dialog not updated to send `registrationReference`). 

## Tests
**Executed `npm run build` no TS error. `npx jest src/modules/auth` `registration-race.spec` still 4 failing `NEW-SEC-034` old duplicate/lock assumptions; NOT updated. NOT all passing. No new tests added. NOT claiming.** No `*.database.spec`. No Flutter. 

## Remaining + STOP
`organizationEmail`, admin audit, `registerFaculty`, `registration-race` updates, Flutter `registrationReference`, BK-02 safe OTP recovery, subject=userId. **No full close.** No F-12. 
