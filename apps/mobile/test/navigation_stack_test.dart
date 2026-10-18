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
  group('Navigation Stack & SafeBack Tests', () {
    testWidgets('Dashboard -> Internal Page -> Back pops stack correctly when stack exists', (tester) async {
      final router = GoRouter(
        initialLocation: '/institution-home',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => Scaffold(
              body: ElevatedButton(
                onPressed: () => ctx.push('/admin-students'),
                child: const Text('Go to Students'),
              ),
            ),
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

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => FakeAuthNotifier(UserRole.admin)),
          ],
          child: MaterialApp.router(routerConfig: router),
        ),
      );

      expect(find.text('Go to Students'), findsOneWidget);

      await tester.tap(find.text('Go to Students'));
      await tester.pumpAndSettle();

      expect(find.text('Students Page'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      expect(find.text('Go to Students'), findsOneWidget);
    });

    testWidgets('SafeBack deterministically falls back to parent route when no stack exists', (tester) async {
      final router = GoRouter(
        initialLocation: '/admin-students',
        routes: [
          GoRoute(
            path: '/institution-home',
            builder: (ctx, state) => const Scaffold(body: Text('Institution Home')),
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

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => FakeAuthNotifier(UserRole.admin)),
          ],
          child: MaterialApp.router(routerConfig: router),
        ),
      );

      expect(find.text('Students Page'), findsOneWidget);

      // Tap back on a single-item stack
      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();

      // Deterministically returns to /institution-home without throwing '/' exception
      expect(find.text('Institution Home'), findsOneWidget);
    });

    testWidgets('safePop recovers to role home when invoked on a single-page stack', (tester) async {
      final router = GoRouter(initialLocation: '/admin-students', routes: [
        GoRoute(path: '/institution-home', builder: (_, _) => const Scaffold(body: Text('Institution Home'))),
        GoRoute(path: '/admin-students', builder: (context, state) => Scaffold(body: Builder(builder: (ctx) => ElevatedButton(onPressed: () => NavigationService.safePop(ctx), child: const Text('Close'))))),
      ]);
      await tester.pumpWidget(MaterialApp.router(routerConfig: router));
      await tester.tap(find.text('Close'));
      await tester.pumpAndSettle();
      expect(find.text('Institution Home'), findsOneWidget);
    });
  });
}
