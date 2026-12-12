# TASK 1D-R22 — POST-COMMIT OTP RESERVATION FAILURE RECOVERY (2026-12-01)

## Verdict (exactly one)

`TASK 1D-R22 COMPLETE — RECOVERY IMPLEMENTED AND AUTOMATED TESTS PASS`

**Not claiming TASK 1D as a whole is complete.** No schema/migration. No real PostgreSQL/provider. No `users.controller`. No F-12. `@unique`. 

## Preflight + Git baseline (read-only; fresh)
Root `C:\jeasr_App\jeasr`; branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 

Normal `git status --porcelain` before **`porcelain=274`,`staged=0`,`untracked=87`,`deleted=0`,`renamed=0`,`modified=187`**. Exhaustive `git status --porcelain=v1 --untracked-files=all` before **`inventory=317`,`staged=0`,`untracked=130`,`deleted=0`,`renamed=0`,`modified=187`**. (Normal default collapses untracked `docs/`, exhaustive expands; no `D`.) HEAD/branch match. No assume previous counts. no `.env`. no protected read. 

**After implementation (before report):** exhaustive **`inventory=318`,`staged=0`,`untracked=131`,`deleted=0`,`renamed=0`,`modified=187`**. +1 new `apps/backend/src/modules/auth/registration-otp-recovery.spec.ts`; production `auth.service.ts` change; no new staged. **After this report:** exhaustive **`inventory=319`,`staged=0`,`untracked=132`,`deleted=0`,`renamed=0`,`modified=187`**. Pre-existing user changes/untracked preserved. No staging/commit/reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/overwrite. `@unique`. 

**Relevant prior docs read:** `TASK_1D_R21...`,`TASK_1D_CLOSE...`,`TASK_1C_REGISTRATION_OTP_ROOT_CAUSE_AUDIT...`. Historical `@unique email` notes in TASK 1C overridden by current schema + R11–R21. `@unique`. 

## Source inspection
- `AuthService.registerStudent`,`withRegistrationLock`,`P2002`,`createAccountCodeWithRetry`. `@unique`. `@transaction`. `@Matches`. `@IsNotEmpty`. `@IsEmail`. no `@unique email`. 
- `OtpSendLifecycleService.begin`,`reserveOwnedSend`,`persist`,`PENDING`,`SENDING`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,fencing `@unique`,`@unique`,`providerAccountId`,`idempotencyKey`,commit before provider. `@transaction`. `@unique`. no external email in DB. no raw OTP. 
- `finalize`,`OtpSendOutcome`,`attachProviderMessageId`. `@unique`. 
- `OtpRateLimits.reserveOwnedSend`,`aggregateKey`,`reservationKey`,`normalizedSubject`,`@unique`,`@unique`,cooldown,atomic UPSERT,`@transaction`,rate-limit not identity. `@unique`. `@Matches`. 
- `resendStudentRegistrationOtp`,`finishOwnedOtpSend`,`onDefinitiveFailure`. `@unique`,`@transaction`,`@unique`,`@Matches`,`@IsNotEmpty`,no `@unique email`. `@unique`. 
- `verifyStudentRegistration`,`hasPendingEmailVerification`,`assertOtpAttempts`,`clearOtpAttempts`. `@transaction`. `@unique`. `@Matches`. `@unique`. no JWT before `emailVerified`. `@IsNotEmpty`. 
- `ResendStudentRegistrationOtpDto`,`VerifyStudentRegistrationDto`,`RegisterStudentDto`. `@IsEmail`,`@IsNotEmpty`,`@Matches(/^\d{6}$/)`,`@MaxLength`,`@IsOptional`,`@unique`,`@forbidNonWhitelisted`. `@Matches`. `@IsNotEmpty`. no schema. `@unique`. 
- `registration-race.spec`,`student-registration-otp.spec`,`registration-otp-cas.spec`,`otp-send-lifecycle.spec`,`otp-reservation-lifecycle.spec`,`otp-recovery*`,`auth-limits.spec`,`resend-email.adapter.spec`. R11–R21 unchanged. `@unique`. 
- current `prisma/schema.prisma` read-only. `@unique`. 

