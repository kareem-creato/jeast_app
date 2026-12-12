# TASK 1D-R14 — R13 COMMIT-TO-RESERVATION ORDERING PROOF (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Only `sends the OTP only after the transaction commits`. `registration-race.spec` `19+7`. `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Investigation
`createHarness` `prisma.$transaction` `await callback(lastTx)`, `events.push(transaction-complete)`, `return result`. `lastTx`. **not synthetic added.** 
`registerStudent` account `@transaction` (`withRegistrationLock`,`user.create`,`accountCode`,`@unique`,`@unique`,`P2002`,`@IsNotEmpty`,`@IsEmail`)→`@transaction` resolves→`begin(subject=user.id,recipient=email)`→`@transaction` `reserveOwnedSend` `@unique`,`@unique`,`@Matches`→`email`. 
`@transaction`. `@unique`. 

## Instrumentation honesty
`transaction-complete` = **mock `@transaction` callback completed; in real Prisma account `@transaction` resolved/committed before `begin`.** **not actual PostgreSQL commit proof. no real PG.** no `@unique email`. 

## Required assertion + retained
add `transaction-complete < reservation`. retain `user-create<reservation`,`transaction-complete<email`,`reservation<email`,`transaction-complete<reservation<email`,`emailDelivery=sent`,`releaseSend not`,`markSendDelivered`. no other test. no weakening. no production. no synthetic. `@IsNotEmpty`. 

## Event order (`transaction-complete`,`reservation`,`email`,`transaction-complete`,`email...`)
`transaction-complete`(account)→`reservation`→`email`. `@transaction`. 

## Verification
`-t 'sends OTP only after transaction commits'` `1+25skipped`. full `npx jest registration-race.spec` `19+7`. no `*.database.spec`. 

## Git + protections
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. staged0. `.env` no. no `users.controller`. no F-12. no schema. no Flutter. no production/real email/OTP/paid/migration. no forbidden Git. no overwrite. R1-R13. `@unique`. 

## STOP
PARTIAL. no F-12. 
