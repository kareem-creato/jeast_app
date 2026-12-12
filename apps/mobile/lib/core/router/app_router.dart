import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/dashboard/presentation/dashboard_screen.dart';
import '../../features/institution/presentation/institution_screen.dart';
import '../../features/student/presentation/student_status_screen.dart';
import '../../features/lecture/presentation/lectures_screen.dart';
import '../../features/knowledge_base/presentation/student_knowledge_search_screen.dart';
import '../../features/knowledge_base/presentation/admin_knowledge_upload_screen.dart';
import '../../features/ai_assistant/presentation/ai_assistant_screen.dart';
import '../../features/admin/presentation/faculty_lectures_screen.dart';
import '../../features/admin/presentation/admin_central_scheduling_screen.dart';
import '../../features/admin/presentation/admin_course_management_screen.dart';
import '../../features/profile/presentation/user_profile_screen.dart';
import '../../features/settings/presentation/settings_screen.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/presentation/change_password_screen.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final refreshListenable = ref.watch(authListenableProvider);

  return GoRouter(
    initialLocation: '/',
    refreshListenable: refreshListenable,
    routes: [
      GoRoute(path: '/', builder: (context, state) => const LoginScreen()),
      GoRoute(
        path: '/change-password',
        builder: (context, state) => const ChangePasswordScreen(loginPath: '/'),
      ),
      GoRoute(
        path: '/dashboard',
        builder: (context, state) => const DashboardScreen(),
      ),
      GoRoute(
        path: '/institution-home',
        builder: (context, state) => const AdminCentralSchedulingScreen(),
      ),
      GoRoute(
        path: '/faculty-home',
        builder: (context, state) => const FacultyLecturesScreen(),
      ),
      GoRoute(
        path: '/student-home',
        builder: (context, state) => const StudentStatusScreen(),
      ),
      GoRoute(
        path: '/institution',
        builder: (context, state) => const InstitutionScreen(),
      ),
      GoRoute(
        path: '/student-status',
        builder: (context, state) => const StudentStatusScreen(),
      ),
      GoRoute(
        path: '/lectures',
        builder: (context, state) => const LecturesScreen(),
      ),
      GoRoute(
        path: '/knowledge-base',
        builder: (context, state) => const StudentKnowledgeSearchScreen(),
      ),
      GoRoute(
        path: '/knowledge-upload',
        builder: (context, state) => const AdminKnowledgeUploadScreen(),
      ),
      GoRoute(
        path: '/ai-assistant',
        builder: (context, state) {
          final docTitle = state.uri.queryParameters['docTitle'];
          final contextText = state.uri.queryParameters['contextText'];
          final sourceChunkId = state.uri.queryParameters['sourceChunkId'];
          final initialQuestion = state.uri.queryParameters['question'];
          return AiAssistantScreen(
            initialDocTitle: docTitle,
            initialContextText: contextText,
            initialSourceChunkId: sourceChunkId,
            initialQuestion: initialQuestion,
          );
        },
      ),
      GoRoute(
        path: '/faculty-lectures',
        builder: (context, state) => const FacultyLecturesScreen(),
      ),
      GoRoute(
        path: '/admin-scheduling',
        builder: (context, state) => const AdminCentralSchedulingScreen(),
      ),
      GoRoute(
        path: '/admin-courses',
        builder: (context, state) => const AdminCourseManagementScreen(),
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

      final loggingIn = state.matchedLocation == '/';
      final location = state.matchedLocation;

      // The legacy combined shell is dev-only, but if it is ever launched it
      // must not allow one role to open another role's screens.
      if (authState.isAuthenticated) {
        if ((location == '/student-home' || location == '/student-status') &&
            authState.role != UserRole.student) {
          return '/dashboard';
        }
        if ((location == '/faculty-home' || location == '/faculty-lectures') &&
            authState.role != UserRole.faculty) {
          return '/dashboard';
        }
        if (const {
          '/institution',
          '/institution-home',
          '/admin-scheduling',
          '/admin-courses',
          '/knowledge-upload',
        }.contains(location) &&
            authState.role != UserRole.admin) {
          return '/dashboard';
        }
      }

      if (authState.isAuthenticated && authState.mustChangePassword) {
        return state.matchedLocation == '/change-password'
            ? null
            : '/change-password';
      }

      if (!authState.isAuthenticated && !loggingIn) {
        return '/';
      }

      if (authState.isAuthenticated && loggingIn) {
        return '/dashboard';
      }

      return null;
    },
  );
});