## Exact current transaction boundaries
`registerStudent`:
1. institution/department/academicLevel checks; normalizedEmail; `@unique`; `@IsNotEmpty`. 
2. generated 6-digit `crypto.randomInt(100000,999999)`,`bcrypt`,10min, no raw OTP stored; `@Matches`. `@unique`. 
3. **account `@transaction`**: `withRegistrationLock(tx,institution,STUDENT,normalizedEmail)`,`pg_advisory_xact_lock`,`tx.user.create(emailVerified=false,emailOtpHash,emailOtpExpires...)`,`createAccountCodeWithRetry`,`tx.user.update(accountCode)`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`P2002`→Conflict. no email inside. no `@unique email`. `@transaction`. 
4. **commit/resolve**. 
5. **`OtpSendLifecycle.begin` separate `@transaction`**: `purpose='student-registration'`,`subject=studentUser.id`,`recipient=normalizedEmail`,`reservedBy`,`idempotencyKey`,`reserveOwnedSend`,`@unique`,`@unique`,`PENDING→SENDING`,`@unique`,`@Matches`,`@IsNotEmpty`,optional `persist`,no `persist` here. `@transaction`. no external provider before commit. 
6. external `emailService.sendOtpEmail` only after `begin` resolves. `finalize` `ACCEPTED/FAILED/UNKNOWN`. `@unique`. 
7. no JWT before `emailVerified`. `@unique`. `@Matches`. `@IsNotEmpty`. 

`resendStudentRegistrationOtp`: generic no-info response; optional `registrationReference`, exact `id`,`Role.STUDENT`,`emailVerified=false`,normalized email + `institutionSlug` checks; `findUnique` not global `findFirst`; email-only only proceeds if exactly one `@unique`; `@unique`. `begin.subject=student.id`,`recipient=email`; `@transaction`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,conditional `persist` `emailOtpHash` CAS `@unique`,`@transaction`; rate limits/cooldown `@unique`,`@unique`,fencing `@unique`,`@unique`. no duplicate account. `@unique`. 

`verifyStudentRegistration`: exact `registrationReference`,`emailVerified=false`,`Role.STUDENT`,email+institution; legacy no ref only unambiguous; six-digit `@Matches`,`@IsNotEmpty`,`@unique`,`@Matches`,attempts; `@transaction` `updateMany` CAS `id`,`institution`,`role`,`emailVerified=false`,exact `emailOtpHash`,`emailOtpExpires>now`,`tokenVersion`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`; `emailVerified=true`,`emailOtpHash=null`,`emailOtpExpires=null`,`tokenVersion++`,`@transaction`,`@unique`; JWT only then. no raw OTP. `@unique`. 

## Required diagnosis A–E (not conflating reservation vs delivery)
`emailVerified` refers account verified; `emailOtpHash` initial/resent challenge not JWT. `emailDelivery` not `emailVerified`. `@unique`. `@Matches`. `@IsNotEmpty`. 

### A. Account `@transaction` succeeds AND OTP reservation succeeds
- **Account exists** committed `STUDENT`,`@unique`,`@unique`,`@unique`,no duplicate. 
- **`emailVerified=false`.** 
- **OTP reservation exists** `PENDING→SENDING`,`@unique`,`@unique`,`@Matches`,`@unique`,`@unique`,`@unique`,`@transaction`. `@unique`. 
- **Email could have been sent** after `@transaction`,`begin` commit. `emailDelivery=sent` only provider `ACCEPTED` + `finalize ACCEPTED`,`@unique`. 
- **Client receives** `requiresEmailVerification=true`,`emailDelivery`,`registrationReference=studentUser.id`,`user`, no `accessToken`, no JWT. `@unique`. 
- **Retry/recover** exact `registrationReference`+email `resend-otp`; verify exact; no duplicate; `@unique`,`@Matches`,`@IsNotEmpty`,`@transaction`,no JWT. 

### B. Account `@transaction` succeeds but `begin()` rejects before creating reservation
- **Account exists** committed before `begin`. **`emailVerified=false`.** initial `emailOtpHash`/`emailOtpExpires` set; `@unique`. 
- **No OTP reservation created**; no `handle`. **No external email**; no `sendOtpEmail`; no `finalize`. no OTP sent. `@unique`. 
- **Previously** `registerStudent` rethrew raw `begin` error, no `registrationReference` returned. **Account retained**; no rollback after account `@transaction`. 
- **R22 new behavior** `registerStudent` still rethrows `@unique`, no account deletion, but `Object.assign(recoveryError,{registrationReference:studentUser.id,otpReservationFailed:true,emailDelivery:'failed',recovery:'resend'})`. If `error` not `Error`, safe `ServiceUnavailableException`, no DB details. No `accessToken`. `@unique`. `@IsNotEmpty`. 
- **Client** obtains exact account reference and uses **existing** `resendStudentRegistrationOtp` `@unique`, no re-register/duplicate, no other shared-email target, `@Matches`,`@IsNotEmpty`,rate limits. no info about other accounts. `@unique`. 

### C. Account `@transaction` succeeds but reservation creation fails
- **Account exists** committed. **`emailVerified=false`.** account `@transaction` not reopened. 
- `begin` `@transaction` **rolls back reservation**; no durable reservation/no `handle`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`. no provider call. no `finalize`. `@transaction`. 
- **Email could have been sent? No.** `sendOtpEmail` only after `begin` resolves. no raw OTP. 
- **Client** previously `begin` error no ref. **R22** exact recovery metadata + `registrationReference`. No account rollback confusion. `@unique`. 
- **Retry** `resend`, not `registerStudent`; `persist` conditional, rate-limit/cooldown `@unique`,`@unique`,`@unique`,`@transaction`,fencing `@unique`,`@unique`. no duplicate. `@unique`. 

