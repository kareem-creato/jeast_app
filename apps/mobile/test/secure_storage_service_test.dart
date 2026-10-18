import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';

class _FailingDeleteStorage extends FlutterSecureStorage {
  @override
  Future<void> delete({
    required String key,
    IOSOptions? iOptions,
    AndroidOptions? aOptions,
    LinuxOptions? lOptions,
    WebOptions? webOptions,
    MacOsOptions? mOptions,
    WindowsOptions? wOptions,
  }) async {
    throw StateError('platform storage unavailable');
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('SecureStorageService Unit & Security Tests', () {
    late SecureStorageService secureStorage;

    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
      secureStorage = SecureStorageService();
    });

    test('saveAuthSession stores token securely and restores it accurately', () async {
      await secureStorage.saveAuthSession(
        token: 'sample_jwt_token_123',
        institutionSlug: 'jeasr-univ',
        userRole: 'STUDENT',
        userEmail: 'student@jeasr.edu',
      );

      final token = await secureStorage.getAuthToken();
      final slug = await secureStorage.getInstitutionSlug();
      final session = await secureStorage.getSession();

      expect(token, equals('sample_jwt_token_123'));
      expect(slug, equals('jeasr-univ'));
      expect(session['token'], equals('sample_jwt_token_123'));
      expect(session['userRole'], equals('STUDENT'));
      expect(session['userEmail'], equals('student@jeasr.edu'));
    });

    test('clearSession purges all stored credentials upon logout', () async {
      await secureStorage.saveAuthSession(
        token: 'sample_jwt_token_123',
        institutionSlug: 'jeasr-univ',
        userRole: 'ADMIN',
        userEmail: 'admin@jeasr.edu',
      );

      await secureStorage.clearSession();

      final token = await secureStorage.getAuthToken();
      final session = await secureStorage.getSession();

      expect(token, isNull);
      expect(session['token'], isNull);
      expect(session['institutionSlug'], isNull);
      expect(session['userRole'], isNull);
      expect(session['userEmail'], isNull);
    });

    test('clearSession absorbs secure-store deletion failures', () async {
      final service = SecureStorageService(_FailingDeleteStorage());
      await expectLater(service.clearSession(), completes);
    });

    test('device ID is 32 random bytes, base64url encoded and stable across reads', () async {
      final first = await secureStorage.getOrCreateDeviceId();
      final second = await secureStorage.getOrCreateDeviceId();
      expect(first, hasLength(43));
      expect(base64Url.decode('$first='), hasLength(32));
      expect(second, first);
    });
  });
}
