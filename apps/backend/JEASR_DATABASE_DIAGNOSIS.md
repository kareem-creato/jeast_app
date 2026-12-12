# تشخيص قواعد بيانات Jeasr وسجل Prisma

**تاريخ الفحص:** 2026-11-05  
**النطاق:** قراءة الملفات وإعداد الاتصال المحلي فقط. لم يُفتح اتصال PostgreSQL، ولم تُنفذ أوامر Prisma أو SQL.  
**الحالة:** تشخيص ساكن مبدئي؛ حالة القاعدة الحية وسجل migrations غير مثبتين بعد.

## 1. الملخص التنفيذي

أبلغ صاحب المشروع عن خطأ Prisma `P2022` لأن `users.username` غير موجود في القاعدة التي واجهها التطبيق، وعن فشل migration `20261017123000_google_auth_columns` بسبب وجود `googleId` مسبقاً. كود المستودع يؤكد أن `username` يُضاف في migration `20261017170000_credential_email_queue`، وأن migration Google تحاول إضافة `googleId` و`avatarUrl` دون `IF NOT EXISTS`، ثم تنشئ unique index. هذا يفسر توافقاً محتملاً بين خطأ التطبيق وفجوة migration، لكنه لا يثبت ما حدث فعلاً في أي قاعدة.

قيد عدم لمس `jeasr_db` ما زال سارياً. متغير العملية `TEST_DATABASE_URL` غير مضبوط. أما `apps/backend/.env` فيشير، بعد استخراج اسم القاعدة والمضيف والمنفذ فقط، إلى `jeasr_db` على `localhost:5432` وschema `public`. لم أستخدم هذا الاتصال. لهذا لم أقرأ `_prisma_migrations`، ولم أستعلم عن الأعمدة أو القيود أو البيانات، ولم أشغّل `prisma migrate status` أو `verify:schema-sync`.

المستودع الحالي يعلن `prisma` و`@prisma/client` بإصدار `6.4.0` المثبت، لا Prisma `5.22.0` كما ورد في وصف المهمة. نسخة Node التي قرأها الأمر المحلي هي `v26.5.0`. يوجد `pg_dump.exe` من PostgreSQL `18.4` في `C:\Program Files\PostgreSQL\18\bin\pg_dump.exe`، لكن مجلد `C:\jeasr_App\db_backups` لا يحتوي ملفات dump عند الفحص. لا توجد نسخة احتياطية متحققة.

## 2. حدود الأدلة

| المعلومة | الحالة | الدليل |
|---|---|---|
| `username` مفقود في قاعدة التشغيل التي أظهرت P2022 | أبلغ بها المستخدم؛ لم أتحقق من قاعدة حية | وصف المهمة، مع migration queue التي تضيف العمود |
| `googleId` و`avatarUrl` موجودان | أبلغ بهما المستخدم؛ لم أتحقق من القاعدة الحالية | وصف المهمة |
| فشل migration Google بسبب `googleId` مكرر | أبلغ به المستخدم؛ نص الخطأ متسق مع SQL الموجود | `prisma/migrations/20261017123000_google_auth_columns/migration.sql` |
| قاعدة `.env` المحلية | الاسم `jeasr_db`، المضيف `localhost`، المنفذ `5432`، schema `public`؛ لم يُكشف URL أو credentials | استخراج metadata من `apps/backend/.env` من دون طباعته |
| اتصال اختبار | غير متاح في جلسة الفحص | `TEST_DATABASE_URL` غير مضبوط في process environment |
| تاريخ migrations في قاعدة | غير متحقق | لم يُستعلم من PostgreSQL |
| بيانات backup | لا توجد ملفات تحت `C:\jeasr_App\db_backups` وقت الفحص | تعداد ملفات للقراءة فقط |
| شجرة العمل | تحتوي تعديلات غير ملتزمة سابقة في backend و`WORK_LOG.md` و`docs`؛ لم أغيّرها | `git status --short --branch` |

لا تعتبر أي خانة “موجودة فعلياً” في المخطط الحي ما لم تُثبت لاحقاً من `jeasr_test`. لا يُستنتج من وجود migration على القرص أنها طُبقت، ولا من غياب عمود في رسالة خطأ أي حالة لـ`_prisma_migrations`.

## 3. بيئة المشروع الفعلية

