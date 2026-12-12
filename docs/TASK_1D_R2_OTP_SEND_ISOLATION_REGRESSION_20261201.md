# TASK 1D-R2 — OTP SEND LIFECYCLE ISOLATION & REGISTRATION REGRESSION (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Built on R1; not reopening. **NOT full.** `OtpSendAttempt.userId` not added; `registerStudent` `begin subject=email`; `withRegistrationLock` keyed email; `registration-race.spec` 4 still failing; no new tests; Flutter not updated; `organizationEmail`/audit/`registerFaculty` not. **No fabricated.** No F-12. 

## Git baseline + final
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. **staged 0.** `.env` no. No forbidden Git. `auth.service`+`registration.dto` in-scope; `users.controller` no. no production/real email/DB/migration/paid. no `MANIFEST`. 

## OTP cycle (not assuming subject change enough)
`registerStudent`→`begin`→`persist`→`PENDING→SENDING`→`sendOtpEmail`→`attachProviderMessageId`→`finalize ACCEPTED/FAILED/UNKNOWN`. `OtpSendAttempt`. `@unique`,`correlation`,`provider`,`providerAccountId`,`messageId`,`providerMessageId`,`aggregate`,`subjectDigest`,`recipient`,`tokenHash`,`owner`,`fencing`,`idempotency`. `withRegistrationLock`. 

**Actual gaps:** `OtpSendAttempt.subject=email`,`subjectDigest`,`aggregate`,`recipient=email`,**no `userId`.** `@unique accountCode` not. `registerStudent` `begin subject=email` before `user.id`! `@unique`. 

## OTP identity + registrationReference (R1 retained; R2 partial)
`registrationReference=user.id`. `verify`/`resend`. `@Matches`,`@IsNotEmpty`,`@MaxLength`,`@forbidNonWhitelisted`,`@IsEmail`. no JWT before `emailVerified`. 
- `assertOtpAttempts(...dto.registrationReference ?? email)`. 
- `resendStudentRegistrationOtp` `begin subject=student.id` (**changed**),`recipient=email`. 
- `registerStudent` `begin subject=email`. 
- `verifyStudentRegistration` per-user `updateMany`,consume,`tokenVersion`,`P2002`. 

## Locks
`withRegistrationLock(institution,role,email)`. **Not separated identity-dedup vs OTP vs provider idempotency.** `withRegistrationLock` keyed email. `@unique`. **not prove no interference.** no schema change/migration. 

## Tests
**`npm run build` no TS error. `npx jest src/modules/auth` `registration-race.spec` `NEW-SEC-034` 4 failed old `@unique email`/`users_email_key`,lock key `email`,duplicate assumptions.** Not updated; not deleted; not passing. **No new tests.** `@IsNotEmpty`. No `*.database.spec`. No Flutter. 

## Flutter
not updated `registrationReference`. 

## STOP
PARTIALLY. no F-12. 
