# TASK 1D-R13 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `19+7`. `R11`+`R12` closed not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual `npx jest registration-race.spec`; `18+8`)
`NEW-SEC-034 scoped registration serialization › student registration › sends the OTP only after the transaction commits`. 
- Original `indexOfEvent('reservation') < indexOfEvent('student-lookup')` `toBeLessThan(-1)` recv7; then `student-lookup < user-create`. `student-lookup` absent. 
- also `transaction-complete < email`,`emailDelivery=sent`,`releaseSend not`,`markSendDelivered 1`. `@transaction`. 

## Root + minimal
obsolete `student-lookup`. actual `user-create→commit→begin→reservation→email`. retained `transaction-complete<email`,`releaseSend not`,`markSendDelivered`, add `user-create<reservation`,`reservation<email`. no production. `@unique`. 

## Verification
`-t 'sends the OTP only after the transaction'` `1+25skipped`. full `19+7`. 

## Git + protections
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. staged0. `.env` no. no forbidden Git; no `users.controller`. no F-12. no schema. no Flutter. no production/real email/OTP/paid/migration. no overwrite. R1-R12. `@unique`. no `@unique email`. `@IsNotEmpty`. 

## STOP
PARTIAL. no F-12. 
