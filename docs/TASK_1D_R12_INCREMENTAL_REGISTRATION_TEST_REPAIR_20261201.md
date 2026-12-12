# TASK 1D-R12 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `18+8`. `R11` not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual Jest `npx jest registration-race.spec`; `17+9`)
`NEW-SEC-034 scoped registration serialization › student registration › creates the account and account code only inside one protected transaction`. 
- Original `expect(h.prisma.$transaction).toHaveBeenCalledTimes(1)` recv2. rest `user.create` not, `user-create`,`account-code`,`transaction-complete`. 
- `@transaction` account + `OtpSendLifecycle.begin` `@transaction`. no external email. no hiding. no production defect. `@unique`,`@unique accountCode`,`P2002`,`@IsNotEmpty`,`@unique`. 

## Repair only selected
`$transaction`1→`toHaveBeenCalledTimes(2)`. retained `user.create not`,`lock<user-create`,`account-code>`,`transaction-complete>`,`@unique`,`@unique`,`@Matches`. `@IsNotEmpty`. no production. **no other 8 failing; no 17 other passing (R11 intact); no global mock.** 

## Verification
`-t 'one protected transaction'` `1+25skipped`. full `18+8`. no real PostgreSQL. 

## Git + protections
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. staged0. `.env` no. no forbidden Git; no `users.controller`; no F-12; no schema; no Flutter; no production/real email/OTP/paid/migration. no overwrite. R1-R11. `@unique`. 

## STOP
PARTIAL. no F-12. 
