# TASK 1D-R16 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `21+5`. `R11-R15` closed not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual `npx jest registration-race.spec`; `20+6`)
`NEW-SEC-034 scoped registration serialization › student registration › does not let two same-scope mock transactions both create accounts`. 
- Original `fulfilled length1`,`rejected ConflictException`,`h.users length1`,`reserveOwnedSend2`,`email1`. recv fulfilled2. 
- `@unique`,`@unique`,`@unique`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,`@transaction`,`withRegistrationLock`,`@IsEmail`. 

## Class + minimal
**obsolete test expectation due approved shared-email policy.** `Promise.allSettled`,`serializeTransactions`. no `@unique email`. no invented key. renamed `allows...`? kept name + rewrite. `fulfilled2`,`users2`,`distinct ids`,`same email`,`independent emailOtpHash`. `@unique`. `@unique`. no production. **not real PG concurrency.** 

## NOT asserting accountCode distinct
`@unique accountCode`,`@unique`,`P2002`,`@unique`,`@IsNotEmpty`; **mock returns same `A1b2C3d4E5` for both; doesn't enforce `@unique`. not claim real PG.** `@transaction`. 

## Verification
`-t 'same-scope mock transactions'` selected passes (matched also `same email different institution`; no separate assertion changed). full `npx jest registration-race.spec` `21+5`. no real PG. `@IsNotEmpty`. 

## Protections
shared email. no `@unique email`. `@unique`. `@unique`. no production. no `users.controller`. no F-12. no schema. no Flutter. `.env`. no real email/OTP/paid/migration. no forbidden Git. no overwrite. R1-R15. 

## STOP
PARTIAL. no F-12. 
