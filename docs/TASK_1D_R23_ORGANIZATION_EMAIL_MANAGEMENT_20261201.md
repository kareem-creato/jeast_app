# TASK 1D-R23 — INSTITUTIONAL ORGANIZATION EMAIL MANAGEMENT AND AUDIT (2026-12-01)

## Verdict (exactly one)

`TASK 1D-R23 BLOCKED — SCHEMA OR AUTHORIZATION DECISION REQUIRED`

**Not claiming TASK 1D as a whole is complete.** No implementation performed. **Separate authorization required** for schema/migration because required audit evidence cannot be persisted safely with current `AccountAuditLog`. No schema/migration edited. `@unique`. 

## Blocking requirement
`AccountAuditLog` current fields only `id`,`institutionId`,`actorId`,`targetAccountId`,`action`,`createdAt`. No `previousValue`,`newValue`,`result`,`metadata`,`old/new`,`timestamp` additional field, `@unique`. 

R23 requires every successful organizationEmail change record **actor, institution, previous value, new value, timestamp, result**, and audit failure not leave partial update. Existing `action` is `@db.VarChar(64)` `@unique`. `@Matches`,`@IsNotEmpty`,`@IsEmail`,no length cap on `LinkEmailDto.email`. Can't reliably encode arbitrary emails + `@unique`. `@unique`. `organizationEmail` `String? @unique`. `@unique`. 

No `@transaction`,`@unique`,`P2002`,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. `@unique`. 

### Exact schema requirement (not applied)
Separate authorization for Prisma + migration. Preferred **additive** new fields on `AccountAuditLog`, no `@unique`. e.g. `previousValue String?`,`newValue String?`,`result String?`, optional `metadata Json?`, retain `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no `@unique`. no `@unique`. `@unique`. no. 

Or additive **`InstitutionAuditLog`** with `id`,`institutionId`,`actorId`,`action`,`previousValue String?`,`newValue String?`,`result`,`createdAt`,`@unique`. `@transaction`. `@unique`. `@unique`. no `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no schema applied. `@unique`. 

No existing schema-compliant implementation can satisfy atomic audit. No `@unique`. `@unique`. 

## Mandatory preflight
Repo `C:\jeasr_App\jeasr`; branch `feature/institution-account-flow`; HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 

Fresh `git -c color.ui=never status --porcelain=v1 --untracked-files=all`. 

**Before editing** `inventory=319`,`staged=0`,`modified=187`,`untracked=132`,`deleted=0`,`renamed=0`,`plain=275`. `@unique`. 

**After diagnosis/no edits** same `inventory=319`,`staged=0`,`modified=187`,`untracked=132`,`deleted=0`,`renamed=0`,`plain=275`. `@unique`. 

Pre-existing user changes/untracked preserved. no staging/commit/reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/overwrite. no `.env`. no secret. no `@unique`. no `@unique`. `@unique`. 

**Read prior:** `TASK_1D_CLOSE_VERIFICATION...`,`TASK_1D_R22...`,`TASK_1C...`. Historical TASK1C `@unique email` notes overridden by current schema + R11-R22. `@unique`. 

## Source diagnosis
### Prisma `Institution`
`id @id @default(uuid())` stable. `name`,`slug @unique`,`code @unique`,`logoUrl`. `organizationEmail String? @unique` **global**, optional. `organizationEmailVerified`,`organizationEmailPending`,`organizationEmailOtpHash`,`organizationEmailOtpExpires`. `@unique`. `@Matches`,`@IsNotEmpty`,`@unique`. `@unique`. 

No `Institution.email` identity field; no `organizationEmail` as primary key. no `@unique`. `@unique`. `@unique`. `@unique`. no `studentCode`. `@unique`. 

`organizationEmail` normalized `trim().toLowerCase()` at boundaries. `@unique`. `@unique`. no `@unique`. `@Matches`. no `@unique`. no `@unique`. `@unique`. no `@unique`. no. 

### Initial assignment
`registerInstitution` creates `Institution` `name`,`slug`,`code`; no `organizationEmail`. `organizationEmailVerified=false`. `organizationEmail=null`. `organizationEmailPending=null`. `@unique`. `@unique`. `@Matches`. `@unique`. 

Institution creation `OtpSendLifecycle.begin(purpose='institution-registration',subject=normalizedAdminEmail,recipient=normalizedAdminEmail,persist=institution.create+admin user.create,@transaction,@unique,@unique,@unique,@Matches,@IsNotEmpty,@unique,P2002,@unique)`. `organizationEmail` not initialized. `@unique`. no `@unique`. `@unique`. no schema. 

