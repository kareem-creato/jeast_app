import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/apps/faculty/faculty_app.dart';
import 'package:mobile/apps/faculty/faculty_login_screen.dart';
import 'package:mobile/apps/institution/institution_app.dart';
import 'package:mobile/apps/institution/institution_login_screen.dart';
import 'package:mobile/apps/student/student_app.dart';
import 'package:mobile/apps/student/student_login_screen.dart';
import 'package:mobile/features/admin/presentation/admin_central_scheduling_screen.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/auth/domain/user_role.dart';
import 'package:mobile/features/auth/providers/auth_provider.dart';
import 'package:mobile/features/faculty/presentation/faculty_home_dashboard_screen.dart';
import 'package:mobile/features/student/presentation/student_status_screen.dart';

class _EmptySecureStorage extends SecureStorageService {
  @override
  Future<Map<String, String?>> getSession() async => {};
}

class _NoNetworkApiClient extends ApiClient {
  _NoNetworkApiClient() : super(_EmptySecureStorage());
}

class _AuthenticatedRoleNotifier extends AuthNotifier {
  _AuthenticatedRoleNotifier(UserRole role)
      : super(_EmptySecureStorage(), _NoNetworkApiClient()) {
    state = AuthState.initial().copyWith(
      isInitialized: true,
      isAuthenticated: true,
      role: role,
      userName: 'Role Isolation Test',
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('student app never opens student data for an authenticated Admin session', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(_NoNetworkApiClient()),
          authProvider.overrideWith((ref) => _AuthenticatedRoleNotifier(UserRole.admin)),
        ],
        child: const JeasrStudentApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(StudentLoginScreen), findsOneWidget);
    expect(find.byType(StudentStatusScreen), findsNothing);
  });

  testWidgets('faculty app never opens faculty data for an authenticated Admin session', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(_NoNetworkApiClient()),
          authProvider.overrideWith((ref) => _AuthenticatedRoleNotifier(UserRole.admin)),
        ],
        child: const JeasrFacultyApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(FacultyLoginScreen), findsOneWidget);
    expect(find.byType(FacultyHomeDashboardScreen), findsNothing);
  });

  testWidgets('institution app never opens administration data for an authenticated Student session', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(_NoNetworkApiClient()),
          authProvider.overrideWith((ref) => _AuthenticatedRoleNotifier(UserRole.student)),
        ],
        child: const JeasrInstitutionApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(InstitutionLoginScreen), findsOneWidget);
    expect(find.byType(AdminCentralSchedulingScreen), findsNothing);
  });
}