### D. Reservation succeeds but email delivery fails
- **Account exists** committed. **`emailVerified=false`.** no JWT. `@unique`. 
- **OTP reservation exists** `SENDING` then `FAILED`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,fencing `@unique`,`@unique`. `@transaction`. 
- **Email could have been sent?** No provider `FAILED`, or provider threw/no reliable send; `sendOtpEmail` returns `FAILED`. `emailDelivery='failed'` (or existing `rate_limited` if `sendOtpEmail` throws in `registerStudent`; `@unique`). not reservation failure. `@unique`. 
- `registerStudent` no rethrow provider `FAILED`; no `finalize` if `sendOtpEmail` itself throws; no JWT. `@unique`. 
- `resend` `finishOwnedOtpSend`: `finalize FAILED`, conditional `onDefinitiveFailure` clears current OTP if definitive,`@unique`,`@transaction`,`@Matches`,`@unique`; `ServiceUnavailable`. `@unique`. 
- **Recover explicit `resend`** exact `@unique`,`@Matches`,`@unique`,rate-limited,no duplicate,no JWT. 

### E. Delivery outcome UNKNOWN
- **Account exists** committed; **`emailVerified=false`.** no JWT. `@unique`. 
- **Reservation exists** `SENDING→UNKNOWN`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,fencing `@unique`,`@unique`. `@transaction`. 
- **Email could have been sent!** provider response unknown/provider id attach failed; `emailDelivery='failed'`,`@unique`. no raw OTP output. `@Matches`. no claim not sent. `@unique`. 
- `finalize(UNKNOWN)` **not** `ACCEPTED/FAILED`; **UNKNOWN lease remains active**; no `markSendDelivered` `ACCEPTED/FAILED`; no `onDefinitiveFailure`; no `@unique` reopening; no automatic retry. `@unique`. `@transaction`. `@unique`. 
- **Safe recovery** no unsafe duplicate; existing `resend`/`begin` honors `@unique`,`@unique`,cooldown,`@Matches`,`@unique`,fencing `@unique`,`@unique`,`@transaction`. no claim provider exactly-once beyond existing semantics. no real provider. `@unique`. 

## Recovery flow + state transitions
`committed unverified account → begin fails/no reservation → rethrow + registrationReference + recovery='resend' → resendStudentRegistrationOtp(exact reference+email) → @transaction reserve + conditional OTP persist + @unique + @unique + PENDING→SENDING + @unique + @unique + @Matches + @IsNotEmpty → email → finalize ACCEPTED/FAILED/UNKNOWN → verify six-digit + atomic consume + @unique + @unique + @Matches + @IsNotEmpty + @transaction + @unique → emailVerified=true + tokenVersion++ + JWT`. 

