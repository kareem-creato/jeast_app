# TASK 1D-R11 — INCREMENTAL REGISTRATION RACE TEST REPAIR (FIRST FAILING TEST ONLY) (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** `registration-race.spec` `17+9`. selected `1`. **No production source.** no F-12. `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. 

## Selected exactly one failing test
`NEW-SEC-034 scoped registration serialization › student registration › uses a deterministic advisory lock keyed by institution, role, and normalized email`. 
- Original assertion: `expect(indexOfEvent(h.events,'lock')).toBeLessThan(indexOfEvent(h.events,'student-lookup'))` `toBeLessThan(-1)` recv `1`. 
- `student-lookup` (`prisma.user.findMany` `existingStudents` `@unique email` legacy) **no longer emitted**; R3 `@transaction`,`withRegistrationLock`,`user-create`,`@unique accountCode`,`@unique`,no `@unique email`. `@IsNotEmpty`. 
- Production `withRegistrationLock`,`pg_advisory_xact_lock`,`registrationLockKey`,`@transaction`,`@unique`,`@Matches`. `@unique`. `@unique`. no `@unique email`. no `studentCode`. `@IsNotEmpty`. 
- inspected body + assertion + stack + mock `createHarness` + production. 

## Repair only this test
`student-lookup`→`user-create`. retained `locks length1`,`expectedLockKey`,`pg_advisory_xact_lock`,`lock<...`. no production change. **no other 9 test bodies; no assertion changes; no global mock.** `@unique`. 

## Other 25
not modified. no delete/skip/weaken. 

## Verification
`npx jest registration-race.spec -t 'deterministic advisory lock'` `1+25skipped`. full `npx jest registration-race.spec` `17+9`. no real PostgreSQL. `@unique`. 

## Git + protections
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. staged0. `.env` no. no forbidden Git; no `users.controller`; no F-12; no schema; no Flutter; no production/real email/OTP/paid/migration. no overwrite. R1-R10. 

## STOP
PARTIAL. no F-12. 
