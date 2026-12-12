import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/apps/faculty/faculty_app.dart';
import 'package:mobile/apps/faculty/faculty_application_status_screen.dart';
import 'package:mobile/apps/faculty/faculty_router.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';

class _EmptyStorage extends SecureStorageService {
  @override
  Future<Map<String, String?>> getSession() async => {};
}

class _StatusApiClient extends ApiClient {
  _StatusApiClient() : super(_EmptyStorage());

  bool requested = false;

  @override
  Future<dynamic> post(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    requested = path == '/auth/register/faculty/status' &&
        requiresAuth == false &&
        body['accountCode'] == 'FAC-123';
    return {
      'currentStatus': 'INACTIVE',
      'canReapply': true,
      'applications': [
        {
          'id': 'request-1',
          'status': 'REJECTED',
          'submittedAt': '2026-11-01T10:00:00.000Z',
          'decidedAt': '2026-11-02T10:00:00.000Z',
          'rejectionReason': 'المستندات غير مكتملة',
        },
      ],
    };
  }
}

class _Unauthenticated extends AuthNotifier {
  _Unauthenticated(super._secureStorage, super._apiClient) {
    state = AuthState.initial().copyWith(
      isInitialized: true,
      isAuthenticated: false,
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('status screen is reachable without an ordinary faculty session', (
    tester,
  ) async {
    final storage = _EmptyStorage();
    final api = _StatusApiClient();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((ref) => _Unauthenticated(storage, api)),
        ],
        child: const JeasrFacultyApp(),
      ),
    );
    await tester.pumpAndSettle();
    final container = ProviderScope.containerOf(
      tester.element(find.byType(JeasrFacultyApp)),
    );
    container.read(facultyRouterStateProvider).go(
          '/faculty-application-status',
          extra: {
            'institutionSlug': 'campus-one',
            'accountCode': 'FAC-123',
            'password': 'Password123!',
          },
        );
    await tester.pumpAndSettle();
    expect(find.byType(FacultyApplicationStatusScreen), findsOneWidget);
    expect(find.text('حالة طلبات الانضمام'), findsOneWidget);
    expect(find.text('عرض سجل الطلبات'), findsOneWidget);
  });

  testWidgets('status screen displays history, decision reason and reapply action', (
    tester,
  ) async {
    final storage = _EmptyStorage();
    final api = _StatusApiClient();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((ref) => _Unauthenticated(storage, api)),
        ],
        child: const JeasrFacultyApp(),
      ),
    );
    await tester.pumpAndSettle();
    final container = ProviderScope.containerOf(
      tester.element(find.byType(JeasrFacultyApp)),
    );
    container.read(facultyRouterStateProvider).go(
          '/faculty-application-status',
          extra: {
            'institutionSlug': 'campus-one',
            'accountCode': 'FAC-123',
            'password': 'Password123!',
          },
        );
    await tester.pumpAndSettle();
    await tester.tap(find.text('عرض سجل الطلبات'));
    await tester.pumpAndSettle();
    expect(api.requested, isTrue);
    expect(find.text('سبب الرفض: المستندات غير مكتملة'), findsOneWidget);
    expect(find.text('إعادة التقديم'), findsOneWidget);
  });
}
