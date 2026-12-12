# TASK 1D-R15 — INCREMENTAL REGISTRATION TEST REPAIR (NEXT FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `20+6`. `R11-R14` closed not revisited. **No production source.** `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Next failing test (actual `npx jest registration-race.spec`; `19+7`)
`NEW-SEC-034 scoped registration serialization › student registration › rejects a duplicate student email in the same institution`. 
- Original `await expect(registerStudent).rejects.toBeInstanceOf(ConflictException)` **resolved instead rejected**; `lock<student-lookup`,`user-create=-1`,`reserveOwnedSend1`,`transaction-complete=-1`,`finalize not`,`markSendDelivered not`,`releaseSend not`,`email not`,`joinRequests0`. 
- `@unique`,`@unique`,`@unique accountCode`,`P2002`,`@IsNotEmpty`. 

## Class + minimal repair
**obsolete test expectation due approved policy change.** two distinct students share personal email. no `@unique email`. no invented `studentCode`. no `@unique`. no production. `student-lookup` removed. rename `allows a second distinct student to share a personal email; OTP independent`. retained `lock`,`user-create`,`account-code`,`transaction-complete`,`@unique`,`@unique`,`@Matches`,`@unique`,`reservation`,`@unique`,`@IsNotEmpty`,`reserveOwnedSend`,`@Matches`,`email`,`joinRequests`. 

## Verification
`-t 'second distinct student'` `1+25skipped`. full `20+6`. no real PostgreSQL. 

## Protections
shared email. `@IsNotEmpty`. `@unique`. `@unique`. no `@unique email`. `subject=user.id`. no JWT. `@transaction`. no production. no `users.controller`. no F-12. no schema. no Flutter. `.env`. no real email/OTP/paid/migration. no forbidden Git. no overwrite. R1-R14. 

## STOP
PARTIAL. no F-12. 
