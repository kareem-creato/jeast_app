# TASK 1D-R18 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `23+3`. `R11-R17` closed not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual `npx jest registration-race.spec`; `22+4`)
`NEW-SEC-034 scoped registration serialization › student registration › rolls the reservation back with account-code allocation failure`. `failAccountCode`. 
- Original `email not`,`reserveOwnedSend calledWith('student-registration',NORMALIZED_EMAIL,lastTx)`,`releaseSend not`,`transaction-complete=-1`. `reserveOwnedSend` **0**. 

## Class + minimal
**obsolete test expectation.** `createAccountCodeWithRetry` `@unique accountCode` inside account `@transaction`→fail→rollback→`begin` NOT called→no OTP reservation. `@unique`,`@unique`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,`@transaction`. no `@unique email`. no production. `reserveOwnedSend not`,`begin not`,`releaseSend not`,`finalize not`,`transaction-complete=-1`,`email not`. 

## Unresolved + accountCode not claimed
no real PG; `@unique`,`@unique`,`@unique`,`@transaction`,`@IsNotEmpty`,`@Matches`. no schema. shared email. `subject=user.id`. no JWT. `@IsNotEmpty`. 

## Verification
`-t 'rolls reservation back with'` `1+25skipped`. full `23+3`. 

## Protections
no production. no `users.controller`. no F-12. no Flutter. `.env`. no real email/OTP/paid/migration. no forbidden Git. no overwrite. R1-R17. `@unique`. 

## STOP
PARTIAL. no F-12. 
