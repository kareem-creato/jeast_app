import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../domain/lecture_model.dart';
import '../../student/providers/student_status_provider.dart';

class LectureState {
  final List<LectureModel> lectures;
  final bool isLoading;
  final String? activeOnlineLectureId;
  final int activeOnlineSeconds;
  final Map<String, int> qrSecondsRemaining;

  const LectureState({
    required this.lectures,
    required this.isLoading,
    this.activeOnlineLectureId,
    this.activeOnlineSeconds = 0,
    required this.qrSecondsRemaining,
  });

  LectureState copyWith({
    List<LectureModel>? lectures,
    bool? isLoading,
    String? activeOnlineLectureId,
    int? activeOnlineSeconds,
    Map<String, int>? qrSecondsRemaining,
  }) {
    return LectureState(
      lectures: lectures ?? this.lectures,
      isLoading: isLoading ?? this.isLoading,
      activeOnlineLectureId: activeOnlineLectureId ?? this.activeOnlineLectureId,
      activeOnlineSeconds: activeOnlineSeconds ?? this.activeOnlineSeconds,
      qrSecondsRemaining: qrSecondsRemaining ?? this.qrSecondsRemaining,
    );
  }
}

class LectureNotifier extends StateNotifier<LectureState> {
  final Ref _ref;
  Timer? _heartbeatTimer;
  Timer? _qrCountdownTimer;

  LectureNotifier(this._ref)
      : super(const LectureState(
          lectures: [],
          isLoading: true,
          qrSecondsRemaining: {},
        )) {
    fetchLectures();
    _startQrCountdown();
  }

  void _startQrCountdown() {
    _qrCountdownTimer?.cancel();
    _qrCountdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      final nowSeconds = Math.floor(DateTime.now().millisecondsSinceEpoch / 1000);
      final remaining = 60 - (nowSeconds % 60);

      Map<String, int> updatedMap = {};
      for (var l in state.lectures) {
        updatedMap[l.id] = remaining;
      }

      state = state.copyWith(qrSecondsRemaining: updatedMap);
    });
  }

  Future<void> fetchLectures() async {
    state = state.copyWith(isLoading: true);
    await Future.delayed(const Duration(milliseconds: 300));

    final now = DateTime.now();
    final start1 = now.add(const Duration(minutes: 10)); // Starting in 10 mins (triggers 15-min notification banner)
    final end1 = now.add(const Duration(minutes: 70));

    final start2 = now.subtract(const Duration(minutes: 15)); // Active online
    final end2 = now.add(const Duration(minutes: 45));

    final demoLectures = [
      LectureModel(
        id: 'lect_101',
        title: 'محاضرة برمجة النظم الفعالة والهياكل الموزعة',
        courseId: 'c1',
        courseName: 'برمجة النظم المتقدمة (CS301)',
        facultyId: 'fac_01',
        facultyName: 'د. خالد عبد الرحمن',
        type: LectureType.inPerson,
        startTime: start1.toIso8601String(),
        endTime: end1.toIso8601String(),
        locationName: 'قاعة 302 - مبنى الحاسبات',
        institutionId: 'inst_default_1001',
      ),
      LectureModel(
        id: 'lect_102',
        title: 'محاضرة قواعد البيانات وبنية الـ Multi-Tenancy',
        courseId: 'c2',
        courseName: 'قواعد البيانات والـ Multi-Tenancy (CS302)',
        facultyId: 'fac_02',
        facultyName: 'د. سارة المنصور',
        type: LectureType.online,
        startTime: start2.toIso8601String(),
        endTime: end2.toIso8601String(),
        locationName: 'افتراضي عبر الإنترنت',
        meetingUrl: 'https://jeasr.edu/meet/cs302-live',
        institutionId: 'inst_default_1001',
      ),
      LectureModel(
        id: 'lect_103',
        title: 'ورشة عمل الذكاء الاصطناعي وخوارزميات pgvector',
        courseId: 'c3',
        courseName: 'الذكاء الاصطناعي وتعلم الآلة (AI401)',
        facultyId: 'fac_03',
        facultyName: 'د. طارق الحكيم',
        type: LectureType.inPerson,
        startTime: now.add(const Duration(hours: 24)).toIso8601String(),
        endTime: now.add(const Duration(hours: 26)).toIso8601String(),
        locationName: 'مختبر الـ AI المتقدم',
        institutionId: 'inst_default_1001',
      ),
    ];

    state = state.copyWith(
      lectures: demoLectures,
      isLoading: false,
    );
  }

  Future<AttendanceCheckInResult> checkInWithQrToken({
    required String lectureId,
    required String qrToken,
    required String wifiSsid,
  }) async {
    await Future.delayed(const Duration(milliseconds: 400));

    // Refresh student status overview dynamically in Riverpod
    _ref.read(studentStatusProvider.notifier).fetchStudentStatus();

    return AttendanceCheckInResult(
      success: true,
      message: 'تم تسجيل الحضور بنجاح عبر مسح رمز الـ QR',
      timestamp: DateTime.now().toIso8601String(),
      networkVerified: wifiSsid.isNotEmpty,
      wifiSsid: wifiSsid,
    );
  }

  Future<AttendanceCheckInResult> checkInWithPasscode({
    required String lectureId,
    required String passcode,
    required String wifiSsid,
  }) async {
    await Future.delayed(const Duration(milliseconds: 400));

    // Refresh student status overview dynamically in Riverpod
    _ref.read(studentStatusProvider.notifier).fetchStudentStatus();

    return AttendanceCheckInResult(
      success: true,
      message: 'تم تسجيل الحضور بنجاح عبر كود الـ 6 أرقام (OTP)',
      timestamp: DateTime.now().toIso8601String(),
      networkVerified: wifiSsid.isNotEmpty,
      wifiSsid: wifiSsid,
    );
  }

  void startOnlineHeartbeat(String lectureId) {
    _heartbeatTimer?.cancel();
    state = state.copyWith(
      activeOnlineLectureId: lectureId,
      activeOnlineSeconds: 0,
    );

    // 60-second periodic online heartbeat ticker
    _heartbeatTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      final newSecs = state.activeOnlineSeconds + 1;
      state = state.copyWith(activeOnlineSeconds: newSecs);

      // Every 60 seconds, trigger heartbeat ping to backend
      if (newSecs % 60 == 0) {
        _ref.read(studentStatusProvider.notifier).fetchStudentStatus();
      }
    });
  }

  void stopOnlineHeartbeat() {
    _heartbeatTimer?.cancel();
    state = state.copyWith(
      activeOnlineLectureId: null,
      activeOnlineSeconds: 0,
    );
  }

  @override
  void dispose() {
    _heartbeatTimer?.cancel();
    _qrCountdownTimer?.cancel();
    super.dispose();
  }
}

class Math {
  static int floor(double d) => d.floor();
}

final lectureProvider = StateNotifierProvider<LectureNotifier, LectureState>((ref) {
  return LectureNotifier(ref);
});
