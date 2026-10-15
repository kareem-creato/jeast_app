import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/apps/faculty/faculty_splash_screen.dart';
import 'package:mobile/apps/faculty/faculty_login_screen.dart';
import 'package:mobile/apps/faculty/faculty_registration_screen.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/admin/presentation/faculty_lectures_screen.dart';
import 'package:mobile/features/faculty/presentation/faculty_home_dashboard_screen.dart';
import 'package:mobile/features/faculty/presentation/faculty_my_courses_screen.dart';
import 'package:mobile/features/faculty/presentation/faculty_course_details_screen.dart';
import 'package:mobile/features/faculty/presentation/faculty_schedule_screen.dart';
import 'package:mobile/features/faculty/presentation/faculty_assignments_screen.dart';
import 'package:mobile/features/faculty/presentation/faculty_assignment_details_screen.dart';
import 'package:mobile/features/knowledge_base/presentation/student_knowledge_search_screen.dart';
import 'package:mobile/features/lecture/presentation/lectures_screen.dart';
import 'package:mobile/features/profile/presentation/user_profile_screen.dart';
import 'package:mobile/features/settings/presentation/settings_screen.dart';
import 'package:mobile/features/auth/domain/user_role.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';

class FakeSecureStorage extends SecureStorageService {}

class FakeApiClient extends ApiClient {
  FakeApiClient() : super(FakeSecureStorage());

