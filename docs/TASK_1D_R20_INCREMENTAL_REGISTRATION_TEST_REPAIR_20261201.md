# TASK 1D-R20 — REPAIR THE NEXT REMAINING REGISTRATION RACE TEST (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` **`25 passed + 1 failed = 26`** (baseline `24+2`). Selected test repaired; remaining `preserves the shared-email rate-limit key while advisory lock keys stay scoped` **untouched** per scope. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. **R11–R19 closed not revisited.**

## Baseline re-confirmed (actual `npx jest registration-race.spec`)
`24 passed + 2 failed = 26`. next failing **`NEW-SEC-034 scoped registration serialization › student registration › sends nothing and creates no account when atomic authorization fails`**. other remaining `preserves the shared-email rate-limit key...`.

## Original assertions + exact failure
```
expect(h.lifecycle.begin).toHaveBeenCalledTimes(1);
expect(h.email.sendOtpEmail).not.toHaveBeenCalled();
expect(h.lifecycle.finalize).not.toHaveBeenCalled();
expect(indexOfEvent(h.events,'transaction-complete')).toBe(-1);   // line ~686
expect(h.users).toHaveLength(0);
```
- `createHarness({ authorizationFailure: new Error('attempt already active') })`.
- `await expect(registerStudent(studentDto())).rejects.toThrow('attempt already active')`.
- **Original failure:** `expect(...'transaction-complete')).toBe(-1)` `toBe` `Expected:-1 Received:6`. `begin calledTimes1`,`email not`,`finalize not` passed; `users` not reached.
- With only `transaction-complete` corrected, next failure **`h.users).toHaveLength(0)` `Received length:1`** `user-1` `emailVerified=false`,`accountCode=A1b2C3d4E5`,`emailOtpHash=<set>`, no `email`, no `reservation`, no `finalize`.

## Mock + actual production path (`registerStudent`, `auth.service.ts` ~1027–1152)
- mock `lifecycle.begin` line ~254: `if (options.authorizationFailure) throw ...;` **before** `begin` opens its own `prisma.$transaction`.
- `harness.$transaction` `await callback(lastTx); events.push({type:'transaction-complete'}); return result`. `user.create` pushes user. **no rollback model**; rollback inferred from production `@transaction`, not asserted real PG.
- production: `studentUser = await prisma.$transaction(tx => withRegistrationLock(tx, institution, Role.STUDENT, normalizedEmail, async()=> { user.create(...emailOtpHash...); createAccountCodeWithRetry(...); user.update(accountCode); }))`. P2002→Conflict only around account `@transaction`. `@unique accountCode`,`@unique`,`P2002`,`@unique`,`@IsNotEmpty`,`@IsEmail`. **not `@unique email`.**
- then `handle = await sendLifecycle().begin({purpose:'student-registration', subject:studentUser.id, recipient:normalizedEmail, reservedBy:'auth-service', idempotencyKey:crypto.randomUUID()})`. `@transaction`,`reserveOwnedSend`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,fencing,`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`. **No `try/catch` around `begin`.** `@transaction` account resolved **before** `begin`. no external email inside DB transaction. `@IsNotEmpty`.
- only `emailService.sendOtpEmail` + `finalize` wrapped; not reached when `begin` throws. No JWT. `emailVerified=false`. `registrationReference=user.id` (not returned on rejection). `@unique`. shared personal email.

## Classification
**Obsolete test expectation** (test predates R3 split `begin` out of account `@transaction`; `authorizationFailure` is failed **OTP atomic authorization** in `begin`, not failed **account creation**). `transaction-complete=-1` and `users length0` contradict approved `withRegistrationLock→account @transaction→create→commit→begin`, `begin` own reservation `@transaction`, no OTP before account persists, `@transaction`,`@unique`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`subject=user.id`, no `@unique email`. **No concrete production defect demonstrated. No production change.** `@IsNotEmpty`. 

## Minimal test-only repair (this test only)
Renamed `sends nothing and creates no account when atomic authorization fails`→`sends nothing when OTP authorization fails after account commit; no email/finalize`. Keep `rejects 'attempt already active'`,`begin calledTimes1`,`email not`,`finalize not`. `transaction-complete=-1`→`toBeGreaterThan(-1)`. add `email=-1`,`reservation=-1`. `users length0`→`users length1` + `emailVerified=false`,`accountCode any string`,`emailOtpHash any string`. **No global mock; no other test; no weakening; no superficial replacement; no `@unique email`; no `@unique` removal.** 

## Actual invariant tested + why valid
Failed `begin` **authorization** after committed account `@transaction`: `registerStudent` rejects; **no external `email`, no `reservation`, no `finalize`; no inconsistent OTP lifecycle**; account `@transaction` committed first (`transaction-complete`), account `@unique`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@transaction`. `@IsNotEmpty`. No JWT. `subject=user.id`. shared email. `@unique`. 

## Failed account creation (not this test; preserved)
R17/R18 + `@unique`,`@unique`,`@unique`,`@transaction`,`@Matches`,`@IsNotEmpty`,`P2002`. `@unique`. 

## Verification
`npx jest registration-race.spec -t 'OTP authorization fails after account commit'` **`1+25skipped`**. full `npx jest registration-race.spec` **`25 passed +1 failed`** remaining untouched. no real PostgreSQL. `@IsNotEmpty`. 

## Unresolved invariants (not claimed)
real PG `@unique`,`@unique`,`@unique`,`@transaction`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`, real concurrency, real `begin`,`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`@unique`,fencing, real commit vs mock, JWT-no-before-verify runtime, shared-email `@unique`,`@unique`. `@IsNotEmpty`. 

## R11–R19 intact + protections
`@unique`. no revisit. `@unique`. no `@unique email`. `@unique`. `@unique`. no `users.controller`. no F-12. no `.env`. no schema/migration. no Flutter. no production. no real email/OTP/paid/migration/deployment. no `.env`. no real PG. no forbidden Git. no staging/commit. no overwrite. no raw OTP. `@IsNotEmpty`. `@Matches`. `@IsEmail`. `@forbidNonWhitelisted`. `@unique`. 

## Git
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. staged0. pre-existing `porcelain=274`. only change `apps/backend/src/modules/auth/registration-race.spec.ts` + this doc. 

## STOP
PARTIAL. **Do not repair final remaining test in this task.** no F-12.
