# JEASR TASK 1D-R24 — Student Personal Email Change Audit

**R24 build-fix verification: PASS.** Focused and full automated regressions and the backend production build pass after the minimal TS2345 fix. OTP sending on personal-email change remains **NOT VERIFIED**. The broader TASK 1D is not marked complete.

## Scope and safety

R24 source and test reviewed:

- `apps/backend/src/modules/institution-admin/institution-accounts.service.ts`
- `apps/backend/src/modules/institution-admin/institution-student-email-r24.spec.ts`

Read-only credential/OTP trace additionally covered `apps/backend/src/modules/auth/auth.service.ts`, `apps/backend/src/modules/auth/email.service.ts`, and existing unit tests. The only source file changed for this build fix was `institution-accounts.service.ts`. This report was updated. No schema, migration, R23, `users.controller.ts`, F-12, or protected file was edited. No production database, migrations, live email/provider, or paid APIs were used. Database-gated tests were run with `TEST_DATABASE_URL` unset. No staging, commit, reset, restore, stash, checkout, or destructive Git operation occurred.

## TS2345 diagnosis and minimal fix

At `institution-accounts.service.ts:379–383`, the Prisma `findFirst` projection includes `accountCode`, whose type is nullable. The existing guard throws `NotFoundException` if either the student is absent or `accountCode` is absent, before the CAS, audit, or credential job writes. Therefore, missing `accountCode` already has a defined business outcome: reject the request as not found and roll back the transaction.

TypeScript considered `created.user.accountCode` nullable at the call to `deliverCredentialJob` because the transaction returned the full `user` object, whose declared projected type still has nullable `accountCode`; the earlier narrowing does not narrow that object property after it escapes the callback.

The fix carries the already-validated code as a separate transaction result and passes that string to delivery:

```diff
-      return { job, user };
+      return { job, user, accountCode: user.accountCode };
...
-      created.user.accountCode,
+      created.accountCode,
```

No assertion or fallback was introduced. A missing code still throws before changes. The existing transaction, CAS predicate, audit placement, tenant scope, credential queue, password/session changes, and trusted-device revocation are unchanged. Shared personal emails remain allowed; no `@unique` constraint or uniqueness check was added.

## Verification results

Commands ran from `C:\jeasr_App\jeasr\apps\backend`. Durations below are wall-clock durations measured around each command.

| Command | Exit | Wall duration | Result |
|---|---:|---:|---|
| `npm.cmd test -- --runInBand --runTestsByPath src/modules/institution-admin/institution-student-email-r24.spec.ts` | 0 | 10.932 s | 1 suite passed; 10 tests passed; 0 skipped. Jest: 5.185 s. |
| `npm.cmd test -- --runInBand --runTestsByPath src/modules/institution-admin/institution-accounts.service.spec.ts src/modules/institution-admin/institution-admin.service.spec.ts src/modules/institution-admin/enrollment-tenant-hardening.spec.ts src/modules/institution-admin/credential-email-retention.spec.ts` | 0 | 13.597 s | 4 suites passed; 24 tests passed; 0 skipped. Jest: 7.099 s. |
| `npm.cmd test -- --runInBand` (`TEST_DATABASE_URL` unset) | 0 | 56.802 s | 51 suites passed, 10 skipped; 479 tests passed, 37 skipped; 0 failed. Jest: 49.959 s. |
| `npm.cmd run build` | 0 | 33.236 s | Backend production build passed; TS2345 no longer occurs. |

The previous build had failed at `institution-accounts.service.ts:457` because `created.user.accountCode` was typed `string | null`. That failure is resolved by the change above. No test/build failure remains in this verification.

## OTP and credential delivery trace

After successful CAS, `updatePersonalEmailAndResend` creates a `CredentialEmailJob` inside the transaction. It uses the student account/institution IDs, `recipient: normalizedEmail`, `resendCount: 0`, and an encrypted temporary-password payload. After commit, the service immediately calls its private `deliverCredentialJob`; there is no separate worker in the inspected R24 flow.

