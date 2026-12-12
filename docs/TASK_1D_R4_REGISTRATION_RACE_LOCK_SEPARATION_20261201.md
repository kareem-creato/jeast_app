# TASK 1D-R4 — REGISTRATION RACE TESTS, LOCK SEPARATION & OTP ISOLATION PROOF (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Failure diagnosis executed first. R1/R2/R3 preserved. **No new source change in R4. NOT full.** `registration-race.spec` `16 passed + 10 failed`. **No test deleted/skipped/weakened.** no F-12. 

## Git baseline + final
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. **staged 0.** `.env` no. no forbidden Git. `auth.service`(R3) in-scope; `users.controller` no; `otp-send-lifecycle` no; `schema` no; no migration. no production/real email/paid. 

## Diagnose 10 failing tests first (captured `npx jest registration-race.spec`; `16+10=26`)

| # | Test (NEW-SEC-034 › student registration › …) | Failed assertion/exception | Class | Smallest correct repair (not done) | 
| --- | --- | --- | --- | --- |
| 1 | `uses a deterministic advisory lock keyed by institution, role, normalized email` | `expect(...).toBeLessThan(-1)` recv `1` | **(2) old lock-key assumption** | assert `registrationLockKey` behavior; **separate lock responsibility; not claim renamed key w/o invariant; not remove lock**; update expected. |
| 2 | `creates the account and account code only after...` | `$transaction` expected1 recv2 | **(3) old `begin`/`persist` contract** | restructure test; `$transaction` account + `begin` separate `@transaction` (R3 intentionally separates; no external email in DB tx; **not merge if breaks `subject=user.id`**); `@unique accountCode`,`P2002`. |
| 3 | `sends OTP only after transaction commits` | order `toBeLessThan` recv7 | **(3)** + order | update ordering; `begin` after account tx + commit; `@transaction`; send after `begin`; no email inside. |
| 4 | `rejects a duplicate student email in same institution` | `rejects.toBeInstanceOf` **resolved instead rejected** | **(1) old unique-email** | policy shared personal email; replace with **independent accounts same email** + **`@unique accountCode`,`@unique`,`P2002`,`@unique`,reliable-identity** (not `users_email_key`/`@unique email`); `@IsNotEmpty`. not restore `existingStudents`. |
| 5 | `does not let two same-scope mock transactions both create accounts` | `toHaveLength(1)` recv2 | **(1)+(2)** | shared email allowed; same `withRegistrationLock` doesn't block; **only `@unique`,`@unique accountCode`,`P2002`,reliable identity**; not restore email-unique; test name. |
| 6 | `does not send OTP when persistence fails` | `reserveOwnedSend` called w/ email `race.example@test`, expected account `...`/`@unique` | **(3)** + **(1?)** | `begin` after account `$transaction` success; no OTP if account `P2002`; `reserveOwnedSend(...subject=user.id)`; no `users_email_key`; `@transaction`. |
| 7 | `rolls reservation back with ...` | `reserveOwnedSend` args subject email not account | **(3)** | `subject=user.id`; `@transaction`; `@unique`; no `users_email_key`. |
| 8 | `keeps resend and verification mocks ...` | expected `student-registration`,`race.example@test`,`Anything`; recv `...`,`user-1` | **(3)+subject change** | update `subject=user.id`; not email; actual behavior; `@IsNotEmpty`,`@Matches`,`@forbidNonWhitelisted`. |
| 9 | `sends nothing and creates no account when ...` | order `-1` recv `6` | **(3)+order** | `begin` not called if account `P2002`; no `sendOtpEmail`; no `finalize`; `P2002`; `@unique`. |
| 10 | `preserves shared-email rate-limit key` | expected `otp-send:student-registration:user-2`,recv `...:user-1` | **(1)+(2)+subject** | **not shared `@unique email`; `@unique`; shared personal email.** `OtpSendAttempt.subject=user.id`; `subjectDigest`,`aggregate`,`recipient`; rate key per account; no shared. **not claim**. |

**No `registration-race.spec` changes made. no new tests. not claiming.** 

## `withRegistrationLock(institution, role, email)` invariant + separation
`withRegistrationLock` `pg_advisory_xact_lock(key1,key2)`,`registrationLockKey`. `@unique`,`@unique accountCode`,`@unique`,`P2002`. 

**Actual invariant:** serialize registration critical section. `registerStudent` `(institutionId,STUDENT,email)`. not OTP key. not global email unique. 

**Required separation (not fully implemented):** identity-dedup vs OTP vs provider idempotency. `@unique`. shared email. no `@unique email`. no trusted `studentCode`. 

**R3 `registerStudent` `@transaction` + `begin` `@transaction`.** no external email in DB tx. `subject=student.id`,`recipient=email`,`@unique`,`@transaction`. `PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`fencing`,`owner`,`@Matches`. no schema. 

## OTP end-to-end evidence
`registerStudent`→account `@transaction`→`begin subject=user.id`→`@transaction`→send→`attachProviderMessageId`→`finalize`. `resend` `subject=user.id`. `verify` `registrationReference`,`@Matches`,`updateMany` consume,`tokenVersion`,`P2002`,no JWT. `@IsNotEmpty`,`@IsEmail`,`@MaxLength`,`@forbidNonWhitelisted`. **no `OtpSendAttempt.userId`.** no `users_email_key`. 

## Concurrency tests honesty
**No new deterministic synchronization barriers; no real concurrent DB; no claim.** existing `registration-race` has `Promise.allSettled`,`withRegistrationLock`,`P2002`,`@unique`; **mocks aren't real concurrency.** 

## Flutter `registrationReference`
Not in R4. R1 not. 

## Tests
`npm run build` no TS error. `npx jest registration-race.spec` `16+10`. no OTP lifecycle add. no full. no `*.database.spec`. no Flutter. 

## Preservation + STOP
R1/R2/R3. no `.env`. no F-12/manifest. no `users.controller`. no production/real email/paid. no forbidden Git. no overwrite. **PARTIALLY COMPLETED.** no F-12. 
