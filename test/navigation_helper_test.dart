import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/router/navigation_helper.dart';
import 'package:mobile/features/auth/domain/user_role.dart';

void main() {
  group('NavigationHelper Unit Tests', () {
    testWidgets('navigateToRoleHome routes correctly for Admin role', (tester) async {
      final router = GoRouter(
        initialLocation: '/test',
        routes: [
          GoRoute(path: '/test', builder: (ctx, state) => const Text('Test Screen')),
          GoRoute(path: '/institution-home', builder: (ctx, state) => const Text('Admin Home')),
        ],
      );

      await tester.pumpWidget(
        MaterialApp.router(routerConfig: router),
      );

      final BuildContext context = tester.element(find.text('Test Screen'));
      NavigationHelper.navigateToRoleHome(context, UserRole.admin);
      await tester.pumpAndSettle();

      expect(find.text('Admin Home'), findsOneWidget);
    });

    testWidgets('navigateToRoleHome routes correctly for Faculty role', (tester) async {
      final router = GoRouter(
        initialLocation: '/test',
        routes: [
          GoRoute(path: '/test', builder: (ctx, state) => const Text('Test Screen')),
          GoRoute(path: '/faculty-home', builder: (ctx, state) => const Text('Faculty Home')),
        ],
      );

      await tester.pumpWidget(
        MaterialApp.router(routerConfig: router),
      );

      final BuildContext context = tester.element(find.text('Test Screen'));
      NavigationHelper.navigateToRoleHome(context, UserRole.faculty);
      await tester.pumpAndSettle();

      expect(find.text('Faculty Home'), findsOneWidget);
    });

    testWidgets('navigateToRoleHome routes correctly for Student role', (tester) async {
      final router = GoRouter(
        initialLocation: '/test',
        routes: [
          GoRoute(path: '/test', builder: (ctx, state) => const Text('Test Screen')),
          GoRoute(path: '/student-home', builder: (ctx, state) => const Text('Student Home')),
        ],
      );

      await tester.pumpWidget(
        MaterialApp.router(routerConfig: router),
      );

      final BuildContext context = tester.element(find.text('Test Screen'));
      NavigationHelper.navigateToRoleHome(context, UserRole.student);
      await tester.pumpAndSettle();

      expect(find.text('Student Home'), findsOneWidget);
    });
  });
}