That method decrypts the password and invokes `EmailService.sendAccountCredentialsEmail` with `job.recipient`, username, temporary password, account code, institution name, and login URL. It sends credentials, not an OTP. The destination is the new normalized personal email. The method records attempts/status, retries up to three attempts in the invocation, records `delivery_failed`, and clears the encrypted secret after exhaustion. An administrator can initiate a new credential-resend workflow with a new password, but an exhausted job payload is not retained for replay. Existing tests prove mock retry/failure behavior only; live delivery was not tested.

The R24 method does not call `AuthService.sendOtp` or `sendOtpEmail`; it sets `emailVerified: false`. The separate `AuthService.sendOtp(userId)` flow generates and sends an OTP to the account’s current email, and its unit test covers that separate flow. The R24 test mocks `deliverCredentialJob`; the test named “OTP resend + token invalidation preserved” checks the verification flag, token-version increment, trusted-device revocation, and credential-job recipient, but does not generate or send an OTP. Automatic OTP resend after an R24 email change is therefore **NOT VERIFIED** and is not performed by this service method.

Session-related behavior is present: the user update increments `tokenVersion`, sets `mustChangePassword`, clears `emailVerified`, and revokes active trusted devices for that student and institution. The R24 unit test checks those mocked update arguments.

## Source review matrix

| Requirement | Result | Evidence |
|---|---|---|
| 1. Institution-admin authorization and tenant isolation | PASS | `institution-accounts.service.ts:363, 787–799`; requires admin role/actor scope; lookup and update are institution-scoped. |
| 2. Student identity and role validation | PASS | `:374–383, 385–390`; requires `Role.STUDENT`; missing student/code is rejected. |
| 3. Previous email read inside transaction | PASS | `:373–384`. |
| 4. CAS checks previous email | PASS | `:385–392`. |
| 5. Stale requests cannot silently overwrite a newer email | PASS by source inspection | CAS count other than one throws `ConflictException` at `:400–403`; the concurrency test uses mocked update counts, not PostgreSQL. |
| 6. Audit creation is atomic with successful update | PASS by source inspection | `institutionAuditLog.create` uses the same transaction client at `:373–427`. |
| 7. Failed updates create no audit record | PASS by source inspection | Failed CAS throws before audit at `:400–415`; spec checks no audit on conflict at `institution-student-email-r24.spec.ts:106–110`. |
| 8. Stable student ID and academic data remain unchanged | PASS by source inspection | Update data at `:393–399` changes email/credential/session fields only. |
| 9. OTP resend and credential/session behavior | PARTIAL / OTP NOT VERIFIED | Credential email and session invalidation are present; R24 does not invoke OTP generation/sending. |
| 10. No personal-email uniqueness assumption | PASS within reviewed source/test scope | No duplicate-email rejection in this path; shared-email case at `institution-student-email-r24.spec.ts:89–96`. Schema uniqueness was not reviewed. |

The durable audit at `:414–427` records institution, actor, action `STUDENT_PERSONAL_EMAIL_CHANGED`, previous/new values, `SUCCESS`, and target metadata. It is in the same transaction as the email update. Audit failure and stale-CAS behavior are represented in mock tests at `institution-student-email-r24.spec.ts:98–120`.

## Git preservation and limitations

Branch remains `feature/institution-account-flow`; HEAD remains `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`; staged entry count is zero. The worktree status counts remain 187 modified entries and 137 untracked entries, the same as the preceding audit snapshot. Existing dirty files include `apps/backend/prisma/schema.prisma`, `apps/backend/src/modules/users/users.controller.ts`, migration directories, and other unrelated work; they were preserved and not changed for this fix. The R24 service remains modified and its spec remains untracked. Tests/build did not alter source or test files.

Explicit limitations:

- Real PostgreSQL concurrency has not been verified.
- Live email delivery has not been verified.
- Schema uniqueness was not reviewed as part of this R24 verification.
- OTP behavior not proven by both source and automated tests remains **NOT VERIFIED**; this email-change method does not itself send an OTP.

## Final status

**R24 TS2345 build fix: PASS.** Focused tests, institution-admin regressions, full backend Jest, and production build all pass. Automatic OTP resend after personal-email change remains unverified. The broader TASK 1D is not marked complete.
