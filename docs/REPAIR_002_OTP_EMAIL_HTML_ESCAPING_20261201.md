# JEASR REPAIR-002 — OTP EMAIL HTML ESCAPING (PD-01) (2026-12-01)

> **Standing owner authorization.** Smallest fix; no unrelated change; no QR; no scheduling; no
> `academicYearId`; no hourly change; no REPAIR-001 change; no F-12; no F-12 manifest/protected/
> hash change; no broad hardening; no production email sending; no paid call; no real-user data;
> no production DB; no migration; no deploy/infra; no `.env`/secret read; no production/shared
> resource; no destructive Git (reset/clean/stash/checkout/switch/restore/rebase/cherry-pick/stage/
> commit/history); no overwrite. 

## 1. Git baseline + preservation

- **Root** `C:\jeasr_App\jeasr`; **branch** `feature/institution-account-flow`; **HEAD**
  `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. 
- **Before** porcelain `271`; **after** `272`; **staged `0`**; no pre-existing overwritten; no
  deletion/rename; **REPAIR-001 preserved**; `.env` not read. (+1 new test file; `email.service.ts`
  `M`; `email.service.spec.ts` `M` pre-existing vs HEAD, **not** by this repair.) 
- Protected `auth.service.ts`, `users.controller.ts`, F-12 manifest/protected hashes **not
  modified**. (`email.service.ts` is not `auth.service.ts`.) F-12 not run; manifest not edited. 

## 2. Root cause + investigation

- **`apps/backend/src/modules/auth/email.service.ts` `sendOtpEmail`**: `<strong>${userName}</strong>`
  inserted `userName` into HTML **without escaping**. `userName` is caller-controlled (registration
  name `dto.name`, `student.name`, `user.name`, `personal name`, etc.). 
- Sibling conventions **already escape** `& < > " '`:
  `sendLoginOtpEmail` (`escape`, `&amp; &lt; &gt; &quot; &#39;`); `sendAccountCredentialsEmail`
  (`escape`). **`sendLoginOtpEmail` escapes both `userName` and `otp`;** `sendOtpEmail` escaped
  neither. 
- **Only `userName` was untrusted/unescaped.** `${otp}` is **not** an HTML-escaping issue: OTP is
  `crypto.randomInt(100000,999999)` numeric 6-digit from backend, not user-controlled markup; **OTP
  value handling unchanged.** No other interpolations in `sendOtpEmail` are untrusted (`to` not in
  HTML; `subject` not HTML; static markup/wording). 
- `deliverOtp` (Resend `adapter.send({to,subject,html,...})`, lifecycle `attachProviderMessageId`,
  idempotency, correlation token, no secret logging) **unchanged**. 

**PD-01 confirmed; fixed.** No real email sent; no production; no paid. 

## 3. Implementation (only `email.service.ts` source change)

Add module-level `escapeHtml(value)` single-pass regex `/[&<>"']/g` → `&amp; &lt; &gt; &quot;
&#39;` (same five replacements as existing `escape`). Change only `sendOtpEmail` `<strong>
${escapeHtml(userName)}</strong>`. **No double escaping** (single call; caller output not
re-scanned; `escapeHtml` applied once to raw `userName`). **No `otp` change.** **No** change to
subject, wording, `dir`, styles, `deliverOtp`, `sendLoginOtpEmail`, `sendAccountCredentialsEmail`,
OTP lifecycle, auth/registration/rate limiting. 

## 4. Files changed

| File | Change |
| --- | --- |
| `apps/backend/src/modules/auth/email.service.ts` | `escapeHtml()` + escape `userName` in `sendOtpEmail` |
| `apps/backend/src/modules/auth/email-otp-html-escaping.spec.ts` | **new** REPAIR-002 tests |
| `docs/REPAIR_002_OTP_EMAIL_HTML_ESCAPING_20261201.md` | **new** report |

`email.service.spec.ts` inserted-then-reverted; **not** net-changed by this repair. `auth.service.ts`,
`users.controller.ts`, `resend-email.adapter.ts`, `otp-send-lifecycle.ts`, `schema.prisma`, QR,
scheduling, REPAIR-001, F-12, `.env`, manifest **untouched.** 

## 5. Regression cases + results (executed)

**`email-otp-html-escaping.spec.ts` (new, 6):** test actual HTML passed to transport `send` mock. 
1 ordinary name unchanged; 2 `<script>`/`<img>`→text (`&lt;script&gt;`,`&lt;img`, no `<script>`/
`</script>`/`<img`); 3 `&`,`"`,`'`→`&amp;`,`&quot;`,`&#39;`; 4 apostrophe `O'Brien`→`O&#39;Brien`;
5 single-pass no double-escaping + OTP `123456` + wording/design + `<strong>` preserved; 6 `&<>"'`
→`&amp;&lt;&gt;&quot;&#39;`. 
**Existing `email.service.spec.ts` unchanged + still passes.** 

### Executed + passed
```
apps/backend: npx jest --runInBand src/modules/auth/email-otp-html-escaping.spec.ts src/modules/auth/email.service.spec.ts  # 16/16 (10+6)
apps/backend: npx jest --runInBand src/modules/auth/email.service.spec.ts   # 10/10
apps/backend: npx jest --runInBand src/modules/auth                         # 21 passed+4 skipped / 241+21=262
apps/backend: npx jest --runInBand                                          # 48 passed+10 skipped / 438+37=475 (469+6)
apps/backend: npm run build                                                 # build_exit=0
```

### Skipped
- `*.database.spec.ts` `describe.skip` w/o `TEST_DATABASE_URL→localhost/jeasr_test`; `10` skipped
  suites / `37` skipped tests (auth `4`/`21`). Not run; not failures. 

### Not executed
- **No real email sent; no Resend sandbox; no production; no paid; no live DB/migration; no F-12;
  no `.env`/secret.** Transport verified via **`adapter.send` mock** (actual `html` inspected). 

## 6. Remaining limitations

- Fix targets **`sendOtpEmail` only** (PD-01). Other paths already escaped; not re-reviewed. 
- Security effect: injection rendered as text; **not a claim about provider-side rendering**; no
  live inbox. OTP trust/anti-enumeration (BK-02/BK-02′) **not** addressed (protected `auth.service`
  + owner). `networkVerified` etc. N/A. 
- `email.service.ts` + `email.service.spec.ts` are **F-12-manifest-listed** but **not** edited in
  manifest; F-12 **not** run; protected-hash governance unresolved (Phase-1/Task-0). 
- No Flutter changes → no `flutter analyze`/`flutter test` required. 

## 7. STOP

REPAIR-002 complete. **No real email; no secrets accessed; no production; no F-12.** Not beginning
REPAIR-003. 
