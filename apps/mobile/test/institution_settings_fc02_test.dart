import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/apps/institution/institution_app.dart';
import 'package:mobile/apps/institution/institution_login_screen.dart';
import 'package:mobile/apps/institution/institution_router.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/domain/user_role.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';
import 'package:mobile/features/institution/presentation/institution_screen.dart';

class _EmptySecureStorage extends SecureStorageService {
  @override
  Future<Map<String, String?>> getSession() async => {};
}

class _InstitutionApiClient extends ApiClient {
  _InstitutionApiClient({List<Object>? profileReplies})
    : _profileReplies = List.of(profileReplies ?? const [_profile]),
      super(
        _EmptySecureStorage(),
        client: MockClient((_) async => http.Response('{}', 200)),
      );

  final requests = <String>[];
  final List<Object> _profileReplies;

  @override
  Future<dynamic> get(
    String path, {
    bool requiresAuth = true,
    Map<String, String>? queryParams,
  }) async {
    requests.add('$path|auth=$requiresAuth');
    if (path == '/institution-admin/identity') {
      final reply = _profileReplies.isEmpty ? _profile : _profileReplies.removeAt(0);
      if (reply is _ApiFailure) throw reply.error;
      if (reply is Completer<Object>) return reply.future;
      return reply;
    }
    return <dynamic>[];
  }
}

const _profile = <String, dynamic>{
  'id': 'institution-1',
  'name': 'جامعة الاختبار',
  'slug': 'test-campus',
};

class _ApiFailure {
  const _ApiFailure(this.error);
  final Object error;
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(UserRole role, ApiClient api)
      : super(_EmptySecureStorage(), api) {
    state = AuthState.initial().copyWith(
      isInitialized: true,
      isAuthenticated: true,
      role: role,
      institutionSlug: 'test-campus',
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'admin can open institution identity, load server data, and return home',
    (tester) async {
      final api = _InstitutionApiClient();
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            apiClientProvider.overrideWithValue(api),
            authProvider.overrideWith(
              (ref) => _TestAuthNotifier(UserRole.admin, api),
            ),
          ],
          child: const JeasrInstitutionApp(),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.byIcon(Icons.menu).first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('بيانات المؤسسة'));
      await tester.pumpAndSettle();

      expect(find.byType(InstitutionScreen), findsOneWidget);
      expect(find.text('جامعة الاختبار'), findsOneWidget);
      expect(find.textContaining('test-campus'), findsOneWidget);
      expect(
        api.requests,
        contains('/institution-admin/identity|auth=true'),
      );

      await tester.tap(find.byIcon(Icons.arrow_back));
      await tester.pumpAndSettle();
      expect(find.text('الجدولة المركزية ولوحة التحكم'), findsOneWidget);
    },
  );

  testWidgets('non-admin cannot open institution identity route', (tester) async {
    final api = _InstitutionApiClient();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((ref) => _TestAuthNotifier(UserRole.student, api)),
        ],
        child: const JeasrInstitutionApp(),
      ),
    );
    await tester.pumpAndSettle();

    final container = ProviderScope.containerOf(
      tester.element(find.byType(InstitutionLoginScreen)),
    );
    container.read(institutionRouterStateProvider).go('/institution-settings');
    await tester.pumpAndSettle();

    expect(find.byType(InstitutionLoginScreen), findsOneWidget);
    expect(find.byType(InstitutionScreen), findsNothing);
    expect(api.requests, isEmpty);
  });

  testWidgets('identity loading error can retry successfully', (tester) async {
    final api = _InstitutionApiClient(
      profileReplies: [
        const _ApiFailure(FormatException('unavailable')),
        _profile,
      ],
    );
    await tester.pumpWidget(_adminApp(api));
    await tester.pumpAndSettle();
    await _openInstitutionSettings(tester);

    expect(find.text('تعذر تحميل بيانات المؤسسة.'), findsOneWidget);
    await tester.tap(find.text('إعادة المحاولة'));
    await tester.pumpAndSettle();
    expect(find.text('جامعة الاختبار'), findsOneWidget);
  });

  testWidgets('identity shows a loading indicator until the response arrives', (
    tester,
  ) async {
    final response = Completer<Object>();
    final api = _InstitutionApiClient(profileReplies: [response]);
    await tester.pumpWidget(_adminApp(api));
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.menu).first);
    await tester.pumpAndSettle();
    await tester.tap(find.text('بيانات المؤسسة'));
    await tester.pump();

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    response.complete(_profile);
    await tester.pumpAndSettle();
    expect(find.text('جامعة الاختبار'), findsOneWidget);
  });

  testWidgets('missing institution fields fail closed with a safe error', (
    tester,
  ) async {
    final api = _InstitutionApiClient(profileReplies: [const <String, dynamic>{}]);
    await tester.pumpWidget(_adminApp(api));
    await tester.pumpAndSettle();
    await _openInstitutionSettings(tester);

    expect(find.text('تعذر تحميل بيانات المؤسسة.'), findsOneWidget);
    expect(find.text('إعادة المحاولة'), findsOneWidget);
    expect(find.textContaining('test-campus'), findsNothing);
  });
}

Widget _adminApp(_InstitutionApiClient api) => ProviderScope(
  overrides: [
    apiClientProvider.overrideWithValue(api),
    authProvider.overrideWith(
      (ref) => _TestAuthNotifier(UserRole.admin, api),
    ),
  ],
  child: const JeasrInstitutionApp(),
);

Future<void> _openInstitutionSettings(WidgetTester tester) async {
  await tester.tap(find.byIcon(Icons.menu).first);
  await tester.pumpAndSettle();
  await tester.tap(find.text('بيانات المؤسسة'));
  await tester.pumpAndSettle();
}
