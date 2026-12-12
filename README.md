# JEASR — جسر التعليمي

<p align="center">
  <img src="docs/assets/jeasr-logo.png" alt="JEASR — جسر التعليمي" width="620">
</p>

> **The Next-Generation Multi-Tenant Academic Operating System & Adaptive AI Learning Ecosystem**

JEASR is an academic platform monorepo with three role-focused Flutter applications and a NestJS API. The codebase includes institutional administration, faculty and student workflows, academic records, attendance, assessment, document search, and AI-assisted features.

**Implementation in source is not the same as end-to-end verification.** Database state, external-provider behavior, deployment readiness, and complete user journeys require environment-specific validation. See the [functional status matrix](docs/JEASR_COMPLETE_FUNCTIONAL_STATUS_MATRIX_20261204.md) and [deployment-readiness assessment](docs/DEPLOYMENT_READINESS_ASSESSMENT_20261130.md) for dated evidence and known limits.

## Contents

- [Applications](#applications)
- [Architecture](#architecture)
- [Technology](#technology)
- [Capabilities and status](#capabilities-and-status)
- [Security and tenancy](#security-and-tenancy)
- [Repository layout](#repository-layout)
- [Local development](#local-development)
- [Configuration](#configuration)
- [Database and migrations](#database-and-migrations)
- [Tests, analysis, and CI](#tests-analysis-and-ci)
- [Known limits and deferred work](#known-limits-and-deferred-work)
- [License](#license)

## Applications

JEASR builds three separate Flutter application entry points. Each has its own router and role-oriented screens while sharing mobile packages and infrastructure.

| Application | Entry point | Primary scope |
| --- | --- | --- |
| Student | **apps/mobile/lib/main_student.dart** | Student sign-in and registration, academic status, lectures, knowledge search, AI assistant, and learning-identity views. |
| Faculty | **apps/mobile/lib/main_faculty.dart** | Faculty sign-in and application flows, application status/history, courses, schedules, lectures, assessments, and faculty knowledge search. |
| Institution administration | **apps/mobile/lib/main_institution.dart** | Institution identity/settings, academic structure, faculty/student administration, courses, scheduling, reports, and knowledge-base management. |

Application entry points do not replace backend authorization. API access must still be authorized for the authenticated role and institution.

## Architecture

~~~mermaid
flowchart LR
  subgraph Clients["Flutter clients"]
    S["Student app"]
    F["Faculty app"]
    I["Institution app"]
  end
  subgraph API["NestJS REST API"]
    MW["Tenancy and rate-limit middleware"]
    AUTH["JWT authentication and role guards"]
    MOD["Feature modules"]
  end
  subgraph DATA["Persistence"]
    P["Prisma client and tenant query extension"]
    PG[("PostgreSQL")]
    OTP["Dedicated OTP proof and recovery clients"]
  end
  subgraph EXT["External integrations"]
    MAIL["Resend email API"]
    GOOGLE["Google identity verification"]
    AI["OmniRoute model gateway"]
  end
  S --> MW
  F --> MW
  I --> MW
  MW --> AUTH --> MOD --> P --> PG
  MOD --> OTP --> PG
  MOD --> MAIL
  MOD --> GOOGLE
  MOD --> AI
~~~

The backend is organized into feature modules for authentication, users, students, faculty, institution administration, academic structure, lectures, attendance, assessments, reports, documents, knowledge base, AI assistant, and learning identity. The Prisma schema declares 38 models and uses the PostgreSQL provider. The repository contains 27 migration directories; their presence does not mean they are applied to a particular database.

## Technology

Values below come from checked-in project configuration. Version ranges are declarations, not a record of every locally installed version.

| Layer | Technology | Project declaration |
| --- | --- | --- |
| Backend | Node.js | CI selects Node 20 because the backend package has no engines.node declaration. |
| Backend | NestJS | **^11.0.1** |
| Backend | TypeScript | **^5.7.3** |
| Data access | Prisma Client / CLI | **^6.4.0** |
| Database | PostgreSQL | Prisma provider is **postgresql**; the repository does not pin a server major version. |
| Mobile | Flutter / Dart | pubspec.yaml requires Dart **^3.11.5**; Flutter itself is not pinned there. |
| Mobile state | Riverpod | flutter_riverpod **^2.6.1** |
| Mobile navigation | go_router | **^14.8.1** |
| Mobile networking | http | **^1.5.0** |
| Mobile secure storage | flutter_secure_storage | **^9.2.4** |
| Localization | Arabic and English | Arabic RTL and English LTR directionality are configured in the app layer. |

The mobile project bundles Arabic Noto Naskh fonts and uses the shared design-system package. Use a Flutter SDK whose bundled Dart version satisfies the constraint; do not infer the required Flutter release from a developer machine.

## Capabilities and status

This table describes source-level capability and its verification boundary; it is not a production-readiness certificate.

| Domain | Status | Source-level capability | Verification boundary |
| --- | --- | --- | --- |
| Authentication and accounts | **Partial; runtime unverified** | Role-specific registration/login, JWT authentication, OTP challenges, profile operations, Google sign-in integration, and account administration. | Provider delivery and complete database-backed journeys are environment-dependent. |
| Student academic experience | **Partial; runtime unverified** | Student status and academic views, lecture access, knowledge search, AI assistant, and learning-identity screens. | End-to-end data correctness and device behavior need separate verification. |
| Faculty workspace | **Partial; runtime unverified** | Faculty application submission/status views, courses, schedules, lectures, and assessment/grading routes. | Focused tests cover only their specific cases; full workflows require runtime and integration validation. |
| Institution administration | **Partial; runtime unverified** | Institution identity/settings, account management, academic structure, student/faculty administration, scheduling, reports, and document management. | Backend authorization and tenant isolation must be validated for each deployed configuration. |
| Scheduling and attendance | **Partial; runtime unverified** | Lecture scheduling/conflict checks, attendance challenge/check-in and heartbeat routes, and related client flows. | Concurrency, device, and live database behavior are not established by source inspection. |
| Assessments and grading | **Partial; runtime unverified** | Assessment and submission endpoints, faculty grading paths, and corresponding client screens. | The functional audit records incomplete or unverified client-to-server paths. |
| Knowledge base and AI | **Partial; provider unverified** | Document upload/search paths and an AI assistant using configured per-job model identifiers through OmniRoute. | Live provider access, model availability, cost controls, and retrieval quality are not established here. |
| Reports and learning identity | **Partial; runtime unverified** | Cohort report and learning-identity source paths, including PDF-related client code. | PDF rendering and live provider behavior require separate verification. |
| Notification delivery | **Partial; delivery unverified** | A notification outbox and worker-facing delivery code exist for selected events. | This is not an in-app notification inbox; live delivery and retries require operational verification. |
| User-facing notification inbox | **Not implemented** | No active in-app inbox/read-state workflow is documented in the functional status matrix. | Outbox delivery does not provide an inbox UI. |
| F-12 | **Deferred** | Kept outside the completed feature set. | Its migration/source presence does not mean it is enabled or applied. |

- **Source present** means relevant code exists; it does not claim successful runtime behavior.
- **Partial** means known workflow gaps or operational checks remain.
- **Deferred / not implemented** means the feature is not available as a completed user workflow.

## Security and tenancy

- A global JWT guard protects routes by default; explicitly public routes are marked in source, with role guards on protected routes.
- Tenant context is carried through middleware and AsyncLocalStorage; a Prisma query extension applies tenant scoping to supported ORM operations.
- Raw SQL and operations outside the extension require their own explicit tenant and authorization review.
- The Flutter client uses flutter_secure_storage for sensitive values such as authentication tokens.
- The backend has distinct settings for the main database, migration connection, OTP proof ingestion, and OTP recovery execution. The OTP clients do not fall back to DATABASE_URL.
- Production startup requires explicit security configuration, including a strong JWT secret, login-event hash secret, proxy trust configuration, and a credential-email encryption key.
- These are source-level controls. They do not prove that a deployment has correct roles, grants, network policy, or secret values.

## Repository layout

~~~text
.
├── apps/
│   ├── backend/
│   │   ├── prisma/         # Schema, migrations, separate provisioning artifacts
│   │   ├── src/core/       # Database, tenancy, security, shared services
│   │   ├── src/modules/    # NestJS feature modules
│   │   └── test/
│   └── mobile/
│       ├── lib/apps/       # Student, faculty, institution applications
│       ├── lib/core/       # API, auth, storage, routing, localization
│       ├── lib/features/
│       ├── lib/packages/   # Shared design system
│       ├── test/
│       └── pubspec.yaml
├── docs/assets/
└── .github/workflows/ci.yml
~~~

## Local development

### Prerequisites

- Node.js and npm. The current CI workflow selects Node 20 because the backend package does not declare engines.node.
- PostgreSQL compatible with the Prisma schema and reviewed migration set.
- Flutter with a Dart SDK satisfying **^3.11.5**.
- A device, emulator, or supported browser/desktop target for the app you intend to run.
- Provider credentials only for integrations you plan to exercise. Do not commit them.

### Backend

Run commands from apps/backend. The backend package has a lockfile; npm ci runs Prisma generation through its postinstall script. Configure required local environment values before installing, because the Prisma schema references both DATABASE_URL and MIGRATION_DATABASE_URL.

~~~bash
cd apps/backend

# Create a local environment file only when one does not already exist.
if [ ! -f .env ]; then cp .env.example .env; fi

npm ci
npm run start:dev
~~~

On Windows PowerShell, use this non-overwriting environment-file step instead:

~~~powershell
Set-Location apps/backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
~~~

Never paste secrets into source control, reports, or terminal transcripts.

The API listens on PORT or port 3000 by default. In non-production mode, Swagger is mounted at /api/docs. The public /health route is a liveness check; /health/ready also checks database connectivity.

### Flutter applications

Run from apps/mobile. Resolve packages when intentionally preparing the local Flutter workspace, then use --no-pub for repeatable checks:

~~~bash
cd apps/mobile
flutter pub get
flutter analyze --no-pub
flutter test --no-pub
~~~

Run one app target at a time:

~~~bash
flutter run -t lib/main_student.dart -d DEVICE_ID
flutter run -t lib/main_faculty.dart -d DEVICE_ID
flutter run -t lib/main_institution.dart -d DEVICE_ID
~~~

Replace DEVICE_ID with an identifier from flutter devices. The repository does not pin a Flutter release in pubspec.yaml.

## Configuration

The backend reads .env from its current working directory. Start it from apps/backend, or provide required values through the process environment. Variable names below are taken from the backend example configuration and source; values are omitted.

| Purpose | Variables |
| --- | --- |
| Runtime and database | NODE_ENV, PORT, DATABASE_URL, JWT_SECRET, JWT_EXPIRES_IN, BCRYPT_ROUNDS |
| Prisma migrations | MIGRATION_DATABASE_URL |
| OTP isolation | OTP_PROOF_INGEST_DATABASE_URL, OTP_RECOVERY_EXECUTION_DATABASE_URL |
| Login-event and credential protection | LOGIN_EVENT_HASH_SECRET, CREDENTIAL_EMAIL_ENCRYPTION_KEY, CREDENTIAL_EMAIL_JOB_RETENTION_DAYS, LOGIN_EVENT_RETENTION_MONTHS |
| Email and Google identity | LOGIN_URL, RESEND_API_KEY, RESEND_PROVIDER_ACCOUNT_ID, RESEND_FROM, RESEND_TIMEOUT_MS, GOOGLE_CLIENT_ID |
| AI gateway | AI_GATEWAY_URL, OMNIROUTE_API_KEY, OMNIROUTE_MODEL_ASSISTANT, OMNIROUTE_MODEL_REPORTS, OMNIROUTE_MODEL_LEARNING_IDENTITY |
| Proxy and web settings | TRUST_PROXY_HOPS, CORS_ORIGINS, SWAGGER_ENABLED |
| OTP, search, and quotas | SELF_REGISTRATION_ENABLED, OTP_*, TRUSTED_DEVICE_MAX, MAX_UPLOAD_MB, MAX_EXTRACTED_CHARS, MAX_CHUNKS, STUDENT_SEARCH_*, PLATFORM_MAX_*, and AI usage/cost settings |
| Database-backed tests | TEST_DATABASE_URL |

**Configuration gap:** schema.prisma declares MIGRATION_DATABASE_URL as its direct URL, but this name is not listed in apps/backend/.env.example. Configure it locally before running Prisma CLI commands that load this schema. The example file contains placeholders, not secure configuration.

Startup requires a private LOGIN_EVENT_HASH_SECRET of at least 32 characters, a JWT_SECRET for the authentication module, all three OmniRoute model identifiers, and both dedicated OTP database URLs. The OTP clients have no fallback to the main database URL. Google sign-in, email delivery, and AI requests also depend on their respective provider settings. Production adds stricter validation for JWT length, credential-email encryption, proxy trust, CORS, and database configuration.

## Database and migrations

The Prisma datasource uses PostgreSQL. DATABASE_URL is the runtime connection; MIGRATION_DATABASE_URL is the direct migration connection. Keep the migration identity separate from the application and OTP identities.

Before changing a schema:

1. Confirm database identity and take a verified backup.
2. Review migration history and compare the live schema with migration SQL.
3. Resolve data preconditions and privilege requirements with the database owner.
4. Apply only an explicitly approved migration plan.

Do not run prisma migrate deploy against an existing database merely because migration directories are present. The repository contains migrations requiring separate review; **F-12 is deferred and must not be described as complete, enabled, or applied**. See the [migration risk assessment](docs/JEASR_DATABASE_MIGRATION_RISK_ASSESSMENT_20261208.md) and [Gate 8 migration readiness record](docs/JEASR_GATE_8_MIGRATION_EXECUTION_READINESS_20261210.md) before planning local schema work.

Provisioning SQL under apps/backend/prisma/provisioning/ is separate from Prisma migrations and requires its own review and authorized execution.

## Tests, analysis, and CI

Useful local commands:

~~~bash
# Backend (from apps/backend)
npm run build
npm test -- --runInBand
npm run test:e2e

# Flutter (from apps/mobile)
flutter analyze --no-pub
flutter test --no-pub
~~~

The checked-in GitHub Actions workflow installs backend dependencies, builds the backend, and runs Jest. Its Flutter job resolves the lockfile, runs analysis, and runs Flutter tests. It does not configure a database service, deploy the application, apply migrations, or call secret-backed external providers. Database-dependent tests may be skipped or remain unverified in CI.

Commands listed here are not evidence that they passed. Consult dated verification records for their exact scope and environment; do not infer production readiness from unit tests, static analysis, or a successful build.

## Known limits and deferred work

- **F-12 is deferred.** Its presence in repository history or a migration directory does not mean it is active or applied.
- Native push notifications and live WebSocket lecture telemetry remain roadmap items, not completed capabilities.
- The functional inventory records source-present flows alongside partial, unimplemented, and unverified workflows.
- Notification outbox delivery is distinct from a user-facing notification inbox.
- Live PostgreSQL behavior, role isolation, backup restoration, and migrations require environment-specific verification.
- Resend, Google identity, and OmniRoute require configured provider access; no live provider result is claimed here.
- Physical-device behavior, release signing, production HTTPS, and production deployment are not verified by this README.

## Further reading

- [Complete functional status matrix](docs/JEASR_COMPLETE_FUNCTIONAL_STATUS_MATRIX_20261204.md)
- [Full functional inventory and frontend accessibility audit](docs/JEASR_FULL_FUNCTIONAL_INVENTORY_AND_FRONTEND_ACCESS_AUDIT_20261203.md)
- [Deployment readiness assessment](docs/DEPLOYMENT_READINESS_ASSESSMENT_20261130.md)
- [Database migration risk assessment](docs/JEASR_DATABASE_MIGRATION_RISK_ASSESSMENT_20261208.md)
- [Gate 8 migration execution readiness](docs/JEASR_GATE_8_MIGRATION_EXECUTION_READINESS_20261210.md)

## License

The backend package is marked UNLICENSED, and no repository-root license file is present. Do not assume that the project is licensed for redistribution or reuse.
