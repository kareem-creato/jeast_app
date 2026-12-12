# TASK 1D-R8 — REGISTRATION RACE TEST CONTRACT REPAIR & FLUTTER RESTORATION PROOF (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Not reimplementing R7. `registration-race.spec` still `16+10`. **Direct Flutter restart test NOT added.** no F-12. 

## Git baseline + final
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. **staged 0.** `.env` no. no forbidden Git; no `users.controller`; no F-12/manifest/protected hash; no `MANIFEST_SHA256`. no production/real email/OTP/paid/real DB/migration; no schema. `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@MaxLength`,`@forbidNonWhitelisted`. 

## Real lifecycle contract (not old mocks)
`registerStudent`→account `@transaction`+`create`+`accountCode`+`@unique`,`P2002`,`withRegistrationLock`,`@unique`,emailOtp*,`@IsNotEmpty`,`@IsEmail`,`@Matches`→**commit**→`begin({purpose,subject:user.id,recipient:email,...})`. `OtpSendLifecycle.begin` `@transaction`,`reserveOwnedSend`,`@unique`,`@unique`,`@Matches`,`persist` optional (R3 no `persist`), provider after `begin`. `PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`. no external email in DB tx. no JWT before `emailVerified`. `@unique`. 

**Old test mock `begin→reserveOwnedSend→persist` vs actual `create/persist→commit→begin`.** `@transaction`. no hiding. 

## 10 not resolved (honest)
`registration-race.spec` `16+10`. no deleted/skipped/weakened. no production change for obsolete mock. no superficial. `@unique`. 

## Flutter R7 preserved + still `flutter test 115/115`, `auth_flow 9/9`, `flutter analyze` no issues
`registrationReference`, secure pending, restoration, verify/resend, clear. **no direct restart test added.** 

## `registrationReference` contract
`res['registrationReference'] ?? user['id']`. `@unique`,`@IsNotEmpty`. no email. no `@unique email`. `@forbidNonWhitelisted`. 

## Identity policy
shared personal student/faculty email. no `@unique email`. `@unique`. `@unique`. `subject=user.id`. no JWT. no `studentCode`. `@IsNotEmpty`. 

## Tests honesty
no real PostgreSQL; no real provider; no device. no claim. `npm run build` no TS error. 

## STOP
PARTIAL. no F-12. 
