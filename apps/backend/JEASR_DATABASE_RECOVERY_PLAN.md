# خطة تشخيص واستعادة Jeasr — أوامر مقترحة فقط

**هذه الوثيقة لا تُنفذ تلقائياً. لا تشغّل أي خطوة تغيير قبل مراجعة التشخيص الكامل وموافقة صريحة.**  
القيود الحالية: لا اتصال بـ`jeasr_db`، لا `migrate resolve`, لا migrations deploy، لا reset، لا db push، لا SQL DDL/DML. كل استعلامات التشخيص تستهدف local `jeasr_test` حصراً.

## المرحلة 0 — تجهيز هدف اختبار آمن

1. في PowerShell آمن، اضبط `TEST_DATABASE_URL` بنفسك ليشير إلى localhost واسم القاعدة `jeasr_test`. لا تلصق URL أو كلمة المرور هنا.
2. تحقق من metadata فقط؛ هذا السكربت لا يطبع credentials:

```powershell
$raw = [Environment]::GetEnvironmentVariable('TEST_DATABASE_URL', 'Process')
if ([string]::IsNullOrWhiteSpace($raw)) { throw 'TEST_DATABASE_URL is not set.' }
$u = [Uri]$raw
$db = [Uri]::UnescapeDataString($u.AbsolutePath.TrimStart('/').Split('?')[0])
if ($u.Host -notin @('localhost','127.0.0.1','::1','[::1]') -or $db -ne 'jeasr_test') {
  throw 'Refusing any database except local jeasr_test.'
}
$schema = [System.Web.HttpUtility]::ParseQueryString($u.Query).Get('schema')
"Target confirmed: db=$db host=$($u.Host) port=$($u.Port) schema=$schema"
```

لا تستخدم `apps/backend/.env` كهدف؛ الملف الحالي يشير إلى `jeasr_db`.

## المرحلة 1 — نسخة احتياطية قبل أي تغيير

لا توجد نسخة حالية معروفة. بعد تأكيد `jeasr_test`, أنشئ custom-format dump؛ لا تستبدل ملفاً موجوداً:

```powershell
$backup = "C:\jeasr_App\db_backups\jeasr_test-pre-recovery-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
& 'C:\Program Files\PostgreSQL\18\bin\pg_dump.exe' `
  --format=custom --no-owner --no-privileges `
  --file $backup $env:TEST_DATABASE_URL
if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed; stop before any database change.' }
$item = Get-Item -LiteralPath $backup
if ($item.Length -le 0) { throw 'Backup file is empty; stop.' }
Get-FileHash -Algorithm SHA256 -LiteralPath $backup
```

التحقق بـ`pg_restore --list <backup>` قراءة فقط على ملف dump. لا يُعتبر ذلك اختبار استعادة. أي restore تجريبي يتطلب هدفاً منفصلاً وموافقة صريحة لإنشاء/استخدامه؛ لا تنفذه على `jeasr_db` أو `jeasr_test`.

## المرحلة 2 — الاستعلامات الحية (قراءة فقط)

نفذها عبر psql باستخدام TEST_DATABASE_URL فقط، ويفضل داخل جلسة read-only. لا تستخدم SQL file قد يقرأ `.env` افتراضياً. في psql:

