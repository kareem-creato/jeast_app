# JEASR Recovery Baseline - 2026-11-26

Branch: feature/institution-account-flow
HEAD: b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3

## Git status (porcelain)
 M .gitignore
 M WORK_LOG.md
 M apps/backend/.env.example
 M apps/backend/package.json
 M apps/backend/prisma/schema.prisma
 M apps/backend/scripts/verify-schema-sync.js
 M apps/backend/src/app.controller.ts
 M apps/backend/src/app.module.ts
 M apps/backend/src/core/ai/omniroute.client.ts
 M apps/backend/src/core/ai/omniroute.connection.integration.spec.ts
 M apps/backend/src/core/database/prisma.module.ts
 M apps/backend/src/core/database/prisma.service.ts
 M apps/backend/src/core/security/bcrypt-rounds.spec.ts
 M apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts
 M apps/backend/src/core/tenancy/tenancy.middleware.ts
 M apps/backend/src/core/tenancy/tenant-context.service.ts
 M apps/backend/src/core/tenancy/tenant-scope.guard.ts
 M apps/backend/src/core/tenancy/tenant.extension.ts
 M apps/backend/src/main.ts
 M apps/backend/src/modules/academic-structure/academic-levels.controller.ts
 M apps/backend/src/modules/academic-structure/academic-levels.service.ts
 M apps/backend/src/modules/academic-structure/academic-structure.module.ts
 M apps/backend/src/modules/academic-structure/academic-years.controller.ts
 M apps/backend/src/modules/academic-structure/academic-years.service.ts
 M apps/backend/src/modules/academic-structure/departments.controller.ts
 M apps/backend/src/modules/academic-structure/departments.service.ts
 M apps/backend/src/modules/academic-structure/dto/academic-level.dto.ts
 M apps/backend/src/modules/academic-structure/dto/academic-year.dto.ts
 M apps/backend/src/modules/academic-structure/dto/department.dto.ts
 M apps/backend/src/modules/ai-assistant/ai-assistant-privacy.guard.ts
 M apps/backend/src/modules/ai-assistant/ai-assistant.controller.ts
 M apps/backend/src/modules/ai-assistant/ai-assistant.module.ts
 M apps/backend/src/modules/ai-assistant/ai-assistant.service.spec.ts
 M apps/backend/src/modules/ai-assistant/ai-assistant.service.ts
 M apps/backend/src/modules/ai-assistant/ai-quota.integration.database.spec.ts
 M apps/backend/src/modules/ai-assistant/ai-quota.service.ts
 M apps/backend/src/modules/ai-assistant/dto/ai-assistant.dto.ts
 M apps/backend/src/modules/ai-assistant/dto/ai-quota.dto.ts
 M apps/backend/src/modules/assessments/assessments.controller.ts
 M apps/backend/src/modules/assessments/assessments.service.ts
 M apps/backend/src/modules/assessments/dto/assessments.dto.ts
 M apps/backend/src/modules/attendance/attendance.controller.ts
 M apps/backend/src/modules/attendance/attendance.service.ts
 M apps/backend/src/modules/attendance/dto/attendance.dto.ts
 M apps/backend/src/modules/auth/account-code-migration.spec.ts
 M apps/backend/src/modules/auth/account-code-migration.ts
 M apps/backend/src/modules/auth/account-code.database.spec.ts
 M apps/backend/src/modules/auth/account-code.spec.ts
 M apps/backend/src/modules/auth/account-code.ts
 M apps/backend/src/modules/auth/auth-account.spec.ts
 M apps/backend/src/modules/auth/auth-expansion.spec.ts
 M apps/backend/src/modules/auth/auth-limits.spec.ts
 M apps/backend/src/modules/auth/auth-otp.integration.database.spec.ts
 M apps/backend/src/modules/auth/auth-stage3b.spec.ts
 M apps/backend/src/modules/auth/auth.controller.ts
 M apps/backend/src/modules/auth/auth.module.ts
 M apps/backend/src/modules/auth/auth.service.ts
 M apps/backend/src/modules/auth/contract-email.database.spec.ts
 M apps/backend/src/modules/auth/dto/auth-expansion.dto.ts
 M apps/backend/src/modules/auth/dto/login.dto.ts
 M apps/backend/src/modules/auth/dto/registration.dto.ts
 M apps/backend/src/modules/auth/email.service.spec.ts
 M apps/backend/src/modules/auth/email.service.ts
 M apps/backend/src/modules/auth/jwt-auth.guard.ts
 M apps/backend/src/modules/auth/jwt.strategy.ts
 M apps/backend/src/modules/auth/login-event-retention.spec.ts
 M apps/backend/src/modules/auth/login-event-retention.ts
 M apps/backend/src/modules/auth/otp-login.service.ts
 M apps/backend/src/modules/auth/password-policy.ts
 M apps/backend/src/modules/auth/roles.guard.ts
 M apps/backend/src/modules/auth/self-registration-flag.spec.ts
 M apps/backend/src/modules/documents/documents.controller.ts
 M apps/backend/src/modules/documents/documents.service.ts
 M apps/backend/src/modules/documents/dto/documents.dto.ts
 M apps/backend/src/modules/faculty/faculty-dashboard.controller.ts
 M apps/backend/src/modules/faculty/faculty-dashboard.service.spec.ts
 M apps/backend/src/modules/faculty/faculty-dashboard.service.ts
 M apps/backend/src/modules/institution-admin/credential-email-retention.spec.ts
 M apps/backend/src/modules/institution-admin/credential-email-retention.ts
 M apps/backend/src/modules/institution-admin/dto/create-institution-account.dto.ts
 M apps/backend/src/modules/institution-admin/dto/institution-admin.dto.ts
 M apps/backend/src/modules/institution-admin/dto/update-account-email.dto.ts
 M apps/backend/src/modules/institution-admin/institution-accounts.database.spec.ts
 M apps/backend/src/modules/institution-admin/institution-accounts.service.spec.ts
 M apps/backend/src/modules/institution-admin/institution-accounts.service.ts
 M apps/backend/src/modules/institution-admin/institution-admin.controller.ts
 M apps/backend/src/modules/institution-admin/institution-admin.module.ts
 M apps/backend/src/modules/institution-admin/institution-admin.service.spec.ts
 M apps/backend/src/modules/institution-admin/institution-admin.service.ts
 M apps/backend/src/modules/institution-admin/institution-credentials.database.spec.ts
 M apps/backend/src/modules/knowledge-base/dto/knowledge-base.dto.ts
 M apps/backend/src/modules/knowledge-base/knowledge-base.controller.ts
 M apps/backend/src/modules/knowledge-base/knowledge-base.service.spec.ts
 M apps/backend/src/modules/knowledge-base/knowledge-base.service.ts
 M apps/backend/src/modules/learning-identity/dto/learning-identity.dto.ts
 M apps/backend/src/modules/learning-identity/learning-identity.controller.ts
 M apps/backend/src/modules/learning-identity/learning-identity.service.ts
 M apps/backend/src/modules/learning-identity/learning-identity.spec.ts
 M apps/backend/src/modules/lecture/dto/lecture.dto.ts
 M apps/backend/src/modules/lecture/dto/schedule-generation.dto.ts
 M apps/backend/src/modules/lecture/lecture.controller.ts
 M apps/backend/src/modules/lecture/lecture.service.ts
 M apps/backend/src/modules/reports/dto/cohort-report.dto.ts
 M apps/backend/src/modules/reports/reports.controller.ts
 M apps/backend/src/modules/reports/reports.service.ts
 M apps/backend/src/modules/student/student.controller.ts
 M apps/backend/src/modules/student/student.service.ts
 M apps/backend/src/modules/users/dto/update-profile.dto.ts
 M apps/backend/src/modules/users/users-auth.integration.database.spec.ts
 M apps/backend/src/modules/users/users.controller.ts
 M apps/backend/src/modules/users/users.service.ts
 M apps/backend/src/modules/users/users.spec.ts
 M apps/backend/test/multi-tenancy-isolation.spec.ts
 M apps/backend/tsconfig.build.json