- Backend: NestJS، مجلد `apps/backend`.
- Prisma: `prisma` و`@prisma/client` مثبتان `6.4.0` في `node_modules`، مع نطاق package.json `^6.4.0`.
- Node: `v26.5.0`.
- PostgreSQL server: لم أتصل به؛ نسخته الحية غير مؤكدة. أدوات PostgreSQL المثبتة محلياً تشمل `pg_dump` 18.4.
- `schema.prisma` يقرأ `DATABASE_URL`، وجدول المستخدمين mapped إلى `users`.
- `apps/backend/scripts/verify-schema-sync.js` يتحقق من أن `DATABASE_URL` يشير إلى localhost/`jeasr_test`، لكنه ينشئ shadow schema لأمر `migrate diff` ثم ينفذ `DROP SCHEMA ... CASCADE`. لذلك ليس فحصاً بلا أي DDL، ولم أشغّله.
- `apps/backend/check-db.cjs` و`check-db.sql` استعلامان قراءة فقط للأعمدة وسجل migrations، لكنهما يستخدمان Prisma/`DATABASE_URL` الافتراضي. لم أشغلهما لأن `.env` يوجّه إلى `jeasr_db`.

## 4. تحليل مشكلة `googleId`

SQL الموجود في `20261017123000_google_auth_columns` هو:

```sql
ALTER TABLE "users"
  ADD COLUMN "googleId" TEXT,
  ADD COLUMN "avatarUrl" TEXT;

CREATE UNIQUE INDEX "users_googleId_key" ON "users"("googleId");
```

لا يتضمن SQL فحوص وجود. وفق الخطأ المنقول، إذا كان `googleId` موجوداً قبل تنفيذ أول `ALTER TABLE`، فإن ذلك الأمر يفشل عند إضافة العمود المكرر؛ PostgreSQL يجعل subcommands داخل أمر `ALTER TABLE` الواحد ذرّية، ولذلك لا يضيف `avatarUrl` من هذا الأمر الفاشل. كما أن `CREATE UNIQUE INDEX` يأتي بعده ولن يصل إليه منفذ migration في المحاولة التي توقفت عند هذا الخطأ. هذا يثبت ما يُتوقع من **المحاولة ذات الخطأ المبلغ عنه فقط**، ولا يثبت مصدر العمود الموجود أو نتيجة محاولات أقدم أو وجود index.

Migration down يحذف `users_googleId_key` ثم يحذف `avatarUrl` و`googleId` بلا شروط. لذلك لا يجوز تشغيل down أو وضع migration كـrolled back/ applied قبل التحقق من سجل القاعدة ومن كل أثر متوقع، وخاصة إن كانت الأعمدة أضيفت خارج migration أو كانت تخدم حسابات قائمة.

## 5. مشكلة `username` والـschema

`schema.prisma` يعرّف `User.username String?` و`@@unique([institutionId, username])`، ويمثل `users` باسم SQL. Migration `20261017170000_credential_email_queue` تنشئ `credential_email_jobs` ثم indexes، وبعدها تضيف `users.username` وتنشئ composite unique index. الخطأ `P2022 users.username` يعني أن schema/client يحاول قراءة عمود لا يراه PostgreSQL المستخدم وقت الخطأ. الأسباب الممكنة تشمل:

1. migration queue لم تُطبق.
2. migration queue فشلت أو لم تكتمل؛ قد تكون بعض أوامرها السابقة قد نجحت لأن ملف migration لا يلف كل المحتوى صراحةً في transaction.
3. migration مسجلة كناجحة بينما العمود مفقود (drift أو تعديل لاحق).
4. التطبيق متصل بقاعدة أو schema مختلفة عن القاعدة التي عُدلت.
5. قاعدة بيانات أو Prisma Client مولد من إصدار schema مختلف.

لا يمكن اختيار سبب من هذه الاحتمالات دون فحص `DATABASE_URL` الفعلي دون كشفه، و`current_database()`, `current_schema()`, `information_schema.columns`، وسجل `_prisma_migrations` على `jeasr_test`.

## 6. الحقول المتوقعة وتسميات SQL

| Prisma field | SQL المتوقع من schema | ملاحظة |
|---|---|---|
| `username` | `username` | Nullable؛ فهرس unique مركب مع `institutionId` |
| `googleId` | `googleId` | Unique index متوقع `users_googleId_key` |
| `avatarUrl` | `avatarUrl` | Nullable |
| `accountCode` | `accountCode` | Unique؛ migration أولية تملأ أكواداً legacy بصيغ `STU-`/`FAC-`، ومراحل لاحقة تضيف account_codes |
| `institutionalEmail` | `institutionalEmail` | Unique في Prisma |
| `institutionalEmailPending` | `institutionalEmailPending` | Nullable |
| `institutionalEmailVerified` | `institutionalEmailVerified` | Boolean default false |
| `institutionalEmailOtpHash/Expires` | نفس camelCase | لا `@map` في schema المعروض |
| `emailOtpHash/Expires` | نفس camelCase | أضيفا في reconcile migration |
| `emailVerified` | `email_verified` | `@map("email_verified")` |
| `tokenVersion` | `token_version` | `@map("token_version")` |
| `mustChangePassword` | `must_change_password` | `@map("must_change_password")` |
| `academicTitle` | `academic_title` | `@map("academic_title")` |