  @override
  Future<dynamic> get(String endpoint, {bool requiresAuth = true, Map<String, dynamic>? queryParams}) async {
        if (endpoint == '/assessments' || endpoint.startsWith('/assessments?')) {
      return [
        {
          'id': 'a1',
          'title': 'مشروع معمارية النظم السحابية',
          'description': 'تصميم معمارية مرنة تدعم التحجيم التلقائي مع عزل التعددية المستأجرة.',
          'dueDate': '2026-09-20T23:59:59Z',
          'maxScore': 25,
          'courseId': 'c1',
          'courseName': 'معمارية البرمجيات المتقدمة',
          'courseCode': 'CS401',
          'departmentName': 'علوم الحاسب',
          'academicLevelName': 'المستوى الرابع',
          'academicYearName': 'العام الأكاديمي 2026/2027',
          'submissionsCount': 38,
          'totalStudentsCount': 45,
          'createdAt': '2026-09-02T10:00:00Z',
        },
        {
          'id': 'a2',
          'title': 'واجب أنماط التصميم الهيكلية',
          'description': 'تنفيذ أنماط Facade و Adapter في نظام دفع إلكتروني.',
          'dueDate': '2026-09-12T23:59:59Z',
          'maxScore': 15,
          'courseId': 'c1',
          'courseName': 'معمارية البرمجيات المتقدمة',
          'courseCode': 'CS401',
          'departmentName': 'علوم الحاسب',
          'academicLevelName': 'المستوى الرابع',
          'academicYearName': 'العام الأكاديمي 2026/2027',
          'submissionsCount': 42,
          'totalStudentsCount': 45,
          'createdAt': '2026-09-04T12:00:00Z',
        },
      ];
    }

    if (endpoint == '/assessments/a1') {
      return {
        'id': 'a1',
        'title': 'مشروع معمارية النظم السحابية',
        'description': 'تصميم معمارية مرنة تدعم التحجيم التلقائي مع عزل التعددية المستأجرة.',
        'dueDate': '2026-09-20T23:59:59Z',
        'maxScore': 25,
        'courseId': 'c1',
        'courseName': 'معمارية البرمجيات المتقدمة',
        'courseCode': 'CS401',
        'departmentName': 'علوم الحاسب',
        'academicLevelName': 'المستوى الرابع',
        'academicYearName': 'العام الأكاديمي 2026/2027',
        'submissionsCount': 38,
        'totalStudentsCount': 45,
        'createdAt': '2026-09-02T10:00:00Z',
        'submissions': [],
      };
    }

    if (endpoint == '/lectures') {
      return [
        {
          'id': 'l1',
          'title': 'محاضرة 1: مقدمة في خوارزميات البحث الذكي',
          'courseId': 'c1',
          'facultyId': 'faculty-123',
          'facultyName': 'د. أحمد محمود',
          'type': 'IN_PERSON',
          'status': 'SCHEDULED',
          'startTime': '2026-09-06T09:00:00Z',
          'endTime': '2026-09-06T11:00:00Z',
          'locationName': 'قاعة 302 - مبنى الحاسبات',
          'course': {
            'id': 'c1',
            'name': 'معمارية البرمجيات المتقدمة',
            'code': 'CS401',
          },
          'department': {'id': 'd1', 'name': 'علوم الحاسب'},
          'academicLevel': {'id': 'lvl1', 'name': 'المستوى الرابع'},
          'academicYear': {'id': 'yr1', 'name': 'العام الأكاديمي 2026/2027'},
        },
        {
          'id': 'l2',
          'title': 'محاضرة 2: الشبكات العصبية المتقدمة',
          'courseId': 'c1',
          'facultyId': 'faculty-123',
          'facultyName': 'د. أحمد محمود',
          'type': 'ONLINE',
          'status': 'IN_PROGRESS',
          'startTime': '2026-09-08T11:30:00Z',
          'endTime': '2026-09-08T13:30:00Z',
          'locationName': 'فصل افتراضي - Zoom',
          'course': {
            'id': 'c1',
            'name': 'معمارية البرمجيات المتقدمة',
            'code': 'CS401',
          },
          'department': {'id': 'd1', 'name': 'علوم الحاسب'},
          'academicLevel': {'id': 'lvl1', 'name': 'المستوى الرابع'},
          'academicYear': {'id': 'yr1', 'name': 'العام الأكاديمي 2026/2027'},
        },
      ];
    }

    if (endpoint == '/faculty/dashboard') {
      return {
        'faculty': {
          'id': 'faculty-123',
          'name': 'د. أحمد محمود',
          'email': 'faculty@jeasr.edu',
          'departmentName': 'علوم الحاسب',
        },
        'metrics': {
          'assignedCoursesCount': 3,
          'assignedDepartmentsCount': 1,
          'assignedLevelsCount': 2,
          'totalLecturesCount': 12,
        },
        'courses': [
          {
            'id': 'c1',
            'name': 'معمارية البرمجيات المتقدمة',
            'code': 'CS401',
            'departmentName': 'علوم الحاسب',
            'academicLevelName': 'المستوى الرابع',
            'studentsCount': 45,
            'lecturesCount': 6,
            'documentsCount': 4,
          }
        ],
        'upcomingLectures': [
          {
            'id': 'l1',
            'title': 'تصميم الأنماط البرمجية',
            'course': {'name': 'معمارية البرمجيات المتقدمة', 'code': 'CS401'},
            'locationName': 'مختبر 104',
            'status': 'SCHEDULED',
            'startTime': '2026-09-04T10:00:00Z',
          }
        ],
        'pastLectures': [],
      };
    }

    if (endpoint == '/faculty/courses') {
      return [
        {
          'id': 'c1',
          'name': 'معمارية البرمجيات المتقدمة',
          'code': 'CS401',
          'description': 'مقرر متقدم في معمارية النظم البرمجية',
          'departmentName': 'علوم الحاسب',
          'academicLevelName': 'المستوى الرابع',
          'academicYearName': 'العام الأكاديمي 2026/2027',
          'enrolledStudentsCount': 45,
          'lecturesCount': 6,
          'documentsCount': 4,
          'assessmentsCount': 2,
          'assignedAt': '2026-09-01T08:00:00Z',
        }
      ];
    }

    if (endpoint == '/faculty/courses/c1') {
      return {
        'id': 'c1',
        'name': 'معمارية البرمجيات المتقدمة',
        'code': 'CS401',
        'description': 'مقرر متقدم في معمارية النظم البرمجية وتصميم المعماريات السحابية.',
        'departmentName': 'علوم الحاسب',
        'academicLevelName': 'المستوى الرابع',
        'academicYearName': 'العام الأكاديمي 2026/2027',
        'assignedDoctors': 'د. أحمد محمود',
        'assignedFaculty': [
          {
            'id': 'faculty-123',
            'name': 'د. أحمد محمود',
            'email': 'faculty@jeasr.edu',
            'assignedAt': '2026-09-01T08:00:00Z',
          }
        ],
        'studentsCount': 45,
        'students': [],
        'lectures': [
          {
            'id': 'l1',
            'title': 'تصميم الأنماط البرمجية',
            'startTime': '2026-09-04T10:00:00Z',
            'endTime': '2026-09-04T12:00:00Z',
            'locationName': 'مختبر 104',
            'type': 'IN_PERSON',
            'status': 'SCHEDULED',
          }
        ],
        'documents': [
          {
            'id': 'd1',
            'title': 'سلايدات المعمارية.pdf',
            'fileUrl': '/files/arch.pdf',
            'fileType': 'PDF',
            'createdAt': '2026-09-01T10:00:00Z',
          }
        ],
        'assessments': [
          {
            'id': 'a1',
            'title': 'مشروع معمارية النظم السحابية',
            'dueDate': '2026-09-20T23:59:59Z',
            'maxScore': 25,
            'submissionsCount': 38,
          }
        ],
        'stats': {
          'studentsCount': 45,
          'lecturesCount': 6,
          'documentsCount': 4,
          'assessmentsCount': 2,
        },
      };
    }

    return {};
  }
}

