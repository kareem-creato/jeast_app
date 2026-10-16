import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../../core/storage/secure_storage_service.dart';
import '../domain/user_role.dart';

class AuthState {
  final bool isInitialized;
  final bool isAuthenticated;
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
        institutionSlug: 'jeasr-demo',
        emailVerified: false,
        googleId: null,
        isGoogleLinked: false,
        avatarUrl: null,
      );

  AuthState copyWith({
    bool? isInitialized,
    bool? isAuthenticated,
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
      isLoading: isLoading ?? this.isLoading,
      errorMessage: errorMessage,
      token: token ?? this.token,
      email: email ?? this.email,
      accountCode: accountCode ?? this.accountCode,
      institutionalEmail: institutionalEmail ?? this.institutionalEmail,
      institutionalEmailVerified: institutionalEmailVerified ?? this.institutionalEmailVerified,
      organizationEmail: organizationEmail ?? this.organizationEmail,
      organizationEmailVerified: organizationEmailVerified ?? this.organizationEmailVerified,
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
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    try {
      final session = await _secureStorage.getSession();

      if (session['token'] != null && session['token']!.isNotEmpty) {
        state = AuthState(
          isInitialized: true,
          isAuthenticated: true,
          isLoading: false,
          token: session['token'],
          email: session['userEmail'],
          userName: session['userEmail']?.split('@').first,
          role: UserRoleExtension.fromString(session['userRole'] ?? 'STUDENT'),
          institutionSlug: session['institutionSlug'] ?? 'jeasr-demo',
        );
        refreshProfile();
      } else {
        state = state.copyWith(isInitialized: true);
      }
    } catch (_) {
      state = state.copyWith(isInitialized: true);
    }
  }

  Future<void> refreshProfile() async {
    if (!state.isAuthenticated) return;
    try {
      final profile = await _apiClient.get('/users/profile', requiresAuth: true);
      if (profile != null) {
        state = state.copyWith(
          userName: profile['name']?.toString() ?? state.userName,
          email: profile['email']?.toString() ?? state.email,
          accountCode: profile['accountCode']?.toString() ?? state.accountCode,
          institutionalEmail: profile['institutionalEmail']?.toString(),
          institutionalEmailVerified: profile['institutionalEmailVerified'] == true,
          organizationEmail: profile['organizationEmail']?.toString(),
          organizationEmailVerified: profile['organizationEmailVerified'] == true,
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
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> login({
    required String email,
    required String password,
    required String institutionSlug,
    required UserRole role,
  }) async {
    state = state.copyWith(isLoading: true, errorMessage: null);

    try {
      final res = await _apiClient.post(
        '/auth/login',
        requiresAuth: false,
        body: {
          'email': email,
          'password': password,
          'institutionSlug': institutionSlug,
          'role': role.nameCode,
        },
      );

      final accessToken = res['accessToken'];
      final user = res['user'];

      if (accessToken == null || user == null) {
        state = state.copyWith(
          isLoading: false,
          errorMessage: 'استجابة غير صحيحة من الخادم',
        );
        return false;
      }

      final resolvedSlug = user['institutionSlug']?.toString() ?? institutionSlug;
      final resolvedRoleStr = user['role']?.toString() ?? role.nameCode;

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
        userName: user['name']?.toString() ?? email.split('@').first,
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
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  Future<bool> sendOtp() async {
    if (state.email == null) return false;
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        '/auth/email/send-otp',
        requiresAuth: false,
        body: {
          'email': state.email,
          'institutionSlug': state.institutionSlug,
        },
      );
      state = state.copyWith(isLoading: false);
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> verifyOtp(String otp) async {
    if (state.email == null) return false;
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.post(
        '/auth/email/verify-otp',
        requiresAuth: false,
        body: {
          'email': state.email,
          'institutionSlug': state.institutionSlug,
          'otp': otp,
        },
      );
      if (res['emailVerified'] == true) {
        state = state.copyWith(isLoading: false, emailVerified: true);
        return true;
      }
      state = state.copyWith(isLoading: false);
      return false;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> sendSecondaryEmailOtp({required String email, required bool organization}) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        organization ? '/auth/email/organization/send-otp' : '/auth/email/institutional/send-otp',
        requiresAuth: true,
        body: {'email': email.trim()},
      );
      state = state.copyWith(isLoading: false);
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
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
        organization ? '/auth/email/organization/verify-otp' : '/auth/email/institutional/verify-otp',
        requiresAuth: true,
        body: {'email': email.trim(), 'otp': otp.trim()},
      );
      state = state.copyWith(isLoading: false);
      await refreshProfile();
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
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
        },
      );

      final accessToken = res['accessToken'];
      final user = res['user'];

      if (accessToken == null || user == null) {
        state = state.copyWith(isLoading: false, errorMessage: 'استجابة غير صحيحة من جوجل');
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
        role: UserRoleExtension.fromString(user['role']?.toString() ?? role.nameCode),
        institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
        emailVerified: true,
        googleId: user['googleId']?.toString(),
        isGoogleLinked: true,
        avatarUrl: user['avatarUrl']?.toString(),
      );

      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> linkGoogleAccount(String idToken) async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      final res = await _apiClient.post(
        '/auth/google/link',
        requiresAuth: true,
        body: {
          'idToken': idToken,
        },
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
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> unlinkGoogleAccount() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.post(
        '/auth/google/unlink',
        requiresAuth: true,
      );
      state = state.copyWith(
        isLoading: false,
        isGoogleLinked: false,
        googleId: null,
      );
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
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
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
      return false;
    }
  }

  Future<bool> deleteAvatar() async {
    state = state.copyWith(isLoading: true, errorMessage: null);
    try {
      await _apiClient.delete(
        '/users/profile/avatar',
        requiresAuth: true,
      );
      state = state.copyWith(
        isLoading: false,
        avatarUrl: null,
      );
      return true;
    } catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.toString());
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

      if (accessToken != null && user != null) {
        await _secureStorage.saveAuthSession(
          token: accessToken.toString(),
          institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
          userRole: 'ADMIN',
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
          institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
          emailVerified: false,
        );
      }

      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  Future<bool> registerFaculty({
    required String institutionSlug,
    required String name,
    required String email,
    required String password,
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
        errorMessage: e.toString(),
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

      if (accessToken != null && user != null) {
        await _secureStorage.saveAuthSession(
          token: accessToken.toString(),
          institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
          userRole: 'STUDENT',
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
          institutionSlug: user['institutionSlug']?.toString() ?? institutionSlug,
          emailVerified: false,
        );
      }

      return true;
    } catch (e) {
      state = state.copyWith(
        isLoading: false,
        errorMessage: e.toString(),
      );
      return false;
    }
  }

  Future<void> logout() async {
    await _secureStorage.clearSession();
    state = AuthState(
      isInitialized: true,
      isAuthenticated: false,
      isLoading: false,
      token: null,
      email: null,
      accountCode: null,
      userName: null,
      role: UserRole.student,
      institutionSlug: 'jeasr-demo',
      emailVerified: false,
      googleId: null,
      isGoogleLinked: false,
      avatarUrl: null,
    );
  }

  void setRole(UserRole role) {
    state = state.copyWith(role: role);
  }
}

class AuthListenable extends ChangeNotifier {
  AuthListenable(Ref ref) {
    ref.listen<AuthState>(authProvider, (previous, next) {
      if (previous?.isAuthenticated != next.isAuthenticated ||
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