?? JEASR_CLEAN_RECOVERY_PREFLIGHT.md
?? JEASR_MAIN_TEST_FORENSIC_DIAGNOSIS.md
?? JEASR_MIGRATION_FORENSIC_REPORT.md
?? JEASR_RUNTIME_TRIAGE_REPORT.md
?? PROJECT_TECHNICAL_AUDIT.md
?? apps/backend/JEASR_DATABASE_DIAGNOSIS.md
?? apps/backend/JEASR_DATABASE_RECOVERY_PLAN.md
?? apps/backend/check-db.cjs
?? apps/backend/check-db.sql
?? apps/backend/prisma/migrations/20261021170000_student_document_search/
?? apps/backend/prisma/migrations/20261126000000_add_rate_limit_counters/
?? apps/backend/scripts/normalize-knowledge-chunks.ts
?? apps/backend/src/core/security/abuse-rate-limit.middleware.ts
?? apps/backend/src/core/tenancy/tenant-enforcement.spec.ts
?? apps/backend/src/modules/auth/jwt-config.ts
?? apps/backend/src/modules/knowledge-base/student-search.database.spec.ts
?? apps/backend/tsconfig.build.tsbuildinfo
?? docs/
?? "r_Appjeasr\357\200\242"
?? "utput \357\200\242`n========== IGNORE CHECK ==========\357\200\242"