كل ما سبق هو **المتوقع من ملفات المستودع**؛ الوجود الفعلي، الأنواع، nullability، defaults، constraints، indexes، foreign keys والـtriggers في PostgreSQL غير متحقق.

## 7. سجل migrations على القرص ومقابله الحي

المجلد يحتوي 16 migration directory بترتيب زمني. كل واحدة لها `migration.sql`. أول خمس migrations لا تحتوي ملف down ضمن naming conventions الموجودة، والـmigrations اللاحقة تتضمن `down.sql` أو `migration.down.sql`. حالة التطبيق الحية لكل صف أدناه غير معروفة لأن جدول `_prisma_migrations` لم يُقرأ.

| Migration | الأثر المقروء من SQL | حالة القاعدة |
|---|---|---|
| `20260827173647_add_user_status` | إنشاء الجداول والـenums الأساسية، ومنها institutions/users/courses/knowledge documents | غير متحقق |
| `20261014120000_update_learning_identity_model_default` | تغيير default `learning_identity_snapshots.modelUsed` إلى `Gemini 3.3` | غير متحقق؛ لا تعديل لتاريخ ناجح على التخمين |
| `20261014150000_add_account_identity_emails` | أعمدة بريد المؤسسة وحقول البريد/OTP على users؛ تعبئة `accountCode` legacy وإنشاء indexes | غير متحقق؛ يوجد data update في SQL |
| `20261014170000_knowledge_pdf_sources` | `knowledge_documents.fileData` و`document_chunks.pageNumber` | غير متحقق |
| `20261015090000_faculty_course_roles` | أعمدة صلاحيات course faculty، وتعيين أقدم faculty assignment كـcourse lead | غير متحقق؛ data update مقصود |
| `20261016100000_account_codes_and_login_events` | `must_change_password`، جداول account_codes/login_events، constraints وtriggers دائمة للأكواد | غير متحقق |
| `20261017100000_institution_account_creation` | `academic_title` وجدول audit | غير متحقق |
| `20261017120000_session_token_version` | `token_version`, `email_verified` | غير متحقق |
| `20261017123000_google_auth_columns` | `googleId`, `avatarUrl`, unique index | فشل سابق مبلّغ عنه؛ سجل القاعدة/index غير متحقق |
| `20261017130000_login_event_types` | توسيع check إلى `google` و`password_change` | غير متحقق |
| `20261017150000_user_personal_email_contract` | حقول البريد الشخصي/التحقق على المؤسسة أو user حسب migration | غير متحقق |
| `20261017170000_credential_email_queue` | queue + indexes + `users.username` وcomposite unique index | غير متحقق؛ مرتبط مباشرةً بـP2022 المبلغ عنه |
| `20261018110000_reconcile_prisma_schema` | enums وجداول/أعمدة/فهرسة/FKs غير ممثلة تاريخياً، بما فيها email OTP وacademic years/submissions/course documents | غير متحقق؛ يتضمن تعديلات وتحديثات بيانات موضحة أدناه |
| `20261018130000_login_otp_trusted_devices` | trusted devices وOTP challenges وunique composite index للمؤسسة | غير متحقق |
| `20261020120000_ai_quota_costing` | سياسات الحصة، history وسجلات الاستهلاك | غير متحقق |
| `20261021170000_student_document_search` | pg_trgm، نطاق documents، normalized chunks، trigger، backfill وفهرس GIN | غير متحقق |

### الأثر ذو الحساسية في reconcile

`20261018110000_reconcile_prisma_schema` يستعمل `IF NOT EXISTS` لكثير من الإضافات، لكنه ليس تغييراً بلا أثر:

- ينفذ `UPDATE assessments SET maxScore=100 WHERE maxScore IS NULL`، وهو يملأ بيانات كانت NULL.
- يحذف `assessments_studentId_idx` إن وجد وينشئ indexes أخرى؛ لا يحذف صفوفاً لكنه قد يغير أداء الاستعلامات.
- يجعل `assessments.studentId` nullable؛ لا يحول القيم الموجودة، لكنه يسمح مستقبلاً بصفوف بلا طالب.
- يحذف FK القديم على `studentId` ويعيده بـ`ON DELETE SET NULL`؛ هذا يغير سلوك حذف المستخدمين مستقبلاً.
- يزيل default من `credential_email_jobs.updated_at`.
- down migration يحذف جداول academic_years/submissions/course_documents وأعمدة كثيرة، ويعيد `studentId` إلى NOT NULL ويعيد enums. يحتوي guards، لكن لا يجوز اعتباره آمناً تلقائياً أو تجاوز guards.

Down migrations أخرى قد تمنع rollback عند وجود بيانات (`account_codes`, `login_events`, audit rows, OTP/device records أو AI quota rows). لا تشغّل أي down قبل dump متحقق ومراجعة أثر البيانات.

