import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'institution_splash_screen.dart';
import 'institution_login_screen.dart';
import 'institution_registration_screen.dart';
import '../../features/admin/presentation/admin_central_scheduling_screen.dart';
import '../../features/admin/presentation/admin_department_management_screen.dart';
import '../../features/admin/presentation/admin_academic_levels_management_screen.dart';
import '../../features/admin/presentation/admin_faculty_management_screen.dart';
import '../../features/admin/presentation/admin_student_management_screen.dart';
import '../../features/admin/presentation/admin_course_management_screen.dart';
import '../../features/admin/presentation/cohort_status_report_screen.dart';
import '../../features/knowledge_base/presentation/admin_knowledge_upload_screen.dart';
import '../../features/institution/presentation/institution_screen.dart';
import '../../features/profile/presentation/user_profile_screen.dart';
import '../../features/settings/presentation/settings_screen.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/presentation/change_password_screen.dart';
import '../../features/auth/presentation/login_otp_screen.dart';
import '../../features/institution/presentation/institution_accounts_screen.dart';

final institutionRouterStateProvider = Provider<GoRouter>((ref) {
  final refreshListenable = ref.watch(authListenableProvider);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refreshListenable,
    routes: [
      GoRoute(path: '/', redirect: (context, state) => '/institution-home'),
      GoRoute(
        path: '/splash',
        builder: (context, state) => const InstitutionSplashScreen(),
      ),
      GoRoute(
        path: '/institution-login',
        builder: (context, state) => const InstitutionLoginScreen(),
      ),
      GoRoute(
        path: '/institution-register',
        builder: (context, state) => const InstitutionRegistrationScreen(),
      ),
      GoRoute(
        path: '/change-password',
        builder: (context, state) =>
            const ChangePasswordScreen(loginPath: '/institution-login'),
      ),
      GoRoute(path: '/login-otp', builder: (context, state) => const LoginOtpScreen(rolePath: '/institution-home')),
      GoRoute(
        path: '/institution-home',
        builder: (context, state) => const AdminCentralSchedulingScreen(),
      ),
      GoRoute(
        path: '/institution-accounts',
        builder: (context, state) => const InstitutionAccountsScreen(),
      ),
      GoRoute(
        path: '/central-scheduling',
        builder: (context, state) => const AdminCentralSchedulingScreen(),
      ),
      GoRoute(
        path: '/admin-departments',
        builder: (context, state) => const AdminDepartmentManagementScreen(),
      ),
      GoRoute(
        path: '/admin-levels',
        builder: (context, state) =>
            const AdminAcademicLevelsManagementScreen(),
      ),
      GoRoute(
        path: '/admin-faculty',
        builder: (context, state) => const AdminFacultyManagementScreen(),
      ),
      GoRoute(
        path: '/admin-students',
        builder: (context, state) => const AdminStudentManagementScreen(),
      ),
      GoRoute(
        path: '/admin-courses',
        builder: (context, state) => const AdminCourseManagementScreen(),
      ),
      GoRoute(
        path: '/cohort-report',
        builder: (context, state) => const CohortStatusReportScreen(),
      ),
      GoRoute(
        path: '/knowledge-upload',
        builder: (context, state) => const AdminKnowledgeUploadScreen(),
      ),
      GoRoute(
        path: '/institution-settings',
        builder: (context, state) => const InstitutionScreen(),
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
      final isLogin = state.matchedLocation == '/institution-login';
      final isRegister = state.matchedLocation == '/institution-register';

      if (authState.isAuthenticated && authState.role != UserRole.admin) {
        return isLogin ? null : '/institution-login';
      }

      if (authState.isAuthenticated && authState.mustChangePassword) {
        return state.matchedLocation == '/change-password'
            ? null
            : '/change-password';
      }

      if (authState.registrationOtpPending) {
        return isRegister ? null : '/institution-register';
      }

      if (authState.otpPending) {
        return state.matchedLocation == '/login-otp' ? null : '/login-otp';
      }

      if (!authState.isAuthenticated) {
        if (!isSplash && !isLogin && !isRegister && state.matchedLocation != '/login-otp') {
          return '/institution-login';
        }
        return null;
      }

      if (authState.isAuthenticated) {
        if (isRoot || isSplash || isLogin || isRegister) {
          return '/institution-home';
        }
      }

      return null;
    },
  );
});
