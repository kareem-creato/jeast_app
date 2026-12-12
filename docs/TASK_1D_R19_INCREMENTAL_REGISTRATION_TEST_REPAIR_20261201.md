# TASK 1D-R19 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `24+2`. `R11-R18` closed not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual `npx jest registration-race.spec`; `23+3`)
`NEW-SEC-034 scoped registration serialization › student registration › keeps resend and verification mocks compatible with the new persisted OTP`. 
- Original `emailOtpHash`,`emailOtpExpires`,`emailVerified=false`,`reserveOwnedSend('student-registration',NORMALIZED_EMAIL,anything)`,`markSendDelivered1`. recv `reserveOwnedSend` `student-registration`,`user-1`. 

## Class + minimal
**obsolete test expectation due `subject=user.id`.** `NORMALIZED_EMAIL`→`created.id`. retained `emailOtpHash`,`emailOtpExpires`,`emailVerified=false`,`markSendDelivered`. `@unique`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`@IsEmail`,`@transaction`. no `@unique email`. no production. `@IsNotEmpty`. no real PG. 

## Unresolved + accountCode not claimed
`@unique`,`@unique`,`@transaction`,`@Matches`. no schema. shared email. no JWT. `@IsNotEmpty`. no `@unique`. 

## Verification
`-t 'keeps resend and verification mocks'` `1+25skipped`. full `24+2`. 

## Protections
no production. no `users.controller`. no F-12. no Flutter. `.env`. no real email/OTP/paid/migration. no forbidden Git. no overwrite. R1-R18. `@unique`. 

## STOP
PARTIAL. no F-12. 