## Diff stat (tracked modifications, pre-existing)
 .gitignore                                         |   1 +
 WORK_LOG.md                                        |   8 +
 apps/backend/.env.example                          |  11 +
 apps/backend/package.json                          |   2 +
 apps/backend/prisma/schema.prisma                  |   9 +-
 apps/backend/scripts/verify-schema-sync.js         |  18 +-
 apps/backend/src/app.controller.ts                 |   8 +
 apps/backend/src/app.module.ts                     |  29 +-
 apps/backend/src/core/ai/omniroute.client.ts       |   4 +-
 .../ai/omniroute.connection.integration.spec.ts    |   8 +-
 apps/backend/src/core/database/prisma.module.ts    |   2 +-
 apps/backend/src/core/database/prisma.service.ts   |  29 +-
 .../src/core/security/bcrypt-rounds.spec.ts        |   8 +-
 .../core/tenancy/multi-tenancy-isolation.spec.ts   | 129 +++--
 .../backend/src/core/tenancy/tenancy.middleware.ts |  40 +-
 .../src/core/tenancy/tenant-context.service.ts     |  11 +-
 .../backend/src/core/tenancy/tenant-scope.guard.ts |   8 +-
 apps/backend/src/core/tenancy/tenant.extension.ts  | 101 ++--
 apps/backend/src/main.ts                           |  64 ++-
 .../academic-levels.controller.ts                  |  61 +-
 .../academic-structure/academic-levels.service.ts  |  25 +-
 .../academic-structure.module.ts                   |  13 +-
 .../academic-years.controller.ts                   |  23 +-
 .../academic-structure/academic-years.service.ts   |  11 +-
 .../academic-structure/departments.controller.ts   |  30 +-
 .../academic-structure/departments.service.ts      |  23 +-
 .../academic-structure/dto/academic-level.dto.ts   |  22 +-
 .../academic-structure/dto/academic-year.dto.ts    |   8 +-
 .../academic-structure/dto/department.dto.ts       |  22 +-
 .../ai-assistant/ai-assistant-privacy.guard.ts     |   7 +-
 .../ai-assistant/ai-assistant.controller.ts        |  48 +-
 .../modules/ai-assistant/ai-assistant.module.ts    |   7 +-
 .../ai-assistant/ai-assistant.service.spec.ts      |  28 +-
 .../modules/ai-assistant/ai-assistant.service.ts   | 165 ++++--
 .../ai-quota.integration.database.spec.ts          | 243 ++++++--
 .../src/modules/ai-assistant/ai-quota.service.ts   | 354 ++++++++++--
 .../modules/ai-assistant/dto/ai-assistant.dto.ts   |  34 +-
 .../src/modules/ai-assistant/dto/ai-quota.dto.ts   |   6 +-
 .../modules/assessments/assessments.controller.ts  |  76 ++-
 .../src/modules/assessments/assessments.service.ts |  98 +++-
 .../src/modules/assessments/dto/assessments.dto.ts |  10 +-
 .../modules/attendance/attendance.controller.ts    |  34 +-
 .../src/modules/attendance/attendance.service.ts   |  92 ++-
 .../src/modules/attendance/dto/attendance.dto.ts   |   8 +-
 .../modules/auth/account-code-migration.spec.ts    |  78 ++-
 .../src/modules/auth/account-code-migration.ts     |  53 +-
 .../src/modules/auth/account-code.database.spec.ts | 222 ++++----
 apps/backend/src/modules/auth/account-code.spec.ts |  16 +-
 apps/backend/src/modules/auth/account-code.ts      |   9 +-
 apps/backend/src/modules/auth/auth-account.spec.ts |  24 +-
 .../src/modules/auth/auth-expansion.spec.ts        |  27 +-
 apps/backend/src/modules/auth/auth-limits.spec.ts  |  20 +-
 .../auth/auth-otp.integration.database.spec.ts     | 296 ++++++++--
 apps/backend/src/modules/auth/auth-stage3b.spec.ts |  93 +++-
 apps/backend/src/modules/auth/auth.controller.ts   |  63 ++-
 apps/backend/src/modules/auth/auth.module.ts       |  21 +-
 apps/backend/src/modules/auth/auth.service.ts      | 233 ++++++--
 .../modules/auth/contract-email.database.spec.ts   | 123 +++-
 .../src/modules/auth/dto/auth-expansion.dto.ts     |  49 +-
 apps/backend/src/modules/auth/dto/login.dto.ts     |  48 +-
 .../src/modules/auth/dto/registration.dto.ts       |  95 +++-
 .../backend/src/modules/auth/email.service.spec.ts |  31 +-
 apps/backend/src/modules/auth/email.service.ts     |  83 ++-
 apps/backend/src/modules/auth/jwt-auth.guard.ts    |  46 +-
 apps/backend/src/modules/auth/jwt.strategy.ts      |  27 +-
 .../src/modules/auth/login-event-retention.spec.ts |  31 +-
 .../src/modules/auth/login-event-retention.ts      |  19 +-
 apps/backend/src/modules/auth/otp-login.service.ts | 495 ++++++++++++++---
 apps/backend/src/modules/auth/password-policy.ts   |  16 +-
 apps/backend/src/modules/auth/roles.guard.ts       |  20 +-
 .../modules/auth/self-registration-flag.spec.ts    |  30 +-
 .../src/modules/documents/documents.controller.ts  |  34 +-
 .../src/modules/documents/documents.service.ts     |  11 +-
 .../src/modules/documents/dto/documents.dto.ts     |   8 +-
 .../faculty/faculty-dashboard.controller.ts        |  36 +-
 .../faculty/faculty-dashboard.service.spec.ts      | 156 ++++--
 .../modules/faculty/faculty-dashboard.service.ts   | 184 ++++--
 .../credential-email-retention.spec.ts             |  23 +-
 .../credential-email-retention.ts                  |  37 +-
 .../dto/create-institution-account.dto.ts          |  31 +-
 .../institution-admin/dto/institution-admin.dto.ts | 133 ++++-
 .../dto/update-account-email.dto.ts                |   4 +-
 .../institution-accounts.database.spec.ts          | 291 +++++++---
 .../institution-accounts.service.spec.ts           | 430 ++++++++++----
 .../institution-accounts.service.ts                | 616 +++++++++++++++++----
 .../institution-admin.controller.ts                | 318 +++++++++--
 .../institution-admin/institution-admin.module.ts  |   7 +-
 .../institution-admin.service.spec.ts              | 109 +++-
 .../institution-admin/institution-admin.service.ts | 391 ++++++++++---
 .../institution-credentials.database.spec.ts       | 260 ++++++---
 .../knowledge-base/dto/knowledge-base.dto.ts       |  76 ++-
 .../knowledge-base/knowledge-base.controller.ts    |  34 +-
 .../knowledge-base/knowledge-base.service.spec.ts  |  28 +
 .../knowledge-base/knowledge-base.service.ts       | 376 ++++++++++++-
 .../learning-identity/dto/learning-identity.dto.ts |   3 +-
 .../learning-identity.controller.ts                |  48 +-
 .../learning-identity/learning-identity.service.ts | 164 ++++--
 .../learning-identity/learning-identity.spec.ts    | 459 ++++++++++++---
 .../backend/src/modules/lecture/dto/lecture.dto.ts |  91 ++-
 .../modules/lecture/dto/schedule-generation.dto.ts |  10 +-
 .../src/modules/lecture/lecture.controller.ts      | 119 +++-
 .../backend/src/modules/lecture/lecture.service.ts | 207 ++++++-
 .../src/modules/reports/dto/cohort-report.dto.ts   |  10 +-
 .../src/modules/reports/reports.controller.ts      |  16 +-
 .../backend/src/modules/reports/reports.service.ts | 370 +++++++++----
 .../src/modules/student/student.controller.ts      |   5 +-
 .../backend/src/modules/student/student.service.ts | 180 ++++--
 .../src/modules/users/dto/update-profile.dto.ts    |   5 +-
 .../users/users-auth.integration.database.spec.ts  | 182 ++++--
 apps/backend/src/modules/users/users.controller.ts |  29 +-
 apps/backend/src/modules/users/users.service.ts    |  43 +-
 apps/backend/src/modules/users/users.spec.ts       |   8 +-
 apps/backend/test/multi-tenancy-isolation.spec.ts  |  96 ++--
 apps/backend/tsconfig.build.json                   |   5 +
 114 files changed, 7821 insertions(+), 2028 deletions(-)

