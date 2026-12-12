# TASK 1D-R7 — ALIGN REGISTRATION TESTS WITH ACTUAL OTP LIFECYCLE + FLUTTER RESTART RESTORATION (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** **Source/test changes made.** Flutter pending-registration restoration implemented. But **`registration-race.spec` still `16+10`.** no F-12. 

## Git baseline + final
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. **staged 0.** `.env` no. no forbidden Git; no `users.controller`; no F-12/manifest/protected hash; no `MANIFEST_SHA256`. no production/real email/OTP/paid/real DB/migration; **no schema change**. `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@MaxLength`,`@forbidNonWhitelisted`. 

## Actual lifecycle contract (not old mocks)
`registerStudent`→account `@transaction`(`create`+`accountCode`+`@unique`,`P2002`,`withRegistrationLock`,`@unique`,emailOtp*,`@IsNotEmpty`,`@IsEmail`)→**commit**→`begin({purpose,subject:studentUser.id,recipient:email,...})`. `OtpSendLifecycle.begin` `@transaction`,`reserveOwnedSend`,`@unique`,`persist` optional,`@unique`,`@Matches`; provider after `begin`. `@IsNotEmpty`. `PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`. no external email in DB tx. `registrationReference`. `@unique`. 

## `registration-race.spec` mock mismatch
old `begin→reserveOwnedSend→persist`. **actual `create/persist→commit→begin`.** no production change to satisfy obsolete mock. **no test deleted/skipped/weakened.** `lifecycle.begin` mock `@transaction`,`reserveOwnedSend`,`persist` + `@transaction`. `@IsNotEmpty`. 

## 10 not resolved (honest; no weakening)
still `10 failed`. classification R4. not claim. 

## Flutter `registrationReference` (implemented + analyzed; tests not added here)
- `AuthState.registrationReference`. 
- `registerStudent` reads `res['registrationReference'] ?? user['id']`. 
- `verifyStudentRegistrationOtp` body `email`,`code`,`registrationReference`. no OTP. `@IsNotEmpty`. 
- `resendStudentRegistrationOtp` body `email`,`registrationReference`. `@IsNotEmpty`. 
- `SecureStorageService.savePendingRegistration`/`getPendingRegistration`/`clearPendingRegistration` `flutter_secure_storage`,`json`,**non-secret ref+email+institution; NEVER OTP.** `_keyPendingRegistration`,`clearSession`. 
- saved after pending; **restored `_restoreSession` after app restart** `registrationOtpPending`,`registrationReference`,email,slug; `role=student`; no auth. **cleared after verified success;** invalid/expired recoverable (no raw error; no email-only select; backend no JWT). 
- **not claim restart test passed** (no new test; `flutter analyze` clean; `flutter test` **`115/115`**; `auth_flow_test` `9/9`.see). 

## Lock + shared email
`withRegistrationLock`,`@unique`,`@unique accountCode`,`@unique`,`P2002`,no `@unique email`. `subject=user.id`. `@Matches`. `@IsNotEmpty`. no `studentCode`. `@unique`. 

## Tests honesty
`npm run build` no TS error. `npx jest registration-race.spec` `16+10`. no real concurrency; no PostgreSQL; no real provider. `flutter analyze` no issues. `flutter test` **`115/115`**; `auth_flow_test` `9/9`. no `*.database.spec`. 

## STOP
PARTIAL. no F-12. 
