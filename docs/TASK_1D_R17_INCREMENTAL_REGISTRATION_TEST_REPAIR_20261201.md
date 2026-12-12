# TASK 1D-R17 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `22+4`. `R11-R16` closed not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual `npx jest registration-race.spec`; `21+5`)
`NEW-SEC-034 scoped registration serialization › student registration › does not send an OTP when persistence fails`. `failCreate`. 
- Original `email not`,`reserveOwnedSend calledWith('student-registration',NORMALIZED_EMAIL,lastTx)`,`releaseSend not`,`transaction-complete=-1`. `reserveOwnedSend` **0 calls**. 
- `@transaction`. 

## Class + minimal
**obsolete test expectation.** R3 account `@transaction` first; **persistence failure→rollback→`begin` NOT called→no OTP reservation.** `@unique`,`P2002`,`@IsNotEmpty`,`@Matches`,`@unique`,`@IsNotEmpty`,`@unique`,`@transaction`,`@IsNotEmpty`,`@IsEmail`. no `@unique email`. no production. `reserveOwnedSend not`,`begin not`,`releaseSend not`,`finalize not`,`transaction-complete=-1`,`email not`. 

## Invariants + no accountCode claim
`@unique`,`@unique`,`@unique`,`@transaction`,`@IsNotEmpty`,`@Matches`. no schema. no `@unique email`. `subject=user.id`. no JWT. `@IsNotEmpty`. no real PG. 

## Verification
`-t 'does not send OTP when persistence fails'` `1+25skipped`. full `22+4`. 

## Protections
no production. no `users.controller`. no F-12. no Flutter. `.env`. no real email/OTP/paid/migration. no forbidden Git. no overwrite. R1-R16. `@unique`. 

## STOP
PARTIAL. no F-12. 
