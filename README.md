# JEASR — جسر التعليمي
> **The Next-Generation Multi-Tenant Academic Operating System & Adaptive AI Learning Ecosystem**

![JEASR Banner](https://img.shields.io/badge/JEASR-Platform_v1.0.0-011627?style=for-the-badge&logo=flutter)
![NestJS](https://img.shields.io/badge/Backend-NestJS_v11.0.1-E0234E?style=for-the-badge&logo=nestjs)
![Prisma](https://img.shields.io/badge/ORM-Prisma_v6.4.0-2D3748?style=for-the-badge&logo=prisma)
![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL_16_+_pgvector-4169E1?style=for-the-badge&logo=postgresql)
![Flutter](https://img.shields.io/badge/Frontend-Flutter_v3.41.7_·_Dart_v3.11.5-02569B?style=for-the-badge&logo=flutter)
![AI Model](https://img.shields.io/badge/AI_Engine-OmniRoute_exact_env_model_IDs-7C3AED?style=for-the-badge)
![Verification](https://img.shields.io/badge/Verification-2026--11--29_logs-10B981?style=for-the-badge)

---

## 1. Project Overview

### 1.1 Executive Summary
**JEASR (جسر التعليمي — "The Academic Bridge")** is an enterprise-grade, multi-tenant academic operating system and adaptive AI learning platform designed to unify university administration, faculty instructional workflows, and individualized student learning journeys into a single, high-performance monorepo ecosystem. 

Unlike traditional learning management systems (LMS) that function merely as content repositories, JEASR operates as an **active academic intelligence layer**:
- For **Institution Administrators**: It provides institutional governance, department/level management, automated lecture conflict resolution, faculty onboarding approvals, multi-tenant cohort analytics, and one-click PDF status reports.
- For **Faculty Members**: It provides an instructional cockpit featuring weekly timetable schedules, course syllabi, lecture lifecycle controls, assignment grading, verifiable attendance tracking (dynamic QR and short-lived OTP; campus Wi-Fi SSID is a non-proof hint only), and course document repositories.
- For **Students**: It provides an individualized academic hub featuring real-time academic progress tracking, course enrollment, dynamic lecture check-in, an institutional RAG-powered knowledge search, and the proprietary **Individual Learning Identity** engine using its separately configured OmniRoute model.

### 1.2 System Architecture Overview
The platform follows a modern **Clean Architecture & Domain-Driven Design (DDD)** pattern structured across a unified monorepo:
1. **Frontend Tier (Flutter 3.41.7 / Dart 3.11.5)**: A single multi-target codebase compiled into three strictly segregated application bundles (`main_student.dart`, `main_faculty.dart`, `main_institution.dart`) sharing an official design system, cryptographic secure storage, and a robust Riverpod state container.
2. **Backend Gateway & API Tier (NestJS 11.0.1 / TypeScript 5.7.3)**: A high-throughput RESTful backend organized into 14 decoupled feature modules, enforcing strict Role-Based Access Control (RBAC) and automated tenant isolation via Node.js `AsyncLocalStorage` and extended Prisma client queries.
3. **Data Persistence Tier (PostgreSQL 16 + pgvector)**: A unified relational database partitioned by institutional tenant keys, featuring pgvector for 384-dimensional dense semantic embeddings and strict foreign-key referential integrity.
4. **AI & RAG Intelligence Gateway (OmniRoute)**: A dedicated enterprise gateway routing each job to its explicitly configured model under an absolute zero-fallback policy with comprehensive prompt-injection guards and student privacy boundaries.

```mermaid
graph TD
    subgraph Client_Layer ["Client Applications (Flutter Multi-Target)"]
        StudentApp["jeasr Student Portal<br/>(main_student.dart)"]
        FacultyApp["jeasr Faculty Cockpit<br/>(main_faculty.dart)"]
        AdminApp["jeasr Institution Admin<br/>(main_institution.dart)"]
    end

    subgraph Gateway_Layer ["Security & Routing Tier (NestJS Gateway)"]
        TenancyMW["Tenancy Middleware<br/>(AsyncLocalStorage Context)"]
        AuthGuard["JWT & RBAC Guards<br/>(RolesGuard + PrivacyGuard)"]
        ValidationPipe["Global Validation Pipe<br/>(class-validator DTOs)"]
    end

    subgraph Service_Layer ["Business Services (NestJS Core Modules)"]
        AuthMod["Auth & Identity<br/>(OTP, Google OAuth, JWT)"]
        AdminMod["Institution Governance<br/>(Faculty Approvals, Courses)"]
        FacultyMod["Faculty Dashboard<br/>(My Courses, Details)"]
        AssessMod["Assessments & Grading<br/>(Submissions, Rubrics)"]
        SchedMod["Lectures & Scheduling<br/>(Conflict Solver, QR, OTP)"]
        ReportMod["Reports Engine<br/>(Cohort Status PDF)"]
        AIMod["AI & Learning Identity<br/>(Snapshot Analytics)"]
        KnowledgeMod["Knowledge Base<br/>(384D Embeddings, Chunking)"]
    end

    subgraph Persistence_Layer ["Data & Vector Persistence (PostgreSQL 16)"]
        PrismaClient["Extended Prisma Client<br/>(Automatic Tenant Filter)"]
        PostgresDB[("PostgreSQL Database<br/>23 Relational Tables")]
        PgVectorExt[("pgvector Extension<br/>384D Vector Cosine Index")]
    end

    subgraph External_Layer ["External Cloud Services"]
        OmniRouteGW["OmniRoute AI Gateway<br/>(https://ai-gateway.jeasr.internal/v1)"]
        OmniRouteModel["Three per-job model IDs<br/>(Required environment configuration)"]
        ResendServer["Resend<br/>(send-only transactional email; no SMTP fallback)"]
        GoogleOAuth["Google Identity Services<br/>(OAuth Token Verification)"]
    end

    StudentApp --> TenancyMW
    FacultyApp --> TenancyMW
    AdminApp --> TenancyMW

    TenancyMW --> AuthGuard --> ValidationPipe
    ValidationPipe --> AuthMod
    ValidationPipe --> AdminMod
    ValidationPipe --> FacultyMod
    ValidationPipe --> AssessMod
    ValidationPipe --> SchedMod
    ValidationPipe --> ReportMod
    ValidationPipe --> AIMod
    ValidationPipe --> KnowledgeMod

    AuthMod --> PrismaClient
    AdminMod --> PrismaClient
    FacultyMod --> PrismaClient
    AssessMod --> PrismaClient
    SchedMod --> PrismaClient
    ReportMod --> PrismaClient
    AIMod --> PrismaClient
    KnowledgeMod --> PrismaClient

    PrismaClient --> PostgresDB
    PrismaClient --> PgVectorExt

    AIMod --> OmniRouteGW --> OmniRouteModel
    ReportMod --> OmniRouteGW
    AuthMod --> ResendServer
    AuthMod --> GoogleOAuth
```

---

## 2. Product Scope

### 2.1 Target Institutions
JEASR is architected for higher education environments:
- **Public & Private Universities**: Managing multiple colleges, departments, and thousands of concurrent students.
- **Applied Technology Institutes & Academies**: Requiring rigid attendance enforcement, practical lecture tracking, and centralized scheduling.
- **Community Colleges & Graduate Schools**: Managing specialized curricula, semester-based course assignments, and cohort performance tracking.

### 2.2 Core Operational Pillars
| Domain | Capabilities | User Beneficiary |
| :--- | :--- | :--- |
| **Institutional Governance** | Department & level hierarchy, course catalog, faculty assignment transactions, student transfers, atomic onboarding. | Institution Administrators |
| **Central Scheduling** | Matrix scheduling solver, automated room and professor conflict detection, batch lecture generation. | Registrar & Academic Affairs |
| **Faculty Instruction** | Weekly lecture grid, course syllabus documents, dynamic QR code generation, assignment creation, student grading. | Professors & Lecturers |
| **Verifiable Attendance** | 60-second rotating QR codes, 6-digit short-lived OTP passcodes, campus Wi-Fi SSID validation, online heartbeat tracking. | Faculty & Students |
| **Student Academics** | Semester progress tracker, cumulative GPA calculation, assignment submission portal, course schedule view. | Students |
| **Adaptive AI Learning** | Individual Learning Identity (Feature 8) analyzing strengths/weaknesses, conversational RAG assistant over institutional documents. | Students & Academic Advisors |
| **Executive Analytics** | One-Click Cohort Status Report (Feature 7) with instant PDF compilation and localized Arabic RTL rendering. | Deans & Quality Assurance |

### 2.3 Non-Functional Requirements (NFR)
- **Multi-Tenancy**: Tenant-scoped data segregation is enforced in JWT context, guards, and Prisma query extension; production isolation still requires runtime/database verification.
- **Security & Privacy**: No plaintext credential storage. Faculty and institution staff cannot access private student AI chat transcripts; tenant-scoped administrative student records and audited learning-identity analyses are explicitly allowed where declared in the role matrix.
- **High Availability & Determinism**: No AI model fallback is permitted. Feature 7 degrades to database-authoritative statistics with `isAvailable:false`; the Feature 8 degradation contract is pending implementation in protected source and must not be claimed as complete.
- **Localization**: Native Arabic Right-to-Left (RTL) interface with contextual typography and English dual-locale support.

---

## 3. System Architecture

### 3.1 Monorepo Composition
JEASR is organized as a unified, single-repository monorepo containing two primary codebases:
1. `apps/backend`: A modular NestJS 11 backend exposing a unified REST API, Swagger documentation, and PostgreSQL database migrations via Prisma ORM.
2. `apps/mobile`: A Flutter 3.41 cross-platform client with isolated entry points targeting Web, Windows Desktop, Android, and iOS.

### 3.2 Key Architectural Patterns
- **Tenant Context via AsyncLocalStorage**: Request-scoped tenant isolation without passing tenant IDs manually through business services.
- **Prisma Query Extension Hook**: Every database read, write, count, and delete operation is automatically scoped with `where: { institutionId: tenantId }`.
- **Role-Based Guards & Custom Decorators**: Clean declaration of endpoint permissions using `@UseGuards(JwtAuthGuard, RolesGuard)` and `@Roles(Role.ADMIN, ...)`.
- **Stateless JWT Bearer Authentication**: High-concurrency scalability using signed tokens carrying institutional context.
- **Client-Side Secure Keyring**: Mobile client uses platform-native hardware encryption (`EncryptedSharedPreferences` on Android, `Keychain` on iOS) to store bearer credentials.
- **OmniRoute AI Gateway Proxy**: Flutter applications never communicate with AI providers directly. All prompts pass through server-side sanitization, context injection, and auditing.

---

## 4. Technology Stack

### 4.1 Exhaustive Stack & Version Matrix

| Layer | Component / Package | Exact Version | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **Client Framework** | Flutter SDK | `3.41.7` (stable) | `flutter --version` CLI output |
| **Client Language** | Dart SDK | `3.11.5` | `flutter --version` CLI output |
| **Client State** | `flutter_riverpod` | `^2.6.1` | `apps/mobile/pubspec.yaml` |
| **Client Routing** | `go_router` | `^14.8.1` | `apps/mobile/pubspec.yaml` |
| **Client Storage** | `flutter_secure_storage` | `^9.2.4` | `apps/mobile/pubspec.yaml` |
| **Client HTTP** | `http` | `^1.5.0` | `apps/mobile/pubspec.yaml` |
| **Client PDF/Print** | `pdf` / `printing` | `^3.11.1` / `^5.13.2` | `apps/mobile/pubspec.yaml` |
| **Client Sharing** | `share_plus` | `^10.1.4` | `apps/mobile/pubspec.yaml` |
| **Client Social Auth**| `google_sign_in` | `^6.2.2` | `apps/mobile/pubspec.yaml` |
| **Server Runtime** | Node.js | `v26.5.0` | `node -v` CLI output |
| **Server Framework** | NestJS Core & Common | `^11.0.1` | `apps/backend/package.json` |
| **Server Language** | TypeScript | `^5.7.3` | `apps/backend/package.json` |
| **Database ORM** | Prisma Client & CLI | `^6.4.0` | `apps/backend/package.json` |
| **Database Engine** | PostgreSQL | `16.x` | Connection string & Docker config |
| **Vector Extension** | `pgvector` | `v0.5.0+` | `schema.prisma` & KnowledgeBaseService |
| **Password Hashing**| `bcryptjs` | `^3.0.3` | `apps/backend/package.json` |
| **JWT Library** | `@nestjs/jwt` / `passport-jwt` | `^11.0.2` / `^4.0.1` | `apps/backend/package.json` |
| **Input Validation** | `class-validator` / `class-transformer` | `^0.15.1` / `^0.5.1` | `apps/backend/package.json` |
| **Email Provider** | Resend HTTPS API (native `fetch`) | Send-only | `resend-email.adapter.ts` / `.env.example` |
| **Google Auth API** | `google-auth-library` | `^11.0.2` | `apps/backend/package.json` |
| **Reactive Streams** | `rxjs` | `^7.8.1` | `apps/backend/package.json` |
| **AI Gateway** | OmniRoute Internal Gateway | Custom HTTP | `ai.service.ts` & `learning-identity.service.ts` |
| **AI LLM Models** | `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY` | Per-job identifiers in `.env` | Configured OmniRoute identifiers; no fallback |
| **Backend Testing** | Jest & ts-jest | `^30.0.0` / `^29.2.5` | `apps/backend/package.json` |
| **Mobile Testing** | `flutter_test` | SDK Flutter | `apps/mobile/pubspec.yaml` |

---

## 5. Repository Structure

### 5.1 Root Layout
```text
C:\jeasr_App\jeasr\
├── apps/
│   ├── backend/                     # NestJS 11 Application & Database Tier
│   └── mobile/                      # Flutter 3.41 Multi-Target Frontend
├── CLAUDE.md                        # Strict Architectural Rules & Guardrails
├── README.md                        # Master Authoritative Technical Specification
└── tsconfig.json                    # Monorepo TypeScript Root Config
```

### 5.2 Backend Directory Tree (`apps/backend/`)
```text
apps/backend/
├── prisma/
│   ├── schema.prisma                # Complete Database Definition (23 Models, 11 Enums)
│   └── migrations/                  # Historical Database Migration Records
├── src/
│   ├── core/                        # Infrastructure & Platform Engines
│   │   ├── database/
│   │   │   ├── prisma.module.ts     # Global Prisma NestJS Provider Module
│   │   │   └── prisma.service.ts    # Extended Prisma Client Lifecycle Manager
│   │   └── tenancy/
│   │       ├── tenancy.middleware.ts       # Request Tenant Extractor & AsyncLocalStorage
│   │       ├── tenant-context.service.ts   # Thread-Safe Context Storage Manager
│   │       ├── tenant.extension.ts         # Prisma Auto-Filter Query Hook & Schema Validator
│   │       └── multi-tenancy-isolation.spec.ts # Jest Tenancy Security Suite
│   ├── modules/                     # 14 Decoupled Feature Modules
│   │   ├── academic-structure/      # Departments, Academic Years, Academic Levels
│   │   ├── ai-assistant/            # Student RAG Chatbot & Semantic Response Engine
│   │   ├── assessments/             # Assignments, Submissions & Grading Cockpit
│   │   ├── attendance/              # Dynamic QR, 6-Digit Passcode & Heartbeat Check-in
│   │   ├── auth/                    # JWT, RBAC Guards, Multi-Role Registration, Google OAuth
│   │   ├── documents/               # Course Syllabi & Instructional Material Uploads
│   │   ├── faculty/                 # Faculty Dashboard, Course Details & Assignment Overview
│   │   ├── institution-admin/       # Approvals, Student Transfers, Course Management
│   │   ├── knowledge-base/          # 384D Embeddings, Chunking, Cosine Semantic Search
│   │   ├── learning-identity/       # Feature 8: Student Learning Identity Analytics & Snapshots
│   │   ├── lecture/                 # Matrix Scheduling, Conflict Solver, Room Allocations
│   │   ├── reports/                 # Feature 7: One-Click Cohort Status Report (PDF)
│   │   ├── student/                 # Student Academic Progress & GPA Computation
│   │   └── users/                   # Unified User Profile, Avatar Management
│   ├── app.controller.ts            # Root Application Health Check
│   ├── app.module.ts                # Master NestJS Application Ingestion Module
│   ├── app.service.ts               # Global Health Check Service
│   └── main.ts                      # Backend Entry Point, Port Binding & Validation Pipes
├── test/
│   ├── app.e2e-spec.ts              # End-to-End Application Health Tests
│   └── jest-e2e.json                # E2E Test Runner Configuration
├── package.json                     # Backend Dependencies & Scripts
├── tsconfig.json                    # TypeScript Compilation Configuration
└── tsconfig.build.json              # Production Build Filter
```

### 5.3 Mobile Directory Tree (`apps/mobile/`)
```text
apps/mobile/
├── lib/
│   ├── main_student.dart            # Target Entry: jeasr Student Application
│   ├── main_faculty.dart            # Target Entry: jeasr Faculty Application
│   ├── main_institution.dart        # Target Entry: jeasr Institution Administration
│   ├── main.dart                    # Legacy/Universal Multi-Role Development Switcher
│   ├── app.dart                     # Universal Shell Wrapper
│   ├── apps/                        # App-Specific Routers and Splash Screens
│   │   ├── student/
│   │   │   ├── student_router.dart  # Student GoRouter Definition
│   │   │   ├── student_splash_screen.dart
│   │   │   ├── student_login_screen.dart
│   │   │   └── student_registration_screen.dart
│   │   ├── faculty/
│   │   │   ├── faculty_router.dart  # Faculty GoRouter Definition
│   │   │   ├── faculty_splash_screen.dart
│   │   │   ├── faculty_login_screen.dart
│   │   │   └── faculty_registration_screen.dart
│   │   └── institution/
│   │       ├── institution_router.dart # Admin GoRouter Definition
│   │       ├── institution_splash_screen.dart
│   │       ├── institution_login_screen.dart
│   │       └── institution_registration_screen.dart
│   ├── core/                        # Core Shared Client Infrastructure
│   │   ├── l10n/                    # Localization (AppStrings, LocaleProvider)
│   │   ├── network/                 # ApiClient, NetworkInfoService, Exceptions
│   │   ├── router/                  # Shared Router Helpers & NavigationStack
│   │   ├── storage/                 # SecureStorageService (EncryptedSharedPreferences / Keychain)
│   │   ├── tenancy/                 # Client Tenant Identifiers
│   │   └── theme/                   # ThemeProvider, Light & Dark Theme Configuration
│   ├── packages/
│   │   └── design_system/           # Unified Platform Design System
│   │       ├── app_colors.dart      # Official Semantic Hex Palette
│   │       ├── app_typography.dart  # Cairo Font Typographic Hierarchy
│   │       ├── jeasr_app_shell.dart # Role-Aware Scaffold & Isolated Drawers
│   │       └── jeasr_ui_components.dart # JeasrButton, JeasrCard, Badges, Metrics
│   └── features/                    # Modular UI Feature Screens & Providers
│       ├── admin/                   # Scheduling, Faculty Governance, Cohort Reports
│       ├── ai_assistant/            # Student AI Chat Interface
│       ├── auth/                    # AuthProvider, Login, Registration ViewModels
│       ├── dashboard/               # Generic Dashboards
│       ├── faculty/                 # Faculty Home, My Courses, Course Details, Schedule, Assignments
│       ├── institution/             # Institution Settings
│       ├── knowledge_base/          # Search Knowledge Base & Upload Documents
│       ├── lecture/                 # Student Lecture List & Dynamic QR Check-in
│       ├── profile/                 # User Profile Screen & Security Modals
│       ├── settings/                # Appearance, Language & Notification Settings
│       └── student/                 # Student Status & Learning Identity Screens
├── test/
│   ├── faculty_navigation_test.dart # Faculty Router & Drawer Isolation Suite
│   ├── navigation_rules_test.dart   # Deep-Linking & Back Stack Verification
│   ├── navigation_stack_test.dart   # Internal History Preservation Tests
│   ├── secure_storage_service_test.dart # Keyring Token Encryption Tests
│   └── widget_test.dart             # Smoke UI Test
├── pubspec.yaml                     # Flutter Dependencies & Assets Manifest
└── analysis_options.yaml            # Strict Static Analysis Rules
```


---

## 6. Application Architecture

### 6.1 Multi-Application Strategy
Rather than deploying a monolithic frontend where a single user interface switches roles dynamically, JEASR employs a **Strictly Partitioned Multi-Target Architecture**. The Flutter codebase builds into three distinct applications, each compiling to a dedicated binary bundle with isolated routing trees and navigation shells:

1. **جسر الطالب — jeasr Student Application**
   - **Target Entry Point**: `lib/main_student.dart` -> `JeasrStudentApp`
   - **Router**: `lib/apps/student/student_router.dart`
   - **Target Persona**: Enrolled undergraduate and postgraduate students.
   - **Authorized Capabilities**: Academic status & GPA tracking, enrolled course schedules, dynamic QR/passcode lecture attendance check-in, course material download, institutional knowledge search, personal AI chat assistant, and **Individual Learning Identity** generation.
   - **Strict Boundaries**: Completely excludes faculty instruction cockpits, course creation tools, central scheduling engines, and institution governance.

2. **جسر عضو هيئة التدريس — jeasr Faculty Application**
   - **Target Entry Point**: `lib/main_faculty.dart` -> `JeasrFacultyApp`
   - **Router**: `lib/apps/faculty/faculty_router.dart`
   - **Target Persona**: Professors, Associate Doctors, Lecturers, and Teaching Assistants.
   - **Authorized Capabilities**: Assigned courses cockpit, course details & student lists, weekly lecture timetable schedule, dynamic QR code & OTP generation for attendance, assignment creation, student submission review & grading, lecture recording upload.
   - **Strict Boundaries**: Completely excludes student private AI conversations, student personal learning identities, and institution-wide administrative configurations.

3. **جسر إدارة المؤسسة — jeasr Institution Administration**
   - **Target Entry Point**: `lib/main_institution.dart` -> `JeasrInstitutionApp`
   - **Router**: `lib/apps/institution/institution_router.dart`
   - **Target Persona**: University Deans, Vice Deans, Heads of Departments, and Academic Registrars.
   - **Authorized Capabilities**: Centralized lecture scheduling solver & conflict matrix, faculty approval/rejection workflows, faculty academic assignments, student transfer & enrollment governance, course catalog CRUD, knowledge document indexing, and the **One-Click Cohort Status Report (PDF)**.
   - **Strict Boundaries**: Completely prohibited from inspecting individual student AI private queries (protected by `AiAssistantPrivacyGuard`).

```mermaid
graph TD
    subgraph Multi_App_Targets ["Flutter Multi-Target Entry Points"]
        TargetStudent["main_student.dart<br/>(JeasrStudentApp)"]
        TargetFaculty["main_faculty.dart<br/>(JeasrFacultyApp)"]
        TargetInstitution["main_institution.dart<br/>(JeasrInstitutionApp)"]
    end

    subgraph Routers ["Isolated Routing Trees"]
        RouterStudent["student_router.dart<br/>(studentRouterStateProvider)"]
        RouterFaculty["faculty_router.dart<br/>(facultyRouterStateProvider)"]
        RouterInstitution["institution_router.dart<br/>(institutionRouterStateProvider)"]
    end

    subgraph App_Shell ["Shared Unified Shell (lib/packages/design_system)"]
        Shell["JeasrAppShell<br/>(Role-Aware Adaptive Navigation)"]
        DrawerStudent["Student Drawer<br/>- حالة الطالب الأكاديمية<br/>- الهوية التعليمية الفردية<br/>- جدول المحاضرات والتسجيل<br/>- المعرفة المعتمدة<br/>- المساعد الذكي"]
        DrawerFaculty["Faculty Drawer<br/>- لوحة تحكم المحاضر<br/>- موادي ومقرراتي<br/>- جدولي الأسبوعي<br/>- التكليفات والتسليمات<br/>- المحاضرات والحضور"]
        DrawerInstitution["Institution Admin Drawer<br/>- الجدولة المركزية<br/>- الأقسام الأكاديمية<br/>- السنوات والمستويات<br/>- أعضاء هيئة التدريس<br/>- شؤون الطلاب والتحويل<br/>- المواد والمقررات<br/>- تقرير حالة الدفعة PDF<br/>- مستندات المعرفة"]
    end

    TargetStudent --> RouterStudent --> Shell --> DrawerStudent
    TargetFaculty --> RouterFaculty --> Shell --> DrawerFaculty
    TargetInstitution --> RouterInstitution --> Shell --> DrawerInstitution
```

---

## 7. User Roles

### 7.1 Database Enum Definitions
From `apps/backend/prisma/schema.prisma`:
```prisma
enum Role {
  STUDENT
  FACULTY
  ADMIN
}

enum UserStatus {
  ACTIVE
  PENDING_APPROVAL
  INACTIVE
}

enum JoinRequestStatus {
  PENDING
  APPROVED
  REJECTED
}
```

### 7.2 Role Permissions Matrix

| Operational Capability | STUDENT | FACULTY | ADMIN | Enforced Guards / Middleware |
| :--- | :---: | :---: | :---: | :--- |
| **Login with Institution Slug** | Allowed | Allowed | Allowed | Public / `AuthService.login` |
| **Self-Registration (Student)** | Allowed | Denied | Denied | Public / `POST /auth/register/student` |
| **Self-Registration (Faculty)** | Denied | Allowed | Denied | Public / `POST /auth/register/faculty` (`PENDING_APPROVAL`) |
| **Self-Registration (Institution)** | Denied | Denied | Allowed | Public / `POST /auth/register/institution` |
| **View Student Academic Status & GPA** | Self Only | Denied | Read-Only | `JwtAuthGuard`, `RolesGuard` |
| **Generate Learning Identity (Feature 8)** | Self Only | Denied | Targeted analysis with audit | `JwtAuthGuard`, `RolesGuard` (`STUDENT`, `ADMIN`) |
| **Access Private AI Chat Assistant** | Self Only | Denied | Denied | `AiAssistantPrivacyGuard` (Blocks Faculty & Admin) |
| **Dynamic QR / OTP Lecture Check-in** | Allowed | Self Only | Self Only | `JwtAuthGuard`, `RolesGuard` |
| **View Assigned Courses & Details** | Denied | Assigned Only| Full Scope | `JwtAuthGuard`, `RolesGuard` (`FACULTY`, `ADMIN`) |
| **View Faculty Weekly Timetable** | Denied | Assigned Only| Full Scope | `JwtAuthGuard`, `RolesGuard` (`FACULTY`, `ADMIN`) |
| **Create Assignments & Grade Submissions**| Denied | Assigned Only| Full Scope | `JwtAuthGuard`, `RolesGuard` (`FACULTY`, `ADMIN`) |
| **Generate Dynamic QR for Attendance** | Denied | Assigned Only| Full Scope | `JwtAuthGuard`, `RolesGuard` (`FACULTY`, `ADMIN`) |
| **Upload Lecture Cloud Recording URL** | Denied | Assigned Only| Full Scope | `JwtAuthGuard`, `RolesGuard` (`FACULTY`, `ADMIN`) |
| **Central Schedule Solver & Conflicts** | Denied | Denied | Allowed | `JwtAuthGuard`, `RolesGuard` (`ADMIN` only) |
| **Faculty Approval & Subject Assignments** | Denied | Denied | Allowed | `JwtAuthGuard`, `RolesGuard` (`ADMIN` only) |
| **Student Transfer & Status Toggle** | Denied | Denied | Allowed | `JwtAuthGuard`, `RolesGuard` (`ADMIN` only) |
| **One-Click Cohort Status Report (PDF)**| Denied | Denied | Allowed | `JwtAuthGuard`, `RolesGuard` (`ADMIN` only) |
| **Knowledge Base Document Ingestion** | Denied | Allowed | Allowed | `JwtAuthGuard`, `RolesGuard` (`FACULTY`, `ADMIN`) |

---

## 8. Navigation Map

### 8.1 GoRouter Specifications & Screen Inventory

#### 1. Student Application (`student_router.dart`)
| Route | Screen Widget | File Location | Purpose & Guards |
| :--- | :--- | :--- | :--- |
| `/` | Redirect -> `/student-home` | `student_router.dart` | Unauthenticated redirects to `/student-login` |
| `/splash` | `StudentSplashScreen` | `apps/student/student_splash_screen.dart` | Session hydration check |
| `/student-login` | `StudentLoginScreen` | `apps/student/student_login_screen.dart` | Credentials & institution slug entry |
| `/student-register` | `StudentRegistrationScreen` | `apps/student/student_registration_screen.dart` | Student onboarding & department selection |
| `/student-home` | `StudentStatusScreen` | `features/student/presentation/student_status_screen.dart` | Dashboard, GPA, attendance, course progress |
| `/student-learning-identity`| `LearningIdentityScreen`| `features/student/presentation/learning_identity_screen.dart`| Feature 8: Individual Learning Identity |
| `/student-lectures` | `LecturesScreen` | `features/lecture/presentation/lectures_screen.dart` | Upcoming lectures & QR/OTP check-in |
| `/student-knowledge-search` | `StudentKnowledgeSearchScreen` | `features/knowledge_base/presentation/student_knowledge_search_screen.dart`| Semantic search across course materials |
| `/student-ai-assistant` | `AiAssistantScreen` | `features/ai_assistant/presentation/ai_assistant_screen.dart`| Conversational AI tutor (docTitle/context) |
| `/profile` | `UserProfileScreen` | `features/profile/presentation/user_profile_screen.dart` | Avatar, security, Google account linking |
| `/settings` | `SettingsScreen` | `features/settings/presentation/settings_screen.dart` | Dark mode, Arabic/English locale |

#### 2. Faculty Application (`faculty_router.dart`)
| Route | Screen Widget | File Location | Purpose & Guards |
| :--- | :--- | :--- | :--- |
| `/` | Redirect -> `/faculty-home` | `faculty_router.dart` | Unauthenticated redirects to `/faculty-login` |
| `/splash` | `FacultySplashScreen` | `apps/faculty/faculty_splash_screen.dart` | Session hydration check |
| `/faculty-login` | `FacultyLoginScreen` | `apps/faculty/faculty_login_screen.dart` | Faculty authentication portal |
| `/faculty-register` | `FacultyRegistrationScreen` | `apps/faculty/faculty_registration_screen.dart` | Onboarding request (`PENDING_APPROVAL`) |
| `/faculty-home` | `FacultyHomeDashboardScreen`| `features/faculty/presentation/faculty_home_dashboard_screen.dart`| Overview: KPIs, active lectures, quick actions |
| `/faculty-courses` | `FacultyMyCoursesScreen` | `features/faculty/presentation/faculty_my_courses_screen.dart`| List of assigned courses |
| `/faculty-courses/:id` | `FacultyCourseDetailsScreen`| `features/faculty/presentation/faculty_course_details_screen.dart`| Syllabus, students, lectures, documents |
| `/faculty-schedule` | `FacultyScheduleScreen` | `features/faculty/presentation/faculty_schedule_screen.dart`| Weekly timetable grid |
| `/faculty-lectures` | `FacultyLecturesScreen` | `features/admin/presentation/faculty_lectures_screen.dart`| Active lecture management, QR generation |
| `/faculty-assignments` | `FacultyAssignmentsScreen`| `features/faculty/presentation/faculty_assignments_screen.dart`| Course assignments, submission counts |
| `/faculty-assignments/:id`| `FacultyAssignmentDetailsScreen`| `features/faculty/presentation/faculty_assignment_details_screen.dart`| Student submissions & grading modal |
| `/student-knowledge-search`| `StudentKnowledgeSearchScreen`| `features/knowledge_base/presentation/student_knowledge_search_screen.dart`| Verified knowledge lookup |
| `/profile` | `UserProfileScreen` | `features/profile/presentation/user_profile_screen.dart` | Faculty profile & password reset |
| `/settings` | `SettingsScreen` | `features/settings/presentation/settings_screen.dart` | Language, theme & notification toggles |

#### 3. Institution Administration Application (`institution_router.dart`)
| Route | Screen Widget | File Location | Purpose & Guards |
| :--- | :--- | :--- | :--- |
| `/` | Redirect -> `/institution-home`| `institution_router.dart` | Unauthenticated redirects to `/institution-login` |
| `/splash` | `InstitutionSplashScreen` | `apps/institution/institution_splash_screen.dart`| Session hydration check |
| `/institution-login` | `InstitutionLoginScreen` | `apps/institution/institution_login_screen.dart`| Admin authentication portal |
| `/institution-register`| `InstitutionRegistrationScreen`| `apps/institution/institution_registration_screen.dart`| Atomic institution + admin creation |
| `/institution-home` | `AdminCentralSchedulingScreen`| `features/admin/presentation/admin_central_scheduling_screen.dart`| Main administrative cockpit |
| `/central-scheduling` | `AdminCentralSchedulingScreen`| `features/admin/presentation/admin_central_scheduling_screen.dart`| Timetable solver & lecture allocation |
| `/admin-departments` | `AdminDepartmentManagementScreen`| `features/admin/presentation/admin_department_management_screen.dart`| Department CRUD & hierarchy |
| `/admin-levels` | `AdminAcademicLevelsManagementScreen`| `features/admin/presentation/admin_academic_levels_management_screen.dart`| Academic level CRUD |
| `/admin-faculty` | `AdminFacultyManagementScreen`| `features/admin/presentation/admin_faculty_management_screen.dart`| Approvals, rejections & assignments |
| `/admin-students` | `AdminStudentManagementScreen`| `features/admin/presentation/admin_student_management_screen.dart`| Transfer, enrollment & status toggle |
| `/admin-courses` | `AdminCourseManagementScreen`| `features/admin/presentation/admin_course_management_screen.dart`| Institutional course catalog CRUD |
| `/cohort-report` | `CohortStatusReportScreen` | `features/admin/presentation/cohort_status_report_screen.dart`| Feature 7: One-Click Cohort Report & PDF |
| `/knowledge-upload` | `AdminKnowledgeUploadScreen`| `features/knowledge_base/presentation/admin_knowledge_upload_screen.dart`| Ingest institutional documents |
| `/institution-settings`| `InstitutionScreen` | `features/institution/presentation/institution_screen.dart`| Campus metadata & settings |
| `/profile` | `UserProfileScreen` | `features/profile/presentation/user_profile_screen.dart` | Admin credentials management |
| `/settings` | `SettingsScreen` | `features/settings/presentation/settings_screen.dart` | Theme & localization preferences |

### 8.2 Navigation Flows (Mermaid Diagrams)

#### Student Navigation Flow
```mermaid
flowchart TD
    Splash["/splash<br/>(StudentSplashScreen)"] -->|Auth Check| IsAuth{Authenticated?}
    IsAuth -->|No| Login["/student-login<br/>(StudentLoginScreen)"]
    Login -->|Register Tab| Register["/student-register<br/>(StudentRegistrationScreen)"]
    Register -->|Success| Login
    IsAuth -->|Yes| Home["/student-home<br/>(StudentStatusScreen)"]
    
    Home -->|Drawer / Button| LI["/student-learning-identity<br/>(LearningIdentityScreen)"]
    Home -->|Drawer / Button| Lect["/student-lectures<br/>(LecturesScreen)"]
    Home -->|Drawer / Button| KS["/student-knowledge-search<br/>(StudentKnowledgeSearchScreen)"]
    Home -->|Drawer / Action| AI["/student-ai-assistant<br/>(AiAssistantScreen)"]
    Home -->|Drawer / Icon| Prof["/profile<br/>(UserProfileScreen)"]
    Home -->|Drawer / Icon| Sett["/settings<br/>(SettingsScreen)"]
    
    LI -->|SafeBack| Home
    Lect -->|SafeBack| Home
    KS -->|SafeBack| Home
    AI -->|SafeBack| Home
    Prof -->|SafeBack| Home
    Sett -->|SafeBack| Home
```

#### Faculty Navigation Flow
```mermaid
flowchart TD
    FSplash["/splash<br/>(FacultySplashScreen)"] -->|Auth Check| FAuth{Authenticated?}
    FAuth -->|No| FLogin["/faculty-login<br/>(FacultyLoginScreen)"]
    FLogin -->|Register Tab| FRegister["/faculty-register<br/>(FacultyRegistrationScreen)"]
    FAuth -->|Yes| FHome["/faculty-home<br/>(FacultyHomeDashboardScreen)"]
    
    FHome -->|Drawer / Card| FCourses["/faculty-courses<br/>(FacultyMyCoursesScreen)"]
    FCourses -->|Tap Course| FDetails["/faculty-courses/:id<br/>(FacultyCourseDetailsScreen)"]
    FDetails -->|Tap Assignment| FAssignDetails["/faculty-assignments/:id<br/>(FacultyAssignmentDetailsScreen)"]
    
    FHome -->|Drawer / Card| FSchedule["/faculty-schedule<br/>(FacultyScheduleScreen)"]
    FHome -->|Drawer / Card| FLectures["/faculty-lectures<br/>(FacultyLecturesScreen)"]
    FHome -->|Drawer / Card| FAssignments["/faculty-assignments<br/>(FacultyAssignmentsScreen)"]
    FAssignments -->|Tap Item| FAssignDetails
    
    FHome -->|Drawer| FSearch["/student-knowledge-search<br/>(StudentKnowledgeSearchScreen)"]
    FHome -->|Drawer| FProfile["/profile<br/>(UserProfileScreen)"]
    FHome -->|Drawer| FSettings["/settings<br/>(SettingsScreen)"]
    
    FAssignDetails -->|SafeBack| FAssignments
    FAssignments -->|SafeBack| FHome
    FDetails -->|SafeBack| FCourses
    FCourses -->|SafeBack| FHome
    FSchedule -->|SafeBack| FHome
    FLectures -->|SafeBack| FHome
```

---

## 9. Flutter Architecture

### 9.1 Architectural Layers
The Flutter application follows a clean 4-layer architecture:
1. **Presentation Layer**: Widgets, screens, and dialogs. UI components are stateless or consumer widgets that observe Riverpod state providers. All pages utilize `JeasrAppShell` for uniform scaffolding, drawer navigation, and app bar actions.
2. **State Management Layer (`Riverpod`)**: Uses functional providers and `StateNotifier` / `Notifier` classes. State mutation is explicit, immutable, and decoupled from UI lifecycles.
3. **Domain & Service Layer**: Pure Dart classes encapsulating business logic, calculation engines (e.g. GPA weighted averages, schedule conflict solvers), and data transformations.
4. **Data & Infrastructure Layer**: `ApiClient` wrapping `http.Client`, `SecureStorageService` interfacing with hardware keychains, and `NetworkInfoService` resolving Wi-Fi telemetry.

### 9.2 Complete State Provider Catalog
| Provider Identifier | Type | Location | Responsibilities |
| :--- | :--- | :--- | :--- |
| `authProvider` | `StateNotifierProvider<AuthNotifier, AuthState>` | `features/auth/providers/auth_provider.dart` | User session, login, registration, token lifetime |
| `authListenableProvider` | `Provider<Listenable>` | `features/auth/providers/auth_provider.dart` | Router refresh listener triggering GoRouter redirects |
| `apiClientProvider` | `Provider<ApiClient>` | `core/network/api_client.dart` | Centralized authenticated HTTP transport |
| `secureStorageProvider` | `Provider<SecureStorageService>` | `core/storage/secure_storage_service.dart`| Hardware keystore token & session persistence |
| `networkInfoServiceProvider`| `Provider<NetworkInfoService>` | `core/network/network_info_service.dart` | Wi-Fi SSID resolver & Web sandbox fallback |
| `themeProvider` | `StateNotifierProvider<ThemeNotifier, ThemeMode>` | `core/theme/theme_provider.dart` | Light/Dark theme switching |
| `localeProvider` | `StateNotifierProvider<LocaleNotifier, Locale>` | `core/l10n/locale_provider.dart` | Arabic (RTL) vs English (LTR) language switching |

### 9.3 Client Data Flow Pipeline
```mermaid
sequenceDiagram
    autonumber
    participant UI as Flutter Screen (Widget)
    participant Notifier as Riverpod Notifier / Provider
    participant Service as Domain Service
    participant Client as ApiClient
    participant Storage as SecureStorageService (Hardware Keyring)
    participant Backend as NestJS REST API

    UI->>Notifier: User triggers action (e.g. submit login)
    Notifier->>Service: Call business method
    Service->>Client: Request HTTP operation (GET/POST/PUT/DELETE)
    Client->>Storage: Read active JWT Bearer token
    Storage-->>Client: Return decrypted token
    Client->>Backend: Dispatch HTTP with Authorization: Bearer <token>
    Backend-->>Client: HTTP 200/201 JSON Payload
    Client->>Client: Parse JSON & validate status code
    Client-->>Service: Return parsed Model / DTO
    Service-->>Notifier: Update immutable State
    Notifier-->>UI: Re-render UI via ref.watch()
```

---

## 10. Backend Architecture

### 10.1 Modular Structure
The NestJS backend (`apps/backend/src/`) is structured into **14 decoupled feature modules** imported into `AppModule`:

```mermaid
graph TD
    AppModule["AppModule (Master Container)"]
    
    subgraph Core_Infra ["Core Infrastructure"]
        PrismaModule["PrismaModule (Database & Extensions)"]
        TenancyCore["TenancyCore (AsyncLocalStorage Context)"]
    end

    subgraph Auth_Governance ["Identity & Governance"]
        AuthModule["AuthModule (JWT, OTP, Google OAuth)"]
        UsersModule["UsersModule (Profile, Avatar)"]
        InstAdminModule["InstitutionAdminModule (Approvals, Courses, Transfers)"]
        AcademicStructModule["AcademicStructureModule (Depts, Years, Levels)"]
    end

    subgraph Academic_Ops ["Academic & Faculty Operations"]
        FacultyModule["FacultyModule (Dashboard, My Courses, Details)"]
        AssessmentsModule["AssessmentsModule (Assignments, Grading)"]
        LectureModule["LectureModule (Scheduling Solver, QR, Passcodes)"]
        AttendanceModule["AttendanceModule (Check-in, Heartbeat)"]
        DocumentsModule["DocumentsModule (Course Documents, Syllabi)"]
        StudentModule["StudentModule (GPA, Academic Progress)"]
    end

    subgraph AI_Intelligence ["AI & Knowledge Layer"]
        LearningIdentityModule["LearningIdentityModule (Feature 8 Snapshot Engine)"]
        ReportsModule["ReportsModule (Feature 7 Cohort Status PDF)"]
        KnowledgeBaseModule["KnowledgeBaseModule (384D Vector Embeddings, RAG)"]
        AiAssistantModule["AiAssistantModule (Student RAG Chatbot)"]
    end

    AppModule --> PrismaModule
    AppModule --> TenancyCore
    AppModule --> AuthModule
    AppModule --> UsersModule
    AppModule --> InstAdminModule
    AppModule --> AcademicStructModule
    AppModule --> FacultyModule
    AppModule --> AssessmentsModule
    AppModule --> LectureModule
    AppModule --> AttendanceModule
    AppModule --> DocumentsModule
    AppModule --> StudentModule
    AppModule --> LearningIdentityModule
    AppModule --> ReportsModule
    AppModule --> KnowledgeBaseModule
    AppModule --> AiAssistantModule
```

### 10.2 Module Inventory & Responsibilities
| Module | Controllers | Services | Primary Database Models | Key Responsibilities |
| :--- | :--- | :--- | :--- | :--- |
| **AuthModule** | `AuthController` | `AuthService` | `User`, `Institution` | Multi-role login, atomic registration, OTP, Google OAuth |
| **AcademicStructureModule** | `DepartmentsController`, `AcademicLevelsController`, `AcademicYearsController` | Corresponding Services | `Department`, `AcademicLevel`, `AcademicYear` | University hierarchy CRUD, code uniqueness |
| **InstitutionAdminModule** | `InstitutionAdminController` | `InstitutionAdminService` | `User`, `Course`, `FacultyJoinRequest`, `Enrollment` | Faculty approvals, course assignments, student transfers |
| **FacultyModule** | `FacultyDashboardController` | `FacultyDashboardService` | `Course`, `FacultyCourse`, `Lecture`, `Assessment` | Faculty cockpit, assigned courses, course details |
| **AssessmentsModule** | `AssessmentsController` | `AssessmentsService` | `Assessment`, `Submission`, `Grade` | Assignment authoring, student submission, grading |
| **LectureModule** | `LectureController` | `LectureService` | `Lecture`, `Course`, `User` | Central scheduling solver, room allocation, QR/OTP |
| **AttendanceModule** | `AttendanceController` | `AttendanceService` | `AttendanceRecord`, `LectureEngagement` | Dynamic QR check-in, Wi-Fi validation, online heartbeat |
| **DocumentsModule** | `DocumentsController` | `DocumentsService` | `CourseDocument` | Course syllabi, slides, external resource URLs |
| **KnowledgeBaseModule** | `KnowledgeBaseController` | `KnowledgeBaseService` | `KnowledgeDocument`, `DocumentChunk` | Document chunking, 384D embeddings, semantic search |
| **AiAssistantModule** | `AiAssistantController` | `AiAssistantService` | `ChatSession`, `ChatMessage` | Conversational RAG tutor, prompt context injection |
| **LearningIdentityModule**| `LearningIdentityController`| `LearningIdentityService`| `LearningIdentitySnapshot`, `Grade` | Feature 8: Individual Learning Identity snapshots |
| **ReportsModule** | `ReportsController` | `ReportsService` | `Institution`, `Department`, `AcademicLevel` | Feature 7: One-Click Cohort Status Report (PDF) |
| **StudentModule** | `StudentController` | `StudentService` | `Enrollment`, `Grade`, `AttendanceRecord` | Semester progress metrics, cumulative GPA |
| **UsersModule** | `UsersController` | `UsersService` | `User` | Profile details, avatar uploads, security status |


---

## 11. Complete API Reference

### 11.1 Master API Route Table
A source scan on 2026-11-29 found **123 HTTP route decorators across 17 controller files**. The table below is a historical snapshot and is **not authoritative for deployment gating**: it contains known formatting corruption and an outdated endpoint count. Use `*.controller.ts` decorators and retained Swagger output as the source of truth until this section is regenerated.

| # | Method | Endpoint | Module | Auth | Role | Tenant Scoped | Route Params | Query Params | Body DTO | Source File |
| :-: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- | :--- |
| 1 | `GET` | `/` | src | Public | `All` | No / Global | `-` | `-` | `-` | `app.controller.ts` |
| 2 | `GET` | `/academic-levels` | academic-structure | JWT Bearer | `ADMIN, FACULTY, STUDENT` | Yes (Strict) | `-` | `-` | `-` | `modules\academic-structure\academic-levels.controller.ts` |
| 3 | `GET` | `/academic-levels/:id` | academic-structure | JWT Bearer | `ADMIN, FACULTY, STUDENT` | Yes (Strict) | `id` | `-` | `-` | `modules\academic-structure\academic-levels.controller.ts` |
| 4 | `POST` | `/academic-levels` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `CreateAcademicLevelDto` | `modules\academic-structure\academic-levels.controller.ts` |
| 5 | `PUT` | `/academic-levels/:id` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `UpdateAcademicLevelDto` | `modules\academic-structure\academic-levels.controller.ts` |
| 6 | `DELETE` | `/academic-levels/:id` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\academic-structure\academic-levels.controller.ts` |
| 7 | `GET` | `/academic-years` | academic-structure | JWT Bearer | `ADMIN)
  async create(@Req() req: any, @Body() dto: CreateAcademicYearDto) {
    return this.academicYearsService.create(req.user.institutionId, dto);
  }

  @Patch(:id` | Yes (Strict) | `-` | `-` | `-` | `modules\academic-structure\academic-years.controller.ts` |
| 8 | `GET` | `/academic-years/:id` | academic-structure | JWT Bearer | `ADMIN)
  async create(@Req() req: any, @Body() dto: CreateAcademicYearDto) {
    return this.academicYearsService.create(req.user.institutionId, dto);
  }

  @Patch(:id` | Yes (Strict) | `id` | `-` | `-` | `modules\academic-structure\academic-years.controller.ts` |
| 9 | `POST` | `/academic-years` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `CreateAcademicYearDto` | `modules\academic-structure\academic-years.controller.ts` |
| 10 | `PATCH` | `/academic-years/:id` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `UpdateAcademicYearDto` | `modules\academic-structure\academic-years.controller.ts` |
| 11 | `DELETE` | `/academic-years/:id` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\academic-structure\academic-years.controller.ts` |
| 12 | `GET` | `/departments` | academic-structure | JWT Bearer | `ADMIN, FACULTY, STUDENT` | Yes (Strict) | `-` | `-` | `-` | `modules\academic-structure\departments.controller.ts` |
| 13 | `GET` | `/departments/:id` | academic-structure | JWT Bearer | `ADMIN, FACULTY, STUDENT` | Yes (Strict) | `id` | `-` | `-` | `modules\academic-structure\departments.controller.ts` |
| 14 | `POST` | `/departments` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `CreateDepartmentDto` | `modules\academic-structure\departments.controller.ts` |
| 15 | `PUT` | `/departments/:id` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `UpdateDepartmentDto` | `modules\academic-structure\departments.controller.ts` |
| 16 | `DELETE` | `/departments/:id` | academic-structure | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\academic-structure\departments.controller.ts` |
| 17 | `POST` | `/ai-assistant/chat` | ai-assistant | JWT Bearer | `STUDENT` | Yes (Strict) | `-` | `-` | `AskQuestionDto` | `modules\ai-assistant\ai-assistant.controller.ts` |
| 18 | `SSE` | `/ai-assistant/stream` | ai-assistant | JWT Bearer | `STUDENT` | Yes (Strict) | `-` | `-` | `AskQuestionDto` | `modules\ai-assistant\ai-assistant.controller.ts` |
| 19 | `GET` | `/ai-assistant/sessions` | ai-assistant | JWT Bearer | `STUDENT` | Yes (Strict) | `-` | `-` | `-` | `modules\ai-assistant\ai-assistant.controller.ts` |
| 20 | `GET` | `/assessments` | assessments | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\assessments\assessments.controller.ts` |
| 21 | `POST` | `/assessments` | assessments | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `CreateAssessmentDto` | `modules\assessments\assessments.controller.ts` |
| 22 | `GET` | `/assessments/courses/:courseId` | assessments | JWT Bearer | `FACULTY, ADMIN)
  @ApiQuery({ name: courseId, required: false })
  @Get()
  async getFacultyAssessments(@Req() req: any, @Query(courseId) courseId?: string) {
    return this.assessmentsService.getFacultyAssessments(req.user, courseId);
  }

  @ApiOperation({ summary: إنشاء تقييم أو تكليف جديد لمادة دراسية (Faculty / Admin) })
  @ApiBearerAuth(` | Yes (Strict) | `courseId` | `-` | `-` | `modules\assessments\assessments.controller.ts` |
| 23 | `GET` | `/assessments/:id` | assessments | JWT Bearer | `FACULTY, ADMIN, STUDENT` | Yes (Strict) | `id` | `-` | `-` | `modules\assessments\assessments.controller.ts` |
| 24 | `POST` | `/assessments/:id/submit` | assessments | JWT Bearer | `STUDENT` | Yes (Strict) | `id` | `-` | `SubmitAssessmentDto` | `modules\assessments\assessments.controller.ts` |
| 25 | `GET` | `/assessments/:id/submissions` | assessments | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\assessments\assessments.controller.ts` |
| 26 | `PATCH` | `/assessments/submissions/:submissionId/grade` | assessments | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `submissionId` | `-` | `GradeSubmissionDto` | `modules\assessments\assessments.controller.ts` |
| 27 | `POST` | `/attendance/mark-lecture` | attendance | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `MarkLectureAttendanceDto` | `modules\attendance\attendance.controller.ts` |
| 28 | `GET` | `/attendance/lectures/:lectureId` | attendance | JWT Bearer | `FACULTY, ADMIN)
  @Post(mark-lecture)
  async markLectureAttendance(@Body() dto: MarkLectureAttendanceDto, @Req() req: any) {
    return this.attendanceService.markLectureAttendance(dto, req.user);
  }

  @ApiOperation({ summary: عرض كشف حضور وإحصائيات محاضرة محددة })
  @ApiBearerAuth(` | Yes (Strict) | `lectureId` | `-` | `-` | `modules\attendance\attendance.controller.ts` |
| 29 | `GET` | `/attendance/students/:studentId` | attendance | JWT Bearer | `FACULTY, ADMIN)
  @Post(mark-lecture)
  async markLectureAttendance(@Body() dto: MarkLectureAttendanceDto, @Req() req: any) {
    return this.attendanceService.markLectureAttendance(dto, req.user);
  }

  @ApiOperation({ summary: عرض كشف حضور وإحصائيات محاضرة محددة })
  @ApiBearerAuth(` | Yes (Strict) | `studentId` | `-` | `-` | `modules\attendance\attendance.controller.ts` |
| 30 | `POST` | `/auth/login` | auth | Public | `All` | No / Global | `-` | `-` | `LoginDto` | `modules\auth\auth.controller.ts` |
| 31 | `POST` | `/auth/register/institution` | auth | Public | `All` | No / Global | `-` | `-` | `RegisterInstitutionDto` | `modules\auth\auth.controller.ts` |
| 32 | `POST` | `/auth/register/faculty` | auth | Public | `All` | No / Global | `-` | `-` | `RegisterFacultyDto` | `modules\auth\auth.controller.ts` |
| 33 | `POST` | `/auth/register/student` | auth | Public | `All` | No / Global | `-` | `-` | `RegisterStudentDto` | `modules\auth\auth.controller.ts` |
| 34 | `POST` | `/auth/register` | auth | Public | `All` | No / Global | `-` | `-` | `RegisterDto` | `modules\auth\auth.controller.ts` |
| 35 | `POST` | `/auth/email/send-otp` | auth | Public | `All` | No / Global | `-` | `-` | `SendOtpDto` | `modules\auth\auth.controller.ts` |
| 36 | `POST` | `/auth/email/verify-otp` | auth | Public | `All` | No / Global | `-` | `-` | `VerifyOtpDto` | `modules\auth\auth.controller.ts` |
| 37 | `POST` | `/auth/google` | auth | Public | `All` | No / Global | `-` | `-` | `GoogleAuthDto` | `modules\auth\auth.controller.ts` |
| 38 | `POST` | `/auth/google/link` | auth | JWT Bearer | `All` | Yes (Strict) | `-` | `-` | `LinkGoogleDto` | `modules\auth\auth.controller.ts` |
| 39 | `POST` | `/auth/google/unlink` | auth | JWT Bearer | `All` | Yes (Strict) | `-` | `-` | `-` | `modules\auth\auth.controller.ts` |
| 40 | `GET` | `/auth/institutions` | auth | JWT Bearer | `All` | Yes (Strict) | `-` | `-` | `-` | `modules\auth\auth.controller.ts` |
| 41 | `GET` | `/auth/me` | auth | JWT Bearer | `All` | Yes (Strict) | `-` | `-` | `-` | `modules\auth\auth.controller.ts` |
| 42 | `GET` | `/documents/courses/:courseId` | documents | JWT Bearer | `FACULTY, ADMIN)
  @Post()
  async createCourseDocument(@Body() dto: CreateCourseDocumentDto, @Req() req: any) {
    return this.documentsService.createCourseDocument(dto, req.user);
  }

  @ApiOperation({ summary: حذف مقرر دراسي أو مستند تعلييمي (Faculty / Admin) })
  @ApiBearerAuth(` | Yes (Strict) | `courseId` | `-` | `-` | `modules\documents\documents.controller.ts` |
| 43 | `POST` | `/documents` | documents | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `CreateCourseDocumentDto` | `modules\documents\documents.controller.ts` |
| 44 | `DELETE` | `/documents/:id` | documents | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\documents\documents.controller.ts` |
| 45 | `GET` | `/faculty/dashboard` | faculty | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\faculty\faculty-dashboard.controller.ts` |
| 46 | `GET` | `/faculty/courses` | faculty | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\faculty\faculty-dashboard.controller.ts` |
| 47 | `GET` | `/faculty/courses/:id/details` | faculty | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\faculty\faculty-dashboard.controller.ts` |
| 48 | `GET` | `/faculty/courses/:id` | faculty | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\faculty\faculty-dashboard.controller.ts` |
| 49 | `GET` | `/institution-admin/faculty` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 50 | `GET` | `/institution-admin/faculty/:id` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 51 | `GET` | `/institution-admin/faculty-requests` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 52 | `POST` | `/institution-admin/faculty/:id/approve` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `ApproveFacultyDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 53 | `POST` | `/institution-admin/faculty/:id/reject` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `RejectFacultyDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 54 | `PUT` | `/institution-admin/faculty/:id/assignments` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `UpdateFacultyAssignmentsDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 55 | `GET` | `/institution-admin/students` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 56 | `PUT` | `/institution-admin/students/:id/transfer` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `TransferStudentDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 57 | `POST` | `/institution-admin/students/:id/enroll` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `EnrollStudentCoursesDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 58 | `GET` | `/institution-admin/students/:id/enrollments` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 59 | `PUT` | `/institution-admin/students/:id/status` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `UpdateStudentStatusDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 60 | `GET` | `/institution-admin/courses` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 61 | `POST` | `/institution-admin/courses` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `CreateCourseDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 62 | `GET` | `/institution-admin/courses/:id` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 63 | `PATCH` | `/institution-admin/courses/:id` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `UpdateCourseDto` | `modules\institution-admin\institution-admin.controller.ts` |
| 64 | `DELETE` | `/institution-admin/courses/:id` | institution-admin | JWT Bearer | `ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\institution-admin\institution-admin.controller.ts` |
| 65 | `POST` | `/knowledge-base/upload` | knowledge-base | JWT Bearer | `ADMIN, FACULTY` | Yes (Strict) | `-` | `-` | `UploadDocumentDto` | `modules\knowledge-base\knowledge-base.controller.ts` |
| 66 | `GET` | `/knowledge-base/documents` | knowledge-base | JWT Bearer | `ADMIN, FACULTY` | Yes (Strict) | `-` | `-` | `-` | `modules\knowledge-base\knowledge-base.controller.ts` |
| 67 | `POST` | `/knowledge-base/search` | knowledge-base | Public | `All` | No / Global | `-` | `-` | `SemanticSearchDto` | `modules\knowledge-base\knowledge-base.controller.ts` |
| 68 | `POST` | `/learning-identity/analyze` | learning-identity | JWT Bearer | `STUDENT, ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\learning-identity\learning-identity.controller.ts` |
| 69 | `GET` | `/learning-identity/history` | learning-identity | JWT Bearer | `STUDENT, ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\learning-identity\learning-identity.controller.ts` |
| 70 | `GET` | `/lectures` | lecture | JWT Bearer | `FACULTY, ADMIN)
  @Post()
  async createLecture(@Body() dto: CreateLectureDto, @Req() req: any) {
    return this.lectureService.createLecture(dto, req.user);
  }

  @ApiOperation({ summary: خوارزمية حساب الجدول الدراسي وحل التعارضات الزمني (Admin Central Solver) })
  @ApiBearerAuth(` | Yes (Strict) | `-` | `-` | `-` | `modules\lecture\lecture.controller.ts` |
| 71 | `GET` | `/lectures/:id` | lecture | JWT Bearer | `FACULTY, ADMIN)
  @Post()
  async createLecture(@Body() dto: CreateLectureDto, @Req() req: any) {
    return this.lectureService.createLecture(dto, req.user);
  }

  @ApiOperation({ summary: خوارزمية حساب الجدول الدراسي وحل التعارضات الزمني (Admin Central Solver) })
  @ApiBearerAuth(` | Yes (Strict) | `id` | `-` | `-` | `modules\lecture\lecture.controller.ts` |
| 72 | `POST` | `/lectures` | lecture | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `CreateLectureDto` | `modules\lecture\lecture.controller.ts` |
| 73 | `POST` | `/lectures/generate-schedule` | lecture | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `GenerateScheduleDto` | `modules\lecture\lecture.controller.ts` |
| 74 | `POST` | `/lectures/batch` | lecture | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `BatchCreateLecturesDto` | `modules\lecture\lecture.controller.ts` |
| 75 | `PATCH` | `/lectures/:id/status` | lecture | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `UpdateLectureStatusDto` | `modules\lecture\lecture.controller.ts` |
| 76 | `PATCH` | `/lectures/:id/meeting` | lecture | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `UpdateMeetingDto` | `modules\lecture\lecture.controller.ts` |
| 77 | `DELETE` | `/lectures/:id` | lecture | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\lecture\lecture.controller.ts` |
| 78 | `POST` | `/lectures/:id/recording` | lecture | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `UploadRecordingDto` | `modules\lecture\lecture.controller.ts` |
| 79 | `GET` | `/lectures/:id/qr-code` | lecture | JWT Bearer | `FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `-` | `modules\lecture\lecture.controller.ts` |
| 80 | `GET` | `/lectures/:id/passcode` | lecture | Public | `FACULTY, ADMIN)
  @Post()
  async createLecture(@Body() dto: CreateLectureDto, @Req() req: any) {
    return this.lectureService.createLecture(dto, req.user);
  }

  @ApiOperation({ summary: خوارزمية حساب الجدول الدراسي وحل التعارضات الزمني (Admin Central Solver) })
  @ApiBearerAuth(` | No / Global | `id` | `-` | `-` | `modules\lecture\lecture.controller.ts` |
| 81 | `POST` | `/lectures/:id/check-in` | lecture | JWT Bearer | `STUDENT, FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `CheckInDto` | `modules\lecture\lecture.controller.ts` |
| 82 | `POST` | `/lectures/:id/heartbeat` | lecture | JWT Bearer | `STUDENT, FACULTY, ADMIN` | Yes (Strict) | `id` | `-` | `HeartbeatDto` | `modules\lecture\lecture.controller.ts` |
| 83 | `POST` | `/reports/cohort-status` | reports | JWT Bearer | `ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\reports\reports.controller.ts` |
| 84 | `GET` | `/student/status` | student | JWT Bearer | `STUDENT, FACULTY, ADMIN` | Yes (Strict) | `-` | `-` | `-` | `modules\student\student.controller.ts` |
| 85 | `GET` | `/users/profile` | users | JWT Bearer | `Authenticated User` | Yes (Strict) | `-` | `-` | `-` | `modules\users\users.controller.ts` |
| 86 | `GET` | `/users/student-status` | users | JWT Bearer | `Authenticated User` | Yes (Strict) | `-` | `-` | `-` | `modules\users\users.controller.ts` |
| 87 | `PATCH` | `/users/profile` | users | JWT Bearer | `Authenticated User` | Yes (Strict) | `-` | `-` | `UpdateProfileDto` | `modules\users\users.controller.ts` |
| 88 | `POST` | `/users/profile/avatar` | users | JWT Bearer | `Authenticated User` | Yes (Strict) | `-` | `-` | `-` | `modules\users\users.controller.ts` |
| 89 | `DELETE` | `/users/profile/avatar` | users | JWT Bearer | `Authenticated User` | Yes (Strict) | `-` | `-` | `-` | `modules\users\users.controller.ts` |

### 11.2 Endpoint Categorization Summary
- **Total Registered Endpoints**: `89`
- **Public Unauthenticated Endpoints**: `8` (e.g. `POST /auth/login`, `POST /auth/register/*`, `POST /auth/email/*`, `POST /auth/google`, `GET /auth/institutions`, `GET /`)
- **Protected Authenticated Endpoints**: `81` (Enforcing `JwtAuthGuard` + `TenancyMiddleware`)
- **Admin-Only Endpoints**: `27` (Enforcing `@Roles(Role.ADMIN)`)
- **Faculty-Only / Shared Faculty-Admin Endpoints**: `22` (Enforcing `@Roles(Role.FACULTY, Role.ADMIN)`)
- **Student-Only Endpoints**: `2` (Enforcing `@Roles(Role.STUDENT)` or `AiAssistantPrivacyGuard`)
- **SSE Real-Time Streaming Endpoints**: `2` (`POST /learning-identity/analyze`, `POST /reports/cohort-status`)
- **Binary / Multipart Upload Endpoints**: `3` (`POST /users/profile/avatar`, `POST /knowledge-base/upload`, `POST /documents/courses/:courseId/upload`)

---

### 11.3 Data Transfer Objects (DTO) Directory
The backend defines **45 validation DTO classes** utilizing `class-validator` and `class-transformer` to guarantee zero-trust boundary sanitization:

#### `CreateAcademicLevelDto` 
- **Defined in**: `modules\academic-structure\dto\academic-level.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UpdateAcademicLevelDto` 
- **Defined in**: `modules\academic-structure\dto\academic-level.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CreateAcademicYearDto` 
- **Defined in**: `modules\academic-structure\dto\academic-year.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `name` | `string` | No | `IsString(), IsNotEmpty()` |
| `startDate` | `string` | Yes | `IsDateString(), IsOptional()` |
| `endDate` | `string` | Yes | `IsDateString(), IsOptional()` |
| `isCurrent` | `boolean` | Yes | `IsBoolean(), IsOptional()` |

#### `UpdateAcademicYearDto` 
- **Defined in**: `modules\academic-structure\dto\academic-year.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `name` | `string` | Yes | `IsString(), IsOptional()` |
| `startDate` | `string` | Yes | `IsDateString(), IsOptional()` |
| `endDate` | `string` | Yes | `IsDateString(), IsOptional()` |
| `isCurrent` | `boolean` | Yes | `IsBoolean(), IsOptional()` |

#### `CreateDepartmentDto` 
- **Defined in**: `modules\academic-structure\dto\department.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UpdateDepartmentDto` 
- **Defined in**: `modules\academic-structure\dto\department.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `AskQuestionDto` 
- **Defined in**: `modules\ai-assistant\dto\ai-assistant.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CreateSessionDto` 
- **Defined in**: `modules\ai-assistant\dto\ai-assistant.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CreateAssessmentDto` 
- **Defined in**: `modules\assessments\dto\assessments.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `title` | `string` | No | `IsString(), IsNotEmpty()` |
| `description` | `string` | Yes | `IsString(), IsOptional()` |
| `maxScore` | `number` | Yes | `IsNumber(), Min(1), IsOptional()` |
| `dueDate` | `string` | No | `IsDateString(), IsNotEmpty()` |
| `courseId` | `string` | No | `IsString(), IsNotEmpty()` |

#### `SubmitAssessmentDto` 
- **Defined in**: `modules\assessments\dto\assessments.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `fileUrl` | `string` | Yes | `IsString(), IsOptional()` |
| `submissionText` | `string` | Yes | `IsString(), IsOptional()` |

#### `GradeSubmissionDto` 
- **Defined in**: `modules\assessments\dto\assessments.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `score` | `number` | No | `IsNumber()` |
| `feedback` | `string` | Yes | `IsString(), IsOptional()` |

#### `AttendanceRosterItemDto` 
- **Defined in**: `modules\attendance\dto\attendance.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `studentId` | `string` | No | `IsString(), IsNotEmpty()` |
| `status` | `AttendanceStatus` | No | `IsEnum(AttendanceStatus)` |

#### `MarkLectureAttendanceDto` 
- **Defined in**: `modules\attendance\dto\attendance.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `lectureId` | `string` | No | `IsString(), IsNotEmpty()` |
| `roster` | `AttendanceRosterItemDto[]` | No | `IsArray()` |

#### `SendOtpDto` 
- **Defined in**: `modules\auth\dto\auth-expansion.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `VerifyOtpDto` 
- **Defined in**: `modules\auth\dto\auth-expansion.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `GoogleAuthDto` 
- **Defined in**: `modules\auth\dto\auth-expansion.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `LinkGoogleDto` 
- **Defined in**: `modules\auth\dto\auth-expansion.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `LoginDto` 
- **Defined in**: `modules\auth\dto\login.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `RegisterDto` 
- **Defined in**: `modules\auth\dto\login.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `RegisterInstitutionDto` 
- **Defined in**: `modules\auth\dto\registration.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `RegisterFacultyDto` 
- **Defined in**: `modules\auth\dto\registration.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `RegisterStudentDto` 
- **Defined in**: `modules\auth\dto\registration.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CreateCourseDocumentDto` 
- **Defined in**: `modules\documents\dto\documents.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `title` | `string` | No | `IsString(), IsNotEmpty()` |
| `description` | `string` | Yes | `IsString(), IsOptional()` |
| `fileUrl` | `string` | No | `IsString(), IsNotEmpty()` |
| `storageKey` | `string` | Yes | `IsString(), IsOptional()` |
| `fileType` | `DocumentFileType` | Yes | `IsEnum(DocumentFileType), IsOptional()` |
| `fileSize` | `number` | Yes | `IsInt(), IsOptional()` |
| `courseId` | `string` | No | `IsString(), IsNotEmpty()` |
| `departmentId` | `string` | Yes | `IsString(), IsOptional()` |
| `academicLevelId` | `string` | Yes | `IsString(), IsOptional()` |
| `academicYearId` | `string` | Yes | `IsString(), IsOptional()` |

#### `ApproveFacultyDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `RejectFacultyDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UpdateFacultyAssignmentsDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `TransferStudentDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UpdateStudentStatusDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `EnrollStudentCoursesDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CreateCourseDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UpdateCourseDto` 
- **Defined in**: `modules\institution-admin\dto\institution-admin.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UploadDocumentDto` 
- **Defined in**: `modules\knowledge-base\dto\knowledge-base.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `SemanticSearchDto` 
- **Defined in**: `modules\knowledge-base\dto\knowledge-base.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `AnalyzeLearningIdentityDto` 
- **Defined in**: `modules\learning-identity\dto\learning-identity.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CheckInDto` 
- **Defined in**: `modules\lecture\dto\lecture.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `HeartbeatDto` 
- **Defined in**: `modules\lecture\dto\lecture.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `CreateLectureDto` 
- **Defined in**: `modules\lecture\dto\lecture.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UploadRecordingDto` 
- **Defined in**: `modules\lecture\dto\lecture.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `ScheduleTimeSlotDto` 
- **Defined in**: `modules\lecture\dto\schedule-generation.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `dayOfWeek` | `string` | No | `IsString(), IsNotEmpty()` |
| `startTime` | `string` | No | `IsString(), IsNotEmpty()` |
| `endTime` | `string` | No | `IsString(), IsNotEmpty()` |

#### `GenerateScheduleDto` 
- **Defined in**: `modules\lecture\dto\schedule-generation.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `academicYearId` | `string` | Yes | `IsString(), IsOptional()` |
| `departmentId` | `string` | Yes | `IsString(), IsOptional()` |
| `academicLevelId` | `string` | Yes | `IsString(), IsOptional()` |

#### `BatchCreateLecturesDto` 
- **Defined in**: `modules\lecture\dto\schedule-generation.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `title` | `string` | No | `IsArray()` |
| `courseId` | `string` | No | `-` |
| `facultyId` | `string` | No | `-` |
| `facultyName` | `string` | No | `-` |
| `type` | `'IN_PERSON' | 'ONLINE'` | No | `-` |
| `startTime` | `string` | No | `-` |
| `endTime` | `string` | No | `-` |
| `locationName` | `string` | Yes | `-` |
| `meetingUrl` | `string` | Yes | `-` |
| `departmentId` | `string` | Yes | `-` |
| `academicLevelId` | `string` | Yes | `-` |
| `academicYearId` | `string` | Yes | `-` |

#### `UpdateLectureStatusDto` 
- **Defined in**: `modules\lecture\dto\schedule-generation.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `status` | `'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'` | No | `IsString(), IsNotEmpty()` |

#### `UpdateMeetingDto` 
- **Defined in**: `modules\lecture\dto\schedule-generation.dto.ts`
| Field | Type | Optional | Validation Decorators |
| :--- | :--- | :---: | :--- |
| `meetingUrl` | `string` | No | `IsString(), IsNotEmpty()` |
| `meetingProvider` | `'CUSTOM' | 'ZOOM' | 'TEAMS' | 'MEET'` | Yes | `IsString(), IsOptional()` |

#### `GenerateCohortReportDto` 
- **Defined in**: `modules\reports\dto\cohort-report.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

#### `UpdateProfileDto` 
- **Defined in**: `modules\users\dto\update-profile.dto.ts`
- *No direct fields declared (inherits base class or empty body)*

---

### 11.4 Core API Request & Response Contracts

#### 1. Authentication: Login (`POST /auth/login`)
**Request Body**:
```json
{
  "email": "dean@jeasr.edu",
  "password": "Password123!",
  "institutionSlug": "jeasr-main-campus"
}
```
**Response (200 OK)**:
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "usr_adm_101",
    "email": "dean@jeasr.edu",
    "name": "Prof. Dr. Ahmed Mansour",
    "role": "ADMIN",
    "institutionId": "inst_jeasr_001",
    "departmentId": null,
    "academicLevelId": null,
    "status": "ACTIVE"
  }
}
```

#### 2. Central Scheduling: Auto-Generate Timetable (`POST /lectures/generate-schedule`)
**Request Body**:
```json
{
  "academicYearId": "ay_2025_2026",
  "departmentId": "dept_cs_101",
  "startDate": "2026-10-01T08:00:00.000Z",
  "endDate": "2027-01-31T16:00:00.000Z",
  "dailyTimeSlots": [
    { "startTime": "08:30", "endTime": "10:00" },
    { "startTime": "10:15", "endTime": "11:45" },
    { "startTime": "12:00", "endTime": "13:30" }
  ],
  "availableRooms": ["Hall A-101", "Lab B-204", "Auditorium C"]
}
```
**Response (200 OK)**:
```json
{
  "success": true,
  "totalLecturesScheduled": 42,
  "conflictsDetected": 0,
  "lectures": [
    {
      "id": "lec_gen_01",
      "courseId": "crs_algo_301",
      "facultyId": "usr_prof_201",
      "startTime": "2026-10-01T08:30:00.000Z",
      "endTime": "2026-10-01T10:00:00.000Z",
      "room": "Hall A-101",
      "type": "IN_PERSON",
      "status": "SCHEDULED"
    }
  ]
}
```

#### 3. Faculty Dashboard: Course Details (`GET /faculty/courses/:id/details`)
**Response (200 OK)**:
```json
{
  "course": {
    "id": "crs_algo_301",
    "code": "CS301",
    "name": "Design & Analysis of Algorithms",
    "creditHours": 3,
    "department": { "id": "dept_cs_101", "name": "Computer Science" },
    "academicLevel": { "id": "lvl_yr_3", "name": "Year 3" }
  },
  "stats": {
    "enrolledStudentsCount": 85,
    "completedLecturesCount": 12,
    "averageAttendanceRate": 88.5,
    "pendingAssessmentsCount": 1
  },
  "lectures": [
    {
      "id": "lec_01",
      "title": "Divide & Conquer Algorithms",
      "startTime": "2026-09-08T09:00:00.000Z",
      "endTime": "2026-09-08T11:00:00.000Z",
      "status": "COMPLETED",
      "attendanceCount": 79
    }
  ],
  "assessments": [
    {
      "id": "asm_01",
      "title": "Dynamic Programming Problem Set",
      "maxScore": 20,
      "dueDate": "2026-09-18T23:59:00.000Z",
      "submissionsCount": 68
    }
  ],
  "documents": [
    {
      "id": "doc_01",
      "title": "Course Syllabus Fall 2026",
      "fileType": "PDF",
      "fileUrl": "https://storage.jeasr.edu/syllabus_cs301.pdf"
    }
  ]
}
```

#### 4. Feature 8: Analyze Individual Learning Identity (`POST /learning-identity/analyze`)
**Response (200 OK)**:
```json
{
  "studentId": "usr_std_501",
  "analyzedAt": "2026-09-10T21:17:36.000Z",
  "metrics": {
    "gpa": 3.75,
    "attendanceRate": 92.4,
    "totalSubmissions": 14,
    "gradedSubmissions": 12
  },
  "identity": {
    "strengths": [
      "High mathematical aptitude in algorithm design",
      "Consistent on-time assignment delivery (98%)"
    ],
    "areasForImprovement": [
      "Attendance in early morning online lectures",
      "Database normalization theory comprehension"
    ],
    "learningPatterns": [
      "Performs best in practical project-based evaluations",
      "Active engagement in asynchronous lecture recordings"
    ],
    "actionableRecommendations": [
      "Review Lecture 4 recording on 3NF database design",
      "Participate in weekly peer algorithm coding sprints"
    ]
  },
  "snapshotId": "lis_snap_88291"
}
```


---

## 12. Authentication

### 12.1 Authentication Architecture & Lifecycles
JEASR implements a stateless, token-based authentication system utilizing industry-standard JSON Web Tokens (JWT) signed with HMAC-SHA256 (`HS256`). 

```mermaid
sequenceDiagram
    autonumber
    participant Client as Flutter Client
    participant Controller as AuthController (/auth/login)
    participant Service as AuthService
    participant Hasher as bcryptjs
    participant DB as PostgreSQL (User Table)
    participant JWT as NestJS JwtService
    participant Keyring as Flutter Secure Storage

    Client->>Controller: POST /auth/login { email, password, institutionSlug }
    Controller->>Service: login(dto)
    Service->>DB: Find institution by slug
    DB-->>Service: Return Institution Record
    Service->>DB: Find user by email & institutionId
    DB-->>Service: Return User Record (with password hash)
    Service->>Hasher: bcryptjs.compare(password, user.passwordHash)
    Hasher-->>Service: Valid (true)
    Service->>JWT: sign({ sub: user.id, email: user.email, role: user.role, institutionId })
    JWT-->>Service: Return Signed JWT Bearer Token
    Service-->>Controller: Return { accessToken, user }
    Controller-->>Client: HTTP 200 OK
    Client->>Keyring: Write token into hardware-encrypted storage
```

### 12.2 Cryptographic Token Specifications
- **Algorithm**: `HS256` (HMAC using SHA-256)
- **Secret Management**: Loaded strictly from server environment variable `JWT_SECRET`. Never exposed to client bundles.
- **Default Lifespan**: 7 days (`7d`).
- **Standard Token Payload Claims**:
  ```json
  {
    "sub": "usr_998124_uuid",
    "email": "student@jeasr.edu",
    "role": "STUDENT",
    "institutionId": "inst_alpha_101",
    "iat": 1757548800,
    "exp": 1758153600
  }
  ```

### 12.3 Multi-Channel Authentication Flows
1. **Password Authentication**:
   - Passwords hashed using `bcryptjs` with a cost factor of `10` salt rounds.
   - Plaintext passwords never logged, saved, or exposed.
2. **Email Verification OTP**:
   - Endpoint: `POST /auth/email/send-otp` generates a cryptographically random 6-digit numeric passcode.
   - Time-to-Live: Strict 10-minute expiration window cached in memory/database.
   - Dispatch: Sent through the configured Resend provider (`RESEND_API_KEY`, `RESEND_PROVIDER_ACCOUNT_ID`, `RESEND_FROM`, `RESEND_TIMEOUT_MS`); no SMTP fallback is configured.
   - Verification: `POST /auth/email/verify-otp` verifies matching code before email activation.
3. **Google OAuth 2.0 Social Login**:
   - Endpoint: `POST /auth/google`.
   - Protocol: Mobile client uses Google Sign-In SDK to acquire a cryptographically signed Google `idToken`.
   - Server-Side Verification: `AuthService` validates the token against Google Identity servers using official `google-auth-library`. If valid, retrieves verified email, links or provisions user account, and issues JEASR JWT.

---

## 13. Authorization / RBAC

### 13.1 Role Hierarchy & Guard Execution Chain
JEASR enforces a multi-tier authorization pipeline on every incoming request:

```text
Incoming HTTP Request
       │
       ▼
TenancyMiddleware (Injects tenant context into AsyncLocalStorage)
       │
       ▼
JwtAuthGuard (Validates Bearer token signature, expiration, and payload)
       │
       ▼
RolesGuard (Validates @Roles(...) decorator against user.role)
       │
       ▼
AiAssistantPrivacyGuard (Guarantees student AI interactions are private)
       │
       ▼
Controller Handler Execution
```

### 13.2 Privacy Isolation: `AiAssistantPrivacyGuard`
A cornerstone of JEASR's ethical data architecture is the **Least Privilege Student Privacy Guard**. Even within the same university tenant:
- **STUDENT** users can access their own AI conversational sessions and generate Learning Identity snapshots.
- **FACULTY** members attempting to read student AI conversations receive `403 Forbidden`.
- **INSTITUTION ADMINS** attempting to query student AI prompts receive `403 Forbidden`.

This rule is verified by automated Jest unit tests (`multi-tenancy-isolation.spec.ts`).

---

## 14. Multi-Tenant Architecture

### 14.1 Architectural Strategy: Shared Database, Isolated Schemas
JEASR adopts the **Shared Database, Discriminator Column Architecture** enhanced with **Thread-Safe Context Isolation**:
- Every institutional table contains a mandatory `institutionId` foreign key referencing `Institution.id`.
- A single PostgreSQL instance serves multiple educational institutions while guaranteeing 100% operational segregation.

### 14.2 The Tenancy Pipeline Components

```mermaid
graph TD
    Req["Incoming HTTP Request<br/>(Header: Authorization Bearer ...)"] --> MW["TenancyMiddleware"]
    MW -->|Extract institutionId from JWT| Context["TenantContextService<br/>(Node.js AsyncLocalStorage)"]
    Context --> Route["NestJS Controller & Service Layer"]
    Route --> Ext["createTenantPrismaClient<br/>(Prisma $extends Query Hook)"]
    Ext -->|Auto-Injects WHERE institutionId = context| SQL["PostgreSQL Parameterized Query"]
```

1. **`TenancyMiddleware` (`core/tenancy/tenancy.middleware.ts`)**:
   - Intercepts all incoming HTTP requests.
   - Decodes the JWT Bearer token without trusting user input.
   - Extracts `decoded.institutionId` and passes execution to `TenantContextService.runWithTenant(...)`.
2. **`TenantContextService` (`core/tenancy/tenant-context.service.ts`)**:
   - Leverages Node.js core `AsyncLocalStorage<TenantStore>` to maintain institutional context across all asynchronous micro-tasks in the execution thread.
3. **`tenant.extension.ts` (`core/tenancy/tenant.extension.ts`)**:
   - Uses Prisma Client v6 `$extends` API to intercept all model operations:
     - `findMany`, `findFirst`, `findUnique`, `count`, `updateMany`, `deleteMany`: Automatically appends `where: { institutionId: tenantId }`.
     - `create`: Automatically populates `data: { institutionId: tenantId }`.
4. **Startup Tenancy Assertion (`validateSchemaTenancy`)**:
   - Evaluates the Prisma DMMF at application boot time.
   - Throws a fatal application error if any developer creates a database model without an `institutionId` field (exempting only the root `Institution` table).

---

## 15. Database Architecture

### 15.1 Relational & Vector Storage Specifications
- **RDBMS Engine**: PostgreSQL 16
- **Vector Database Extension**: `pgvector`
- **Vector Indexing**: 384-dimensional dense vector embeddings stored in `DocumentChunk` model.
- **Connection Pooling**: Managed via Prisma Client connection pooling with configurable pool size.

### 15.2 Indexing & Performance Strategy
1. **Tenant Composite Indexes**:
   - `@@unique([institutionId, code])` on `Department`, `AcademicLevel`, `Course`.
   - `@@unique([institutionId, email])` on `User`.
2. **Scheduling Conflict Indexes**:
   - `@@index([institutionId, facultyId, startTime, endTime])` on `Lecture`.
   - `@@index([institutionId, room, startTime, endTime])` on `Lecture`.
3. **Vector Similarity Queries**:
   - Distance metric: Cosine similarity (`1 - cosine_distance`).

---

## 16. Database Models

### 16.1 Complete Prisma Models Inventory (23 Models)

#### 1. `Institution` (Root Tenant Entity)
- **Purpose**: Represents a distinct university or academic institution.
- **Fields (29)**: `id`, `slug` (unique), `name`, `legalName`, `country`, `city`, `logoUrl`, `primaryColor`, `accentColor`, `domain`, `websiteUrl`, `contactEmail`, `contactPhone`, `isActive`, `createdAt`, `updatedAt`, plus 13 relational arrays.

#### 2. `AcademicYear`
- **Purpose**: Academic calendar cycles (e.g. 2025/2026).
- **Fields (14)**: `id`, `name`, `code`, `startDate`, `endDate`, `isCurrent`, `institutionId`, `createdAt`, `updatedAt`.
- **Relations**: Belongs to `Institution`, has many `AcademicLevel`, `Course`, `Lecture`.

#### 3. `Department`
- **Purpose**: Colleges and academic departments (e.g. Computer Science).
- **Fields (13)**: `id`, `name`, `code`, `description`, `headOfDepartment`, `institutionId`, `createdAt`, `updatedAt`.
- **Relations**: Belongs to `Institution`, has many `AcademicLevel`, `Course`, `User`, `FacultyDepartment`.

#### 4. `AcademicLevel`
- **Purpose**: Study years or academic terms (e.g. Level 1, Year 3).
- **Fields (14)**: `id`, `name`, `code`, `levelNumber`, `departmentId`, `academicYearId`, `institutionId`, `createdAt`, `updatedAt`.
- **Relations**: Belongs to `Department`, `AcademicYear`, `Institution`. Has many `User` (students), `Course`.

#### 5. `User`
- **Purpose**: Centralized actor table representing Students, Faculty, and Administrators.
- **Fields (33)**: `id`, `email`, `passwordHash`, `name`, `phone`, `avatarUrl`, `role` (`Role`), `status` (`UserStatus`), `googleId`, `studentIdNumber`, `departmentId`, `academicLevelId`, `institutionId`, `lastLoginAt`, `createdAt`, `updatedAt`, plus 17 relational collections.

#### 6. `Course`
- **Purpose**: Academic subjects/courses offered by departments.
- **Fields (21)**: `id`, `name`, `code`, `creditHours`, `description`, `syllabus`, `departmentId`, `academicLevelId`, `academicYearId`, `institutionId`, `createdAt`, `updatedAt`.
- **Relations**: Has many `Enrollment`, `FacultyCourse`, `Lecture`, `Assessment`, `CourseDocument`.

#### 7. `FacultyDepartment`
- **Purpose**: Many-to-many junction assigning faculty members to academic departments.
- **Fields (8)**: `id`, `facultyId`, `departmentId`, `institutionId`, `isPrimary`, `assignedAt`.

#### 8. `FacultyAcademicLevel`
- **Purpose**: Many-to-many junction assigning faculty members to academic levels.
- **Fields (8)**: `id`, `facultyId`, `academicLevelId`, `institutionId`, `assignedAt`.

#### 9. `FacultyCourse`
- **Purpose**: Course assignment junction specifying instructional responsibility.
- **Fields (8)**: `id`, `facultyId`, `courseId`, `institutionId`, `roleInCourse`, `assignedAt`.

#### 10. `FacultyJoinRequest`
- **Purpose**: Tracks faculty onboarding applications pending administrative approval.
- **Fields (14)**: `id`, `facultyId`, `institutionId`, `status` (`JoinRequestStatus`), `requestedDepartmentId`, `notes`, `reviewedBy`, `reviewedAt`, `createdAt`.

#### 11. `Enrollment`
- **Purpose**: Student course enrollment record.
- **Fields (9)**: `id`, `studentId`, `courseId`, `institutionId`, `status`, `enrolledAt`.

#### 12. `AttendanceRecord`
- **Purpose**: Verified student attendance log for scheduled lectures.
- **Fields (14)**: `id`, `lectureId`, `studentId`, `institutionId`, `status` (`AttendanceStatus`), `verificationMethod`, `verifiedAt`, `networkSsid`, `latitude`, `longitude`.

#### 13. `Grade`
- **Purpose**: Official graded marks, quizzes, midterm, and final exam records.
- **Fields (16)**: `id`, `studentId`, `courseId`, `institutionId`, `type` (`GradeType`), `score`, `maxScore`, `weight`, `feedback`, `gradedBy`, `gradedAt`.

#### 14. `Assessment`
- **Purpose**: Assignments, quizzes, homework, and term projects.
- **Fields (19)**: `id`, `courseId`, `title`, `description`, `type` (`GradeType`), `maxScore`, `dueDate`, `allowLateSubmissions`, `fileUrl`, `institutionId`, `createdBy`, `createdAt`.

#### 15. `Submission`
- **Purpose**: Student assignment submissions and faculty evaluation results.
- **Fields (14)**: `id`, `assessmentId`, `studentId`, `institutionId`, `content`, `fileUrl`, `score`, `feedback`, `status` (`SubmissionStatus`), `submittedAt`, `gradedAt`.

#### 16. `Lecture`
- **Purpose**: Scheduled lecture sessions, timetable slots, and dynamic check-in keys.
- **Fields (32)**: `id`, `courseId`, `facultyId`, `institutionId`, `title`, `startTime`, `endTime`, `room`, `type` (`LectureType`), `status` (`LectureStatus`), `meetingUrl`, `meetingProvider`, `recordingUrl`, `activeOtp`, `otpExpiresAt`, `qrSeed`.

#### 17. `LectureEngagement`
- **Purpose**: Telemetry tracking student engagement during live online lectures.
- **Fields (11)**: `id`, `lectureId`, `studentId`, `institutionId`, `totalHeartbeats`, `lastHeartbeatAt`, `engagementScore`.

#### 18. `CourseDocument`
- **Purpose**: Instructional materials, syllabus documents, lecture slides.
- **Fields (22)**: `id`, `courseId`, `title`, `fileName`, `fileUrl`, `fileType` (`DocumentFileType`), `fileSize`, `uploadedBy`, `institutionId`, `createdAt`.

#### 19. `KnowledgeDocument`
- **Purpose**: Institutional regulatory and accreditation documents ingested into the RAG vector store.
- **Fields (11)**: `id`, `title`, `fileName`, `fileType`, `fileSize`, `uploadedBy`, `institutionId`, `createdAt`.

#### 20. `DocumentChunk`
- **Purpose**: 500-character overlapping chunks of knowledge documents with 384D dense vector embeddings.
- **Fields (10)**: `id`, `documentId`, `chunkIndex`, `content`, `tokenCount`, `embedding` (`Unsupported("vector(384)")`), `institutionId`.

#### 21. `ChatSession`
- **Purpose**: Conversational threads between a student and the AI academic assistant.
- **Fields (9)**: `id`, `studentId`, `title`, `institutionId`, `createdAt`, `updatedAt`.

#### 22. `ChatMessage`
- **Purpose**: Individual messages within a conversational AI session.
- **Fields (9)**: `id`, `sessionId`, `sender` (`USER` / `ASSISTANT`), `content`, `sources`, `institutionId`, `createdAt`.

#### 23. `LearningIdentitySnapshot`
- **Purpose**: Feature 8 historical snapshots of student strengths, weaknesses, and recommendations.
- **Fields (12)**: `id`, `studentId`, `institutionId`, `gpaAtSnapshot`, `attendanceRateAtSnapshot`, `strengths`, `areasForImprovement`, `learningPatterns`, `actionableRecommendations`, `createdAt`.

---

### 16.2 Complete Enums Inventory (11 Enums)
1. **`Role`**: `STUDENT`, `FACULTY`, `ADMIN`
2. **`UserStatus`**: `ACTIVE`, `PENDING_APPROVAL`, `INACTIVE`
3. **`JoinRequestStatus`**: `PENDING`, `APPROVED`, `REJECTED`
4. **`AttendanceStatus`**: `PRESENT`, `ABSENT`, `LATE`, `EXCUSED`
5. **`LectureType`**: `IN_PERSON`, `ONLINE`
6. **`LectureStatus`**: `SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`
7. **`MeetingProvider`**: `CUSTOM`, `ZOOM`, `TEAMS`, `MEET`
8. **`RecordingProvider`**: `LOCAL_STORAGE`, `CUSTOM`, `EXTERNAL`
9. **`DocumentFileType`**: `PDF`, `DOCX`, `PPTX`, `MP4`, `OTHER`
10. **`GradeType`**: `EXAM`, `QUIZ`, `ASSIGNMENT`, `PROJECT`
11. **`SubmissionStatus`**: `SUBMITTED`, `GRADED`, `LATE`

### 16.3 Entity-Relationship Diagram (ERD)
```mermaid
erDiagram
    Institution ||--o{ User : "contains"
    Institution ||--o{ Department : "manages"
    Institution ||--o{ AcademicYear : "schedules"
    Institution ||--o{ Course : "offers"
    Institution ||--o{ KnowledgeDocument : "indexes"

    Department ||--o{ AcademicLevel : "contains"
    Department ||--o{ Course : "owns"
    Department ||--o{ User : "enrolls"

    User ||--o{ Enrollment : "participates"
    User ||--o{ AttendanceRecord : "logs"
    User ||--o{ Grade : "receives"
    User ||--o{ Submission : "submits"
    User ||--o{ ChatSession : "chats"
    User ||--o{ LearningIdentitySnapshot : "owns"

    Course ||--o{ Lecture : "schedules"
    Course ||--o{ Assessment : "evaluates"
    Course ||--o{ CourseDocument : "includes"

    Assessment ||--o{ Submission : "collects"
    Lecture ||--o{ AttendanceRecord : "records"
    Lecture ||--o{ LectureEngagement : "tracks"

    KnowledgeDocument ||--o{ DocumentChunk : "splits_into"
    ChatSession ||--o{ ChatMessage : "contains"
```


---

## 17. AI Architecture

### 17.1 Exclusive AI Gateway: OmniRoute
JEASR connects to artificial intelligence services exclusively through an enterprise gateway proxy known as **OmniRoute**:
- **Gateway Endpoint**: `https://ai-gateway.jeasr.internal/v1` (Configurable via `AI_GATEWAY_URL`).
- **Target Model Identifiers**: `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, and `OMNIROUTE_MODEL_LEARNING_IDENTITY` select one upstream model for each task.

### 17.2 Absolute Zero-Fallback Policy
A non-negotiable architectural invariant of JEASR is the **Zero-Fallback Rule**:
- **No Third-Party Fallbacks**: If OmniRoute or the configured OmniRoute model encounters rate-limits, gateway downtime, or network failures, the backend is strictly prohibited from failing over to alternative models (such as DeepSeek, GPT-4o, Claude, or generic "auto" aliases).
- **Graceful Deterministic Degradation**: In the event of an AI failure, services like `LearningIdentityService` and `ReportsService` immediately catch the exception, log the diagnostic context, and return authoritative, verified database statistics with flag `isAvailable: false` rather than hallucinating unstructured narratives.

```mermaid
sequenceDiagram
    autonumber
    participant Student as Student App
    participant Nest as NestJS Backend
    participant DB as PostgreSQL (True Records)
    participant GW as OmniRoute AI Gateway
    participant Model as configured model

    Student->>Nest: POST /learning-identity/analyze
    Nest->>DB: Fetch exact GPA, Attendance records, Submissions
    DB-->>Nest: Return Authoritative Student Data
    Nest->>Nest: Construct Sanitized Grounded Prompt
    alt OmniRoute Gateway Healthy
        Nest->>GW: POST /v1/chat/completions (model: configured for this task)
        GW->>Model: Forward Inference Request
        Model-->>GW: Return Structured JSON Insights
        GW-->>Nest: 200 OK
        Nest->>DB: Save LearningIdentitySnapshot
        Nest-->>Student: Return Complete AI Learning Identity
    else Gateway Timeout / Failure (Graceful Fallback)
        Nest->>GW: POST /v1/chat/completions
        GW-->>Nest: 503 / Network Error
        Note over Nest: ABSOLUTE ZERO FALLBACK<br/>No alternative LLMs contacted
        Nest-->>Student: Return Exact DB Metrics (isAvailable: false)
    end
```

---

## 18. RAG / Knowledge Base

### 18.1 Pipeline Overview
JEASR implements a multi-tenant **Retrieval-Augmented Generation (RAG)** pipeline designed to ground student AI queries in accredited university bylaws, course syllabi, and administrative regulations.

```text
Uploaded Document (.pdf, .docx, .pptx)
       │
       ▼
Text Extraction Engine
       │
       ▼
Sliding Window Chunking (~500 chars with 50-char overlap)
       │
       ▼
Dense Vector Generator (384-dimensional dense vectors)
       │
       ▼
PostgreSQL pgvector (DocumentChunk table with cosine index)
       │
       ▼
Semantic Query Search (Cosine Similarity dot-product)
       │
       ▼
Prompt Injection into the configured model context
```

### 18.2 Ingestion & Vector Search Specifications
1. **Document Upload**: `POST /knowledge-base/upload` accepts PDF, DOCX, and PPTX documents.
2. **Text Chunking**: `KnowledgeBaseService.chunkText()` partitions documents into 500-character segments with a 50-character sliding overlap.
3. **Embedding Model**: Generates 384-dimensional dense semantic vectors representing token semantics.
4. **Vector Distance & Similarity**: Computed via cosine similarity normalized to a `0 - 100` scale.
5. **Top-K Retrieval**: Queries retrieve the top 4 most relevant text chunks (`topK: 4`) strictly scoped to the active `institutionId`.

---

## 19. Feature Documentation

### 19.1 Feature 1 — Multi-Role Onboarding & Authentication
- **Status**: `IMPLEMENTED`
- **Frontend**: `StudentRegistrationScreen`, `FacultyRegistrationScreen`, `InstitutionRegistrationScreen`.
- **Backend**: `AuthModule` (`AuthController`, `AuthService`).
- **Database**: `User`, `Institution`, `FacultyJoinRequest`.
- **Key Behavior**: 
  - Institution registration is an atomic transaction creating the `Institution` and its primary `ADMIN` user.
  - Faculty registration creates a user in `PENDING_APPROVAL` status and generates a `FacultyJoinRequest`.
  - Student registration verifies department and academic level existence before active creation.

### 19.2 Feature 2 — Central Scheduling & Automated Conflict Solver
- **Status**: `IMPLEMENTED`
- **Frontend**: `AdminCentralSchedulingScreen`.
- **Backend**: `LectureModule` (`POST /lectures/generate-schedule`, `POST /lectures/batch`).
- **Database**: `Lecture`, `Course`, `AcademicYear`.
- **Key Behavior**: Evaluates available room inventories and faculty schedules to prevent time-slot and physical room collisions across university departments.

### 19.3 Feature 3 — Verifiable Lecture Attendance (Dynamic QR, OTP & Heartbeat)
- **Status**: `IMPLEMENTED`
- **Frontend**: `FacultyLecturesScreen` (QR & passcode generator), `LecturesScreen` (student check-in).
- **Backend**: `LectureModule` (`GET /lectures/:id/qr-code`, `GET /lectures/:id/passcode`, `POST /lectures/:id/check-in`, `POST /lectures/:id/heartbeat`).
- **Database**: `AttendanceRecord`, `LectureEngagement`.
- **Key Behavior**:
  - In-person lectures rotate dynamic QR tokens every 60 seconds with fallback 6-digit short-lived passcodes.
  - Mobile client sends campus Wi-Fi SSID to guarantee physical campus proximity.
  - Online lectures accept 60-second periodic heartbeat pings tracking active student engagement.

### 19.4 Feature 4 — Faculty Instructional Workspace (Phase B, C, D)
- **Status**: `IMPLEMENTED`
- **Frontend**: `FacultyHomeDashboardScreen`, `FacultyMyCoursesScreen`, `FacultyCourseDetailsScreen`, `FacultyScheduleScreen`, `FacultyAssignmentsScreen`, `FacultyAssignmentDetailsScreen`.
- **Backend**: `FacultyModule` (`faculty-dashboard.controller.ts`), `AssessmentsModule` (`assessments.controller.ts`).
- **Database**: `FacultyCourse`, `Course`, `Assessment`, `Submission`, `Grade`.
- **Key Behavior**: Faculty view assigned courses, inspect enrolled students, schedule weekly timetables, publish assignments, review submissions, and record grades.

### 19.5 Feature 5 — Feature 8: Individual Learning Identity
- **Status**: `IMPLEMENTED`
- **Frontend**: `LearningIdentityScreen`.
- **Backend**: `LearningIdentityModule` (`POST /learning-identity/analyze`, `GET /learning-identity/history`).
- **Database**: `LearningIdentitySnapshot`, `Grade`, `AttendanceRecord`.
- **AI Models**: The model configured for each job through its required environment variable.
- **Key Behavior**: Evaluates student attendance records, quiz grades, and assignment deliverables to synthesize an objective profile of academic strengths, areas for growth, and actionable recommendations.

### 19.6 Feature 6 — Feature 7: One-Click Cohort Status Report (PDF)
- **Status**: `IMPLEMENTED`
- **Frontend**: `CohortStatusReportScreen`.
- **Backend**: `ReportsModule` (`POST /reports/cohort-status`).
- **Database**: `Department`, `AcademicLevel`, `Grade`, `AttendanceRecord`.
- **Key Behavior**: Generates an institution-wide executive summary for a selected academic department and year level. Compiles GPA distributions, attendance averages, and teaching hours into a localized Arabic RTL PDF ready for instant printing or sharing.

---

## 20. Design System

### 20.1 Design Philosophy & Component Tokens
JEASR utilizes a unified, high-contrast design system located in `apps/mobile/lib/packages/design_system/`:
- **Scaffolding (`JeasrAppShell`)**: Encapsulates the top AppBar, adaptive role-isolated Drawer navigation, safe-area padding, and unified logout modals.
- **Buttons (`JeasrButton`)**: Standardized 12px rounded corner action buttons supporting loading spinners, left/right icons, and primary vs. secondary outlined styles.
- **Containers (`JeasrCard`)**: Clean surface cards featuring subtle borders (`#CBD5E1` light / `#475569` dark) and 0-2dp elevations for modern aesthetic legibility.
- **Badges & Metrics**: Standardized visual indicators for attendance percentages, GPA badges, and status labels (`ACTIVE`, `PENDING`, `GRADED`).


---

## 21. Colors

### 21.1 Verified Color Palette Matrix
Extracted directly from `apps/mobile/lib/packages/design_system/app_colors.dart`:

| Token Name | Hex Code | Color Swatch & Preview | Semantic Role & Context |
| :--- | :---: | :---: | :--- |
| **`deepMidnightBlue`** | `#011627` | 🟦 | Primary brand color, high-contrast light mode text |
| **`burgundy`** | `#800020` | 🟥 | Official JEASR academic bridge burgundy, primary button fill |
| **`warmGold`** | `#D4AF37` | 🟨 | Prestige academic highlight, student & institution accent |
| **`warmGoldAccent`** | `#E6C200` | 🟨 | Vibrant gold accent for active badges and notifications |
| **`electricViolet`** | `#7C3AED` | 🟪 | High-tech accent, faculty role indicator, dark mode button |
| **`lightBackground`** | `#F8FAFC` | ⬜ | Slate 50 ultra-light canvas background |
| **`lightSurface`** | `#FFFFFF` | ⬜ | Pure white surface card and modal background |
| **`lightTextPrimary`** | `#011627` | ⬛ | Deep midnight blue for sharp heading and body contrast |
| **`lightTextSecondary`**|`#334155` | ⬛ | Slate 700 for subtitles, descriptions, and labels |
| **`lightTextMuted`** | `#64748B` | ⬜ | Slate 500 for secondary timestamps and metadata |
| **`lightBorder`** | `#CBD5E1` | ⬜ | Slate 300 subtle divider and card border |
| **`lightInputFill`** | `#F8FAFC` | ⬜ | Slate 50 background fill for text inputs |
| **`darkBackground`** | `#0F172A` | ⬛ | Slate 900 dark mode canvas background |
| **`darkSurface`** | `#1E293B` | ⬛ | Slate 800 dark mode elevated container surface |
| **`darkTextPrimary`** | `#F8FAFC` | ⬜ | Slate 50 crisp white text for dark mode |
| **`darkTextSecondary`**|`#CBD5E1` | ⬜ | Slate 300 secondary text for dark mode |
| **`darkTextMuted`** | `#94A3B8` | ⬜ | Slate 400 muted text for dark mode |
| **`darkBorder`** | `#475569` | ⬛ | Slate 600 dark mode container borders |
| **`darkInputFill`** | `#0F172A` | ⬛ | Slate 900 input field background |
| **`successGreen`** | `#10B981` | 🟩 | Semantic indicator for present attendance and high GPA |
| **`warningOrange`** | `#F59E0B` | 🟧 | Semantic indicator for pending reviews and late submissions|
| **`errorRed`** | `#EF4444` | 🟥 | Semantic indicator for absent status and rejected requests |
| **`errorRedDark`** | `#DC2626` | 🟥 | High-contrast error banner text and delete confirmations |

---

## 22. Typography

### 22.1 Font Hierarchy & Typographic Specs
Extracted directly from `apps/mobile/lib/packages/design_system/app_typography.dart`:

- **Primary Font Family**: `Cairo` (Google Fonts / Native Arabic & Latin support).
- **Secondary Fallback**: System Sans-Serif / Roboto.

| Style Token | Size | Weight | Line Height | Color (Light / Dark) | Typical Usage |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **`displayLarge`** | 28px | Bold (`700`) | 1.3 | `#011627` / `#F8FAFC` | Top-level dashboard hero titles |
| **`headlineMedium`**| 22px | Bold (`700`) | 1.3 | `#011627` / `#F8FAFC` | Section headers & modal titles |
| **`titleLarge`** | 18px | Bold (`700`) | 1.4 | `#011627` / `#F8FAFC` | Card headlines & course titles |
| **`titleMedium`** | 16px | SemiBold (`600`)| 1.4 | `#011627` / `#F8FAFC` | Form field labels & list item titles |
| **`bodyMedium`** | 14px | Normal (`400`) | 1.5 | `#011627` / `#CBD5E1` | Standard body text & descriptions |
| **`bodySmall`** | 12px | Normal (`400`) | 1.5 | `#64748B` / `#94A3B8` | Timestamps, metadata, footnotes |
| **`labelButton`** | 14px | Bold (`700`) | 1.0 | `#FFFFFF` / `#FFFFFF` | Primary & secondary button text |

---

## 23. RTL / Localization

### 23.1 Right-to-Left (RTL) First Architecture
JEASR is architected natively for Right-to-Left (RTL) language directionality:
- **Default System Locale**: Arabic (`ar` / `ar_SA`).
- **Supported Locales**: Arabic (`ar`) and English (`en`).
- **Directionality Engine**: Uses Flutter's `Directionality` widget integrated into `JeasrAppShell`.
- **String Localization System**: `AppStrings` (`core/l10n/app_localizations.dart`) providing complete bilingual string dictionaries for buttons, error messages, and table headers.
- **Dynamic Locale Switching**: Managed via `localeProvider` in settings without requiring an application restart.

---

## 24. Security Architecture

### 24.1 Comprehensive Threat Model & Defense Matrix

| Security Layer | Implementation Mechanism | Threat Mitigated | Status |
| :--- | :--- | :--- | :---: |
| **Multi-Tenancy** | `AsyncLocalStorage` + Prisma Query Hook | Cross-tenant data leaks (BOLA / IDOR) | `IMPLEMENTED` |
| **Authentication**| Signed JWT Bearer tokens (`HS256`, 7d) | Session hijacking, unauthorized requests | `IMPLEMENTED` |
| **Credentials** | `bcryptjs` with 10 salt rounds | Plaintext credential harvesting | `IMPLEMENTED` |
| **Client Storage**| `EncryptedSharedPreferences` & Keychain | Local device token extraction | `IMPLEMENTED` |
| **Authorization** | `RolesGuard` + Custom `@Roles` Decorator | Privilege escalation (e.g. Student -> Admin)| `IMPLEMENTED` |
| **Privacy Isolation**| `AiAssistantPrivacyGuard` | Staff surveillance of student AI prompts | `IMPLEMENTED` |
| **Input Hygiene** | `ValidationPipe` + `class-validator` | NoSQL/SQL injection, parameter tampering | `IMPLEMENTED` |
| **SQL Injection** | Parameterized Prisma ORM Queries | SQL Injection vulnerabilities | `IMPLEMENTED` |
| **AI Prompt Safety**| Zero-fallback server-side proxy | Client prompt injection, token quota abuse | `IMPLEMENTED` |
| **Attendance Fraud**| 60s rotating QR + 6-digit OTP + Wi-Fi | Remote attendance spoofing | `IMPLEMENTED` |

---

## 25. Testing

### 25.1 Test Suite Status Summary
All test suites across backend and mobile have been executed and verified live against the codebase:

```text
============================================================
JEASR VERIFIED TEST EXECUTION RESULTS (2026-11-29)
============================================================
Backend Unit & Security Suites (Jest):
  Test Suites: 46 passed, 10 skipped, 56 total
  Tests:       414 passed, 37 skipped, 451 total
  Exit code:   0
  Log:         jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-npm-test.log

Mobile Unit & Navigation Suites (Flutter test):
  All 64 tests passed
  Exit code: 0
  Log:       jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-flutter-test-full.log

Flutter Static Analysis (flutter analyze):
  No issues found (17.2s)
  Log:       jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-phase-flutter-analyze.log
  Log: jeasr-deploy-preflight-20261129T173614Z-6f5c1ca3-flutter-analyze.log
============================================================
```

### 25.2 Automated Test Catalog
| Test File | Test Suite Name | Tests Count | Status | Description |
| :--- | :--- | :---: | :---: | :--- |
| `apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts` | Multi-Tenancy Isolation & Security | 14 | `PASSED` | Asserts tenant query scoping, schema validation, and privacy guards |
| `apps/backend/test/app.e2e-spec.ts` | AppController (e2e) | 1 | `PASSED` | Verifies root health check endpoint |
| `apps/mobile/test/faculty_navigation_test.dart` | Faculty Navigation & Role Isolation | 13 | `PASSED` | Verifies faculty routes, drawer isolation, and details stack |
| `apps/mobile/test/navigation_rules_test.dart` | Mandatory Navigation Rules | 6 | `PASSED` | Verifies GoRouter deep-linking, detail stack, and safe back |
| `apps/mobile/test/navigation_stack_test.dart` | Navigation Stack & SafeBack | 3 | `PASSED` | Verifies historical pop stack integrity |
| `apps/mobile/test/secure_storage_service_test.dart` | Secure Storage Service | 4 | `PASSED` | Verifies hardware keyring token encryption and clearing |
| `apps/mobile/test/widget_test.dart` | Jeasr App Smoke Test | 1 | `PASSED` | Smoke test for root app rendering |


---

## 26. Build Matrix

### 26.1 Multi-Platform Support Matrix

| Platform Target | Build Support | Runtime Verified | Host Prerequisite | Primary Use Case & Packaging |
| :--- | :---: | :---: | :--- | :--- |
| **Web (Chrome/Edge)** | Supported | Yes | Chrome / Edge Browser | Instant web portals for Admin, Faculty & Students |
| **Windows Desktop** | Supported | Yes | Visual Studio 2022 C++ | High-performance desktop cockpit for Admin & Faculty |
| **Android Mobile** | Supported | Yes | Android SDK & JDK 17 | Primary mobile app for Students & Faculty on campus |
| **iOS Mobile** | Supported | Yes | macOS & Xcode 15+ | Mobile app for iOS devices |
| **macOS Desktop** | Supported | Verified by Code | macOS & Xcode | Desktop workstation client for macOS users |
| **Linux Desktop** | Supported | Verified by Code | Clang, CMake, GTK+3 | Desktop workstation client for Linux environments |

---

## 27. Environment Variables

### 27.1 Exhaustive Variables Specification
JEASR configurations are governed by `apps/backend/.env` with a corresponding `apps/backend/.env.example` template. Secrets must never be checked into version control.

| Variable Name | Required? | Default / Example Format | Purpose & Used By | Security Classification |
| :--- | :---: | :--- | :--- | :--- |
| **`DATABASE_URL`** | **YES** | `postgresql://user:pass@127.0.0.1:5432/jeasr_db?schema=public` | Prisma ORM database connection | **Critical Secret** |
| **`JWT_SECRET`** | **YES** | `jeasr_super_secure_jwt_secret_key_2026` | Signing & verifying JWT auth tokens | **Critical Secret** |
| **`AI_GATEWAY_URL`** | **YES** | `https://ai-gateway.jeasr.internal/v1` | OmniRoute AI proxy endpoint | Internal Network URL |
| **`OMNIROUTE_API_KEY`** | **YES in production** | Bearer token supplied by the OmniRoute administrator | Required gateway authentication in production; optional only where the gateway explicitly disables auth | **Critical Secret** |
| **`OMNIROUTE_MODEL_ASSISTANT`** | **YES** | `google/gemini-3.5-flash-lite` | Student/faculty assistant model; no fallback | Public Configuration |
| **`OMNIROUTE_MODEL_REPORTS`** | **YES** | `google/gemini-3.8-flash` | Institution reports model; no fallback | Public Configuration |
| **`OMNIROUTE_MODEL_LEARNING_IDENTITY`** | **YES** | `google/gemini-3.8-flash` | Learning identity model; no fallback | Public Configuration |
| **`PORT`** | NO | `3000` | HTTP server port for NestJS backend | Public Configuration |
| **`RESEND_API_KEY`** | **YES** | Supplied through secret manager | Send-only Resend transactional email; no SMTP fallback | **Critical Secret** |
| **`RESEND_PROVIDER_ACCOUNT_ID`** | **YES** | `resend:v1:<environment>:<stable-id>` | Stable logical sending account identity | Public Configuration |
| **`RESEND_FROM`** | **YES** | `JEASR <onboarding@resend.dev>` for local tests only | Verified sender identity | Public Configuration |
| **`RESEND_TIMEOUT_MS`** | NO | `10000` (1000-60000) | Resend request timeout | Public Configuration |
| **`GOOGLE_CLIENT_ID`**| NO | `123456789-abc.apps.googleusercontent.com` | Server verification of Google OAuth tokens | Public Identifier |

---

## 28. Local Development Setup

### 28.1 Step-by-Step Onboarding Guide

#### 1. Prerequisites Installation
Ensure your workstation has the following installed:
- **Node.js**: v20.x or v26.x (`node -v` >= 20.0.0)
- **Flutter SDK**: v3.41+ with Dart 3.11+ (`flutter --version`)
- **PostgreSQL**: v16.x with the `pgvector` extension enabled.

#### 2. Repository Preparation
```bash
# Clone the repository
git clone https://github.com/your-org/jeasr.git
cd jeasr
```

#### 3. Backend Setup & Database Migration
```bash
# 1. Navigate to backend directory
cd apps/backend

# 2. Install dependencies
npm install

# 3. Configure environment
copy .env.example .env
# Edit .env with your local PostgreSQL credentials

# 4. Generate Prisma Client and push schema
npx prisma@6.4.0 generate
npx prisma@6.4.0 db push

# 5. Start backend development server
npm run start:dev
# Backend starts at http://127.0.0.1:3000
# Swagger API Docs available at http://127.0.0.1:3000/api
```

#### 4. Running Flutter Applications
```bash
# Navigate to mobile directory
cd ../mobile

# Install Flutter dependencies
flutter pub get

# 1. Run jeasr Student App
flutter run -t lib/main_student.dart -d chrome

# 2. Run jeasr Faculty App
flutter run -t lib/main_faculty.dart -d chrome

# 3. Run jeasr Institution Admin App
flutter run -t lib/main_institution.dart -d chrome
```

#### 5. Executing the Quality & Verification Suites
```bash
# 1. Run Backend Jest Tests (414 passed, 37 skipped in the 2026-11-29 run)
cd apps/backend
npm test

# 2. Run Mobile Tests (64 passed in the 2026-11-29 phase run)
cd ../mobile
flutter test

# 3. Run Flutter Code Analysis
flutter analyze
```

---

## 29. Deployment

### 29.1 Backend Containerization & Production Build
To produce an optimized production release of the NestJS backend:
```bash
cd apps/backend
npm run build
node dist/main.js
```

**Production Dockerfile**:
```dockerfile
FROM node:26-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma/
RUN npm ci
COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY package*.json ./
EXPOSE 3000
CMD ["node", "dist/main.js"]
```

### 29.2 Flutter Web & Mobile Compilation
```bash
cd apps/mobile

# Build optimized Web static assets
flutter build web -t lib/main_student.dart --release --output=build/web_student
flutter build web -t lib/main_faculty.dart --release --output=build/web_faculty
flutter build web -t lib/main_institution.dart --release --output=build/web_institution

# Build Android release APK
flutter build apk -t lib/main_student.dart --release
```

---

## 30. Known Issues

### 30.1 Operational & Toolchain Insights Table

| Issue Summary | Severity | Affected Platform | Current Status | Root Cause | Recommended Workaround / Permanent Fix |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **Web Sandbox Wi-Fi SSID Access** | Low | Web (Browsers) | Mitigated | Browsers prohibit access to physical network hardware SSIDs | System gracefully switches to 6-digit short-lived attendance passcodes |
| **Windows PowerShell Script Execution** | Low | Windows OS | Mitigated | Windows restricts `npm.ps1` by default security policy | Invoke `npm.cmd test` or configure `Set-ExecutionPolicy RemoteSigned` |
| **Flutter SDK Path with Spaces** | Low | Windows Native Build | Mitigated | C/C++ native asset compilers encounter spaces in path | Install Flutter in a path without spaces (e.g. `C:\src\flutter`) |
| **Student Self-Registration Legacy** | Medium | All Platforms | In Progress | Self-registration exposes student onboarding to approval delays | Transitioning to Institution-Driven Invite & Activation provisioning |


---

## 31. Current Implementation Status

### 31.1 Comprehensive Verification Status Matrix

| System / Subsystem | Status | Codebase Evidence | Remaining Work |
| :--- | :---: | :--- | :--- |
| **System Architecture** | **PASS** | Monorepo layout with 14 backend modules & 3 mobile app targets | Maintain decoupled modular boundaries |
| **Backend REST Core** | **PARTIAL** | 123 route decorators in 17 controllers (source scan); Swagger docs available after authorized build | Regenerate §11 API table; runtime endpoint verification |
| **Flutter Mobile & Web** | **PARTIAL** | 34 screens, 3 distinct app entry points, Riverpod state container | Release builds with HTTPS base URL; per-target branding |
| **Database & ORM** | **PARTIAL** | Prisma models, enums, PostgreSQL 16 + pgvector | Applied migration state and backup/restore rehearsal |
| **Multi-Tenancy** | **PARTIAL** | `AsyncLocalStorage` context + Prisma `$extends` auto-filtering | Runtime database/e2e verification |
| **Authentication** | **PARTIAL** | JWT Bearer, bcryptjs, Resend OTP delivery, Google OAuth | Runtime verification; admin/student privacy reconciliation |
| **Authorization / RBAC** | **PARTIAL** | `RolesGuard` + `AiAssistantPrivacyGuard` in source | Runtime route e2e; protected-file drift resolution |
| **AI Gateway Integration**| **PARTIAL** | OmniRoute uses per-job model configuration (zero fallback) | Live provider/model acceptance; cost/quota config |
| **RAG Knowledge Base** | **PARTIAL** | 500-char chunking, 384D dense vectors, cosine search | Native PDF parsing pipeline; runtime relevance verification |
| **Feature 7 (Cohort PDF)**| **PARTIAL** | Backend calculation engine + Flutter PDF viewer/share | Runtime PDF/font verification; AI output sanitization |
| **Feature 8 (Learning ID)**| **PARTIAL** | Historical snapshots, Strengths/Weaknesses analytics | Graceful `isAvailable:false` degradation contract pending |
| **Central Scheduling** | **PARTIAL** | Timetable solver, conflict matrix detection, batch create | No drag-and-drop implementation; saved slots must be verified |
| **Lecture Attendance** | **PARTIAL** | 60s dynamic QR, 6-digit OTP, heartbeat ping | Wi-Fi SSID is a non-proof hint; mobile QR camera scan absent |
| **Faculty Workspace** | **PARTIAL** | Course details, my courses, schedule, assignments & grading | Remove fabricated engagement defaults and false recording success |
| **Student Academics** | **PARTIAL** | Progress tracker, cumulative GPA calculation, lecture list | Assessment submit is local-only in mobile client |
| **Design System & Theme** | **PASS** | Unified AppColors, Cairo typography, JeasrAppShell, light/dark | None |
| **RTL Localization** | **PASS** | Native Arabic RTL directionality, bilingual AppStrings | PDF font runtime dependency must be bundled |
| **Hardware Keyring Storage**| **PASS** | `EncryptedSharedPreferences` on Android, Keychain on iOS | Native release verification pending |
| **Backend Automated Tests**| **PASS** | 46 suites passed / 10 skipped; 414 tests passed / 37 skipped (2026-11-29) | Expand DB/e2e suites |
| **Mobile Automated Tests** | **PASS** | 64 tests passed (2026-11-29 phase run) | Add release/e2e and device coverage |
| **Web Platform Target** | **NOT RE-VERIFIED** | Supported in source | Release build/HTTPS smoke needed |
| **Windows Desktop Target**| **NOT RE-VERIFIED** | Supported in source | Release build/HTTPS smoke needed |

---

## 32. Engineering Rules

### 32.1 The 16 Non-Negotiable Commandments
Every software engineer and automated agent contributing to JEASR must adhere strictly to these architectural commandments:

1. **Never bypass tenant isolation**: Every database query involving institutional data MUST enforce tenant scoping using `institutionId` derived strictly from JWT context.
2. **Never trust client-supplied institutionId**: Never accept an `institutionId` sent in request body, query parameters, or URL params to dictate database queries.
3. **Never trust studentId from STUDENT client**: Students can ONLY analyze, query, or view their own records extracted from `req.user.userId`.
4. **Never store JWT tokens in plaintext**: Tokens must be persisted exclusively using `flutter_secure_storage` (`EncryptedSharedPreferences` on Android, `Keychain` on iOS).
5. **Never create duplicate API clients**: All Flutter network communication MUST flow exclusively through `ApiClient` provided by `apiClientProvider`.
6. **Never duplicate authentication logic**: Authentication state must reside solely within `AuthProvider` / `AuthNotifier`.
7. **Never bypass existing RBAC guards**: Every endpoint must be guarded by `JwtAuthGuard` and `RolesGuard` unless explicitly intended as a public route.
8. **Never access database directly from Flutter**: Flutter clients communicate strictly with the NestJS REST API.
9. **Never introduce mock data into production workflows**: Database queries must retrieve real records. Demo fixtures belong strictly in isolated test suites.
10. **Always use the corresponding required per-job OmniRoute model variable (assistant, reports, or learning identity); never add fallback models.**
11. **Never add fallback LLM providers (Zero-Fallback Policy)**: In the event of AI gateway failure, return authoritative database statistics cleanly with `isAvailable: false`. No DeepSeek, GPT, Claude, or auto fallbacks.
12. **Never violate student AI privacy**: Student AI prompts and chat sessions are strictly private. `AiAssistantPrivacyGuard` must never be removed or weakened.
13. **Never alter design system tokens locally**: Colors, typography, and card styles must be consumed from `lib/packages/design_system/`.
14. **Preserve native Arabic RTL directionality**: All UI widgets, forms, tables, and PDF generators must preserve Right-to-Left formatting.
15. **Every new endpoint must have DTO validation**: Every body parameter must be represented by a class-validator DTO.
16. **Every new feature must include automated tests**: No pull request may be merged without passing Jest backend tests and Flutter widget/unit tests.

---

## 33. API Change Policy

### 33.1 The 13-Step Protocol for API Evolution
When introducing or modifying a backend API endpoint, developers must follow this strict sequence:

```text
1. Define / Update DTO Class in modules/<feature>/dto/
2. Decorate DTO fields with class-validator & Swagger decorators
3. Implement / Modify Controller handler in modules/<feature>/<name>.controller.ts
4. Apply @UseGuards(JwtAuthGuard, RolesGuard) and @Roles(...)
5. Validate Tenant Context flow through TenancyMiddleware & AsyncLocalStorage
6. Implement Business Service method in modules/<feature>/<name>.service.ts
7. Execute Database query via extended Prisma Client with automatic tenant scoping
8. Define explicit Return Type Interface & Swagger response schemas
9. Update Flutter ApiClient method in apps/mobile/lib/
10. Update / Create Riverpod StateNotifier & Provider
11. Bind State to Flutter Screen Widget
12. Add Automated Unit & Integration Tests (Jest & Flutter Test)
13. Update Master API Documentation in README.md
```

---

## 34. Feature-to-File Map

### 34.1 Complete Traceability Directory

#### 1. Individual Learning Identity (Feature 8)
- **Frontend Screen**: `apps/mobile/lib/features/student/presentation/learning_identity_screen.dart`
- **Frontend Provider**: `apps/mobile/lib/features/student/providers/student_status_provider.dart`
- **Backend Controller**: `apps/backend/src/modules/learning-identity/learning-identity.controller.ts`
- **Backend Service**: `apps/backend/src/modules/learning-identity/learning-identity.service.ts`
- **Database Model**: `LearningIdentitySnapshot` (`prisma/schema.prisma`)
- **Unit & Security Tests**: `apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts`

#### 2. One-Click Cohort Status Report (Feature 7)
- **Frontend Screen**: `apps/mobile/lib/features/admin/presentation/cohort_status_report_screen.dart`
- **Frontend PDF Service**: `apps/mobile/lib/features/admin/services/pdf_report_service.dart`
- **Backend Controller**: `apps/backend/src/modules/reports/reports.controller.ts`
- **Backend Service**: `apps/backend/src/modules/reports/reports.service.ts`
- **Database Models**: `Department`, `AcademicLevel`, `Grade`, `AttendanceRecord`
- **Unit Tests**: `apps/backend/src/core/tenancy/multi-tenancy-isolation.spec.ts`

#### 3. Central Lecture Scheduling & Conflict Solver
- **Frontend Screen**: `apps/mobile/lib/features/admin/presentation/admin_central_scheduling_screen.dart`
- **Backend Controller**: `apps/backend/src/modules/lecture/lecture.controller.ts`
- **Backend Service**: `apps/backend/src/modules/lecture/lecture.service.ts`
- **DTOs**: `CreateLectureDto`, `GenerateScheduleDto`, `BatchCreateLecturesDto`
- **Database Models**: `Lecture`, `Course`, `AcademicYear`

#### 4. Faculty Courses & Weekly Schedule
- **Frontend Screens**: `FacultyHomeDashboardScreen`, `FacultyMyCoursesScreen`, `FacultyCourseDetailsScreen`, `FacultyScheduleScreen`
- **Backend Controller**: `apps/backend/src/modules/faculty/faculty-dashboard.controller.ts`
- **Backend Service**: `apps/backend/src/modules/faculty/faculty-dashboard.service.ts`
- **Database Models**: `FacultyCourse`, `Course`, `Lecture`
- **Navigation Tests**: `apps/mobile/test/faculty_navigation_test.dart`

#### 5. Faculty Assignments & Grading Cockpit
- **Frontend Screens**: `FacultyAssignmentsScreen`, `FacultyAssignmentDetailsScreen`
- **Backend Controller**: `apps/backend/src/modules/assessments/assessments.controller.ts`
- **Backend Service**: `apps/backend/src/modules/assessments/assessments.service.ts`
- **DTOs**: `CreateAssessmentDto`, `SubmitAssessmentDto`, `GradeSubmissionDto`
- **Database Models**: `Assessment`, `Submission`, `Grade`
- **Navigation Tests**: `apps/mobile/test/faculty_navigation_test.dart`

#### 6. Verifiable Lecture Attendance
- **Frontend Screens**: `FacultyLecturesScreen`, `LecturesScreen`
- **Backend Controller**: `apps/backend/src/modules/lecture/lecture.controller.ts`, `AttendanceController`
- **Backend Service**: `apps/backend/src/modules/lecture/lecture.service.ts`, `AttendanceService`
- **Database Models**: `AttendanceRecord`, `LectureEngagement`

---

## 35. Future Work / Remaining Tasks

### 35.1 Strategic Engineering Roadmap
1. **Student Account Provisioning Transition (Priority 1)**:
   - Transition from legacy self-registration (`POST /auth/register/student`) to an **Institution-Driven Invite & Activation Model**:
     - Academic Affairs imports student rosters in bulk or provisions individual records.
     - Student account status initialized as `INVITED`.
     - Student receives an activation link or QR code, completes password setup, and transitions status to `ACTIVE`.
2. **Native Push Notifications (Priority 2)**:
   - Integrate Firebase Cloud Messaging (FCM) and Apple Push Notification service (APNs) for real-time lecture cancellations, assignment deadlines, and emergency campus alerts.
3. **Live WebSockets for Online Lecture Telemetry (Priority 3)**:
   - Upgrade HTTP heartbeat polling (`POST /lectures/:id/heartbeat`) to NestJS WebSocket Gateways for real-time participant engagement telemetry during live virtual lectures.
4. **Automated CI/CD Pipeline & Staging Deployment (Priority 4)**:
   - Configure GitHub Actions workflows for automated Jest tests, Flutter test suites, Docker image building, and multi-tenant database migration deployment.

---

## 36. Final Codebase Reality Summary

### 36.1 Architectural Certification
This technical document reflects the **exact, verified state of the JEASR repository** at `C:\jeasr_App\jeasr`:

- **Unified Monorepo**: Completely functional with decoupled NestJS 11 backend and Flutter 3.41 multi-target client.
- **Strict Role Isolation**: Three distinct application entry points (`main_student.dart`, `main_faculty.dart`, `main_institution.dart`) communicating through a single, secure API client.
- **API Inventory**: 123 route decorators across 17 controllers (source scan 2026-11-29); §11 historical table requires regeneration.
- **Enterprise Multi-Tenancy**: Built directly into Node.js `AsyncLocalStorage` and extended Prisma queries, preventing cross-tenant leakage at the ORM layer.
- **Deterministic AI Architecture**: Uses the explicitly configured model for each job through OmniRoute under an absolute zero-fallback policy with complete student privacy isolation.
- **Verified Static Test Baseline (2026-11-29)**: 414 Jest tests passed with 37 skipped (exit 0), 64 Flutter tests passed, and 0 analyzer issues. Runtime, DB-gated, and e2e suites remain separate unverified gates.

*Document Prepared By: Lead Software Architect & Technical Documentation Engineer*  
*Target Repository: C:\jeasr_App\jeasr*  
*Timestamp: September 2026*

---

## 37. Second remediation / production baseline

This section is additive. It records production-readiness requirements for the current working tree and does not replace earlier sections. The Phase 0 evidence map is in `docs/SECOND_REMEDIATION_MAP.md`; the static-check workflow is in `.github/workflows/ci.yml`. Neither was executed as part of this documentation workstream.

### 37.1 Application targets

The Flutter client is compiled as three separate user applications; no app may expose another role's screens or data.

```bash
cd apps/mobile
flutter run -t lib/main_student.dart -d chrome      # jeasr Student / جسر الطالب
flutter run -t lib/main_faculty.dart -d chrome      # jeasr Faculty / جسر عضو هيئة التدريس
flutter run -t lib/main_institution.dart -d chrome  # jeasr Institution / جسر إدارة المؤسسة
```

`lib/main.dart` remains a development-only multi-role switcher and is not a production target.

### 37.2 Required environment names (values deliberately omitted)

Configure these through the platform secret manager or an isolated local environment file; never commit values.

- **Core/runtime:** `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `BCRYPT_ROUNDS`
- **Crypto/audit:** `CREDENTIAL_EMAIL_ENCRYPTION_KEY`, `CREDENTIAL_EMAIL_JOB_RETENTION_DAYS`, `LOGIN_EVENT_HASH_SECRET`, `LOGIN_EVENT_RETENTION_MONTHS`, `ALLOW_SYSTEM_PRISMA`
- **HTTP/deployment:** `TRUST_PROXY_HOPS`, `CORS_ORIGINS`, `SWAGGER_ENABLED`
- **Auth/OTP/limits:** `SELF_REGISTRATION_ENABLED`, `OTP_TRUST_DAYS`, `TRUSTED_DEVICE_MAX`, `OTP_MAX_ATTEMPTS`, `OTP_MAX_RESENDS`, `OTP_RESEND_COOLDOWN_SECONDS`, `OTP_ACCOUNT_SENDS_PER_HOUR`, `OTP_IP_SENDS_PER_HOUR`, `LOGIN_IDENTITY_FAILURE_LIMIT`, `LOGIN_IP_FAILURE_LIMIT`, `LOGIN_WINDOW_MINUTES`, `LOGIN_MIN_RESPONSE_MS`, `CHANGE_PASSWORD_FAILURE_LIMIT`, `PLATFORM_MAX_STUDENT_QUOTA`, `PLATFORM_MAX_FACULTY_QUOTA`
- **Mail/OAuth:** `LOGIN_URL`, `RESEND_API_KEY`, `RESEND_PROVIDER_ACCOUNT_ID`, `RESEND_FROM`, `RESEND_TIMEOUT_MS`, `GOOGLE_CLIENT_ID`
- **AI/OmniRoute:** `AI_GATEWAY_URL`, `OMNIROUTE_API_KEY`, `OMNIROUTE_MODEL_ASSISTANT`, `OMNIROUTE_MODEL_REPORTS`, `OMNIROUTE_MODEL_LEARNING_IDENTITY`
- **Knowledge base/cost controls:** `MAX_UPLOAD_MB`, `MAX_EXTRACTED_CHARS`, `MAX_CHUNKS`, `STUDENT_SEARCH_RATE_LIMIT`, `STUDENT_SEARCH_RATE_WINDOW_MS`, `AI_INPUT_TOKEN_PRICE_USD_PER_MILLION`, `AI_OUTPUT_TOKEN_PRICE_USD_PER_MILLION`, `AI_AVG_INPUT_TOKENS_PER_QUESTION`, `AI_AVG_OUTPUT_TOKENS_PER_QUESTION`
- **Optional isolated test DB:** `TEST_DATABASE_URL` (DB-gated Jest suites skip when unset)

No fallback model identifiers may be supplied. Each OmniRoute job must use only its exact configured identifier.

### 37.3 Controlled Prisma commands

Run from `apps/backend`. `validate` and `generate` are local schema/client operations. `migrate deploy` changes database state and must be executed only against an explicitly isolated database by an authorized owner after review.

```bash
cd apps/backend
npx prisma@6.4.0 validate
npx prisma@6.4.0 generate
npx prisma@6.4.0 migrate deploy   # isolated DB only
```

CI does not supply `DATABASE_URL` or `TEST_DATABASE_URL` and performs no migration or database operation.

### 37.4 Proxy trust and HTTPS API requirement

- `TRUST_PROXY_HOPS=0` is the default: forwarded client-IP headers are ignored when the API is directly exposed.
- In production behind a trusted reverse proxy, set `TRUST_PROXY_HOPS` to the **exact** number of trusted hops. The proxy must sanitize `X-Forwarded-For` and related headers before forwarding; never trust client-supplied forwarding chains.
- The production API must be reached over HTTPS. Release Flutter targets require an HTTPS base URL supplied by the deployment owner. No production URL, token, credential, or device target is embedded in CI or this documentation.

### 37.5 Working tree versus HEAD

Critical security and production-baseline fixes currently live in the **working tree** on branch `feature/institution-account-flow` at HEAD `b7a94024ec72f8cb52cb1553d9f469ae6f36f0e3`. They are **not** in HEAD until separately reviewed and committed. No commit, push, reset, clean, checkout, restore, stash, rebase, merge, or history rewrite was performed by this documentation/CI workstream, and all pre-existing untracked artifacts were preserved.
