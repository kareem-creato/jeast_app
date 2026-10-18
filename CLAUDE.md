# منظومة منصات جسر التعليمية | jeasr Educational Platform System

مشروع تعليمي متكامل بنظام **Monorepo** ينقسم إلى **3 تطبيقات مستقلة تماماً للمستخدم** (**jeasr Student**, **jeasr Faculty**, **jeasr Institution**) تعتمد على نظام تصميم موحد (**jeasr Design System**) وخادم خلفي (**NestJS**) يعزز عزل البيانات التام بين المؤسسات التعليمية (**Multi-Tenancy**)، وحماية خصوصية بيانات الطالب الشخصية (**Least Privilege & Student Privacy**).

---

## 🎨 هوية جسر البصرية ونظام التصميم (jeasr Visual Identity & Design System)

- **اسم المنتج**:
  - باللغة الإنجليزية: **jeasr** (مثال: `jeasr Student`, `jeasr Faculty`, `jeasr Institution`).
  - باللغة العربية: **جسر** (مثال: `جسر الطالب`, `جسر عضو هيئة التدريس`, `جسر إدارة المؤسسة`).
- **الشعار الرسمي**: الجسر المعماري مع برج الساعة والقبة المحفوظ بألوانه الأصلية.
- **نظام الألوان المركزي (`AppColors`)**:
  - **Deep Midnight Blue** (`#011627`): اللون الأساسي للواجهات والخلفيات والـ Navigation.
  - **Burgundy** (`#800020`): لون هوية العلامة التجارية المستوحى من الشعار.
  - **Warm Gold** (`#D4AF37` / `#E6C200`): الأبراز والحالات الهامة.
  - **Electric Violet** (`#7C3AED`): اللون الثانوي الحديث والـ accent الهادئ.
  - **Neutral Light** (`#F8FAFC`): خلفية الواجهات والقراءة.

---

## 🏛️ الفصل التام إلى 3 تطبيقات تفاعلية مستقلة (Application Separation Architecture)

1. **جسر الطالب (`jeasr Student`)** - [Target Entry: `main_student.dart` / `JeasrStudentApp`]:
   - مخصص للطالب فقط.
   - الشاشات: الرئيسية، حالة الطالب والأداء الأكاديمي، الهوية التعليمية الفردية (Learning Identity)، الحضور والغياب بالـ QR، جدول المحاضرات، البحث الدلالي في المستندات، والمساعد الذكي للطالب (AI Assistant).
   - **لا يحتوي إطلاقاً على شاشات الدكتور أو إدارة المؤسسة**.

2. **جسر عضو هيئة التدريس (`jeasr Faculty`)** - [Target Entry: `main_faculty.dart` / `JeasrFacultyApp`]:
   - مخصص لعضو هيئة التدريس فقط.
   - الشاشات: رئيسية الدكتور، محاضراتي، إنشاء وحذف المحاضرات، رفع روابط التسجيلات السحابية (Cloudflare R2 / AWS S3)، ومتابعة تحليلات التفاعل `LectureEngagement`.
   - **لا يحتوي إطلاقاً على محادثات الذكاء الاصطناعي الخاصة بالطلاب أو إعدادات إدارة المؤسسة**.

3. **جسر إدارة المؤسسة (`jeasr Institution`)** - [Target Entry: `main_institution.dart` / `JeasrInstitutionApp`]:
   - مخصص لإدارة المؤسسة فقط.
   - الشاشات: لوحة تحكم المؤسسة، الجدولة المركزية للمحاضرات مع فحص التعارضات الساعية والمكانية وسحب وإفلات التقويم (Drag & Drop)، رفع مستندات قاعدة المعرفة، إدارة المؤسسة، وتوليد تقارير الدفعات الشاملة (Cohort Status Reports).
   - **لا يستطيع الوصول إطلاقاً لبيانات الطالب الشخصية أو تفاعلات الذكاء الاصطناعي الخاصة**.

---

## 🔒 NON-NEGOTIABLE ARCHITECTURAL RULES