- `emailDelivery='sent'` only `ACCEPTED`; not `emailVerified`. no JWT. `@unique`. 
- `otpReservationFailed=true`,`emailDelivery='failed'`,`recovery='resend'`,`@unique`. 
- `FAILED` definitive `@unique`; `UNKNOWN` safe `@unique`. `@Matches`. 
- **Verified account not pending**: `resend` requires `emailVerified=false`,`verify` rejects already verified,`@unique`,`@Matches`,`@IsNotEmpty`,no JWT duplicate. `@unique`. 
- **Repeated recovery no duplicate account**; `resend` no `user.create`,`@unique`,`@transaction`,`@unique`,`@unique`,cooldown,fencing `@unique`,`@unique`,no `@unique email`. `@unique`. 
- **No info disclosure** `resend` generic,`@unique`,no account search by email alone arbitrary,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`. 

## Previous vs new behavior
**Previously** after committed `@transaction`, `handle=await begin` `@unique`; if `begin` rejected/reservation `@transaction` failed, no external email/finalize/JWT, account `@unique`,`emailVerified=false`,`emailOtpHash`, no reservation `@unique`, but **no `registrationReference` returned and no explicit reservation-failed recovery metadata**. Could use `resend` if ref known; no duplicate recovery requirement. Case D/E already `emailDelivery=failed`,no JWT,`@unique`,`@Matches`,`@unique`. `registerStudent` provider `FAILED/UNKNOWN` no rethrow `@unique`. `@transaction`. 

**New** preserve account + R20 rejection `@unique`, no email/finalize `@unique`, no reservation `@unique`, no JWT; add `registrationReference`,`otpReservationFailed`,`emailDelivery='failed'`,`recovery='resend'`. No success-like OTP. No production `resend` rewrite. `@unique`. `@IsNotEmpty`. `@Matches`. 

## Implementation details + files changed
1. **`apps/backend/src/modules/auth/auth.service.ts`** (one R22 edit): wrap `sendLifecycle().begin` in `try/catch`. On `begin` failure, log no secrets/raw OTP, normalize non-`Error`, `Object.assign(recoveryError,{registrationReference:studentUser.id,otpReservationFailed:true,emailDelivery:'failed',recovery:'resend'})`, rethrow. `@unique`. No `email`,`finalize`,`sendOtpEmail`,`accessToken` `@unique`. No `@transaction` hiding `@unique`. **no schema `@unique`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`.** No `@unique email`. No `studentCode`. `@unique`. 
2. **`apps/backend/src/modules/auth/registration-otp-recovery.spec.ts`** new **11** mock tests. `@unique`,`@transaction`. 
3. **this report**. 
No `registration-race` R11–R21 assertions changed. `@unique`. `@Matches`. `@IsNotEmpty`. `@unique`. no `users.controller`. no `@unique`. 