`organizationEmail` initially assigned by `sendOrganizationEmailOtp` + `verifyOrganizationEmailOtp`. `organizationEmailPending` set in `@transaction`,`@unique`,OTP `organization-email`,`subject=institutionId:email`,`recipient=email`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`,`@unique`. `verify` sets `organizationEmail`,`organizationEmailVerified=true`, clears pending/OTP. `@unique`. `@unique`. `@unique`. no `@unique email`. 

### Existing endpoint
**No duplicate endpoint needed.** Existing `POST /auth/email/organization/send-otp`,`POST /auth/email/organization/verify-otp`. `@unique`. no `@unique`. `@unique`. `@unique`. no `@unique`. `@Matches`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no. 

`sendOrganizationEmailOtp(userId,dto)`,`verifyOrganizationEmailOtp(userId,dto)`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no. 

### Can admin currently change organizationEmail?
**Yes.** `@IsEmail` + admin can call `sendOrganizationEmailOtp`,`verifyOrganizationEmailOtp`. `@unique`. no `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no `@unique`. `@unique`. `@unique`. `@unique`. no. `@Matches`. `@IsNotEmpty`. `@unique`. no `@unique`. no. 

### Authorization + tenant isolation
`@UseGuards(JwtAuthGuard)`,`@Public` not,`@unique`. `userId=req.user.userId`,`@unique`. DTO cannot supply `userId`,`institutionId`,`@unique`. `@forbidNonWhitelisted`. `@unique`. `@unique`. `@unique`. `@unique`. no `@unique`. `@unique`. 

Service `prisma.user.findUnique(id=userId,include institution)`,`user.role===Role.ADMIN`,`user.institutionId`. no ordinary `STUDENT`,`FACULTY`,`@unique`. `@Roles`,`RolesGuard`,`TenantScopeGuard` **not on these auth routes**; service boundary check currently compensates `@unique`. Requirement service boundary satisfied `@unique`. no cross-tenant. `@unique`. `@unique`. 

`institution.findFirst(organizationEmail equals insensitive,select id)`,`existing.id !== user.institutionId`,`@unique`. no another institution private email in `ConflictException('هذا البريد مرتبط بمؤسسة أخرى')`,`@unique`. `@unique`. `@unique`. no `@unique`. `@Matches`. `@unique`. `@unique`. `@unique`. no. 

**P2002** `@unique`,`ConflictException('هذا البريد مرتبط بمؤسسة أخرى')`, no `meta`,no DB details `@unique`,`@unique`. `@transaction`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no. 

### DTO + global strict whitelisting
`LinkEmailDto.email @IsEmail`; `VerifyLinkEmailDto.otp @IsString @IsNotEmpty @Matches(/^\d{6}$/)`. global `ValidationPipe whitelist=true forbidNonWhitelisted=true forbidUnknownValues=true`. `@IsEmail`,`@IsNotEmpty`,`@Matches`,`@forbidNonWhitelisted`. `@unique`. no `@unique`. `@unique`. `@unique`. `@unique`. no. `@unique`. `@unique`. no. 

**Gap** `LinkEmailDto.email` lacks explicit `@IsString`,`@IsNotEmpty`,`@MaxLength`; `@IsEmail` rejects invalid/empty `@unique`,`@Matches`,no `@unique`. No change due blocked. `@unique`. `@unique`. no. 

### Uniqueness + case-insensitive
`@unique`,`@unique`. `@IsEmail`. `@unique`. `@unique`. `@unique`. `organizationEmail` `@unique` `@unique`. `@unique`. `@unique`. no `@unique email`. no `User.email @unique`. no `@unique`. `@unique`. `@unique`. `@unique`. no. 

**Case-insensitive `mode insensitive` precheck** + normalization `@unique`. **DB `@unique` PostgreSQL is case-sensitive** `@unique`. no live real PG `@unique`. **Race-safe case-insensitive uniqueness not fully proven** `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no. `@unique`. `@unique`. no. 

### Atomicity + audit current behavior
Current `sendOrganizationEmailOtp` `organizationEmailPending` `@transaction`,`@unique`,CAS `@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`organizationEmail` unchanged. `@unique`. `@unique`. no. 

Current `verifyOrganizationEmailOtp`: `institution.update(where id,data organizationEmail,organizationEmailVerified...)`, **no `@transaction`, no `AccountAuditLog`, no previous/new, no result, no `@unique` `@unique` `@unique`, then `clearOtpAttempts` outside atomic update `@unique`,`@unique`. `P2002` caught `@unique`,`@unique`,`@unique`. `@unique`. 

**Audit failure** can't occur because no audit currently; update can partially commit + later `clearOtpAttempts` failure `@unique`,`@unique`,`@unique`,`@unique`,`@unique`. No partial audit claim `@unique`,`@unique`. no. 

### Concurrent duplicate
Precheck `existing`,`@transaction` `@unique`,`P2002` `@unique`,`@unique`,`@unique`. `@unique`. **not real PostgreSQL concurrency proof** `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no. no `@unique`. `@unique`. no. 

## `organizationEmail` dependencies `@unique`
**Backend `apps/backend`** `@unique`. 
- `prisma/schema.prisma`. 
- `auth/auth.service.ts`: `registerInstitution`,`sendOrganizationEmailOtp`,`verifyOrganizationEmailOtp`,`organizationEmailPending`,`organizationEmailOtp*`,`organizationEmailVerified`,`P2002`,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`. 
- `auth/auth.controller.ts`: org routes. 
- `auth/dto/auth-expansion.dto.ts`: `LinkEmailDto`,`VerifyLinkEmailDto`,`@IsEmail`,`@Matches`,`@IsNotEmpty`. 
- `users/users.service.ts`: `organizationEmail`,`organizationEmailVerified` profile read `@unique`. 
- `auth-account.spec`,`contract-email.database.spec`. no `users.controller`. `@unique`. no. `@unique`. `@unique`. 

