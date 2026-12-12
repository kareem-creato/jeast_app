# TASK 1D-R5 — REGISTRATION IDENTITY SEMANTICS, TRANSACTION BOUNDARIES & OTP ISOLATION (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** R4 diagnosis reviewed + source/test inspected. **Not stopped at diagnosis.** **No new source change in R5.** `registration-race.spec` still `16+10`. **Constraints not violated.** Not claiming TASK1D complete. no F-12. 

## Git baseline + final
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. **staged 0.** `.env` no. no forbidden Git; no `users.controller`; no F-12/manifest/protected hash; no `MANIFEST_SHA256`. no production/real email/paid/real DB; no migration; no schema. `@unique`. 

## R1/R2/R3 preserved
Shared personal email (student+faculty). no `@unique email`. `@unique`. no global `findFirst` email. `registrationReference`. `@Matches`,`@IsNotEmpty`,`@IsEmail`,`@MaxLength`,`@forbidNonWhitelisted`. no JWT before `emailVerified`. `subject=user.id`,`recipient=email`. R3 restructure. 

## 10 R4 failures — cause + class + smallest (not done; tests not weakened)
See `TASK_1D_R4...`. 
1 lock `toBeLessThan(-1)`recv1. 2 `$transaction`1→2. 3 order. 4 `rejects duplicate`resolved. 5 `length1→2`. 6 `reserveOwnedSend` email `race.example@test`. 7 reservation args. 8 `user-1`vs`email`. 9 order. 10 `user-1`vs`user-2`. 
**No `registration-race.spec` test deleted/skipped/weakened. no source revert.** no `users_email_key`,`@unique email`. 

## Lock invariants (not invent `studentCode`)
- **Registration/account:** `withRegistrationLock(institution,STUDENT,email)`,`pg_advisory_xact_lock`,`@unique accountCode`,`@unique`,`P2002`. not `@unique email`. shared personal email. `@IsNotEmpty`. 
- **Per-account OTP:** `subject=user.id`,`@unique`,`@unique correlation`,`@unique`,`subjectDigest`,`aggregate`,`recipient`,`idempotencyKey`,`owner`,`fencing`,`@Matches`. 
- **Abuse:** `otp-send:student-registration:...`,`assertOtpAttempts`,`@unique`,not claim shared-email policy. 

**Not fully separated in code.** `withRegistrationLock` keyed email. no `OtpSendAttempt.userId`. no schema. 

## Transaction ordering
`create account→persist accountCode→commit→begin reserve→send→finalize`. no external email in DB tx. no OTP before account stable. advisory `xact`. `P2002`. `@transaction`. `UNKNOWN`. `@unique`. 

## OTP lifecycle
`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`. `begin`.`@transaction`. `persist` optional. `@unique`. `@Matches`. `verify` `registrationReference`,`@IsNotEmpty`,`@MaxLength`,`@IsEmail`,`@forbidNonWhitelisted`,`updateMany`,consume,`tokenVersion`,`P2002`,no JWT. `@unique`. 

## Flutter
`registrationReference`. not verified `recoverable after restart`. no OTP storage. no `@forbidNonWhitelisted`. 

## Tests honesty
no new concurrency barriers; no real PostgreSQL; no real concurrency claim. `npm run build` no TS error. `npx jest registration-race.spec` `16+10`. no `*.database.spec`. no Flutter. 

## STOP
PARTIAL. no F-12. 