```sql
BEGIN READ ONLY;
SELECT current_database() AS database_name,
       current_schema() AS schema_name,
       inet_server_addr() AS server_address,
       inet_server_port() AS server_port,
       version() AS postgres_version;

SELECT migration_name, started_at, finished_at, rolled_back_at, logs
FROM "_prisma_migrations"
ORDER BY started_at, migration_name;

SELECT table_name, column_name, data_type, udt_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = current_schema()
  AND table_name IN ('users','credential_email_jobs','login_events','trusted_devices',
    'auth_otp_challenges','ai_quota_policies','ai_quota_policy_history','ai_usage_records',
    'knowledge_documents','document_chunks','course_documents','academic_years','submissions')
ORDER BY table_name, ordinal_position;

SELECT tc.table_name, tc.constraint_name, tc.constraint_type, cc.check_clause
FROM information_schema.table_constraints tc
LEFT JOIN information_schema.check_constraints cc
  ON cc.constraint_catalog=tc.constraint_catalog
 AND cc.constraint_schema=tc.constraint_schema
 AND cc.constraint_name=tc.constraint_name
WHERE tc.table_schema=current_schema()
  AND tc.table_name IN ('users','credential_email_jobs','login_events','trusted_devices',
    'auth_otp_challenges','ai_quota_policies','ai_quota_policy_history','ai_usage_records')
ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name;

SELECT schemaname, tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname=current_schema()
  AND tablename IN ('users','credential_email_jobs','login_events','trusted_devices',
    'auth_otp_challenges','ai_quota_policies','ai_quota_policy_history','ai_usage_records')
ORDER BY tablename,indexname;

SELECT c.relname AS table_name, t.tgname AS trigger_name,
       pg_get_triggerdef(t.oid) AS trigger_definition
FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname=current_schema() AND NOT t.tgisinternal
ORDER BY c.relname,t.tgname;

SELECT lower(email) AS normalized_email, COUNT(*) AS total
FROM users WHERE role='ADMIN'
GROUP BY lower(email) HAVING COUNT(*)>1;

SELECT login_type, COUNT(*)
FROM login_events GROUP BY login_type ORDER BY login_type;

SELECT EXISTS (SELECT 1 FROM information_schema.columns
 WHERE table_schema=current_schema() AND table_name='users' AND column_name='username') AS has_username,
       to_regclass(format('%I.%I',current_schema(),'users_googleId_key')) IS NOT NULL AS has_google_id_index;
COMMIT;
```

إذا كان جدول أو عمود غير موجود، قد يفشل الاستعلام الذي يذكره. افصل استعلامات الجداول الاختيارية، وسجّل “object absent”؛ لا تنشئه بغرض الفحص.

### مقارنة migration folders مع سجل القاعدة

بعد قراءة `_prisma_migrations`، طابق كل `migration_name` مع دليل يحمل الاسم نفسه في `prisma/migrations`. سجّل أربع قوائم: finished، failed/unrolled back، DB record بلا ملف، ملف بلا DB record. لا تستنتج حالة التطبيق من timestamps وحدها إذا كان `finished_at` و`rolled_back_at` متعارضين؛ راجع `logs` لكل صف فاشل.

### فحص تفصيلي لـGoogle migration

تحقق read-only من الأعمدة `googleId`, `avatarUrl` والفهرس `users_googleId_key`، وتعريف الفهرس وهل هو unique وعلى العمود الصحيح. لا تشغّل down: ملف down يحذف هذه الأعمدة والفهرس بلا حارس.

### login events

تحقق من تعريف check constraint على `login_type` ومن كل distinct values. SQL الحالي يوسع القيم المقبولة إلى `code`, `admin_email`, `google`, `password_change`. لو وجدت قيمة أخرى، لا تعِد بناء القيد أو تحذف السجل؛ خطط لترحيلها بعد فهم المصدر.

## المرحلة 3 — مقارنة schema دون كتابة

1. راجع SQL لكل migration على القرص، وقارن الأعمدة والأنواع والـindexes/FKs/triggers مع نتائج المرحلة 2.
2. افحص Prisma version المثبت؛ المستودع الحالي يستخدم 6.4.0 وليس 5.22.0.
3. لا تشغّل `verify:schema-sync` أثناء شرط “لا DDL”: سكربت المشروع ينشئ shadow schema وينفذ `DROP SCHEMA ... CASCADE` للتنظيف، مع أن URL يتحقق من `jeasr_test`.
4. يمكن اقتراح `prisma migrate status` أو `prisma migrate diff` فقط بعد تهيئة TEST_DATABASE_URL ومراجعة أن نسخة Prisma وصيغة الخيارات متوافقتان. تجنب `--from-migrations` إن كان سينشئ shadow schema ضمن القيود الصارمة.

## المرحلة 4 — شجرة قرار الاستعادة (لا تنفذ قبل تقرير النتائج)

### `20261017123000_google_auth_columns`

- **كل الأعمدة والفهرس موجودة بالتعريف المطابق، وسجل migration failed:** بعد backup موثق وموافقة، يمكن تقييم `migrate resolve --applied` لأن الحالة الفيزيائية تطابق كامل الأثر. لا يكفي وجود `googleId` وحده.
- **كل الأثر غائب وسجلها rolled back:** إعادة تشغيلها تظل ستفشل إذا بقي `googleId` الموجود المبلغ عنه؛ يلزم أولاً معرفة مصدر العمود. لا تعِد التشغيل عميانياً.
- **بعض الأثر موجود وبعضه مفقود:** migration غير idempotent. حضّر correction آمن ومراجع، يكمل missing objects فقط ويحافظ على الموجودة، ثم سوِّ سجل Prisma وفق حالة مثبتة. لا تعدّل الملف التاريخي ولا تعلّمها applied قبل مطابقة كل الأثر.
- **سجلها finished لكن index أو عمود مفقود:** هذا drift؛ repair-forward migration جديدة بعد backup، لا rollback حذف أعمدة.