## Untracked files with sizes
.gitignore :: 583 bytes
WORK_LOG.md :: 73999 bytes
apps/backend/.env.example :: 3596 bytes
apps/backend/package.json :: 3337 bytes
apps/backend/prisma/schema.prisma :: 31734 bytes
apps/backend/scripts/verify-schema-sync.js :: 4123 bytes
apps/backend/src/app.controller.ts :: 438 bytes
apps/backend/src/app.module.ts :: 2645 bytes
apps/backend/src/core/ai/omniroute.client.ts :: 3508 bytes
apps/backend/src/core/ai/omniroute.connection.integration.spec.ts :: 613 bytes
apps/backend/src/core/database/prisma.module.ts :: 221 bytes
apps/backend/src/core/database/prisma.service.ts :: 1363 bytes
apps/backend/src/core/security/bcrypt-rounds.spec.ts :: 763 bytes
apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts :: 9690 bytes
apps/backend/src/core/tenancy/tenancy.middleware.ts :: 681 bytes
apps/backend/src/core/tenancy/tenant-context.service.ts :: 1924 bytes
apps/backend/src/core/tenancy/tenant-scope.guard.ts :: 622 bytes
apps/backend/src/core/tenancy/tenant.extension.ts :: 3600 bytes
apps/backend/src/main.ts :: 3279 bytes
apps/backend/src/modules/academic-structure/academic-levels.controller.ts :: 2981 bytes
apps/backend/src/modules/academic-structure/academic-levels.service.ts :: 2894 bytes
apps/backend/src/modules/academic-structure/academic-structure.module.ts :: 867 bytes
apps/backend/src/modules/academic-structure/academic-years.controller.ts :: 1650 bytes
apps/backend/src/modules/academic-structure/academic-years.service.ts :: 2468 bytes
apps/backend/src/modules/academic-structure/departments.controller.ts :: 2521 bytes
apps/backend/src/modules/academic-structure/departments.service.ts :: 2949 bytes
apps/backend/src/modules/academic-structure/dto/academic-level.dto.ts :: 1140 bytes
apps/backend/src/modules/academic-structure/dto/academic-year.dto.ts :: 611 bytes
apps/backend/src/modules/academic-structure/dto/department.dto.ts :: 963 bytes
apps/backend/src/modules/ai-assistant/ai-assistant-privacy.guard.ts :: 861 bytes
apps/backend/src/modules/ai-assistant/ai-assistant.controller.ts :: 3009 bytes
apps/backend/src/modules/ai-assistant/ai-assistant.module.ts :: 617 bytes
apps/backend/src/modules/ai-assistant/ai-assistant.service.spec.ts :: 5819 bytes
apps/backend/src/modules/ai-assistant/ai-assistant.service.ts :: 9638 bytes
apps/backend/src/modules/ai-assistant/ai-quota.integration.database.spec.ts :: 10712 bytes
apps/backend/src/modules/ai-assistant/ai-quota.service.ts :: 15645 bytes
apps/backend/src/modules/ai-assistant/dto/ai-assistant.dto.ts :: 1575 bytes
apps/backend/src/modules/ai-assistant/dto/ai-quota.dto.ts :: 535 bytes
apps/backend/src/modules/assessments/assessments.controller.ts :: 3733 bytes
apps/backend/src/modules/assessments/assessments.service.ts :: 11659 bytes
apps/backend/src/modules/assessments/dto/assessments.dto.ts :: 1011 bytes
apps/backend/src/modules/attendance/attendance.controller.ts :: 1825 bytes
apps/backend/src/modules/attendance/attendance.service.ts :: 7677 bytes
apps/backend/src/modules/attendance/dto/attendance.dto.ts :: 442 bytes
apps/backend/src/modules/auth/account-code-migration.spec.ts :: 3441 bytes
apps/backend/src/modules/auth/account-code-migration.ts :: 2979 bytes
apps/backend/src/modules/auth/account-code.database.spec.ts :: 8198 bytes
apps/backend/src/modules/auth/account-code.spec.ts :: 2773 bytes
apps/backend/src/modules/auth/account-code.ts :: 3817 bytes
apps/backend/src/modules/auth/auth-account.spec.ts :: 9638 bytes
apps/backend/src/modules/auth/auth-expansion.spec.ts :: 4750 bytes
apps/backend/src/modules/auth/auth-limits.spec.ts :: 1702 bytes
apps/backend/src/modules/auth/auth-otp.integration.database.spec.ts :: 16087 bytes
apps/backend/src/modules/auth/auth-stage3b.spec.ts :: 19267 bytes
apps/backend/src/modules/auth/auth.controller.ts :: 8636 bytes
apps/backend/src/modules/auth/auth.module.ts :: 1372 bytes
apps/backend/src/modules/auth/auth.service.ts :: 49078 bytes
apps/backend/src/modules/auth/contract-email.database.spec.ts :: 6739 bytes
apps/backend/src/modules/auth/dto/auth-expansion.dto.ts :: 2583 bytes
apps/backend/src/modules/auth/dto/login.dto.ts :: 2572 bytes
apps/backend/src/modules/auth/dto/registration.dto.ts :: 4033 bytes
apps/backend/src/modules/auth/email.service.spec.ts :: 1855 bytes
apps/backend/src/modules/auth/email.service.ts :: 6530 bytes
apps/backend/src/modules/auth/jwt-auth.guard.ts :: 2667 bytes
apps/backend/src/modules/auth/jwt.strategy.ts :: 2440 bytes
apps/backend/src/modules/auth/login-event-retention.spec.ts :: 1181 bytes
apps/backend/src/modules/auth/login-event-retention.ts :: 1012 bytes
apps/backend/src/modules/auth/otp-login.service.ts :: 16027 bytes
apps/backend/src/modules/auth/password-policy.ts :: 434 bytes
apps/backend/src/modules/auth/roles.guard.ts :: 2065 bytes
apps/backend/src/modules/auth/self-registration-flag.spec.ts :: 1938 bytes
apps/backend/src/modules/documents/documents.controller.ts :: 1859 bytes
apps/backend/src/modules/documents/documents.service.ts :: 3369 bytes
apps/backend/src/modules/documents/dto/documents.dto.ts :: 742 bytes
apps/backend/src/modules/faculty/faculty-dashboard.controller.ts :: 2887 bytes
apps/backend/src/modules/faculty/faculty-dashboard.service.spec.ts :: 4806 bytes
apps/backend/src/modules/faculty/faculty-dashboard.service.ts :: 16591 bytes
apps/backend/src/modules/institution-admin/credential-email-retention.spec.ts :: 1525 bytes
apps/backend/src/modules/institution-admin/credential-email-retention.ts :: 1696 bytes
apps/backend/src/modules/institution-admin/dto/create-institution-account.dto.ts :: 3004 bytes
apps/backend/src/modules/institution-admin/dto/institution-admin.dto.ts :: 5253 bytes
apps/backend/src/modules/institution-admin/dto/update-account-email.dto.ts :: 455 bytes
apps/backend/src/modules/institution-admin/institution-accounts.database.spec.ts :: 9273 bytes
apps/backend/src/modules/institution-admin/institution-accounts.service.spec.ts :: 20252 bytes
apps/backend/src/modules/institution-admin/institution-accounts.service.ts :: 31181 bytes
apps/backend/src/modules/institution-admin/institution-admin.controller.ts :: 15902 bytes
apps/backend/src/modules/institution-admin/institution-admin.module.ts :: 833 bytes
apps/backend/src/modules/institution-admin/institution-admin.service.spec.ts :: 4621 bytes
apps/backend/src/modules/institution-admin/institution-admin.service.ts :: 28741 bytes
apps/backend/src/modules/institution-admin/institution-credentials.database.spec.ts :: 9922 bytes
apps/backend/src/modules/knowledge-base/dto/knowledge-base.dto.ts :: 2194 bytes
apps/backend/src/modules/knowledge-base/knowledge-base.controller.ts :: 2646 bytes
apps/backend/src/modules/knowledge-base/knowledge-base.service.spec.ts :: 11107 bytes
apps/backend/src/modules/knowledge-base/knowledge-base.service.ts :: 27559 bytes
apps/backend/src/modules/learning-identity/dto/learning-identity.dto.ts :: 463 bytes
apps/backend/src/modules/learning-identity/learning-identity.controller.ts :: 2484 bytes
apps/backend/src/modules/learning-identity/learning-identity.service.ts :: 10536 bytes
apps/backend/src/modules/learning-identity/learning-identity.spec.ts :: 21406 bytes
apps/backend/src/modules/lecture/dto/lecture.dto.ts :: 3055 bytes
apps/backend/src/modules/lecture/dto/schedule-generation.dto.ts :: 1455 bytes
apps/backend/src/modules/lecture/lecture.controller.ts :: 6347 bytes
apps/backend/src/modules/lecture/lecture.service.ts :: 19299 bytes
apps/backend/src/modules/reports/dto/cohort-report.dto.ts :: 553 bytes
apps/backend/src/modules/reports/reports.controller.ts :: 2032 bytes
apps/backend/src/modules/reports/reports.service.ts :: 22828 bytes
apps/backend/src/modules/student/student.controller.ts :: 992 bytes
apps/backend/src/modules/student/student.service.ts :: 10242 bytes
apps/backend/src/modules/users/dto/update-profile.dto.ts :: 611 bytes
apps/backend/src/modules/users/users-auth.integration.database.spec.ts :: 7316 bytes
apps/backend/src/modules/users/users.controller.ts :: 2146 bytes
apps/backend/src/modules/users/users.service.ts :: 8395 bytes
apps/backend/src/modules/users/users.spec.ts :: 2629 bytes
apps/backend/test/multi-tenancy-isolation.spec.ts :: 4351 bytes
apps/backend/tsconfig.build.json :: 204 bytes
JEASR_CLEAN_RECOVERY_PREFLIGHT.md :: 30393 bytes
JEASR_MAIN_TEST_FORENSIC_DIAGNOSIS.md :: 35281 bytes
JEASR_MIGRATION_FORENSIC_REPORT.md :: 41100 bytes
JEASR_RUNTIME_TRIAGE_REPORT.md :: 20966 bytes
PROJECT_TECHNICAL_AUDIT.md :: 67806 bytes
apps/backend/JEASR_DATABASE_DIAGNOSIS.md :: 18348 bytes
apps/backend/JEASR_DATABASE_RECOVERY_PLAN.md :: 13036 bytes
apps/backend/check-db.cjs :: 732 bytes
apps/backend/check-db.sql :: 265 bytes
apps/backend/prisma/migrations/20261021170000_student_document_search/ :: 1 bytes
apps/backend/prisma/migrations/20261126000000_add_rate_limit_counters/ :: 1 bytes
apps/backend/scripts/normalize-knowledge-chunks.ts :: 1553 bytes
apps/backend/src/core/security/abuse-rate-limit.middleware.ts :: 4137 bytes
apps/backend/src/core/tenancy/tenant-enforcement.spec.ts :: 2578 bytes
apps/backend/src/modules/auth/jwt-config.ts :: 386 bytes
apps/backend/src/modules/knowledge-base/student-search.database.spec.ts :: 12393 bytes
apps/backend/tsconfig.build.tsbuildinfo :: 255143 bytes
docs/ :: 1 bytes
r_Appjeasr\357\200\242 :: (unresolvable path)
utput \357\200\242`n========== IGNORE CHECK ==========\357\200\242 :: (unresolvable path)