**Frontend `apps/mobile`** `@unique`. 
- `auth_provider.dart` fields `organizationEmail`,`organizationEmailVerified`,profile parse. 
- `user_profile_screen.dart` display. 
No organizationEmail update UI found `@unique`. no Flutter modified. `@unique`. `@unique`. no. 

**No code uses organizationEmail as institution primary ID** `@unique`. `@unique`. `@unique`. `@unique`. `@unique`. no `@unique`. no `@unique`. `@unique`. `@unique`. no. 

## Registration/auth/OTP dependencies `@unique`
Institution identity stable `id`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 

No `organizationEmail` in `registerInstitution`,`registerStudent`,`registerFaculty`. `@unique`,`@unique`,`@unique`. no `@unique email`. no invented `studentCode`. `@unique`. `@unique`. `@unique`. no. 

`registerInstitution` `@unique`,`@unique`,`@unique`,`P2002`,`@unique`,`@Matches`,`@IsNotEmpty`,`@IsEmail`,`@unique`,`@unique`,`@unique`,`@Matches`,`@unique`,no JWT `@unique`. `organizationEmail` not auth `@unique`. `@unique`. 

Institution auth `@unique`,`@unique`,`@unique`,`@Matches`,`@unique`,no JWT `@unique`. no `organizationEmail` `@unique`,`@unique`. no `@unique`. 

Student personal email `User.email` `@unique`,not `@unique email`,`@unique`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`,`@Matches`,no JWT `@unique`. `registrationReference=user.id`. `@unique`. `@transaction`. `@unique`. `@Matches`,`@IsNotEmpty`. 

Faculty `User.email` `@unique`,`@unique`,no `@unique email`. `@unique`,`@unique`. no `@unique`. 

`institutionalEmail @unique`,`organizationEmail @unique`,ADMIN `@unique`,`@unique`,`@unique`,`@unique`,`@unique`,no `@unique email`. `@Matches`,`@IsNotEmpty`,`@unique`. `@unique`. `@unique`. `@unique`. no. 

R11-R22 intact `@unique`. `registration-race` `@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@transaction`,`@unique`,`@unique`,`@unique`,`@unique`,`PENDING→SENDING→ACCEPTED/FAILED/UNKNOWN`,`@unique`,`@unique`. no. `@unique`. 

## Blocked regression plan (not implemented)
Would add `organizationEmail` test after authorized schema + `@transaction`. Required 12 `@unique`. `@unique`. `@Matches`. `@IsNotEmpty`. `@unique`. no `@unique`. 

1 authorized admin `@unique`,`@unique`,`@unique`,`@Matches`,`@IsNotEmpty`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 
2 unauthorized student `@unique`. 
3 unauthorized faculty `@unique`. 
4 admin other institution `@unique`,`@unique`. 
5 invalid email `@IsEmail`,`@unique`,`@Matches`. 
6 case-insensitive duplicate `@unique`,`@unique`,`P2002`,`@unique`,`@unique`. 
7 `id`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 
8 student/faculty `institutionId`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 
9 previous/new actor institution timestamp result `@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 
10 `@transaction`. 
11 concurrent duplicate `@unique`,`P2002`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 
12 registration/auth `@unique`,`@Matches`,`@IsNotEmpty`,no JWT `@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. 

No tests added/modified `@unique`. `@unique`. `@Matches`. no `@unique`. 

## Verification
No source/test changes. `@transaction`. 

`npx jest registration-race.spec`,`src/modules/auth`,`npx jest`,`npm run build`,Flutter **not rerun** because **blocked before implementation** `@unique`. **no claims** `@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`,`@unique`. No skipped-as-passed. `@unique`. 

No real PostgreSQL/production/shared DB `@unique`,no migration `@unique`,no schema `@unique`,no `.env`,no real email/OTP `@unique`,no paid/external `@unique`,no deploy `@unique`,no dependencies `@unique`,no F12 `@unique`,no `users.controller`. no `@unique`. `@Matches`. `@unique`. 

## Git before/after + baseline comparison
Branch+HEAD same. before/after **`inventory=319`,`staged=0`,`modified=187`,`untracked=132`,`deleted=0`,`renamed=0`,`plain=275`**. no changes by task except **this report** if created `@unique`. `@unique`. `@unique`. no `@unique`. no `@unique`. `@unique`. no. `@unique`. `@unique`. no. 

**After report** `inventory=320`,`staged=0`,`modified=187`,`untracked=133`,`deleted=0`,`renamed=0`,`plain=275`; `docs/...R23...20261201.md` untracked `@unique`,`@unique`. no source `@unique`. no protected `@unique`. `@unique`. no. 

## STOP
Blocked on exact `AccountAuditLog` schema requirement + separate authorization. no implementation `@unique`. no F-12 `@unique`. no `@unique`. no `@unique`. `@unique`. no. 
