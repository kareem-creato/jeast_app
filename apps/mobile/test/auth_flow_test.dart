import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:mobile/apps/student/student_router.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/domain/auth_validation.dart';
import 'package:mobile/features/auth/domain/user_role.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';

class MockAuthApi extends ApiClient {
  MockAuthApi(super.storage);

  final calls = <({String path, dynamic body, bool requiresAuth})>[];
  Future<dynamic> Function(String path, dynamic body, bool requiresAuth)?
  handler;

  @override
  Future<dynamic> post(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    calls.add((path: path, body: body, requiresAuth: requiresAuth));
    return handler?.call(path, body, requiresAuth) ?? <String, dynamic>{};
  }
}

class MustChangeAuthNotifier extends AuthNotifier {
  MustChangeAuthNotifier(super._secureStorage, super._apiClient) {
    state = const AuthState(
      isInitialized: true,
      isAuthenticated: true,
      mustChangePassword: true,
      role: UserRole.student,
      institutionSlug: 'jeasr-demo',
    );
  }
}

class _FailingClearSessionStorage extends SecureStorageService {
  @override
  Future<void> clearSession() async => throw StateError('secure store failed');
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('institution account authentication', () {
    late SecureStorageService storage;
    late MockAuthApi api;
    late AuthNotifier auth;

    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
      storage = SecureStorageService();
      api = MockAuthApi(storage);
      auth = AuthNotifier(storage, api);
    });

    test(
      'validates exactly five letters and five digits while accepting lowercase',
      () {
        expect(isValidAccountCode('abcDE12345'), isTrue);
        expect(isValidAccountCode('abcdE1234'), isFalse);
        expect(isValidAccountCode('abcdEF1234'), isFalse);
        expect(isValidAccountCode('abcde12345'), isTrue);
      },
    );

    test(
      'uses the account-code endpoint and routes the must-change response state',
      () async {
        api.handler = (path, body, _) async => {
          'accessToken': 'test-access-token',
          'mustChangePassword': true,
          'user': {
            'id': 'student-1',
            'name': 'Student',
            'accountCode': 'ABCDE12345',
            'role': 'STUDENT',
            'institutionSlug': 'jeasr-demo',
          },
        };

        final success = await auth.loginWithAccountCode(
          accountCode: 'abcde12345',
          password: 'InitialPassword123!',
          institutionSlug: 'jeasr-demo',
          expectedRole: UserRole.student,
        );

        expect(success, isTrue);
        expect(api.calls.single.path, '/auth/login');
        expect(api.calls.single.body, {
          'accountCode': 'ABCDE12345',
          'password': 'InitialPassword123!',
          'institutionSlug': 'jeasr-demo',
        });
        expect(auth.state.mustChangePassword, isTrue);
        expect((await storage.getSession())['mustChangePassword'], 'true');
        expect(
          jsonEncode(await storage.getSession()),
          isNot(contains('InitialPassword123!')),
        );
      },
    );

    test('sends admin login to its dedicated email endpoint', () async {
      api.handler = (_, _, _) async => {
        'accessToken': 'admin-token',
        'mustChangePassword': false,
        'user': {
          'id': 'admin-1',
          'email': 'admin@example.test',
          'role': 'ADMIN',
          'institutionSlug': 'jeasr-demo',
        },
      };
      final success = await auth.loginInstitutionAdmin(
        email: ' Admin@Example.Test ',
        password: 'AdminPassword123!',
        institutionSlug: 'jeasr-demo',
      );
      expect(success, isTrue);
      expect(api.calls.single.path, '/auth/login/admin');
      expect(api.calls.single.body['email'], 'Admin@Example.Test');
    });

    test('expired session still returns to login when secure-store cleanup fails', () async {
      final failedStorage = _FailingClearSessionStorage();
      final failedApi = MockAuthApi(failedStorage);
      final notifier = MustChangeAuthNotifier(failedStorage, failedApi);
      await Future<void>.delayed(const Duration(milliseconds: 20));
      failedApi.onSessionExpired?.call();
      await Future<void>.delayed(Duration.zero);

      expect(notifier.state.isAuthenticated, isFalse);
      expect(notifier.state.errorMessage, contains('انتهت الجلسة'));
      notifier.dispose();
    });

    test(
      'uses a unified credential failure and gives a temporary-block message for 429',
      () async {
        api.handler = (_, _, _) =>
            throw ApiException('internal detail', statusCode: 401);
        expect(
          await auth.loginWithAccountCode(
            accountCode: 'ABCDE12345',
            password: 'SecretsNotLogged123!',
            institutionSlug: 'jeasr-demo',
            expectedRole: UserRole.student,
          ),
          isFalse,
        );
        expect(auth.state.errorMessage, contains('تعذر تسجيل الدخول'));
        expect(
          auth.state.errorMessage,
          isNot(contains('SecretsNotLogged123!')),
        );

        api.handler = (_, _, _) =>
            throw ApiException('too many', statusCode: 429);
        expect(
          await auth.loginInstitutionAdmin(
            email: 'admin@example.test',
            password: 'SecretsNotLogged123!',
            institutionSlug: 'jeasr-demo',
          ),
          isFalse,
        );
        expect(auth.state.errorMessage, contains('مؤقتاً'));
      },
    );

    test(
      'requires the backend password policy and clears the token after successful change',
      () async {
        expect(isStrongAccountPassword('NewStrongPass456!'), isTrue);
        expect(isStrongAccountPassword('weak'), isFalse);
        api.handler = (path, _, _) async => path == '/auth/change-password'
            ? {'success': true, 'requiresLogin': true}
            : {
                'accessToken': 'password-change-token',
                'mustChangePassword': true,
                'user': {
                  'id': 'student-1',
                  'role': 'STUDENT',
                  'institutionSlug': 'jeasr-demo',
                },
              };
        await auth.loginWithAccountCode(
          accountCode: 'ABCDE12345',
          password: 'InitialPassword123!',
          institutionSlug: 'jeasr-demo',
          expectedRole: UserRole.student,
        );

        final changed = await auth.changePassword(
          currentPassword: 'InitialPassword123!',
          newPassword: 'NewStrongPass456!',
        );
        expect(changed, isTrue);
        expect(api.calls.last.path, '/auth/change-password');
        expect(api.calls.last.requiresAuth, isTrue);
        expect(auth.state.isAuthenticated, isFalse);
        expect(await storage.getAuthToken(), isNull);
        expect(
          jsonEncode(await storage.getSession()),
          isNot(contains('NewStrongPass456!')),
        );
      },
    );
  });

  testWidgets(
    'mustChangePassword sends protected navigation to the password-change screen',
    (tester) async {
      FlutterSecureStorage.setMockInitialValues({});
      final storage = SecureStorageService();
      final api = MockAuthApi(storage);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            secureStorageProvider.overrideWithValue(storage),
            apiClientProvider.overrideWithValue(api),
            authProvider.overrideWith(
              (ref) => MustChangeAuthNotifier(storage, api),
            ),
          ],
          child: Consumer(
            builder: (context, ref, _) => MaterialApp.router(
              routerConfig: ref.watch(studentRouterStateProvider),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('يجب تعيين كلمة مرور جديدة قبل متابعة استخدام الحساب.'),
        findsOneWidget,
      );
    },
  );
}
