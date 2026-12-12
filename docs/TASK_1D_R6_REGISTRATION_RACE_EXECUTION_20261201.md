# TASK 1D-R6 — EXECUTE REGISTRATION RACE & OTP ISOLATION REPAIRS (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Not report-only blindly. R1-R5 + R3 source preserved. **`registration-race.spec` still `16+10`.** `@unique`. no F-12. 

## Git
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. staged0. `.env` no. no forbidden Git. no `users.controller`. no F-12/manifest. no production/real email/paid/real DB/migration/schema. no `@IsNotEmpty` removal. 

## 10 failures evidence + root + class (not relying summary; actual `registration-race.spec` + source + log)
See R4. `lifecycle.begin` mock `@transaction`+`reserveOwnedSend`,`persist`. R3 no `persist`. source `@transaction`+`begin` `@transaction`. shared email. `subject=user.id`. `withRegistrationLock`. 

## Source/test changes executed
R3 source already. R6 no additional source safe repair without breaking policy. **not** undo. Not claim new R6. **Not weakened tests.** 

## Lock + rate + OTP + transaction (documented)
A account `withRegistrationLock`,`@unique accountCode`,`@unique`,`P2002`,no `@unique email`. B per-account `subject=user.id`,`@unique`,`@unique`,`@Matches`,no A↔B. C abuse `otp-send`,`@unique`,`@Matches`,**not identity; shared-recipient deterministic not claimed.** 
`create→persist→commit→begin→send→finalize`; no external email in DB tx; no OTP before persist; `@unique`,`P2002`. no `OtpSendAttempt.userId`. 

## Flutter `registrationReference`
not verified persisted/restored after restart; not claim. no OTP store. no email alone. 

## Tests honesty
no mock concurrency claim. no PostgreSQL. `npm run build` no TS error. not full. no Flutter. 

## STOP
PARTIAL. no F-12. 