### `20261017170000_credential_email_queue` و`users.username`

- تحقق من وجود `credential_email_jobs` بكل الأعمدة والقيود والفهارس، ومن `users.username` و`users_institutionId_username_key`.
- إن كانت migration pending ولم توجد أي من آثارها، قد يكون deploy قابلاً للتطبيق بعد إصلاح حالة Google السابقة.
- إذا كانت failed أو آثارها جزئية، لا تعِد تشغيل SQL غير idempotent ولا تشغّل down؛ قد تحتوي queue على payload jobs أو حالات إرسال يجب الحفاظ عليها.
- إن كانت applied والعمود مفقوداً، أصلح إلى الأمام بمigration جديدة تُضيف العمود والفهرس بعد فحص uniqueness/data، مع الحفاظ على queue.

### باقي السجل

- migration غير مطبقة ومن دون آثار: deploy قابل للنظر فقط بعد backup ومراجعة الاعتماديات.
- migration failed بآثار جزئية: ميّز كل statement تم تطبيقه قبل الفشل. PostgreSQL يضمن ذرّية statement لا بالضرورة migration كاملة.
- migration applied مع objects مفقودة: correction migration جديدة؛ لا تعاود كتابة تاريخ ناجح.
- migration غير موجودة على القرص لكن موجودة في DB: لا تحذف row ولا تنشئ ملفاً باسمها بالتخمين؛ استعد ملفاً موثوقاً من تاريخ المشروع.
- اختلاف schema عن Prisma مستقل عن السجل: correction migration مضافة، لا `db push`.
- أي down migration يحذف صفوفاً/جداول أو يضيق nullability أو يعيد بناء enum: لا تستخدمه إلا إذا أظهر guard عدم وجود بيانات متأثرة وبعد موافقة خاصة؛ الأفضل forward repair.

## المرحلة 5 — الإصلاح المحتمل بعد التقرير والموافقة

لا يوجد أمر `migrate resolve`, `migrate deploy`, SQL DDL/DML أو migration repair معتمد في هذه الوثيقة. بعد استلام نتائج read-only، جهز خطة لكل migration باسمها مع SQL exact وأثرها المتوقع وbackup restore strategy. قبل أي تغيير:

1. أنشئ backup جديداً مخصصاً لـ`jeasr_test` وتحقق من الحجم وSHA-256 و`pg_restore --list`.
2. احتفظ بنسخة من نتائج الاستعلامات وسجل migration قبل التغيير.
3. طبق خطوة واحدة فقط على `jeasr_test` بعد موافقة صريحة.
4. أعد استعلامات الأعمدة/constraints/indexes/ledger، ثم `migrate status`.
5. نفذ `verify:schema-sync` فقط بعد السماح الصريح بإنشاء/حذف shadow schema داخل `jeasr_test`؛ إنه ليس بلا DDL.
6. لا تمس `jeasr_db` ولا master.

## الاختبارات بعد موافقة الإصلاح

- تحقق migration ledger ومطابقة جميع الملفات بعد الإصلاح.
- تحقق Prisma schema diff، مع حصر اتصال الاختبار إلى localhost/`jeasr_test`.
- `npm run build` وJest backend حسب المطلوب منفصلاً عن أوامر إصلاح القاعدة.
- تكامل تسجيل المؤسسة، إنشاء حسابات الطلاب/الهيئة، الدخول، عرض profile، وبحث المستندات حسب migrations المثبتة.
- تحقق backup restore على قاعدة منفصلة فقط بعد موافقة صريحة؛ لا تعتبر `pg_restore --list` اختبار استعادة.

## موافقات لازمة

1. إتاحة `TEST_DATABASE_URL` محلياً إلى `jeasr_test` لإكمال القراءة فقط؛ لا ترسل URL في المحادثة.
2. موافقة مستقلة على إنشاء dump جديد إذا لم تكن النسخة موجودة.
3. بعد استكمال التقرير: موافقة محددة قبل أي `migrate resolve`, `migrate deploy`, SQL تعديل، أو إنشاء/حذف shadow/test schema.
