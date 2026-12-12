import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/apps/faculty/faculty_app.dart';
import 'package:mobile/apps/faculty/faculty_registration_screen.dart';
import 'package:mobile/apps/faculty/faculty_router.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';

class _EmptySecureStorage extends SecureStorageService {
  @override
  Future<Map<String, String?>> getSession() async => {};
}

class _NoNetworkApiClient extends ApiClient {
  _NoNetworkApiClient() : super(_EmptySecureStorage());
}

class _UnauthenticatedNotifier extends AuthNotifier {
  _UnauthenticatedNotifier()
      : super(_EmptySecureStorage(), _NoNetworkApiClient()) {
    state = AuthState.initial().copyWith(
      isInitialized: true,
      isAuthenticated: false,
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets(
    'unauthenticated faculty session can open the faculty registration route',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            apiClientProvider.overrideWithValue(_NoNetworkApiClient()),
            authProvider.overrideWith((ref) => _UnauthenticatedNotifier()),
          ],
          child: const JeasrFacultyApp(),
        ),
      );
      await tester.pumpAndSettle();

      final container = ProviderScope.containerOf(
        tester.element(find.byType(JeasrFacultyApp)),
      );
      container.read(facultyRouterStateProvider).go('/faculty-register');
      await tester.pumpAndSettle();

      expect(find.byType(FacultyRegistrationScreen), findsOneWidget);
      expect(
        find.text('تسجيل طلب انضمام عضو هيئة التدريس'),
        findsOneWidget,
      );
      expect(find.text('إعادة التقديم باستخدام الحساب نفسه'), findsOneWidget);
    },
  );

  testWidgets('rejected faculty can open the same-account reapplication form', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(_NoNetworkApiClient()),
          authProvider.overrideWith((ref) => _UnauthenticatedNotifier()),
        ],
        child: const JeasrFacultyApp(),
      ),
    );
    await tester.pumpAndSettle();

    final container = ProviderScope.containerOf(
      tester.element(find.byType(JeasrFacultyApp)),
    );
    container.read(facultyRouterStateProvider).go(
      '/faculty-register?mode=reapply',
    );
    await tester.pumpAndSettle();

    expect(find.byType(FacultyRegistrationScreen), findsOneWidget);
    expect(find.text('إعادة تقديم طلب عضو هيئة التدريس'), findsOneWidget);
    expect(find.text('كود عضو هيئة التدريس'), findsOneWidget);
    expect(find.text('البريد الإلكتروني الأكاديمي'), findsNothing);
  });
}
