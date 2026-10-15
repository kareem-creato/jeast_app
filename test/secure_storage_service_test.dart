import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';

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
  });
}
