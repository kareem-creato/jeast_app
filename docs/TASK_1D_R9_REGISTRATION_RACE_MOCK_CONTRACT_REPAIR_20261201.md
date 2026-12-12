# TASK 1D-R9 — CLOSE LEGACY REGISTRATION TEST MOCK CONTRACT (2026-12-01)

## الحكم

**PARTIALLY COMPLETED.** Only `registration-race.spec`. No broad audit. **No production source change.** `registration-race.spec` **`16+10`.** `26` not `26/26`. `@IsNotEmpty`,`@Matches`,`@IsEmail`,`@forbidNonWhitelisted`. no F-12. 

## Git
`C:\jeasr_App\jeasr`; `feature/institution-account-flow`; HEAD `b7a94024…f36f0e3`. `git status`. staged0. `.env` no. no forbidden Git. no `users.controller`. no F-12. no production/real email/OTP/paid/real DB/migration. no schema. `@unique`. 

## 10 verbatim failures recaptured `npx jest registration-race.spec` (`16+10=26`) + assertion/stack R4
1 `uses a deterministic advisory lock...` `toBeLessThan(-1)`recv1. 
2 `creates account and account code only...` `$transaction`1→2. 
3 `sends OTP only after transaction commits` order. 
4 `rejects duplicate student email...` resolved. 
5 `does not let two same-scope...` len1→2. 
6 `does not send OTP when persistence fails` `reserveOwnedSend` email `race.example@test`. 
7 `rolls reservation back...`. 
8 `keeps resend and verification mocks...` `user-1`vs email. 
9 `sends nothing creates no account...` order. 
10 `preserves shared-email rate-limit key` `user-1`vs`user-2`. 

## `OtpSendLifecycle.begin` actual + mock mismatch
`begin(input)` `@transaction`,`reserveOwnedSend`,`@unique`,`persist?`,`@unique`,`@Matches`,`@IsNotEmpty`. **Actual `registerStudent` `create/persist→commit→begin`, no `persist`.** legacy `begin→reserveOwnedSend→persist`. `@unique`. 

**not** hiding transaction. no production change. no test deleted/skipped/weakened. no superficial. invariants retained. shared-email. `@unique`. `@unique`. 

## Shared email
distinct `user.id`,`registrationReference`,`subject=user.id`. no `@unique email`. no `studentCode`. `@unique`. `@unique`. `@Matches`. no JWT. 

## Flutter R7 separate + exact coverage
`SecureStorageService.savePendingRegistration`,`getPendingRegistration`,`clearPendingRegistration`,`_keyPendingRegistration`; `AuthProvider.registerStudent`,`_restoreSession`,`verifyStudentRegistrationOtp`,`resendStudentRegistrationOtp`,`registrationReference`; `flutter test 115/115`,`auth_flow 9/9`,`flutter analyze`. **no OTP stored.** **Direct restart test NOT added; separate outstanding; not claim.** 

## Verification
`npm run build` no TS error. `npx jest registration-race.spec` `16+10`. no OTP lifecycle full. no auth full. no real PostgreSQL; no provider. 

## STOP
PARTIAL. no F-12. 
