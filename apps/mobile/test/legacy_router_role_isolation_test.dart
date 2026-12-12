import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/router/app_router.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/domain/user_role.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';
import 'package:mobile/features/dashboard/presentation/dashboard_screen.dart';

class _EmptySecureStorage extends SecureStorageService {
  @override
  Future<Map<String, String?>> getSession() async => {};
}

class _NoNetworkApiClient extends ApiClient {
  _NoNetworkApiClient() : super(_EmptySecureStorage());
}

class _AuthenticatedRoleNotifier extends AuthNotifier {
  _AuthenticatedRoleNotifier(this.role)
      : super(_EmptySecureStorage(), _NoNetworkApiClient()) {
    state = AuthState.initial().copyWith(
      isInitialized: true,
      isAuthenticated: true,
      role: role,
      token: 'legacy-router-test-token',
    );
  }

  final UserRole role;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'legacy combined router denies a student session on institution routes',
    (tester) async {
      late WidgetRef testRef;
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            apiClientProvider.overrideWithValue(_NoNetworkApiClient()),
            authProvider.overrideWith(
              (ref) => _AuthenticatedRoleNotifier(UserRole.student),
            ),
          ],
          child: Consumer(
            builder: (context, ref, _) {
              testRef = ref;
              return MaterialApp.router(routerConfig: ref.watch(routerProvider));
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      testRef.read(routerProvider).go('/institution');
      await tester.pumpAndSettle();

      expect(find.byType(DashboardScreen), findsOneWidget);
    },
  );
}
