import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/lecture_model.dart';
import '../../student/providers/student_status_provider.dart';

class LectureState {
  final List<LectureModel> lectures;
  final bool isLoading;
  final String? activeOnlineLectureId;
  final int activeOnlineSeconds;
  final Map<String, int> qrSecondsRemaining;
  final String? error;

  const LectureState({
    required this.lectures,
    required this.isLoading,
    this.activeOnlineLectureId,
    this.activeOnlineSeconds = 0,
    required this.qrSecondsRemaining,
    this.error,
  });

  LectureState copyWith({
    List<LectureModel>? lectures,
    bool? isLoading,
    String? activeOnlineLectureId,
    bool clearActiveOnlineLecture = false,
    int? activeOnlineSeconds,
    Map<String, int>? qrSecondsRemaining,
    String? error,
    bool clearError = false,
  }) {
    return LectureState(
      lectures: lectures ?? this.lectures,
      isLoading: isLoading ?? this.isLoading,
      activeOnlineLectureId: clearActiveOnlineLecture
          ? null
          : activeOnlineLectureId ?? this.activeOnlineLectureId,
      activeOnlineSeconds: activeOnlineSeconds ?? this.activeOnlineSeconds,
      qrSecondsRemaining: qrSecondsRemaining ?? this.qrSecondsRemaining,
      error: clearError ? null : error ?? this.error,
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
      final nowSeconds = DateTime.now().millisecondsSinceEpoch ~/ 1000;
      final remaining = 60 - (nowSeconds % 60);

      final updatedMap = <String, int>{};
      for (final lecture in state.lectures) {
        updatedMap[lecture.id] = remaining;
      }

      state = state.copyWith(qrSecondsRemaining: updatedMap);
    });
  }

  /// Lecture data always comes from the authenticated backend endpoint. The
  /// backend derives the tenant from the verified JWT — the app never sends
  /// or invents an institution id.
  Future<void> fetchLectures() async {
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final client = _ref.read(apiClientProvider);
      final response = await client.get('/lectures');
      final dynamic rawList = response is Map && response['data'] is List
          ? response['data']
          : response;
      if (rawList is! List) {
        throw const ApiException('استجابة غير صالحة من خدمة المحاضرات');
      }
      final lectures = rawList
          .whereType<Map>()
          .map((item) => LectureModel.fromJson(Map<String, dynamic>.from(item)))
          .toList();
      state = state.copyWith(lectures: lectures, isLoading: false);
    } catch (error) {
      state = state.copyWith(
        lectures: const [],
        isLoading: false,
        error: sanitizeApiError(error),
      );
    }
  }

  AttendanceCheckInResult _mapCheckInResponse(
    dynamic response,
    String wifiSsid,
  ) {
    final body = response is Map ? response : <String, dynamic>{};
    return AttendanceCheckInResult(
      success: body['success'] == true,
      message: (body['message'] ?? 'تعذر تسجيل الحضور').toString(),
      timestamp: (body['timestamp'] ?? DateTime.now().toIso8601String())
          .toString(),
      // SSID is untrusted client metadata; only the server's verdict counts.
      networkVerified: body['networkVerified'] == true,
      wifiSsid: (body['wifiSsid'] ?? wifiSsid).toString(),
      // Server signals idempotent replay; never client-inferred.
      alreadyCheckedIn: body['alreadyCheckedIn'] == true,
    );
  }

  Future<String> _fetchCheckInChallenge(String lectureId) async {
    final client = _ref.read(apiClientProvider);
    final response = await client.post(
      '/lectures/$lectureId/check-in-challenge',
      body: const <String, dynamic>{},
    );
    final challenge = response is Map ? response['challenge'] : null;
    if (challenge is! String ||
        !RegExp(r'^CHK_LECTURE:[^:]+:\d{1,12}:[a-f0-9]{20}$')
            .hasMatch(challenge)) {
      throw const ApiException('تعذر الحصول على تحدي حضور صالح.', statusCode: 502);
    }
    return challenge;
  }

  Future<AttendanceCheckInResult> _postCheckIn({
    required String lectureId,
    required Map<String, dynamic> payload,
    required String wifiSsid,
  }) async {
    try {
      final client = _ref.read(apiClientProvider);
      final challenge = await _fetchCheckInChallenge(lectureId);
      final response = await client.post(
        '/lectures/$lectureId/check-in',
        body: <String, dynamic>{...payload, 'challenge': challenge},
      );
      final result = _mapCheckInResponse(response, wifiSsid);
      if (result.success) {
        unawaited(
          _ref.read(studentStatusProvider.notifier).fetchStudentStatus(),
        );
      }
      return result;
    } catch (error) {
      return AttendanceCheckInResult(
        success: false,
        message: sanitizeApiError(error),
        timestamp: DateTime.now().toIso8601String(),
        networkVerified: false,
        wifiSsid: wifiSsid,
        error: _classifyCheckInError(error),
      );
    }
  }

  /// Best-effort, non-sensitive classification for UI state. Never inspects or
  /// returns tokens; server stays authoritative for attendance. Ambiguous cases
  /// fall back to `unknown`, not a claimed defect.
  static AttendanceCheckInError _classifyCheckInError(Object error) {
    if (error is! ApiException) return AttendanceCheckInError.network;
    final msg = error.message;
    final lower = msg.toLowerCase();
    final isNetwork = error.statusCode == 504 ||
        lower.contains('الاتصال بالخادم') ||
        lower.contains('مهلة الاتصال') ||
        lower.contains('network');
    if (isNetwork) return AttendanceCheckInError.network;
    if (msg.contains('انتهت صلاحية')) return AttendanceCheckInError.expiredQr;
    if (msg.contains('QR') &&
        (msg.contains('غير صحيح') || msg.contains('لمحاضرة أخرى'))) {
      return AttendanceCheckInError.invalidQr;
    }
    if (error.statusCode >= 500) return AttendanceCheckInError.server;
    return AttendanceCheckInError.unknown;
  }

  Future<AttendanceCheckInResult> checkInWithQrToken({
    required String lectureId,
    required String qrToken,
    required String wifiSsid,
  }) {
    return _postCheckIn(
      lectureId: lectureId,
      payload: {'qrToken': qrToken, 'wifiSsid': wifiSsid},
      wifiSsid: wifiSsid,
    );
  }

  Future<AttendanceCheckInResult> checkInWithPasscode({
    required String lectureId,
    required String passcode,
    required String wifiSsid,
  }) {
    return _postCheckIn(
      lectureId: lectureId,
      payload: {'passcode': passcode, 'wifiSsid': wifiSsid},
      wifiSsid: wifiSsid,
    );
  }

  Future<void> _sendHeartbeat(String lectureId) async {
    try {
      final client = _ref.read(apiClientProvider);
      await client.post(
        '/lectures/$lectureId/heartbeat',
        body: {'durationSeconds': 60},
      );
    } catch (error) {
      // Presence pings are best effort; surface the failure instead of
      // silently pretending the server accepted them.
      state = state.copyWith(error: sanitizeApiError(error));
    }
  }

  void startOnlineHeartbeat(String lectureId) {
    _heartbeatTimer?.cancel();
    state = state.copyWith(
      activeOnlineLectureId: lectureId,
      activeOnlineSeconds: 0,
      clearError: true,
    );

    _heartbeatTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      final newSecs = state.activeOnlineSeconds + 1;
      state = state.copyWith(activeOnlineSeconds: newSecs);

      if (newSecs % 60 == 0) {
        unawaited(_sendHeartbeat(lectureId));
        unawaited(
          _ref.read(studentStatusProvider.notifier).fetchStudentStatus(),
        );
      }
    });
  }

  void stopOnlineHeartbeat() {
    _heartbeatTimer?.cancel();
    state = state.copyWith(
      clearActiveOnlineLecture: true,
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

final lectureProvider =
    StateNotifierProvider<LectureNotifier, LectureState>((ref) {
  return LectureNotifier(ref);
});
