import 'package:go_router/go_router.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'student_splash_screen.dart';
import 'student_login_screen.dart';
import 'student_registration_screen.dart';
import '../../features/student/presentation/student_status_screen.dart';
import '../../features/student/presentation/learning_identity_screen.dart';
import '../../features/lecture/presentation/lectures_screen.dart';
import '../../features/knowledge_base/presentation/student_knowledge_search_screen.dart';
import '../../features/ai_assistant/presentation/ai_assistant_screen.dart';
import '../../features/profile/presentation/user_profile_screen.dart';
import '../../features/settings/presentation/settings_screen.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/presentation/change_password_screen.dart';
import '../../features/auth/presentation/login_otp_screen.dart';

final studentRouterStateProvider = Provider<GoRouter>((ref) {
  final refreshListenable = ref.watch(authListenableProvider);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refreshListenable,
    routes: [
      GoRoute(path: '/', redirect: (context, state) => '/student-home'),
      GoRoute(
        path: '/splash',
        builder: (context, state) => const StudentSplashScreen(),
      ),
      GoRoute(
        path: '/student-login',
        builder: (context, state) => const StudentLoginScreen(),
      ),
      GoRoute(
        path: '/student-register',
        builder: (context, state) => const StudentRegistrationScreen(),
      ),
      GoRoute(
        path: '/change-password',
        builder: (context, state) =>
            const ChangePasswordScreen(loginPath: '/student-login'),
      ),
      GoRoute(path: '/login-otp', builder: (context, state) => const LoginOtpScreen(rolePath: '/student-home')),
      GoRoute(
        path: '/student-home',
        builder: (context, state) => const StudentStatusScreen(),
      ),
      GoRoute(
        path: '/student-learning-identity',
        builder: (context, state) => const LearningIdentityScreen(),
      ),
      GoRoute(
        path: '/student-lectures',
        builder: (context, state) => const LecturesScreen(),
      ),
      GoRoute(
        path: '/student-knowledge-search',
        builder: (context, state) => const StudentKnowledgeSearchScreen(),
      ),
      GoRoute(
        path: '/student-ai-assistant',
        builder: (context, state) {
          final docTitle = state.uri.queryParameters['docTitle'];
          final contextText = state.uri.queryParameters['contextText'];
          return AiAssistantScreen(
            initialDocTitle: docTitle,
            initialContextText: contextText,
          );
        },
      ),
      GoRoute(
        path: '/ai-assistant',
        builder: (context, state) => AiAssistantScreen(
          initialDocTitle: state.uri.queryParameters['docTitle'],
          initialContextText: state.uri.queryParameters['contextText'],
          initialSourceChunkId: state.uri.queryParameters['sourceChunkId'],
          initialQuestion: state.uri.queryParameters['question'],
        ),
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
      final isLogin = state.matchedLocation == '/student-login';
      final isRegister = state.matchedLocation == '/student-register';

      if (authState.isAuthenticated && authState.role != UserRole.student) {
        return isLogin ? null : '/student-login';
      }

      if (authState.isAuthenticated && authState.mustChangePassword) {
        return state.matchedLocation == '/change-password'
            ? null
            : '/change-password';
      }

      if (authState.registrationOtpPending) {
        // Keep the registration dialog alive while the email OTP is pending.
        return isRegister ? null : '/student-register';
      }

      if (authState.otpPending) {
        return state.matchedLocation == '/login-otp' ? null : '/login-otp';
      }

      if (!authState.isAuthenticated) {
        if (!isSplash && !isLogin && !isRegister &&
            state.matchedLocation != '/login-otp') {
          return '/student-login';
        }
        return null;
      }

      if (authState.isAuthenticated) {
        if (isRoot || isSplash || isLogin || isRegister) {
          return '/student-home';
        }
      }

      return null;
    },
  );
});
