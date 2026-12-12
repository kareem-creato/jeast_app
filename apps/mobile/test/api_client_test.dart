import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
  });

  test('Android emulator uses the host loopback bridge for the backend', () {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;

    expect(ApiClient.baseUrl, 'http://10.0.2.2:3000');
  });

  test('desktop uses loopback for a backend running on the same machine', () {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;

    expect(ApiClient.baseUrl, 'http://127.0.0.1:3000');
  });

  test('rejects absolute and traversal paths before any network call', () async {
    FlutterSecureStorage.setMockInitialValues({});
    var called = false;
    final api = ApiClient(
      SecureStorageService(),
      client: MockClient((_) async {
        called = true;
        return http.Response('{}', 200);
      }),
    );

    await expectLater(
      api.get('https://evil.example.test/steal'),
      throwsA(isA<ApiException>()),
    );
    await expectLater(
      api.get('/lectures/../../secrets'),
      throwsA(isA<ApiException>()),
    );
    expect(called, isFalse);
  });

  test('maps malformed JSON responses to a sanitized API exception', () async {
    FlutterSecureStorage.setMockInitialValues({});
    final api = ApiClient(
      SecureStorageService(),
      client: MockClient(
        (_) async => http.Response('<html>not json</html>', 200),
      ),
    );

    final error = await api.get('/users/profile').catchError((Object e) => e);
    expect(error, isA<ApiException>());
    expect((error as ApiException).statusCode, 502);
    expect(error.toString(), isNot(contains('<html>')));
  });

  test(
    'authenticated 401 expires the secure session and notifies the auth layer',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final storage = SecureStorageService();
      await storage.saveAuthSession(
        token: 'session-token',
        institutionSlug: 'jeasr-demo',
        userRole: 'STUDENT',
        userEmail: 'student@example.test',
      );
      final api = ApiClient(
        storage,
        client: MockClient(
          (_) async =>
              http.Response('{"message":"secret backend detail"}', 401),
        ),
      );
      var expired = false;
      api.onSessionExpired = () => expired = true;

      await expectLater(
        api.get('/users/profile'),
        throwsA(isA<ApiException>()),
      );
      await Future<void>.delayed(Duration.zero);
      expect(expired, isTrue);
      expect(await storage.getAuthToken(), isNull);
    },
  );

  test(
    'login 401 remains a credential failure and does not expire another secure session',
    () async {
      FlutterSecureStorage.setMockInitialValues({});
      final storage = SecureStorageService();
      await storage.saveAuthSession(
        token: 'session-token',
        institutionSlug: 'jeasr-demo',
        userRole: 'STUDENT',
        userEmail: 'student@example.test',
      );
      final api = ApiClient(
        storage,
        client: MockClient(
          (_) async => http.Response.bytes(
            utf8.encode('{"message":"بيانات الدخول غير صحيحة"}'),
            401,
          ),
        ),
      );
      var expired = false;
      api.onSessionExpired = () => expired = true;

      await expectLater(
        api.post('/auth/login', requiresAuth: false),
        throwsA(isA<ApiException>()),
      );
      expect(expired, isFalse);
      expect(await storage.getAuthToken(), 'session-token');
    },
  );
}