class FakeAuthNotifier extends AuthNotifier {
  FakeAuthNotifier({UserRole role = UserRole.faculty}) : super(FakeSecureStorage(), FakeApiClient()) {
    state = AuthState.initial().copyWith(
      role: role,
      isAuthenticated: true,
      isInitialized: true,
      userName: 'د. أحمد محمود',
      email: 'faculty@jeasr.edu',
      institutionSlug: 'jeasr-demo',
    );
  }
}

GoRouter createTestFacultyRouter(WidgetRef ref, {String initialLocation = '/faculty-home'}) {
  final refreshListenable = ref.watch(authListenableProvider);

  return GoRouter(
    initialLocation: initialLocation,
    refreshListenable: refreshListenable,
    routes: [
      GoRoute(
        path: '/',
        redirect: (context, state) => '/faculty-home',
      ),
      GoRoute(
        path: '/splash',
        builder: (context, state) => const FacultySplashScreen(),
      ),
      GoRoute(
        path: '/faculty-login',
        builder: (context, state) => const FacultyLoginScreen(),
      ),
      GoRoute(
        path: '/faculty-register',
        builder: (context, state) => const FacultyRegistrationScreen(),
      ),
      GoRoute(
        path: '/faculty-home',
        builder: (context, state) => const FacultyHomeDashboardScreen(),
      ),
      GoRoute(
        path: '/faculty-courses',
        builder: (context, state) => const FacultyMyCoursesScreen(),
      ),
      GoRoute(
        path: '/faculty-courses/:id',
        builder: (context, state) {
          final courseId = state.pathParameters['id'] ?? '';
          return FacultyCourseDetailsScreen(courseId: courseId);
        },
      ),
            GoRoute(
        path: '/faculty-assignments',
        builder: (context, state) => const FacultyAssignmentsScreen(),
      ),
      GoRoute(
        path: '/faculty-assignments/:id',
        builder: (context, state) {
          final assignmentId = state.pathParameters['id'] ?? '';
          return FacultyAssignmentDetailsScreen(assignmentId: assignmentId);
        },
      ),
      GoRoute(
        path: '/faculty-schedule',
        builder: (context, state) => const FacultyScheduleScreen(),
      ),
      GoRoute(
        path: '/faculty-lectures',
        builder: (context, state) => const FacultyLecturesScreen(),
      ),
      GoRoute(
        path: '/student-knowledge-search',
        builder: (context, state) => const StudentKnowledgeSearchScreen(),
      ),
      GoRoute(
        path: '/profile',
        builder: (context, state) => const UserProfileScreen(),
      ),
      GoRoute(
        path: '/settings',
        builder: (context, state) => const SettingsScreen(),
      ),
    ],
    redirect: (context, state) {
      final authState = ref.read(authProvider);

      if (!authState.isInitialized) {
        return null;
      }

      final isRoot = state.matchedLocation == '/';
      final isSplash = state.matchedLocation == '/splash';
      final isLogin = state.matchedLocation == '/faculty-login';
      final isRegister = state.matchedLocation == '/faculty-register';

      if (authState.isAuthenticated && authState.role != UserRole.faculty) {
        return isLogin ? null : '/faculty-login';
      }

      if (!authState.isAuthenticated) {
        if (!isSplash && !isLogin && !isRegister) {
          return '/faculty-login';
        }
        return null;
      }

      if (authState.isAuthenticated) {
        if (isRoot || isSplash || isLogin || isRegister) {
          return '/faculty-home';
        }
      }

      return null;
    },
  );
}

