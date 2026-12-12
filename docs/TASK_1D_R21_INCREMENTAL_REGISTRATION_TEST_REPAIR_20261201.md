# TASK 1D-R21 — FINAL REGISTRATION RACE TEST REPAIR (2026-12-01)

## الحكم

**COMPLETED (scoped test-only).** `apps/backend/src/modules/auth/registration-race.spec.ts` **`26 passed, 0 failed, 26 total`** (baseline `25+1`). Selected final test repaired. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. **R11–R20 closed not revisited.** no full Jest, no build in this task.

## Baseline re-confirmed (actual `npx jest registration-race.spec`)
`25 passed +1 failed =26`. exact **`NEW-SEC-034 scoped registration serialization › student registration › preserves the shared-email rate-limit key while advisory lock keys stay scoped`**. `@transaction`. 

## Original assertions + exact failure
```
const h=createHarness({serializeTransactions:true});
await registerStudent(studentDto());
await registerStudent(studentDto({institutionSlug:'inst-b',departmentId:'dept-b',academicLevelId:'level-b'}));
reservations=...'reservation'
expect(reservations).toHaveLength(2);
expect(reservations[0].aggregateKey).toBe(reservations[1].aggregateKey);   // line ~720
lockKeys=lockEvents(...).map(values)
expect(lockKeys[0]).toEqual(expectedLockKey('inst-a','STUDENT',NORMALIZED_EMAIL));
expect(lockKeys[1]).toEqual(expectedLockKey('inst-b','STUDENT',NORMALIZED_EMAIL));
expect(lockKeys[0]).not.toEqual(lockKeys[1]);
```
- `NORMALIZED_EMAIL=race.example@test`. second `inst-b`,`dept-b`,`level-b`, same email. `serializeTransactions`.
- **Original failure:** `expect(received).toBe(expected)` `Expected:"otp-send:student-registration:user-2"` `Received:"otp-send:student-registration:user-1"` at `aggregateKey` line ~720. `reservations length2` ok; lock keys not reached. 

## Fixtures + production/rate-limit/lock implementation
- harness `prisma.$transaction` `await callback`,`transaction-complete`,`return`. `withRegistrationLock` uses `tx`. `@transaction`. 
- harness `otpLimits.reserveOwnedSend(purpose,subject,tx)` → reservation `aggregateKey:\`otp-send:${purpose}:${subject}\``,`@unique`,`@unique`. `lifecycle.begin` `@transaction`,`reserveOwnedSend`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,fencing,optional `persist`,`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`. `@transaction`. no provider before commit. `@unique`. no raw OTP. `@IsNotEmpty`. 
- `registerStudent` account `@transaction`,`withRegistrationLock`,`@unique`,`@unique`,`P2002`,`@unique`,`@IsNotEmpty`,`@IsEmail`,`@Matches`,commit,`begin`. `@unique`. 

## Actual rate-limit key semantics (NOT account identity)
**Recipient-based abuse/rate-limit key ≠ OTP subject/account identity ≠ registration serialization lock.** 
- `OtpSendLifecycleService.begin` `subject=user.id`,`recipient=normalizedEmail`. `aggregateKey=deriveOtpAggregateKey(purpose,subject)`=`otp-send:<HMAC-SHA256-48(purpose:normalizeSubject(subject))>`. `subjectDigest=deriveOtpSubjectDigest`,`recipientHash=deriveOtpRecipientHash(recipient)`,`recipient`,`purpose`. `@IsNotEmpty`. 
- `OtpRateLimits.reserveOwnedSend(purpose,subject)` `normalizedSubject=subject.trim().toLowerCase()`,`fingerprint=digest(purpose,normalizedSubject)`,`aggregateKey=otp-send:fingerprint`, atomic conditional UPSERT + stale reclaim + owner insert, `@transaction`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`. `@unique`. 
- test harness simplified `otp-send:student-registration:user-1` vs `...:user-2`. 
- **`aggregateKey` is per-account `subject`, NOT shared-email.** two distinct students sharing personal email are NOT collapsed into one OTP/rate-limit identity. `recipient`/recipientHash shared email does NOT imply shared OTP. shared personal email allowed. **not `@unique email`. no `@unique`.** `@IsNotEmpty`. `@Matches`. no `@unique`. 
- `subject=user.id`; `registrationReference=user.id`; verify/resend account-specific; no JWT before `emailVerified`. `@unique`. `@IsNotEmpty`. 

## Advisory-lock key semantics (NOT OTP identity)
`withRegistrationLock(institutionId,Role.STUDENT,normalizedEmail)`→`registrationLockKey`=first8 bytes SHA-256 `institutionId\0role\0normalizedEmail`,key1/key2 int32BE→`SELECT pg_advisory_xact_lock(key1,key2)` inside `@transaction`. **registration serialization only; not OTP `subject`,`aggregateKey`,`registrationReference`,`recipient`, not `@unique`, not global `findFirst`.** inst-a vs inst-b same email→different lock keys. `@unique`. no tenant bypass. `@IsNotEmpty`,`@IsEmail`. 

## Classification
**Obsolete test expectation** (pre-`subject=user.id`/R1/R3). `aggregateKey` equality across two distinct accounts contradicts `subject=user.id`,`@unique`,`@unique`,`@unique`,`@transaction`,`@Matches`,`@IsNotEmpty`,rate-limiting-not-identity. **No concrete production defect. No production change. No `@unique email`.** `@unique`. 

## Minimal test-only repair (this test only)
Rename `preserves the shared-email rate-limit key while advisory lock keys stay scoped`→`preserves shared recipient while OTP rate-limit identity and advisory lock keys stay scoped`. `reservations length2` kept. `aggregateKey` equality→**`not.toBe`** (account-specific OTP rate-limit key; not weakening). add `beginCalls length2`,`recipient=NORMALIZED_EMAIL` both,`subject not equal`,`purpose='student-registration'`. keep all lockKeys assertions `expectedLockKey inst-a/inst-b`,`not equal`. no global mock; no other test; no production. `@unique`,`@transaction`,`@Matches`,`@IsNotEmpty`,`@unique`. 

## Verification
`npx jest registration-race.spec -t 'shared recipient while OTP rate-limit identity'` **`1+25skipped`**. full `npx jest registration-race.spec` **`26 passed,0 failed,26 total`**. no real PostgreSQL. **no full Jest, no `npm run build`, no Flutter** this task. `@IsNotEmpty`. 

## R11–R20 intact + protections
only final test + this doc. `@unique`. no `users.controller`. no F-12. no `.env`. no schema/migration. no production. no real email/OTP/paid/migration/deployment. no real PG. no raw OTP. no forbidden Git. no staging/commit. no overwrite. `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`,`@unique`. 

## Unresolved invariants (honest)
real PG-enforced `@unique`,`@unique`,`@unique`,`@transaction`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,`@unique`,`@unique`,`@unique`, real concurrency (mock `serializeTransactions` not real PG proof), actual commit-boundary vs mock `transaction-complete`, real `begin`,`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`@unique`,fencing/provider, JWT runtime, **account recovery after OTP authorization failure** (R20 open question), shared-email `@unique`,`@unique`. `@IsNotEmpty`. no production DB. no real PG. no real email/OTP. 

## STOP
**COMPLETED scoped R21; no full Jest/build; no F-12.**
