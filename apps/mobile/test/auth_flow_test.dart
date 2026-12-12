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
  Future<dynamic> Function(
    String path,
    bool requiresAuth,
    Map<String, String>? queryParams,
  )?
  getHandler;

  @override
  Future<dynamic> get(
    String path, {
    bool requiresAuth = true,
    Map<String, String>? queryParams,
  }) async {
    return getHandler?.call(path, requiresAuth, queryParams) ??
        <String, dynamic>{};
  }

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

class _RecordingSecureStorage extends SecureStorageService {
  Map<String, String?> saved = {};

  @override
  Future<void> saveAuthSession({
    required String token,
    required String institutionSlug,
    required String userRole,
    required String userEmail,
    bool mustChangePassword = false,
    bool otpPending = false,
  }) async {
    saved = {
      'token': token,
      'institutionSlug': institutionSlug,
      'userRole': userRole,
      'userEmail': userEmail,
      'mustChangePassword': mustChangePassword ? 'true' : 'false',
      'otpPending': otpPending ? 'true' : 'false',
    };
  }
}

class _MustChangeRoleAuthNotifier extends AuthNotifier {
  _MustChangeRoleAuthNotifier(super._secureStorage, super._apiClient) {
    state = const AuthState(
      isInitialized: true,
      isAuthenticated: true,
      mustChangePassword: true,
      token: 'flagged-session-token',
      role: UserRole.student,
      institutionSlug: 'jeasr-demo',
    );
  }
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
      'sends device ID, requires login OTP, and promotes OTP response to authenticated session',
      () async {
        api.handler = (path, body, _) async => path == '/auth/login'
            ? {'otpRequired': true, 'accessToken': 'otp-pending-token'}
            : {
                'accessToken': 'test-access-token',
                'mustChangePassword': true,
                'user': {
                  'id': 'student-1', 'name': 'Student', 'accountCode': 'ABCDE12345',
                  'email': 'student@example.test', 'role': 'STUDENT', 'institutionSlug': 'jeasr-demo',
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
        expect(api.calls.single.body['accountCode'], 'ABCDE12345');
        expect(api.calls.single.body['deviceId'], isA<String>());
        expect(auth.state.otpPending, isTrue);
        expect(auth.state.isAuthenticated, isFalse);
        expect((await storage.getSession())['otpPending'], 'true');
        expect(await auth.verifyLoginOtp('123456'), isTrue);
        expect(api.calls.last.path, '/auth/login/verify-otp');
        expect(api.calls.last.requiresAuth, isTrue);
        expect(api.calls.last.body['code'], '123456');
        expect(auth.state.mustChangePassword, isTrue);
        expect((await storage.getSession())['mustChangePassword'], 'true');
        expect(auth.state.otpPending, isFalse);
        expect(
          jsonEncode(await storage.getSession()),
          isNot(contains('InitialPassword123!')),
        );
      },
    );

    test('SEC-066 student registration stays pending until email OTP is verified', () async {
      api.handler = (path, body, requiresAuth) async {
        if (path == '/auth/register/student') {
          return {
            'requiresEmailVerification': true,
            'email': 'student@example.test',
            'message': 'فعّل حسابك برمز البريد.',
            'user': {
              'email': 'student@example.test',
              'role': 'STUDENT',
              'emailVerified': false,
              'accountCode': 'ABCDE12345',
              'institutionSlug': 'jeasr-demo',
            },
          };
        }
        if (path == '/auth/register/student/verify-otp') {
          return {
            'accessToken': 'verified-session-token',
            'user': {
              'accountCode': 'ABCDE12345',
              'email': 'student@example.test',
              'role': 'STUDENT',
              'emailVerified': true,
              'institutionSlug': 'jeasr-demo',
            },
          };
        }
        return <String, dynamic>{};
      };

      final registered = await auth.registerStudent(
        institutionSlug: 'jeasr-demo',
        name: 'طالب',
        email: 'student@example.test',
        password: 'StudentPassword123!',
        departmentId: 'dept-1',
        academicLevelId: 'level-1',
      );

      expect(registered, isTrue);
      expect(auth.state.registrationOtpPending, isTrue);
      expect(auth.state.isAuthenticated, isFalse);
      expect(await storage.getAuthToken(), isNull);
      expect(api.calls.single.path, '/auth/register/student');

      final verified = await auth.verifyStudentRegistrationOtp('123456');
      expect(verified, isTrue);
      expect(api.calls.last.path, '/auth/register/student/verify-otp');
      expect(api.calls.last.body, {'email': 'student@example.test', 'code': '123456'});
      expect(auth.state.registrationOtpPending, isFalse);
      expect(auth.state.isAuthenticated, isTrue);
      expect(await storage.getAuthToken(), 'verified-session-token');
    });

    test('sends admin login to its dedicated email endpoint', () async {
      api.handler = (_, _, _) async => {'otpRequired': true, 'accessToken': 'admin-otp-token'};
      final success = await auth.loginInstitutionAdmin(
        email: ' Admin@Example.Test ',
        password: 'AdminPassword123!',
        institutionSlug: 'jeasr-demo',
      );
      expect(success, isTrue);
      expect(api.calls.single.path, '/auth/login/admin');
      expect(api.calls.single.body['email'], 'Admin@Example.Test');
      expect(api.calls.single.body['deviceId'], isA<String>());
      expect(auth.state.otpPending, isTrue);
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

  test(
    'role refresh preserves mustChangePassword and otpPending security flags',
    () async {
      final flaggedStorage = _RecordingSecureStorage();
      final flaggedApi = MockAuthApi(flaggedStorage);
      flaggedApi.getHandler = (path, requiresAuth, queryParams) async =>
          path == '/users/profile'
              ? {
                  'role': 'ADMIN',
                  'institutionSlug': 'jeasr-demo',
                  'email': 'student@example.test',
                }
              : <String, dynamic>{};

      final notifier =
          _MustChangeRoleAuthNotifier(flaggedStorage, flaggedApi);
      await Future<void>.delayed(Duration.zero);
      await notifier.refreshProfile();

      expect(flaggedStorage.saved['userRole'], 'ADMIN');
      expect(flaggedStorage.saved['mustChangePassword'], 'true');
      expect(flaggedStorage.saved['otpPending'], 'false');
    },
  );
}
