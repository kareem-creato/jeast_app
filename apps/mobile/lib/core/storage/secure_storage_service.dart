import 'dart:convert';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SecureStorageService {
  static const String _keyJwtToken = 'jeasr_jwt_token_secure';
  static const String _keyInstitutionSlug = 'jeasr_institution_slug_secure';
  static const String _keyUserRole = 'jeasr_user_role_secure';
  static const String _keyUserEmail = 'jeasr_user_email_secure';
  static const String _keyMustChangePassword =
      'jeasr_must_change_password_secure';
  static const String _keyDeviceId = 'jeasr_device_id_secure';
  static const String _keyOtpPending = 'jeasr_otp_pending_secure';
  static const String _keyPendingRegistration = 'jeasr_pending_registration_secure';

  final FlutterSecureStorage _storage;

  SecureStorageService([FlutterSecureStorage? storage])
    : _storage =
          storage ??
          const FlutterSecureStorage(
            aOptions: AndroidOptions(encryptedSharedPreferences: true),
            iOptions: IOSOptions(
              accessibility: KeychainAccessibility.first_unlock,
            ),
          );

  Future<void> saveAuthSession({
    required String token,
    required String institutionSlug,
    required String userRole,
    required String userEmail,
    bool mustChangePassword = false,
    bool otpPending = false,
  }) async {
    await _storage.write(key: _keyJwtToken, value: token);
    await _storage.write(key: _keyInstitutionSlug, value: institutionSlug);
    await _storage.write(key: _keyUserRole, value: userRole);
    await _storage.write(key: _keyUserEmail, value: userEmail);
    await _storage.write(
      key: _keyMustChangePassword,
      value: mustChangePassword ? 'true' : 'false',
    );
    await _storage.write(key: _keyOtpPending, value: otpPending ? 'true' : 'false');
  }

  Future<String> getOrCreateDeviceId() async {
    final existing = await _storage.read(key: _keyDeviceId);
    if (existing != null && existing.isNotEmpty) return existing;
    final bytes = List<int>.generate(32, (_) => Random.secure().nextInt(256));
    final id = base64UrlEncode(bytes).replaceAll('=', '');
    await _storage.write(key: _keyDeviceId, value: id);
    return id;
  }

  /// TASK-1D-R7: persist non-secret pending registration (reference + email +
  /// institution); NEVER the OTP. Restored after app restart. Cleared on
  /// verified success or explicit terminal state.
  Future<void> savePendingRegistration({
    required String registrationReference,
    required String email,
    String? institutionSlug,
  }) async {
    await _storage.write(
      key: _keyPendingRegistration,
      value: jsonEncode({
        'registrationReference': registrationReference,
        'email': email,
        'institutionSlug': institutionSlug,
      }),
    );
  }

  Future<Map<String, String?>?> getPendingRegistration() async {
    final raw = await _storage.read(key: _keyPendingRegistration);
    if (raw == null || raw.isEmpty) return null;
    try {
      final m = jsonDecode(raw) as Map<String, dynamic>;
      return {
        'registrationReference': m['registrationReference']?.toString(),
        'email': m['email']?.toString(),
        'institutionSlug': m['institutionSlug']?.toString(),
      };
    } catch (_) {
      return null;
    }
  }

  Future<void> clearPendingRegistration() async {
    try {
      await _storage.delete(key: _keyPendingRegistration);
    } catch (_) {}
  }

  Future<String?> getAuthToken() async {
    return await _storage.read(key: _keyJwtToken);
  }

  Future<String?> getInstitutionSlug() async {
    return await _storage.read(key: _keyInstitutionSlug);
  }

  Future<Map<String, String?>> getSession() async {
    final token = await _storage.read(key: _keyJwtToken);
    final slug = await _storage.read(key: _keyInstitutionSlug);
    final role = await _storage.read(key: _keyUserRole);
    final email = await _storage.read(key: _keyUserEmail);
    final mustChangePassword = await _storage.read(key: _keyMustChangePassword);
    final otpPending = await _storage.read(key: _keyOtpPending);

    return {
      'token': token,
      'institutionSlug': slug,
      'userRole': role,
      'userEmail': email,
      'mustChangePassword': mustChangePassword,
      'otpPending': otpPending,
    };
  }

  Future<void> clearSession() async {
    for (final key in [
      _keyJwtToken,
      _keyInstitutionSlug,
      _keyUserRole,
      _keyUserEmail,
      _keyMustChangePassword,
      _keyOtpPending,
      _keyPendingRegistration,
    ]) {
      try {
        await _storage.delete(key: key);
      } catch (_) {
        // Session state is cleared in memory even if the platform key store fails.
      }
    }
  }
}

final secureStorageProvider = Provider<SecureStorageService>((ref) {
  return SecureStorageService();
});