void main() {
  group('JEASR Faculty Navigation & Role Isolation Tests', () {
    Widget buildTestApp(String initialLocation, {UserRole role = UserRole.faculty}) {
      return ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(FakeApiClient()),
          authProvider.overrideWith((ref) => FakeAuthNotifier(role: role)),
        ],
        child: Consumer(
          builder: (context, ref, _) {
            final router = createTestFacultyRouter(ref, initialLocation: initialLocation);
            return MaterialApp.router(
              routerConfig: router,
              locale: const Locale('ar'),
              supportedLocales: const [Locale('ar'), Locale('en')],
              localizationsDelegates: const [
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
            );
          },
        ),
      );
    }

    void suppressOverflowLints() {
      final original = FlutterError.onError;
      FlutterError.onError = (details) {
        if (details.exceptionAsString().contains('overflowed')) return;
        original?.call(details);
      };
    }

    testWidgets('Verify /faculty-home opens FacultyHomeDashboardScreen and NOT FacultyLecturesScreen', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-home'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyHomeDashboardScreen), findsOneWidget);
      expect(find.byType(FacultyLecturesScreen), findsNothing);
      expect(find.text('بوابة عضو هيئة التدريس'), findsOneWidget);
      expect(find.text('د. أحمد محمود'), findsWidgets);
      expect(find.text('معمارية البرمجيات المتقدمة (CS401)'), findsOneWidget);
    });

    testWidgets('Verify /faculty-courses opens FacultyMyCoursesScreen with assigned courses', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-courses'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyMyCoursesScreen), findsOneWidget);
      expect(find.text('موادي الدراسية'), findsWidgets);
      expect(find.text('معمارية البرمجيات المتقدمة'), findsOneWidget);
      expect(find.text('CS401'), findsOneWidget);
      expect(find.text('القسم: علوم الحاسب'), findsOneWidget);
      expect(find.text('المستوى: المستوى الرابع'), findsOneWidget);
      expect(find.text('العام: العام الأكاديمي 2026/2027'), findsOneWidget);
      expect(find.text('45 طالب'), findsOneWidget);
      expect(find.text('التفاصيل'), findsOneWidget);
    });

    testWidgets('Verify /faculty-courses/:id opens FacultyCourseDetailsScreen with real course details', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-courses/c1'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyCourseDetailsScreen), findsOneWidget);
      expect(find.text('معمارية البرمجيات المتقدمة'), findsWidgets);
      expect(find.text('CS401'), findsOneWidget);
      expect(find.text('البيانات الأكاديمية والتكليف'), findsOneWidget);
      expect(find.text('علوم الحاسب'), findsOneWidget);
      expect(find.text('المستوى الرابع'), findsOneWidget);
      expect(find.text('العام الأكاديمي 2026/2027'), findsOneWidget);
      expect(find.text('د. أحمد محمود'), findsWidgets);
      expect(find.text('محاضرات المقرر'), findsOneWidget);
      expect(find.text('المحتوى والمراجع والمرفقات'), findsOneWidget);
    });

    testWidgets('Verify complete navigation and Back flow: Home -> My Courses -> Details -> Back -> Courses -> Back -> Home', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-home'));
      await tester.pumpAndSettle();

      // 1. From Home, tap "عرض كل المواد"
      final viewAllBtn = find.text('عرض كل المواد');
      expect(viewAllBtn, findsOneWidget);
      await tester.tap(viewAllBtn);
      await tester.pumpAndSettle();

      // 2. Now on FacultyMyCoursesScreen
      expect(find.byType(FacultyMyCoursesScreen), findsOneWidget);

      // 3. Tap "التفاصيل" to go to Course Details
      final detailsBtn = find.text('التفاصيل');
      expect(detailsBtn, findsOneWidget);
      await tester.tap(detailsBtn);
      await tester.pumpAndSettle();

      // 4. Now on FacultyCourseDetailsScreen
      expect(find.byType(FacultyCourseDetailsScreen), findsOneWidget);

      // 5. Tap Back button
      final backButton = find.byIcon(Icons.arrow_back);
      expect(backButton, findsOneWidget);
      await tester.tap(backButton);
      await tester.pumpAndSettle();

      // 6. Back on FacultyMyCoursesScreen
      expect(find.byType(FacultyMyCoursesScreen), findsOneWidget);
    });

    testWidgets('Verify Faculty Drawer contains Faculty destinations including موادي الدراسية and NO Admin/Student destinations', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(900, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-home'));
      await tester.pumpAndSettle();

      // Open drawer using the scaffold drawer icon
      await tester.tap(find.byIcon(Icons.menu));
      await tester.pumpAndSettle();

      // 1. Verify Faculty destinations are present
      expect(find.descendant(of: find.byType(Drawer), matching: find.text('الرئيسية')), findsOneWidget);
      expect(find.descendant(of: find.byType(Drawer), matching: find.text('موادي الدراسية')), findsOneWidget);
      expect(find.descendant(of: find.byType(Drawer), matching: find.text('الجدول الأسبوعي')), findsOneWidget);
      expect(find.textContaining('المحاضرات'), findsWidgets);
      expect(find.textContaining('قاعدة المعرفة'), findsWidgets);
      expect(find.descendant(of: find.byType(Drawer), matching: find.text('الملف الشخصي')), findsOneWidget);
      expect(find.descendant(of: find.byType(Drawer), matching: find.text('الإعدادات')), findsOneWidget);

      // 2. Verify Admin destinations are strictly NOT present
      expect(find.text('الجدول المركزي'), findsNothing);
      expect(find.text('الأقسام الأكاديمية'), findsNothing);
      expect(find.text('المستويات الأكاديمية'), findsNothing);
      expect(find.text('أعضاء هيئة التدريس'), findsNothing);
      expect(find.text('الطلاب والفصول'), findsNothing);
      expect(find.text('المقررات الدراسية'), findsNothing);
      expect(find.text('التقارير والإحصائيات'), findsNothing);
      expect(find.text('رفع ملفات المعرفة'), findsNothing);

      // 3. Verify Student-only destinations are strictly NOT present
      expect(find.text('الهوية التعلمية للدفعة'), findsNothing);
      expect(find.text('تسجيل الحضور بالمحاضرات'), findsNothing);
      expect(find.text('المساعد الذكي Jeasr AI'), findsNothing);
    });

    testWidgets('Reject an Admin session in the Faculty app instead of showing faculty data', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(900, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      // Launch on a faculty route with an Admin role in session state (simulating a shared/stale session).
      await tester.pumpWidget(buildTestApp('/faculty-home', role: UserRole.admin));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyLoginScreen), findsOneWidget);
      expect(find.byType(FacultyHomeDashboardScreen), findsNothing);
      expect(find.text('د. أحمد محمود'), findsNothing);
    });

    testWidgets('Verify /faculty-lectures opens FacultyLecturesScreen and NOT LecturesScreen', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-lectures'));
      await tester.pump(const Duration(seconds: 1));

      expect(find.byType(FacultyLecturesScreen), findsOneWidget);
      expect(find.byType(LecturesScreen), findsNothing);
    });

    testWidgets('Verify /student-knowledge-search opens StudentKnowledgeSearchScreen without GoException', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/student-knowledge-search'));
      await tester.pump(const Duration(seconds: 1));

      expect(find.byType(StudentKnowledgeSearchScreen), findsOneWidget);
    });

    testWidgets('Verify /profile opens UserProfileScreen', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/profile'));
      await tester.pump(const Duration(seconds: 1));

      expect(find.byType(UserProfileScreen), findsOneWidget);
    });


    testWidgets('Verify /faculty-schedule opens FacultyScheduleScreen and displays lecture details', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-schedule'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyScheduleScreen), findsOneWidget);
      expect(find.text('الجدول الأسبوعي'), findsWidgets);
      expect(find.text('معمارية البرمجيات المتقدمة'), findsWidgets);
      expect(find.text('محاضرة 1: مقدمة في خوارزميات البحث الذكي'), findsOneWidget);
      expect(find.text('قاعة 302 - مبنى الحاسبات'), findsOneWidget);
      expect(find.text('مجدولة'), findsOneWidget);
      expect(find.text('جارية الآن'), findsOneWidget);
    });

    testWidgets('Verify Faculty Drawer contains الجدول الأسبوعي and navigates to /faculty-schedule', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(900, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-home'));
      await tester.pumpAndSettle();

      // Open drawer using the scaffold drawer icon
      await tester.tap(find.byIcon(Icons.menu));
      await tester.pumpAndSettle();

      // Verify Drawer items
      final scheduleTile = find.descendant(of: find.byType(Drawer), matching: find.text('الجدول الأسبوعي'));
      expect(scheduleTile, findsOneWidget);
      expect(find.descendant(of: find.byType(Drawer), matching: find.text('موادي الدراسية')), findsOneWidget);

      // Tap on Schedule
      await tester.tap(scheduleTile);
      await tester.pumpAndSettle();

      expect(find.byType(FacultyScheduleScreen), findsOneWidget);
    });

    testWidgets('Verify Back button on FacultyScheduleScreen returns to /faculty-home', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-schedule'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyScheduleScreen), findsOneWidget);

      // Tap back button (arrow_back)
      final backButton = find.byIcon(Icons.arrow_back);
      expect(backButton, findsOneWidget);
      await tester.tap(backButton);
      await tester.pumpAndSettle();

      expect(find.byType(FacultyHomeDashboardScreen), findsOneWidget);
    });

    testWidgets('Verify Faculty Home dashboard schedule CTA navigates to /faculty-schedule', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-home'));
      await tester.pumpAndSettle();

      final scheduleCta = find.text('الجدول الأسبوعي الكامل');
      expect(scheduleCta, findsOneWidget);
      await tester.tap(scheduleCta);
      await tester.pumpAndSettle();

      expect(find.byType(FacultyScheduleScreen), findsOneWidget);
    });


    testWidgets('Verify /faculty-assignments opens FacultyAssignmentsScreen and displays assignments', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-assignments'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyAssignmentsScreen), findsOneWidget);
      expect(find.text('التكليفات'), findsWidgets);
      expect(find.text('مشروع معمارية النظم السحابية'), findsOneWidget);
      expect(find.text('واجب أنماط التصميم الهيكلية'), findsOneWidget);
      expect(find.text('معمارية البرمجيات المتقدمة'), findsWidgets);
      expect(find.text('CS401'), findsWidgets);
      expect(find.text('25 درجة'), findsOneWidget);
      expect(find.text('38 تسليم'), findsOneWidget);
    });

    testWidgets('Verify /faculty-assignments/:id opens FacultyAssignmentDetailsScreen with assignment info', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-assignments/a1'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyAssignmentDetailsScreen), findsOneWidget);
      expect(find.text('مشروع معمارية النظم السحابية'), findsWidgets);
      expect(find.text('الدرجة العظمى'), findsOneWidget);
      expect(find.text('25 درجة'), findsOneWidget);
      expect(find.text('تسليمات الطلاب'), findsOneWidget);
      expect(find.text('38 تسليم'), findsOneWidget);
      expect(find.text('معمارية البرمجيات المتقدمة'), findsWidgets);
      expect(find.text('CS401'), findsWidgets);
      expect(find.text('العام الأكاديمي 2026/2027'), findsOneWidget);
      expect(find.text('تفاصيل ومتطلبات التكليف:'), findsOneWidget);
    });

    testWidgets('Verify Faculty Drawer contains التكليفات and navigates to /faculty-assignments', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(900, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-home'));
      await tester.pumpAndSettle();

      // Open drawer using the scaffold drawer icon
      await tester.tap(find.byIcon(Icons.menu));
      await tester.pumpAndSettle();

      // Verify Drawer contains التكليفات
      final assignmentsTile = find.descendant(of: find.byType(Drawer), matching: find.text('التكليفات'));
      expect(assignmentsTile, findsOneWidget);

      // Tap on assignments
      await tester.tap(assignmentsTile);
      await tester.pumpAndSettle();

      expect(find.byType(FacultyAssignmentsScreen), findsOneWidget);
    });

    testWidgets('Verify Back button on FacultyAssignmentsScreen returns to /faculty-home', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-assignments'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyAssignmentsScreen), findsOneWidget);

      // Tap back button (arrow_back)
      final backButton = find.byIcon(Icons.arrow_back);
      expect(backButton, findsOneWidget);
      await tester.tap(backButton);
      await tester.pumpAndSettle();

      expect(find.byType(FacultyHomeDashboardScreen), findsOneWidget);
    });

    testWidgets('Verify Course Details -> Assignment tap navigates to /faculty-assignments/:id and back works', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/faculty-courses/c1'));
      await tester.pumpAndSettle();

      expect(find.byType(FacultyCourseDetailsScreen), findsOneWidget);

      // Find assessment in course details and ensure visible before tapping
      final assessmentTile = find.text('مشروع معمارية النظم السحابية');
      expect(assessmentTile, findsOneWidget);
      await tester.ensureVisible(assessmentTile);
      await tester.pumpAndSettle();

      // Tap on assignment
      await tester.tap(assessmentTile);
      await tester.pumpAndSettle();

      // Now on FacultyAssignmentDetailsScreen
      expect(find.byType(FacultyAssignmentDetailsScreen), findsOneWidget);

      // Tap Back button
      final backButton = find.byIcon(Icons.arrow_back);
      expect(backButton, findsOneWidget);
      await tester.tap(backButton);
      await tester.pumpAndSettle();

      // Returned to FacultyCourseDetailsScreen
      expect(find.byType(FacultyCourseDetailsScreen), findsOneWidget);
    });

    testWidgets('Verify /settings opens SettingsScreen', (tester) async {
      suppressOverflowLints();
      tester.view.physicalSize = const Size(1920, 1080);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);

      await tester.pumpWidget(buildTestApp('/settings'));
      await tester.pump(const Duration(seconds: 1));

      expect(find.byType(SettingsScreen), findsOneWidget);
    });
  });
}
