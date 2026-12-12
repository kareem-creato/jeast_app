import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/ai_assistant/providers/ai_assistant_provider.dart';
import 'package:mobile/features/lecture/providers/lecture_provider.dart';
import 'package:mobile/features/student/providers/student_status_provider.dart';

class _FakeStorage extends SecureStorageService {}

class _FakeApi extends ApiClient {
  _FakeApi() : super(_FakeStorage());

  final List<String> getPaths = [];
  final List<String> postPaths = [];
  final List<dynamic> postBodies = [];
  Future<dynamic> Function(String path)? getHandler;
  Future<dynamic> Function(String path, dynamic body)? postHandler;

  @override
  Future<dynamic> get(
    String path, {
    bool requiresAuth = true,
    Map<String, String>? queryParams,
  }) async {
    getPaths.add(path);
    if (getHandler != null) return getHandler!(path);
    return <String, dynamic>{};
  }

  @override
  Future<dynamic> post(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    postPaths.add(path);
    postBodies.add(body);
    if (postHandler != null) return postHandler!(path, body);
    return <String, dynamic>{};
  }
}

void main() {
  group('Mobile remediation: real backend paths only', () {
    test('student status reads /student/status and never falls back to demo data',
        () async {
      final api = _FakeApi()
        ..getHandler = (path) async => {
              'studentName': 'طالب حقيقي',
              'studentEmail': 'real.student@example.test',
              'totalAttendancePercentage': 88,
              'totalCoursesCount': 5,
              'overallGpa': 3.4,
              'attendances': [],
              'grades': [],
              'pendingAssessments': [],
            };
      final container = ProviderContainer(
        overrides: [apiClientProvider.overrideWithValue(api)],
      );
      addTearDown(container.dispose);

      await container.read(studentStatusProvider.notifier).fetchStudentStatus();

      expect(api.getPaths, contains('/student/status'));
      expect(api.getPaths, isNot(contains('/users/student-status')));
      expect(container.read(studentStatusProvider).value!.studentName,
          'طالب حقيقي');
    });

    test('student status surfaces a sanitized error instead of mock records',
        () async {
      final api = _FakeApi()
        ..getHandler = (_) async =>
            throw StateError('Stack trace with secret token sk-abcdef123456');
      final container = ProviderContainer(
        overrides: [apiClientProvider.overrideWithValue(api)],
      );
      addTearDown(container.dispose);

      await container.read(studentStatusProvider.notifier).fetchStudentStatus();

      final state = container.read(studentStatusProvider);
      expect(state.hasError, isTrue);
      expect(state.error.toString(), isNot(contains('sk-abcdef123456')));
      // Do not read AsyncValue.value here: Riverpod rethrows the stored error
      // as an AsyncError wrapper when a failure state is inspected.
    });

    test('lecture check-in uses protected endpoints and treats Wi-Fi as untrusted',
        () async {
      final api = _FakeApi();
      api.getHandler = (_) async => <dynamic>[
            {
              'id': 'lect-1',
              'title': 'محاضرة حقيقية',
              'type': 'IN_PERSON',
              'startTime': DateTime.now().toIso8601String(),
              'endTime': DateTime.now()
                  .add(const Duration(hours: 1))
                  .toIso8601String(),
            },
          ];
      api.postHandler = (path, _) async {
        if (path.endsWith('/check-in-challenge')) {
          return <String, dynamic>{
            'challenge': 'CHK_LECTURE:lect-1:123456789012:abcdef1234567890abcd',
            'bucket': 123456789012,
            'expiresAt': DateTime.now()
                .add(const Duration(minutes: 1))
                .toIso8601String(),
          };
        }
        return <String, dynamic>{
          'success': true,
          'message': 'تم تسجيل الحضور',
          'timestamp': DateTime.now().toIso8601String(),
          'networkVerified': false,
        };
      };
      final container = ProviderContainer(
        overrides: [apiClientProvider.overrideWithValue(api)],
      );
      addTearDown(container.dispose);
      final notifier = container.read(lectureProvider.notifier);
      await notifier.fetchLectures();

      expect(api.getPaths, contains('/lectures'));
      final qrResult = await notifier.checkInWithQrToken(
        lectureId: 'lect-1',
        qrToken: 'QR_LECTURE:lect-1:123456789012:abcdef1234',
        wifiSsid: 'CAMPUS-WIFI',
      );
      expect(qrResult.success, isTrue);
      expect(qrResult.networkVerified, isFalse);
      expect(api.postPaths, contains('/lectures/lect-1/check-in-challenge'));
      expect(api.postPaths.last, '/lectures/lect-1/check-in');
      expect(api.postBodies.last, {
        'qrToken': 'QR_LECTURE:lect-1:123456789012:abcdef1234',
        'wifiSsid': 'CAMPUS-WIFI',
        'challenge': 'CHK_LECTURE:lect-1:123456789012:abcdef1234567890abcd',
      });

      await notifier.checkInWithPasscode(
        lectureId: 'lect-1',
        passcode: '123456',
        wifiSsid: '',
      );
      expect(api.postPaths.last, '/lectures/lect-1/check-in');
      expect(api.postBodies.last, {
        'passcode': '123456',
        'wifiSsid': '',
        'challenge': 'CHK_LECTURE:lect-1:123456789012:abcdef1234567890abcd',
      });
    });

    test('AI backend unavailability never exposes gateway details', () async {
      final api = _FakeApi();
      api.getHandler = (_) async => <dynamic>[];
      api.postHandler = (_, _) async => throw const ApiException(
            'gateway key sk-secret cannot be shown',
            statusCode: 503,
          );
      final ai = AiAssistantNotifier(api);
      addTearDown(ai.dispose);

      await ai.askQuestion('ما لائحة الحضور؟');

      expect(ai.state.isBackendAvailable, isFalse);
      final last = ai.state.messages.last.text;
      expect(last, contains('غير متاح حالياً'));
      expect(last, isNot(contains('sk-secret')));
      expect(last, isNot(contains('gateway key')));
    });
  });
}