## 8. الجداول والقيود الرئيسية المطلوبة

من schema/migrations، الحالة المتوقعة تشمل:

- `account_codes`, `login_events`, `account_audit_logs`, `credential_email_jobs`.
- `trusted_devices`, `auth_otp_challenges`.
- `ai_quota_policies`, `ai_quota_policy_history`, `ai_usage_records`.
- `knowledge_documents`, `document_chunks`, `course_documents`, `academic_years`, `submissions`.
- account code immutability/deactivation triggers ودوال PostgreSQL، unique/foreign keys للعزل المؤسسي، login event check، checks لحالة email jobs، وpg_trgm search index/trigger.

لم أؤكد وجود أي منها فعلياً داخل القاعدة. كما أن طلب التحقق من login_events values، تكرار بريد المسؤول case-insensitive، FK/unique/index definitions، أو محتوى queue يتطلب استعلامات قراءة فقط على `jeasr_test`.

## 9. سكربتات خارج migrations

| الملف | السلوك المقروء | هل نُفذ؟ |
|---|---|---|
| `check-db.cjs`, `check-db.sql` | قراءة أعمدة `users` وسجل migration فقط؛ يستخدمان URL الافتراضي، لذلك قد يتجهان إلى `jeasr_db` | لا |
| `scripts/migrate-account-codes.ts` | يتطلب local `TEST_DATABASE_URL=jeasr_test`، dry-run افتراضياً، ويتطلب تأكيداً منفصلاً لتعديل codes | لا |
| `scripts/normalize-knowledge-chunks.ts` | قراءة عدد المتأثرين افتراضياً؛ `--apply` يحدّث دفعات من 500، ويقبل TEST_DATABASE_URL أو DATABASE_URL بعد تحقق local jeasr_test | لا |
| `scripts/prune-login-events.ts` | يحذف login events الأقدم من retention من jeasr_test فقط | لا |
| `scripts/prune-credential-email-jobs.ts` | تنظيف jobs قديمة من jeasr_test فقط | لا |
| `scripts/load-auth-login.js` | load test مقيّد بقاعدة jeasr_test ويتعامل مع مستخدم/device fixtures | لا |
| `scripts/verify-schema-sync.js` | guard على local jeasr_test؛ ينشئ shadow schema عبر Prisma ثم ينفذ `DROP SCHEMA ... CASCADE` للتنظيف | لا؛ يتضمن DDL ولذلك لم يُستخدم خلال هذا التشخيص |

## 10. النسخ الاحتياطية وأدوات PostgreSQL

- `C:\jeasr_App\db_backups` موجود، لكن لم تظهر ملفات backup داخله وقت الفحص.
- `pg_dump.exe` موجود: `C:\Program Files\PostgreSQL\18\bin\pg_dump.exe`، file version `18.4`.
- لم يُنفذ pg_dump أو pg_restore، ولم يُنشأ ملف.
- لا يوجد backup يمكن التحقق من حجمه أو فهرسته أو استعادته؛ ولم أختبر restore.
- لا تنشئ قاعدة مؤقتة أو تبدّل التطبيق إليها ضمن هذا التقرير. اختبار restore يحتاج موافقة منفصلة وحدوداً صريحة للهدف.

## 11. النتيجة المؤقتة والسبب المرجح

الاستنتاج المدعوم بالملفات والبلاغ هو **drift بين schema/migration history وحالة قاعدة التطبيق أو اختلاف قاعدة الاتصال**. خطأ `googleId` يشير إلى أن migration غير idempotent واصطدمت بعمود سابق. خطأ `username` يشير إلى أن قاعدة الاتصال التي نفذ عليها التطبيق لا تحتوي عموداً يتوقعه Prisma. لا يمكن إثبات أن فشل Google تسبب في فقد username؛ العمودان يأتيان من migrations مختلفتين. كما لا يمكن إثبات أن إحدى migration records مطبقة أو فاشلة من دون `_prisma_migrations`.

## 12. الخطوة اللازمة لإكمال التشخيص

وفّر في جلسة آمنة متغير `TEST_DATABASE_URL` محلياً بحيث يشير حصراً إلى `jeasr_test` (لا ترسل قيمته في المحادثة). بعدها يمكن إجراء الاستعلامات المحددة في `JEASR_DATABASE_RECOVERY_PLAN.md`، التي تبدأ بـtransaction read-only، ثم تأكيد المقارنة قبل أي اقتراح `migrate resolve`. حتى ذلك الحين، أي قرار بتطبيق migration أو اعتبارها مطبقة/متراجعة سيكون تخميناً.

**لم يُجر أي تعديل قاعدة أو بيانات أو migration/schema ضمن هذا التشخيص.**
