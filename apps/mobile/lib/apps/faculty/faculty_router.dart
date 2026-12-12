import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'faculty_splash_screen.dart';
import 'faculty_login_screen.dart';
import 'faculty_registration_screen.dart';
import 'faculty_application_status_screen.dart';
import '../../features/admin/presentation/faculty_lectures_screen.dart';
import '../../features/faculty/presentation/faculty_home_dashboard_screen.dart';
import '../../features/faculty/presentation/faculty_my_courses_screen.dart';
import '../../features/faculty/presentation/faculty_course_details_screen.dart';
import '../../features/faculty/presentation/faculty_schedule_screen.dart';
import '../../features/faculty/presentation/faculty_assignments_screen.dart';
import '../../features/faculty/presentation/faculty_assignment_details_screen.dart';
import '../../features/knowledge_base/presentation/student_knowledge_search_screen.dart';
import '../../features/profile/presentation/user_profile_screen.dart';
import '../../features/settings/presentation/settings_screen.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/presentation/change_password_screen.dart';
import '../../features/auth/presentation/login_otp_screen.dart';

final facultyRouterStateProvider = Provider<GoRouter>((ref) {
  final refreshListenable = ref.watch(authListenableProvider);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refreshListenable,
    routes: [
      GoRoute(path: '/', redirect: (context, state) => '/faculty-home'),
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
        builder: (context, state) => FacultyRegistrationScreen(
          reapplyMode: state.uri.queryParameters['mode'] == 'reapply',
        ),
      ),
      GoRoute(
        path: '/faculty-application-status',
        builder: (context, state) {
          final extra = state.extra is Map ? state.extra as Map : const {};
          return FacultyApplicationStatusScreen(
            institutionSlug: extra['institutionSlug']?.toString(),
            accountCode: extra['accountCode']?.toString(),
            password: extra['password']?.toString(),
          );
        },
      ),
      GoRoute(
        path: '/change-password',
        builder: (context, state) =>
            const ChangePasswordScreen(loginPath: '/faculty-login'),
      ),
      GoRoute(path: '/login-otp', builder: (context, state) => const LoginOtpScreen(rolePath: '/faculty-home')),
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
        path: '/faculty-schedule',
        builder: (context, state) => const FacultyScheduleScreen(),
      ),
      GoRoute(
        path: '/faculty-lectures',
        builder: (context, state) => const FacultyLecturesScreen(),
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
        path: '/faculty-knowledge-search',
        builder: (context, state) =>
            const StudentKnowledgeSearchScreen(facultyScope: true),
      ),
      // Legacy alias kept for existing deep links, but it must never call the
      // student-scoped endpoint from a faculty session.
      GoRoute(
        path: '/student-knowledge-search',
        builder: (context, state) =>
            const StudentKnowledgeSearchScreen(facultyScope: true),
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
      final isApplicationStatus =
          state.matchedLocation == '/faculty-application-status';

      if (authState.isAuthenticated && authState.role != UserRole.faculty) {
        return isLogin ? null : '/faculty-login';
      }

      if (authState.isAuthenticated && authState.mustChangePassword) {
        return state.matchedLocation == '/change-password'
            ? null
            : '/change-password';
      }

      if (authState.otpPending) return state.matchedLocation == '/login-otp' ? null : '/login-otp';

      if (!authState.isAuthenticated) {
        if (!isSplash &&
            !isLogin &&
            !isRegister &&
            !isApplicationStatus &&
            state.matchedLocation != '/login-otp') {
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
});