1. **Never bypass institution isolation**: Every backend query MUST enforce tenant scoping using `authenticatedInstitutionId` derived strictly from JWT context.
2. **Never trust institutionId from client**: Never trust `institutionId` provided in request body, query params, or URL if it can be extracted from JWT.
3. **Never trust studentId from STUDENT client**: Students can ONLY analyze/view their own identity extracted from `req.user.userId`.
4. **Never call AI directly from Flutter**: Flutter clients MUST route through NestJS Backend -> OmniRoute.
5. **Use only the configured AI models**: Read each exact identifier from required `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, or `OMNIROUTE_MODEL_LEARNING_IDENTITY`; never add a fallback.
6. **Never introduce model fallback**: If OmniRoute AI gateway fails, return database authoritative statistics cleanly (`isAvailable: false`) without calling fallback models (no DeepSeek, GPT, Claude, auto, or fallback).
7. **Never introduce production mock data**: Database queries must retrieve real PostgreSQL data. Test fixtures belong strictly in test files.
8. **Never expose secrets to Flutter**: Secrets, API keys, password hashes, and JWT tokens must remain strictly server-side.
9. **Never store JWT in plain text or SharedPreferences**: JWT tokens must be stored exclusively via `flutter_secure_storage` using EncryptedSharedPreferences on Android and Keychain on iOS.
10. **Never weaken RBAC**: Roles (`STUDENT`, `FACULTY`, `ADMIN`) must be validated on every request via `JwtAuthGuard` and `RolesGuard`.
11. **Never modify successful features without regression testing**: Run `npm test` (44/44 Jest tests) and `flutter analyze` after every feature edit.

---

## 🧬 Feature 8 — Individual Learning Identity (الهوية التعليمية الفردية للطالب)

- **الـ Endpoints**:
  - `POST /learning-identity/analyze` (محمي بـ `JwtAuthGuard` و `RolesGuard` للـ `STUDENT` و `ADMIN`).
  - `GET /learning-identity/history` (استرجاع السجل التاريخي للقطات الهوية `LearningIdentitySnapshot`).
- **معرّفات الذكاء الاصطناعي**: القيم الإلزامية لكل وظيفة هي `OMNIROUTE_MODEL_ASSISTANT` و`OMNIROUTE_MODEL_REPORTS` و`OMNIROUTE_MODEL_LEARNING_IDENTITY`.

---

## 📊 Feature 7 — One-Click Cohort Status Report (تقرير حالة الدفعة بضغطة زر)

- **الـ Endpoint**: `POST /reports/cohort-status` (محمي بـ `JwtAuthGuard` و `RolesGuard` للـ ADMIN فقط).
- **تصدير الـ PDF**: عبر حزم `pdf`, `printing`, `share_plus` باللغة العربية بجهات اتجاه النص RTL.

---

## 📁 هيكل المستودع (Monorepo Directory Structure)

```text
jeasr/
├── apps/
│   ├── mobile/                        # تطبيقات فلاتر التفاعلية المنفصلة
│   │   ├── lib/
│   │   │   ├── main_student.dart      # نقطة انطلاق تطبيق جسر الطالب (jeasr Student)
│   │   │   ├── main_faculty.dart      # نقطة انطلاق تطبيق جسر عضو هيئة التدريس (jeasr Faculty)
│   │   │   ├── main_institution.dart  # نقطة انطلاق تطبيق جسر إدارة المؤسسة (jeasr Institution)
│   │   │   ├── packages/
│   │   │   │   └── design_system/     # نظام تصميم جسر (AppColors, AppTypography, JeasrCard, JeasrButton)
│   │   │   └── features/
│   │   │       ├── student/           # الهوية التعليمية الفردية (Learning Identity) وحالة الطالب
│   │   │       ├── admin/             # شاشات وتقارير الدفعات والجداول
│   │   │       └── auth/              # مزودي المصادقة والـ API Client والـ SecureStorageService
│   │   └── pubspec.yaml
│   │
│   └── backend/                       # الخادم الخلفي (Node.js + NestJS + TypeScript)
│       ├── prisma/
│       │   └── schema.prisma          # قواعد البيانات وموديلات LearningIdentitySnapshot مع pgvector
│       ├── src/
│       │   ├── core/
│       │   │   └── tenancy/           # طبقة العزل المركزي وااختبارات الأمان وحماية الخصوصية
│       │   ├── modules/
│       │   │   ├── auth/              # وحدة المصادقة وأدوار RBAC ومسارات التسجيل الثلاثة
│       │   │   ├── learning-identity/ # وحدة الهوية التعليمية الفردية وتخزين اللقطات التاريخية
│       │   │   ├── reports/           # وحدة تقارير الدفعات باستخدام OMNIROUTE_MODEL_REPORTS
│       │   │   ├── academic-structure/# وحدة إدارة الأقسام والسنوات والمستويات الأكاديمية
│       │   │   └── institution-admin/ # وحدة حوكمة المؤسسة وموافقات وتكليفات الدكاترة ونقل الطلاب
│       │   └── main.ts
│       └── package.json
│
├── README.md                          # التوثيق الشامل التشغيلي والمعماري للمستودع
└── CLAUDE.md                          # الوثيقة المرجعية والقيود الفنية وهيكلية المنظومة
```

---

## 🚀 تشغيل المنصات وااختبارات الأمان

### 1. تشغيل واختبارات الباك إند (NestJS backend & Jest Security Tests)
```bash
cd apps/backend
npx prisma@6.4.0 generate
npm run build
npm test
```
*نتيجة البناء والاختبارات*: تجميع الكود بنجاح دون أي خطأ TypeScript واجتياز جميع اختبارات Jest الـ 44 (بما في ذلك الـ 30 حالة اختبار الخاصة بالميزة 8 واختبارات العزل والأمان) بنسبة 100% نجاح.

### 2. تشغيل تطبيقات الفلاتر (Flutter Multi-App Targets)
```bash
cd apps/mobile
flutter analyze
flutter test

# 1. تشغيل تطبيق جسر الطالب (jeasr Student)
flutter run -t lib/main_student.dart -d chrome

# 2. تشغيل تطبيق جسر عضو هيئة التدريس (jeasr Faculty)
flutter run -t lib/main_faculty.dart -d chrome

# 3. تشغيل تطبيق جسر إدارة المؤسسة (jeasr Institution)
flutter run -t lib/main_institution.dart -d chrome
```
