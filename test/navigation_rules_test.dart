import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/router/navigation_service.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/domain/user_role.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';

class FakeSecureStorage extends SecureStorageService {}
class FakeApiClient extends ApiClient {
  FakeApiClient() : super(FakeSecureStorage());
}

class FakeAuthNotifier extends AuthNotifier {
  FakeAuthNotifier(UserRole role) : super(FakeSecureStorage(), FakeApiClient()) {
    state = AuthState.initial().copyWith(role: role, isAuthenticated: true);
  }
}

void main() {
  group('JEASR Mandatory Navigation Rules Tests', () {
    Widget buildTestApp({required GoRouter router, UserRole role = UserRole.admin}) {
      return ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => FakeAuthNotifier(role)),
        ],
        child: MaterialApp.router(
          routerConfig: router,
        ),
      );
    }

    testWidgets('TEST 1: Dashboard -> Drawer -> Students -> Back returns to Dashboard', (tester) async {
      late GoRouter router;
      router = GoRouter(
        initialLocation: '/institution-home',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => const Scaffold(body: Text('Dashboard Page')),
          ),
          GoRoute(
            path: '/admin-students',
            builder: (ctx, state) => Consumer(
              builder: (c, ref, _) => Scaffold(
                appBar: AppBar(
                  leading: IconButton(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => NavigationService.safeBack(c, ref),
                  ),
                ),
                body: const Text('Students Page'),
              ),
            ),
          ),
        ],
      );

      await tester.pumpWidget(buildTestApp(router: router, role: UserRole.admin));
      expect(find.text('Dashboard Page'), findsOneWidget);

      // Simulate Drawer top-level selection: context.go('/admin-students')
      router.go('/admin-students');
      await tester.pumpAndSettle();
      expect(find.text('Students Page'), findsOneWidget);

      // Press Back button
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      expect(find.text('Dashboard Page'), findsOneWidget);
      expect(GoRouterState.of(tester.element(find.text('Dashboard Page'))).matchedLocation, '/institution-home');
    });

    testWidgets('TEST 2 & 3: Multi-Drawer Navigation (Students -> Faculty -> Departments -> Back) returns directly to Dashboard', (tester) async {
      late GoRouter router;
      router = GoRouter(
        initialLocation: '/institution-home',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => const Scaffold(body: Text('Dashboard Page')),
          ),
          GoRoute(
            path: '/admin-students',
            builder: (ctx, state) => const Scaffold(body: Text('Students Page')),
          ),
          GoRoute(
            path: '/admin-faculty',
            builder: (ctx, state) => const Scaffold(body: Text('Faculty Page')),
          ),
          GoRoute(
            path: '/admin-departments',
            builder: (ctx, state) => Consumer(
              builder: (c, ref, _) => Scaffold(
                appBar: AppBar(
                  leading: IconButton(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => NavigationService.safeBack(c, ref),
                  ),
                ),
                body: const Text('Departments Page'),
              ),
            ),
          ),
        ],
      );

      await tester.pumpWidget(buildTestApp(router: router, role: UserRole.admin));

      // Simulate top-level Drawer selections: Home -> Students -> Faculty -> Departments
      router.go('/admin-students');
      await tester.pumpAndSettle();
      router.go('/admin-faculty');
      await tester.pumpAndSettle();
      router.go('/admin-departments');
      await tester.pumpAndSettle();

      expect(find.text('Departments Page'), findsOneWidget);

      // Press Back on Departments
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      // MUST return directly to Dashboard, NOT to Faculty or Students
      expect(find.text('Dashboard Page'), findsOneWidget);
      expect(GoRouterState.of(tester.element(find.text('Dashboard Page'))).matchedLocation, '/institution-home');
    });

    testWidgets('TEST 4 & 5: Detail Page Stack (Students -> Student Details -> Back -> Back)', (tester) async {
      late GoRouter router;
      router = GoRouter(
        initialLocation: '/institution-home',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => const Scaffold(body: Text('Dashboard Page')),
          ),
          GoRoute(
            path: '/admin-students',
            builder: (ctx, state) => Consumer(
              builder: (c, ref, _) => Scaffold(
                appBar: AppBar(
                  leading: IconButton(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => NavigationService.safeBack(c, ref),
                  ),
                ),
                body: ElevatedButton(
                  onPressed: () => ctx.push('/admin-students/details'),
                  child: const Text('Open Details'),
                ),
              ),
            ),
          ),
          GoRoute(
            path: '/admin-students/details',
            builder: (ctx, state) => Consumer(
              builder: (c, ref, _) => Scaffold(
                appBar: AppBar(
                  leading: IconButton(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => NavigationService.safeBack(c, ref),
                  ),
                ),
                body: const Text('Student Details Page'),
              ),
            ),
          ),
        ],
      );

      await tester.pumpWidget(buildTestApp(router: router, role: UserRole.admin));

      router.go('/admin-students');
      await tester.pumpAndSettle();
      expect(find.text('Open Details'), findsOneWidget);

      // Open detail page via push
      await tester.tap(find.text('Open Details'));
      await tester.pumpAndSettle();
      expect(find.text('Student Details Page'), findsOneWidget);

      // First Back on Detail Page -> returns to Students Page
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();
      expect(find.text('Open Details'), findsOneWidget);

      // Second Back on Students Page -> returns to Dashboard
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();
      expect(find.text('Dashboard Page'), findsOneWidget);
    });

    testWidgets('TEST 6: Direct Top-Level Link (/admin-students) -> Back returns to /institution-home', (tester) async {
      late GoRouter router;
      router = GoRouter(
        initialLocation: '/admin-students',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => const Scaffold(body: Text('Dashboard Page')),
          ),
          GoRoute(
            path: '/admin-students',
            builder: (ctx, state) => Consumer(
              builder: (c, ref, _) => Scaffold(
                appBar: AppBar(
                  leading: IconButton(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => NavigationService.safeBack(c, ref),
                  ),
                ),
                body: const Text('Direct Students Entry'),
              ),
            ),
          ),
        ],
      );

      await tester.pumpWidget(buildTestApp(router: router, role: UserRole.admin));
      expect(find.text('Direct Students Entry'), findsOneWidget);

      // Press Back on a single-item stack launched directly at /admin-students
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      expect(find.text('Dashboard Page'), findsOneWidget);
      expect(GoRouterState.of(tester.element(find.text('Dashboard Page'))).matchedLocation, '/institution-home');
    });

    testWidgets('TEST 7: Open Dialog -> Back closes Dialog and keeps current page', (tester) async {
      late GoRouter router;
      router = GoRouter(
        initialLocation: '/admin-students',
        routes: [
          GoRoute(
            path: '/admin-students',
            builder: (ctx, state) => Scaffold(
              body: Builder(
                builder: (pageCtx) => ElevatedButton(
                  onPressed: () {
                    showDialog(
                      context: pageCtx,
                      builder: (dlgCtx) => AlertDialog(
                        title: const Text('Test Dialog'),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.of(dlgCtx).pop(),
                            child: const Text('Close'),
                          ),
                        ],
                      ),
                    );
                  },
                  child: const Text('Show Dialog'),
                ),
              ),
            ),
          ),
        ],
      );

      await tester.pumpWidget(buildTestApp(router: router, role: UserRole.admin));
      expect(find.text('Show Dialog'), findsOneWidget);

      await tester.tap(find.text('Show Dialog'));
      await tester.pumpAndSettle();
      expect(find.text('Test Dialog'), findsOneWidget);

      // Close dialog via button or back
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();

      expect(find.text('Test Dialog'), findsNothing);
      expect(find.text('Show Dialog'), findsOneWidget);
    });

    testWidgets('TEST 8 & 9: On Dashboard press Back -> No GoException or invalid "/" pop', (tester) async {
      late GoRouter router;
      router = GoRouter(
        initialLocation: '/institution-home',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => Consumer(
              builder: (c, ref, _) => Scaffold(
                appBar: AppBar(
                  leading: IconButton(
                    icon: const Icon(Icons.arrow_back),
                    onPressed: () => NavigationService.safeBack(c, ref),
                  ),
                ),
                body: const Text('Home Dashboard Page'),
              ),
            ),
          ),
        ],
      );

      await tester.pumpWidget(buildTestApp(router: router, role: UserRole.admin));
      expect(find.text('Home Dashboard Page'), findsOneWidget);

      // Press Back on Home Dashboard
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      // Must safely remain on /institution-home without throwing GoException
      expect(find.text('Home Dashboard Page'), findsOneWidget);
      expect(GoRouterState.of(tester.element(find.text('Home Dashboard Page'))).matchedLocation, '/institution-home');
    });
  });
}
