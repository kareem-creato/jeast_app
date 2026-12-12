import 'package:flutter/foundation.dart';
import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage_service.dart';
import '../domain/user_role.dart';
import '../domain/auth_validation.dart';

enum RegistrationOtpKind { institution, email }

class AuthState {
  final bool isInitialized;
  final bool isAuthenticated;
  final bool mustChangePassword;
  final bool otpPending;
  final bool registrationOtpPending;
  final RegistrationOtpKind registrationOtpKind;
  final String? pendingRegistrationEmail;
  final String? pendingRegistrationSlug;
  /// TASK-1D-R7: safe registration reference for THIS account (no OTP stored).
  final String? registrationReference;
  final bool isLoading;
  final String? errorMessage;
  final String? token;
  final String? email;
  final String? accountCode;
  final String? institutionalEmail;
  final bool institutionalEmailVerified;
  final String? organizationEmail;
  final bool organizationEmailVerified;
  final String? userName;
  final UserRole role;
  final String institutionSlug;
  final bool emailVerified;
  final String? googleId;
  final bool isGoogleLinked;
  final String? avatarUrl;

  const AuthState({
    this.isInitialized = false,
    required this.isAuthenticated,
    this.mustChangePassword = false,
    this.otpPending = false,
    this.registrationOtpPending = false,
    this.registrationOtpKind = RegistrationOtpKind.email,
    this.pendingRegistrationEmail,
    this.pendingRegistrationSlug,
    this.registrationReference,
    this.isLoading = false,
    this.errorMessage,
    this.token,
    this.email,
    this.accountCode,
    this.institutionalEmail,
    this.institutionalEmailVerified = false,
    this.organizationEmail,
    this.organizationEmailVerified = false,
    this.userName,
    required this.role,
    required this.institutionSlug,
    this.emailVerified = false,
    this.googleId,
    this.isGoogleLinked = false,
    this.avatarUrl,
  });

  factory AuthState.initial() => const AuthState(
    isInitialized: false,
    isAuthenticated: false,
    isLoading: false,
    errorMessage: null,
    token: null,
    email: null,
    accountCode: null,
    institutionalEmail: null,
    institutionalEmailVerified: false,
    organizationEmail: null,
    organizationEmailVerified: false,
    userName: null,
    role: UserRole.student,
    institutionSlug: '',
    emailVerified: false,
    googleId: null,
    isGoogleLinked: false,
    avatarUrl: null,
  );

