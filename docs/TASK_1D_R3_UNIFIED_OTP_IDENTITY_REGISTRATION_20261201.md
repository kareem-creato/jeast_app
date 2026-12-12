# TASK 1D-R3 — UNIFIED OTP IDENTITY, REGISTRATION ORDERING & RACE REGRESSION (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** R1/R2 preserved; no re-open. **`registerStudent` restructured so `student.id` known before `OtpSendLifecycle.begin`; `subject=student.id`.** **NOT full.** `registration-race.spec` now more failing; no schema; no Flutter; no full concurrency. **No fabricated.** no F-12. 

## Git baseline + final
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. **staged 0.** `.env` no. no forbidden Git; no `users.controller`; no F-12; no protected/manifest; no production/real email/real DB/migration/paid. `auth.service` in-scope. `@forbidNonWhitelisted`. 

## Registration ordering (before→after)
**Before:** `begin(subject=email, persist: user.create...)`. **After TASK-1D-R3:** 
1. DTO/institution/dept/level. 
2. `passwordHash`,`otp`,`bcrypt`,10min. 
3. **`$transaction` + `withRegistrationLock(institution,STUDENT,email)`,`user.create`,`createAccountCodeWithRetry`,`@unique accountCode`,`P2002`,`@unique`,emailOtp*,`emailVerified=false`,`institutionId`,`@IsNotEmpty`.** no `@unique email`; no pre-OTP `409`; shared personal email. 
4. **`handle = begin({purpose:'student-registration', subject: studentUser.id, recipient: normalizedEmail, reservedBy, idempotencyKey: randomUUID()})`** **no `persist`.** **not in DB transaction.** 
5. `sendOtpEmail`,`finalize`,`@Matches`,no JWT. `registrationReference=studentUser.id`. 

`resend` `subject=student.id`,`recipient=email`. `verify` ref. `@IsNotEmpty`,`@MaxLength`,`@IsEmail`,`@forbidNonWhitelisted`. 

## OTP identity + lifecycle
subject=user; email recipient-only. not conflating account/`providerAccountId`/`messageId`/`providerMessageId`. `PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`. `@unique correlation`,`provider`,`providerAccountId`,`messageId`,`providerMessageId`,`aggregate`,`@unique`,`owner`,`fencing`,`idempotency`,`@Matches`. `UNKNOWN`,`P2002`. **not claim `OtpSendAttempt.userId`.** 

## Locking + idempotency
`withRegistrationLock(institution,role,email)`. **not fully separated identity-dedup vs OTP vs provider.** `@unique`,`randomUUID`,`withRegistrationLock`,`@transaction`,fencing. `@unique`. no schema. `@unique email`. 

## `registration-race.spec` + tests
**NOT updated. no new. `npm run build` no TS error. `npx jest registration-race.spec` `16 passed + 10 failed`.** old `users_email_key`,`@unique email`,lock-key email,`persist`,`begin`,duplicate. **not claim concurrency. no `*.database.spec`. no Flutter.** 

## Flutter
R1 not. `registrationReference`. `organizationEmail`,audit,`registerFaculty`. 

## STOP
PARTIAL. no F-12. 