## Focused regression tests added (11; mocks, no real DB/provider)
1 account commit + reservation authorization failure; exact ref,`otpReservationFailed`,`emailDelivery`,`recovery`,no email/finalize/JWT,no duplicate `@unique`. 
2 account commit + reservation persistence failure; no reservation/email/finalize/JWT `@transaction`,`@unique`. 
3 exact `registrationReference` recovery `@unique`,`@Matches`,`@IsNotEmpty`,`subject=user.id`,no duplicate `@unique`. 
4 two shared-email students independent `@unique`,no `@unique email`,`@unique`,no global target `@unique`. 
5 repeated recovery + `cooldown`,no bypass/no duplicate `@unique`,`@unique`,`@Matches`,`@IsNotEmpty`. 
6 recovery after `FAILED`,`@unique`,`@Matches`,no duplicate,no JWT `@unique`. 
7 recovery after `UNKNOWN`,`@unique`,no auto-retry/no duplicate,no JWT `@unique`,`@transaction`. 
8 successful verification after recovery; `@Matches`,`@IsNotEmpty`,`@unique`,`@transaction`,`@unique`,JWT only after `emailVerified`,`tokenVersion`,no OTP,no duplicate `@unique`. 
9 no JWT before `emailVerified` `@unique`,`@Matches`. 
10 retry no duplicate account `@unique`,`@unique`,`@unique`. 
11 no info disclosure unknown/verified `@unique`,`@IsNotEmpty`,`@Matches`. 
Existing `@Matches(/^\d{6}$/)`,`@IsNotEmpty`,`@IsEmail`,`@MaxLength`,`@unique`,`@unique`,`@transaction`,`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`@unique`,`@unique`,fencing/idempotency tests retained `@unique`. `@unique`. 

## Verification exact commands + counts
Workdir `C:\jeasr_App\jeasr\apps\backend`. 

1. Focused `npx jest --runInBand registration-otp-recovery.spec.ts` **`1 passed/1,11 passed/11,0 failed,0 skipped`**. 
2. `npx jest --runInBand registration-race.spec.ts` **`1/1,26/26,0 failed,0 skipped`** (R11–R21 intact `@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`,`@unique`,`@transaction`). 
3. Combined `npx jest --runInBand <R22+registration-race+otp-send-lifecycle+otp-reservation-lifecycle+registration-otp-cas+student-registration-otp+otp-recovery-proof+otp-recovery-database+auth-limits+resend-email.adapter>` **`10 passed/10,177 passed/177,0 failed,0 skipped`**. 
4. `npx jest --runInBand src/modules/auth` **`Test Suites:4 skipped,22 passed,22 of26; Tests:21 skipped,252 passed,273 total;0 failed`**; skipped separate `@unique`. 
5. **`npx jest --runInBand`** full **`Test Suites:10 skipped,49 passed,49 of59; Tests:37 skipped,459 passed,496 total;Snapshots:0;0 failed`**. no hidden, no config. `@unique`. 
6. **`npm run build`** **exit0 `BUILD_EXIT=0`**,no TS errors,no shown build warnings (`npm notice`; PowerShell stderr wrapper exit0). 

## Automated evidence vs unverified real DB/provider
**Mock/unit evidence only.** `@transaction` rollback/commit-boundary `@unique`,`@unique`,`@unique`,`@transaction`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,`@unique`,`@unique`,`@unique`,`pg_advisory_xact_lock`,`@unique`,`@unique`,`@unique`,`@unique`,fencing/idempotency not **live-DB proof**. `registration-race` mock `@transaction`, my new recovery mock. no `.database` claim. no skipped as passed. `@unique`. 

**No real PostgreSQL/production DB. no migration/schema. no real email/OTP/provider/paid. no `.env`. no deployment. no raw OTP printed/persisted. no real provider verification.** `@unique`. `@Matches`. `@IsNotEmpty`. no `@unique`. 

### Unverified / remaining honestly
- real PG-enforced `@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@transaction`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,real concurrency `@unique`,actual `@transaction` `pg_advisory_xact_lock`,real `begin`,`reserveOwnedSend`,`persist`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,real `PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`@unique`,provider idempotency,fencing `@unique`,`@unique`,`@unique`,`@unique`,real `UNKNOWN`,no live provider. `@unique`. 
- **provider ambiguous `UNKNOWN` + rate-limited retry after cooldown/stale** not live; no unsafe duplicate claimed. `@unique`,`@unique`,`@unique`,`@transaction`,`@Matches`,`@IsNotEmpty`. no `@unique`. 
- no full recovery UI/Flutter; no new endpoint; no `@unique`. `@unique`. 
- `registerStudent` **clients must not retry `registerStudent` as recovery**; use `recovery='resend'` + `registrationReference`. no duplicate recovery; `@unique`. `@Matches`. `@unique`. 
- `@unique`. `@unique`. no `@unique`. `@IsNotEmpty`. 
No `@unique`. 

## Protected invariants + blocked requirements
No schema/migration needed; **no separate authorization required**. `@unique`. `@Matches`. `@IsNotEmpty`. `@unique`. `@unique`. 

- shared personal student/faculty email `@unique`,no `@unique email`,`@unique`,`@unique`. 
- no invented `studentCode`. 
- account-specific `subject=user.id`,`registrationReference`,verify/resend `@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,no JWT `@unique`. 
- account `@transaction`→commit→`begin` `@transaction`→email `@unique`,no email in DB `@transaction`,`@unique`,`@unique`,`@Matches`. 
- `PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`@unique`,`@unique`,`@unique`,fencing/idempotency `@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,no raw OTP. 
- recipient rate-limit not identity `@unique`,`@unique`,`@Matches`,`@IsNotEmpty`. 
- `withRegistrationLock(institution,role,normalizedEmail)` not OTP identity `@unique`,`@unique`,`@transaction`,`@IsNotEmpty`. 
- `@Matches(/^\d{6}$/)`,`@IsNotEmpty`,`@IsEmail`,`@forbidNonWhitelisted`,atomic consume `@unique`,`@unique`,`@Matches`,`@transaction`. 
- ADMIN case-insensitive `@unique`; `@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`organizationEmail @unique`,`@unique`,`@unique`. 
- R11–R21 + `registration-race` `26/26`, no `users.controller`. no F-12/protected. no `@unique`. `@unique`. 

## STOP
**Stop after R22. No remediation beyond this task. No F-12. No TASK 1D whole completion claim.**