  AuthState copyWith({
    bool? isInitialized,
    bool? isAuthenticated,
    bool? mustChangePassword,
    bool? otpPending,
    bool? registrationOtpPending,
    RegistrationOtpKind? registrationOtpKind,
    String? pendingRegistrationEmail,
    String? pendingRegistrationSlug,
    String? registrationReference,
    bool? isLoading,
    String? errorMessage,
    String? token,
    String? email,
    String? accountCode,
    String? institutionalEmail,
    bool? institutionalEmailVerified,
    String? organizationEmail,
    bool? organizationEmailVerified,
    String? userName,
    UserRole? role,
    String? institutionSlug,
    bool? emailVerified,
    String? googleId,
    bool? isGoogleLinked,
    String? avatarUrl,
  }) {
    return AuthState(
      isInitialized: isInitialized ?? this.isInitialized,
      isAuthenticated: isAuthenticated ?? this.isAuthenticated,
      mustChangePassword: mustChangePassword ?? this.mustChangePassword,
      otpPending: otpPending ?? this.otpPending,
      registrationOtpPending:
          registrationOtpPending ?? this.registrationOtpPending,
      registrationOtpKind: registrationOtpKind ?? this.registrationOtpKind,
      pendingRegistrationEmail:
          pendingRegistrationEmail ?? this.pendingRegistrationEmail,
      pendingRegistrationSlug:
          pendingRegistrationSlug ?? this.pendingRegistrationSlug,
      registrationReference: registrationReference ?? this.registrationReference,
      isLoading: isLoading ?? this.isLoading,
      errorMessage: errorMessage,
      token: token ?? this.token,
      email: email ?? this.email,
      accountCode: accountCode ?? this.accountCode,
      institutionalEmail: institutionalEmail ?? this.institutionalEmail,
      institutionalEmailVerified:
          institutionalEmailVerified ?? this.institutionalEmailVerified,
      organizationEmail: organizationEmail ?? this.organizationEmail,
      organizationEmailVerified:
          organizationEmailVerified ?? this.organizationEmailVerified,
      userName: userName ?? this.userName,
      role: role ?? this.role,
      institutionSlug: institutionSlug ?? this.institutionSlug,
      emailVerified: emailVerified ?? this.emailVerified,
      googleId: googleId ?? this.googleId,
      isGoogleLinked: isGoogleLinked ?? this.isGoogleLinked,
      avatarUrl: avatarUrl ?? this.avatarUrl,
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  final SecureStorageService _secureStorage;
  final ApiClient _apiClient;

  AuthNotifier(this._secureStorage, this._apiClient)
    : super(AuthState.initial()) {
    _apiClient.onSessionExpired = _handleSessionExpired;
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final session = await _secureStorage.getSession();

      if (session['token'] != null && session['token']!.isNotEmpty) {
        state = AuthState(
          isInitialized: true,
          isAuthenticated: session['otpPending'] != 'true',
          otpPending: session['otpPending'] == 'true',
          mustChangePassword: session['mustChangePassword'] == 'true',
          isLoading: false,
          token: session['token'],
          email: session['userEmail'],
          userName: session['userEmail']?.split('@').first,
          role: UserRoleExtension.fromString(session['userRole'] ?? 'STUDENT'),
          institutionSlug: session['institutionSlug'] ?? '',
        );
        if (session['otpPending'] != 'true') refreshProfile();
      } else {
        // TASK-1D-R7: restore pending student registration after app restart.
        // Only non-secret reference/email/institution; OTP is never stored.
        final pending = await _secureStorage.getPendingRegistration();
        if (pending != null &&
            (pending['registrationReference']?.isNotEmpty ?? false)) {
          state = AuthState(
            isInitialized: true,
            isAuthenticated: false,
            isLoading: false,
            registrationOtpPending: true,
            registrationOtpKind: RegistrationOtpKind.email,
            pendingRegistrationEmail: pending['email'],
            pendingRegistrationSlug: pending['institutionSlug'],
            registrationReference: pending['registrationReference'],
            email: pending['email'],
            role: UserRole.student,
            institutionSlug: pending['institutionSlug'] ?? '',
            emailVerified: false,
          );
        } else {
          state = state.copyWith(isInitialized: true);
        }
      }
    } catch (_) {
      state = state.copyWith(isInitialized: true);
    }
  }

  Future<void> refreshProfile() async {
    if (!state.isAuthenticated) return;
    try {
      final profile = await _apiClient.get(
        '/users/profile',
        requiresAuth: true,
      );
      if (profile != null) {
        // Role is authoritative on the server. A cached client role must never
        // survive a profile refresh, otherwise a role change or revocation is
        // silently ignored until logout.
        final refreshedRole = profile['role']?.toString();
        if (refreshedRole != null &&
            UserRoleExtension.fromString(refreshedRole) != state.role &&
            state.token != null) {
          await _secureStorage.saveAuthSession(
            token: state.token!,
            institutionSlug:
                profile['institutionSlug']?.toString() ??
                state.institutionSlug,
            userRole: refreshedRole,
            userEmail: state.email ?? '',
            mustChangePassword: state.mustChangePassword,
            otpPending: state.otpPending,
          );
        }
        state = state.copyWith(
          role: refreshedRole != null
              ? UserRoleExtension.fromString(refreshedRole)
              : state.role,
          userName: profile['name']?.toString() ?? state.userName,
          email: profile['email']?.toString() ?? state.email,
          accountCode: profile['accountCode']?.toString() ?? state.accountCode,
          institutionalEmail: profile['institutionalEmail']?.toString(),
          institutionalEmailVerified:
              profile['institutionalEmailVerified'] == true,
          organizationEmail: profile['organizationEmail']?.toString(),
          organizationEmailVerified:
              profile['organizationEmailVerified'] == true,
          emailVerified: profile['emailVerified'] == true,
          googleId: profile['googleId']?.toString(),
          isGoogleLinked: profile['isGoogleLinked'] == true,
          avatarUrl: profile['avatarUrl']?.toString(),
        );
      }
    } catch (_) {}
  }

  Future<bool> updateUserProfile({required String name}) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.patch(
        '/users/profile',
        requiresAuth: true,
        body: {'name': name},
      );

      if (res != null && res['name'] != null) {
        state = state.copyWith(
          isLoading: false,
          userName: res['name'].toString(),
        );
        return true;
      }
      state = state.copyWith(isLoading: false);
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> loginWithAccountCode({
    required String accountCode,
    required String password,
    required String institutionSlug,
    required UserRole expectedRole,
  }) async {
    if (!isValidAccountCode(accountCode.trim())) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: 'يجب أن يتكون الكود من 5 أحرف و5 أرقام.',
      );
      return false;
    }
    final deviceId = await _secureStorage.getOrCreateDeviceId();
    return _login(
      path: '/auth/login',
      body: {
        'accountCode': accountCode.trim().toUpperCase(),
        'password': password,
        'institutionSlug': institutionSlug.trim(),
        'deviceId': deviceId,
      },
      institutionSlug: institutionSlug.trim(),
      identifier: accountCode.trim().toUpperCase(),
      expectedRole: expectedRole,
    );
  }

  Future<bool> loginInstitutionAdmin({
    required String email,
    required String password,
    required String institutionSlug,
  }) async => _login(
    path: '/auth/login/admin',
    body: {
      'email': email.trim(),
      'password': password,
      'institutionSlug': institutionSlug.trim(),
      'deviceId': await _secureStorage.getOrCreateDeviceId(),
    },
    institutionSlug: institutionSlug.trim(),
    identifier: email.trim(),
    expectedRole: UserRole.admin,
  );

  Future<bool> _login({
    required String path,
    required Map<String, String> body,
    required String institutionSlug,
    required String identifier,
    required UserRole expectedRole,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);

    try {
      final res = await _apiClient.post(path, requiresAuth: false, body: body);

      final accessToken = res['accessToken'];
      if (res['otpRequired'] == true && accessToken != null) {
        await _secureStorage.saveAuthSession(
          token: accessToken.toString(),
          institutionSlug: institutionSlug,
          userRole: expectedRole.nameCode,
          userEmail: identifier,
          otpPending: true,
        );
        state = AuthState(
          isInitialized: true,
          isAuthenticated: false,
          otpPending: true,
          isLoading: false,
          token: accessToken.toString(),
          role: expectedRole,
          institutionSlug: institutionSlug,
          email: expectedRole == UserRole.admin ? identifier : null,
          accountCode: expectedRole == UserRole.admin ? null : identifier,
        );
        return true;
      }
      final user = res['user'];

      if (accessToken == null || user == null) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'استجابة غير صحيحة من الخادم',
        );
        return false;
      }

      final resolvedSlug =
          user['institutionSlug']?.toString() ?? institutionSlug;
      final resolvedRoleStr = user['role']?.toString() ?? expectedRole.nameCode;
      if (UserRoleExtension.fromString(resolvedRoleStr) != expectedRole) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'نوع الحساب لا يطابق تطبيق الدخول المحدد.',
        );
        return false;
      }
      final mustChangePassword = res['mustChangePassword'] == true;

      await _secureStorage.saveAuthSession(
        token: accessToken.toString(),
        institutionSlug: resolvedSlug,
        userRole: resolvedRoleStr,
        userEmail: user['email']?.toString() ?? identifier,
        mustChangePassword: mustChangePassword,
      );

      state = AuthState(
        isInitialized: true,
        isAuthenticated: true,
        mustChangePassword: mustChangePassword,
        isLoading: false,
        token: accessToken.toString(),
        email:
            user['email']?.toString() ??
            (expectedRole == UserRole.admin ? identifier : null),
        accountCode: user['accountCode']?.toString(),
        userName: user['name']?.toString() ?? identifier,
        role: UserRoleExtension.fromString(resolvedRoleStr),
        institutionSlug: resolvedSlug,
        emailVerified: user['emailVerified'] == true,
        googleId: user['googleId']?.toString(),
        isGoogleLinked: user['isGoogleLinked'] == true,
        avatarUrl: user['avatarUrl']?.toString(),
      );

      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: authErrorMessage(e),
      );
      return false;
    }
  }

  Future<bool> verifyLoginOtp(String code) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final result = await _apiClient.post('/auth/login/verify-otp', requiresAuth: true, body: {'code': code.trim()});
      final user = result['user'];
      final token = result['accessToken'];
      if (user is! Map || token == null) throw ApiException('استجابة غير صحيحة من الخادم');
      final role = UserRoleExtension.fromString(user['role']?.toString() ?? 'STUDENT');
      final slug = user['institutionSlug']?.toString() ?? state.institutionSlug;
      await _secureStorage.saveAuthSession(token: token.toString(), institutionSlug: slug,
        userRole: user['role']?.toString() ?? role.nameCode, userEmail: user['email']?.toString() ?? '',
        mustChangePassword: result['mustChangePassword'] == true);
      state = AuthState(isInitialized: true, isAuthenticated: true, mustChangePassword: result['mustChangePassword'] == true,
        token: token.toString(), email: user['email']?.toString(), accountCode: user['accountCode']?.toString(),
        userName: user['name']?.toString(), role: role, institutionSlug: slug, emailVerified: user['emailVerified'] == true);
      return true;
    } catch (error) {
      state = state.copyWith(isLoading: false, errorMessage: authErrorMessage(error));
      return false;
    }
  }

  Future<bool> resendLoginOtp() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post('/auth/login/resend-otp', requiresAuth: true);
      state = state.copyWith(isLoading: false);
      return true;
    } catch (error) {
      state = state.copyWith(isLoading: false, errorMessage: authErrorMessage(error));
      return false;
    }
  }

  Future<bool> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    if (!isStrongAccountPassword(newPassword)) {
      state = state.copyWith(
        isLoading: false,
        errorMessage:
            'كلمة المرور يجب أن تحتوي 12 خانة على الأقل، بحروف كبيرة وصغيرة ورقم ورمز.',
      );
      return false;
    }
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final result = await _apiClient.post(
        '/auth/change-password',
        requiresAuth: true,
        body: {'currentPassword': currentPassword, 'newPassword': newPassword},
      );
      if (result['success'] != true || result['requiresLogin'] != true) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'استجابة غير متوقعة من الخادم.',
        );
        return false;
      }
      await logout();
      return true;
    } catch (error) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: authErrorMessage(error, changingPassword: true),
      );
      return false;
    }
  }

  void _handleSessionExpired() {
    unawaited(() async {
      try {
        await logout();
      } catch (_) {
        // logout resets in-memory auth before attempting secure storage cleanup.
      }
      state = state.copyWith(
        errorMessage: 'انتهت الجلسة بعد 30 دقيقة أو تم إبطالها. سجّل الدخول مجدداً.',
      );
    }());
  }

  Future<bool> sendOtp() async {
    if (state.email == null) return false;
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        '/auth/email/send-otp',
        requiresAuth: true,
        body: {'email': state.email},
      );
      state = state.copyWith(isLoading: false);
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> verifyOtp(String otp) async {
    if (state.email == null) return false;
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      // The backend derives the account from the JWT; sending email/slug here
      // would be rejected by the whitelist validation pipe.
      final res = await _apiClient.post(
        '/auth/email/verify-otp',
        requiresAuth: true,
        body: {'otp': otp},
      );
      if (res['emailVerified'] == true) {
        state = state.copyWith(isLoading: false, emailVerified: true);
        return true;
      }
      state = state.copyWith(isLoading: false);
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> sendSecondaryEmailOtp({
    required String email,
    required bool organization,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        organization
            ? '/auth/email/organization/send-otp'
            : '/auth/email/institutional/send-otp',
        requiresAuth: true,
        body: {'email': email.trim()},
      );
      state = state.copyWith(isLoading: false);
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> verifySecondaryEmailOtp({
    required String email,
    required String otp,
    required bool organization,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        organization
            ? '/auth/email/organization/verify-otp'
            : '/auth/email/institutional/verify-otp',
        requiresAuth: true,
        body: {'email': email.trim(), 'otp': otp.trim()},
      );
      state = state.copyWith(isLoading: false);
      await refreshProfile();
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> loginWithGoogle({
    required String idToken,
    required String institutionSlug,
    UserRole role = UserRole.student,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.post(
        '/auth/google',
        requiresAuth: false,
        body: {
          'idToken': idToken,
          'institutionSlug': institutionSlug,
          'role': role.nameCode,
          'deviceId': await _secureStorage.getOrCreateDeviceId(),
        },
      );

      final accessToken = res['accessToken'];
      if (res['otpRequired'] == true && accessToken != null) {
        await _secureStorage.saveAuthSession(
          token: accessToken.toString(), institutionSlug: institutionSlug,
          userRole: role.nameCode, userEmail: '', otpPending: true,
        );
        state = AuthState(
          isInitialized: true, isAuthenticated: false, otpPending: true,
          isLoading: false, token: accessToken.toString(), role: role,
          institutionSlug: institutionSlug,
        );
        return true;
      }
      final user = res['user'];

      if (accessToken == null || user == null) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'استجابة غير صحيحة من جوجل',
        );
        return false;
      }

      await _secureStorage.saveAuthSession(
        token: accessToken.toString(),
        institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
        userRole: user['role']?.toString() ?? role.nameCode,
        userEmail: user['email']?.toString() ?? '',
      );

      state = AuthState(
        isInitialized: true,
        isAuthenticated: true,
        isLoading: false,
        token: accessToken.toString(),
        email: user['email']?.toString(),
        userName: user['name']?.toString(),
        role: UserRoleExtension.fromString(
          user['role']?.toString() ?? role.nameCode,
        ),
        institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
        emailVerified: true,
        googleId: user['googleId']?.toString(),
        isGoogleLinked: true,
        avatarUrl: user['avatarUrl']?.toString(),
      );

      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> linkGoogleAccount(String idToken) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.post(
        '/auth/google/link',
        requiresAuth: true,
        body: {'idToken': idToken},
      );

      if (res['isGoogleLinked'] == true) {
        state = state.copyWith(
          isLoading: false,
          isGoogleLinked: true,
          googleId: res['googleId']?.toString(),
          emailVerified: true,
        );
        return true;
      }
      state = state.copyWith(isLoading: false);
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> unlinkGoogleAccount() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post('/auth/google/unlink', requiresAuth: true);
      state = state.copyWith(
        isLoading: false,
        isGoogleLinked: false,
        googleId: null,
      );
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> uploadAvatarBytes(Uint8List bytes, String filename) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.postMultipartBytes(
        '/users/profile/avatar',
        bytes: bytes,
        filename: filename,
        requiresAuth: true,
      );

      if (res['avatarUrl'] != null) {
        state = state.copyWith(
          isLoading: false,
          avatarUrl: res['avatarUrl'].toString(),
        );
        return true;
      }
      state = state.copyWith(isLoading: false);
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> deleteAvatar() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.delete('/users/profile/avatar', requiresAuth: true);
      state = state.copyWith(isLoading: false, avatarUrl: null);
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: sanitizeApiError(e));
      return false;
    }
  }

  Future<bool> registerInstitution({
    required String institutionName,
    required String institutionSlug,
    required String institutionCode,
    required String adminName,
    required String adminEmail,
    required String adminPassword,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);

    try {
      final res = await _apiClient.post(
        '/auth/register/institution',
        requiresAuth: false,
        body: {
          'institutionName': institutionName,
          'institutionSlug': institutionSlug,
          'institutionCode': institutionCode,
          'adminName': adminName,
          'adminEmail': adminEmail,
          'adminPassword': adminPassword,
        },
      );

      final accessToken = res['accessToken'];
      final user = res['user'];

      // Institution registration always requires the email OTP before a
      // privileged admin session may be created.
      if (res['requiresEmailVerification'] == true || accessToken == null) {
        final pendingEmail = res['email']?.toString() ??
            user?['email']?.toString() ??
            adminEmail;
        final pendingSlug =
            user?['institutionSlug']?.toString() ?? institutionSlug;
        state = AuthState(
          isInitialized: true,
          isAuthenticated: false,
          isLoading: false,
          registrationOtpPending: true,
          registrationOtpKind: RegistrationOtpKind.institution,
          pendingRegistrationEmail: pendingEmail,
          pendingRegistrationSlug: pendingSlug,
          email: pendingEmail,
          institutionSlug: pendingSlug,
          role: UserRole.admin,
        );
        return true;
      }

      if (user == null) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'استجابة غير صحيحة من الخادم',
        );
        return false;
      }

      final resolvedSlug =
          user['institutionSlug']?.toString() ?? institutionSlug;
      final resolvedRoleStr = user['role']?.toString() ?? 'ADMIN';
      if (UserRoleExtension.fromString(resolvedRoleStr) != UserRole.admin) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'نوع الحساب لا يطابق تطبيق الدخول المحدد.',
        );
        return false;
      }

      await _secureStorage.saveAuthSession(
        token: accessToken.toString(),
        institutionSlug: resolvedSlug,
        userRole: resolvedRoleStr,
        userEmail: user['email']?.toString() ?? adminEmail,
      );

      state = AuthState(
        isInitialized: true,
        isAuthenticated: true,
        isLoading: false,
        token: accessToken.toString(),
        email: user['email']?.toString() ?? adminEmail,
        userName: user['name']?.toString() ?? adminName,
        role: UserRole.admin,
        institutionSlug: resolvedSlug,
        emailVerified: true,
      );
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  Future<bool> registerFaculty({
    required String institutionSlug,
    required String name,
    required String email,
    required String password,
    required String idempotencyKey,
    List<String>? requestedDepartmentIds,
    List<String>? requestedAcademicLevelIds,
    List<String>? requestedCourseIds,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);

    try {
      final res = await _apiClient.post(
        '/auth/register/faculty',
        requiresAuth: false,
        body: {
          'institutionSlug': institutionSlug,
          'name': name,
          'email': email,
          'password': password,
          'idempotencyKey': idempotencyKey,
          'requestedDepartmentIds': requestedDepartmentIds ?? [],
          'requestedAcademicLevelIds': requestedAcademicLevelIds ?? [],
          'requestedCourseIds': requestedCourseIds ?? [],
        },
      );

      state = state.copyWith(
        isLoading: false,
        errorMessage: null,
        accountCode: res['accountCode']?.toString(),
      );

      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  Future<bool> reapplyFaculty({
    required String institutionSlug,
    required String accountCode,
    required String password,
    required String idempotencyKey,
    List<String>? requestedDepartmentIds,
    List<String>? requestedAcademicLevelIds,
    List<String>? requestedCourseIds,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);

    try {
      final res = await _apiClient.post(
        '/auth/register/faculty/reapply',
        requiresAuth: false,
        body: {
          'institutionSlug': institutionSlug,
          'accountCode': accountCode,
          'password': password,
          'idempotencyKey': idempotencyKey,
          'requestedDepartmentIds': requestedDepartmentIds ?? [],
          'requestedAcademicLevelIds': requestedAcademicLevelIds ?? [],
          'requestedCourseIds': requestedCourseIds ?? [],
        },
      );
      state = state.copyWith(
        isLoading: false,
        errorMessage: null,
        accountCode: res['accountCode']?.toString(),
      );
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  Future<bool> registerStudent({
    required String institutionSlug,
    required String name,
    required String email,
    required String password,
    required String departmentId,
    required String academicLevelId,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);

    try {
      final res = await _apiClient.post(
        '/auth/register/student',
        requiresAuth: false,
        body: {
          'institutionSlug': institutionSlug,
          'name': name,
          'email': email,
          'password': password,
          'departmentId': departmentId,
          'academicLevelId': academicLevelId,
        },
      );

      final accessToken = res['accessToken'];
      final user = res['user'];
      final requiresEmailVerification =
          res['requiresEmailVerification'] == true ||
          accessToken == null ||
          user?['emailVerified'] == false;

      // SEC-066: a new student account is not an authenticated session until
      // the email verification OTP has been submitted.
      if (requiresEmailVerification) {
        final pendingEmail = user?['email']?.toString() ?? email;
        final pendingSlug =
            user?['institutionSlug']?.toString() ?? institutionSlug;
        state = AuthState(
          isInitialized: true,
          isAuthenticated: false,
          isLoading: false,
          registrationOtpPending: true,
          registrationOtpKind: RegistrationOtpKind.email,
          pendingRegistrationEmail: pendingEmail,
          pendingRegistrationSlug: pendingSlug,
          registrationReference:
              (res['registrationReference'] ?? user?['id'])?.toString(),
          email: pendingEmail,
          institutionSlug: pendingSlug,
          accountCode: user?['accountCode']?.toString(),
          userName: user?['name']?.toString() ?? name,
          role: UserRoleExtension.fromString(
            user?['role']?.toString() ?? 'STUDENT',
          ),
          emailVerified: false,
        );
        if (state.registrationReference != null &&
            state.registrationReference!.isNotEmpty) {
          await _secureStorage.savePendingRegistration(
            registrationReference: state.registrationReference!,
            email: pendingEmail,
            institutionSlug: pendingSlug,
          );
        }
        return true;
      }

      if (accessToken == null || user == null) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'استجابة غير صحيحة من الخادم',
        );
        return false;
      }

      final resolvedSlug =
          user['institutionSlug']?.toString() ?? institutionSlug;
      final resolvedRoleStr = user['role']?.toString() ?? 'STUDENT';
      if (UserRoleExtension.fromString(resolvedRoleStr) != UserRole.student) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'نوع الحساب لا يطابق تطبيق الدخول المحدد.',
        );
        return false;
      }

      await _secureStorage.saveAuthSession(
        token: accessToken.toString(),
        institutionSlug: resolvedSlug,
        userRole: resolvedRoleStr,
        userEmail: user['email']?.toString() ?? email,
      );

      state = AuthState(
        isInitialized: true,
        isAuthenticated: true,
        isLoading: false,
        token: accessToken.toString(),
        email: user['email']?.toString() ?? email,
        accountCode: user['accountCode']?.toString(),
        userName: user['name']?.toString() ?? name,
        role: UserRole.student,
        institutionSlug: resolvedSlug,
        emailVerified: user['emailVerified'] == true,
      );
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  Future<bool> verifyInstitutionRegistrationOtp(String code) async {
    final pendingEmail = state.pendingRegistrationEmail ?? state.email;
    if (pendingEmail == null || code.trim().isEmpty) {
      state = state.copyWith(
        errorMessage: 'أدخل رمز التفعيل المرسل إلى بريد مسؤول المؤسسة.',
      );
      return false;
    }
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.post(
        '/auth/register/institution/verify-otp',
        requiresAuth: false,
        body: {'email': pendingEmail, 'code': code.trim()},
      );
      final token = res['accessToken'];
      final user = res['user'];
      if (token == null || user == null) {
        throw ApiException('استجابة غير صحيحة من الخادم');
      }
      final role = UserRoleExtension.fromString(
        user['role']?.toString() ?? 'ADMIN',
      );
      if (role != UserRole.admin) {
        throw ApiException('نوع الحساب لا يطابق تطبيق الدخول المحدد.');
      }
      final slug = user['institutionSlug']?.toString() ??
          state.pendingRegistrationSlug ??
          state.institutionSlug;
      await _secureStorage.saveAuthSession(
        token: token.toString(),
        institutionSlug: slug,
        userRole: role.nameCode,
        userEmail: user['email']?.toString() ?? pendingEmail,
        mustChangePassword: res['mustChangePassword'] == true,
      );
      state = AuthState(
        isInitialized: true,
        isAuthenticated: true,
        mustChangePassword: res['mustChangePassword'] == true,
        isLoading: false,
        token: token.toString(),
        email: user['email']?.toString() ?? pendingEmail,
        userName: user['name']?.toString(),
        role: role,
        institutionSlug: slug,
        emailVerified: true,
      );
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  /// SEC-066: student registration is not complete until the public
  /// registration OTP has been verified. Only that endpoint issues the full
  /// session after `emailVerified` becomes true.
  Future<bool> verifyStudentRegistrationOtp(String code) async {
    final pendingEmail = state.pendingRegistrationEmail ?? state.email;
    final normalizedCode = code.trim();
    if (pendingEmail == null || normalizedCode.isEmpty) {
      state = state.copyWith(
        errorMessage: 'أدخل رمز التحقق المرسل إلى بريدك الإلكتروني.',
      );
      return false;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(normalizedCode)) {
      state = state.copyWith(errorMessage: 'رمز التحقق يجب أن يتكون من 6 أرقام.');
      return false;
    }
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.post(
        '/auth/register/student/verify-otp',
        requiresAuth: false,
        body: {
          'email': pendingEmail,
          'code': normalizedCode,
          if (state.registrationReference != null)
            'registrationReference': state.registrationReference,
          // institutionSlug optional; registrationReference binds account
        },
      );
      final token = res['accessToken'];
      final user = res['user'];
      if (token == null || user == null) {
        throw ApiException('استجابة غير صحيحة من خدمة التحقق.');
      }
      final role = UserRoleExtension.fromString(
        user['role']?.toString() ?? 'STUDENT',
      );
      if (role != UserRole.student) {
        throw ApiException('نوع الحساب لا يطابق تطبيق الدخول المحدد.');
      }
      final slug = user['institutionSlug']?.toString() ??
          state.pendingRegistrationSlug ??
          state.institutionSlug;
      await _secureStorage.saveAuthSession(
        token: token.toString(),
        institutionSlug: slug,
        userRole: role.nameCode,
        userEmail: user['email']?.toString() ?? pendingEmail,
        mustChangePassword: res['mustChangePassword'] == true,
      );
      state = AuthState(
        isInitialized: true,
        isAuthenticated: true,
        mustChangePassword: res['mustChangePassword'] == true,
        isLoading: false,
        token: token.toString(),
        email: user['email']?.toString() ?? pendingEmail,
        accountCode: user['accountCode']?.toString() ?? state.accountCode,
        userName: user['name']?.toString() ?? state.userName,
        role: role,
        institutionSlug: slug,
        emailVerified: user['emailVerified'] == true,
      );
      await _secureStorage.clearPendingRegistration(); // after verified success
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  Future<bool> resendStudentRegistrationOtp() async {
    final pendingEmail = state.pendingRegistrationEmail ?? state.email;
    if (pendingEmail == null) return false;
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        '/auth/register/student/resend-otp',
        requiresAuth: false,
        body: {
          'email': pendingEmail,
          if (state.registrationReference != null)
            'registrationReference': state.registrationReference,
          // institutionSlug optional; registrationReference binds account
        },
      );
      state = state.copyWith(isLoading: false);
      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: registrationErrorMessage(e),
      );
      return false;
    }
  }

  Future<void> logout() async {
    state = AuthState(
      isInitialized: true,
      isAuthenticated: false,
      isLoading: false,
      token: null,
      email: null,
      accountCode: null,
      userName: null,
      role: UserRole.student,
      institutionSlug: '',
      emailVerified: false,
      googleId: null,
      isGoogleLinked: false,
      avatarUrl: null,
    );
    await _secureStorage.clearSession();
  }

  void setRole(UserRole role) {
    state = state.copyWith(role: role);
  }
}

class AuthListenable extends ChangeNotifier {
  AuthListenable(Ref ref) {
    ref.listen<AuthState>(authProvider, (previous, next) {
      if (previous?.isAuthenticated != next.isAuthenticated ||
          previous?.otpPending != next.otpPending ||
          previous?.registrationOtpPending != next.registrationOtpPending ||
          previous?.mustChangePassword != next.mustChangePassword ||
          previous?.isInitialized != next.isInitialized ||
          previous?.role != next.role ||
          previous?.avatarUrl != next.avatarUrl ||
          previous?.emailVerified != next.emailVerified ||
          previous?.isGoogleLinked != next.isGoogleLinked) {
        notifyListeners();
      }
    });
  }
}

final authListenableProvider = Provider<AuthListenable>((ref) {
  return AuthListenable(ref);
});

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  final storage = ref.watch(secureStorageProvider);
  final apiClient = ref.watch(apiClientProvider);

  return AuthNotifier(storage, apiClient);
});
