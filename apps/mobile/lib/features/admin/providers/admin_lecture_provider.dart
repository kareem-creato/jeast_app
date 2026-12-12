import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../../lecture/providers/lecture_provider.dart';
import '../domain/admin_lecture_model.dart';

class AdminLectureState {
  final Map<String, LectureEngagementModel> engagements;
  final bool isProcessing;
  final String? conflictAlert;
  final String? error;

  const AdminLectureState({
    required this.engagements,
    required this.isProcessing,
    this.conflictAlert,
    this.error,
  });

  AdminLectureState copyWith({
    Map<String, LectureEngagementModel>? engagements,
    bool? isProcessing,
    String? conflictAlert,
    String? error,
    bool clearMessages = false,
  }) {
    return AdminLectureState(
      engagements: engagements ?? this.engagements,
      isProcessing: isProcessing ?? this.isProcessing,
      conflictAlert: clearMessages ? null : conflictAlert ?? this.conflictAlert,
      error: clearMessages ? null : error ?? this.error,
    );
  }
}

/// Staff-only lecture management. Every mutation goes through the protected
/// NestJS endpoints; the backend derives the tenant and the faculty owner from
/// the verified JWT. There are no local/demo writes.
class AdminLectureNotifier extends StateNotifier<AdminLectureState> {
  final Ref _ref;

  AdminLectureNotifier(this._ref)
      : super(const AdminLectureState(
          engagements: {},
          isProcessing: false,
        ));

  /// Engagement analytics come from the authoritative lecture detail endpoint
  /// (which joins real LectureEngagement rows). Missing analytics are shown as
  /// zeros, never invented numbers.
  Future<void> loadEngagements() async {
    final lectures = _ref.read(lectureProvider).lectures;
    if (lectures.isEmpty) return;
    final client = _ref.read(apiClientProvider);
    final loaded = <String, LectureEngagementModel>{};
    for (final lecture in lectures) {
      try {
        final detail = await client.get('/lectures/${lecture.id}') as Map;
        final rows = detail['engagements'] as List? ?? [];
        for (final row in rows) {
          if (row is! Map) continue;
          final engagement = LectureEngagementModel.fromJson(
            Map<String, dynamic>.from(row),
          );
          loaded[engagement.lectureId] = engagement;
        }
        final attendanceCount = detail['attendanceCount'];
        final existing = loaded[lecture.id];
        if (existing == null) {
          loaded[lecture.id] = LectureEngagementModel(
            id: '',
            lectureId: lecture.id,
            totalAttendees: (attendanceCount as num?)?.toInt() ?? 0,
            averageStayMinutes: 0,
            engagementScore: 0,
            recordingUrl: detail['recordingUrl']?.toString(),
          );
        }
      } catch (_) {
        // One unavailable lecture must not invalidate the whole dashboard.
      }
    }
    state = state.copyWith(engagements: loaded);
  }

  Future<LectureConflictCheckResult> createLecture({
    required String title,
    required String courseId,
    required String typeStr,
    required String locationName,
    required DateTime startTime,
    required DateTime endTime,
    String? academicYearId,
    String? facultyId,
  }) async {
    state = state.copyWith(isProcessing: true, clearMessages: true);
    try {
      final client = _ref.read(apiClientProvider);
      await client.post(
        '/lectures',
        body: {
          'title': title,
          'courseId': courseId,
          'type': typeStr,
          'startTime': startTime.toUtc().toIso8601String(),
          'endTime': endTime.toUtc().toIso8601String(),
          if (locationName.isNotEmpty) 'locationName': locationName,
          // actual `AcademicYear.id`, optional; backend re-validates tenant.
          'academicYearId': ?academicYearId,
          // actual assigned lecturer `User.id`; optional; backend re-validates
          // `FacultyCourse` + institution; not assuming creator/ADMIN is lecturer.
          'facultyId': ?facultyId,
        },
      );
      await _ref.read(lectureProvider.notifier).fetchLectures();
      await loadEngagements();
      state = state.copyWith(isProcessing: false, clearMessages: true);
      return LectureConflictCheckResult(
        hasConflict: false,
        message: 'تم جدولة المحاضرة بنجاح دون أي تعارضات',
        success: true, // server-confirmed `client.post` + re-fetch succeeded
      );
    } catch (error) {
      final message = sanitizeApiError(error);
      final isConflict = message.contains('تعارض');
      state = state.copyWith(
        isProcessing: false,
        conflictAlert: isConflict ? message : null,
        error: isConflict ? null : message,
      );
      return LectureConflictCheckResult(
        hasConflict: isConflict,
        message: message,
      );
    }
  }

  Future<void> deleteLecture(String lectureId) async {
    state = state.copyWith(isProcessing: true, clearMessages: true);
    try {
      final client = _ref.read(apiClientProvider);
      await client.delete('/lectures/$lectureId');
      final updated = Map<String, LectureEngagementModel>.from(state.engagements)
        ..remove(lectureId);
      state = state.copyWith(engagements: updated, isProcessing: false);
      await _ref.read(lectureProvider.notifier).fetchLectures();
    } catch (error) {
      state = state.copyWith(
        isProcessing: false,
        error: sanitizeApiError(error),
      );
    }
  }

  Future<bool> uploadRecordingUrl(String lectureId, String recordingUrl) async {
    state = state.copyWith(isProcessing: true, clearMessages: true);
    try {
      final client = _ref.read(apiClientProvider);
      final response = await client.post(
        '/lectures/$lectureId/recording',
        body: {'recordingUrl': recordingUrl},
      ) as Map;
      final existing = state.engagements[lectureId];
      final updated = LectureEngagementModel.fromJson({
        'id': response['id'] ?? existing?.id ?? '',
        'lectureId': response['lectureId'] ?? lectureId,
        'totalAttendees': response['totalAttendees'] ??
            existing?.totalAttendees ??
            0,
        'averageStayMinutes': response['averageStayMinutes'] ??
            existing?.averageStayMinutes ??
            0,
        'engagementScore': response['engagementScore'] ??
            existing?.engagementScore ??
            0,
        'recordingUrl': response['recordingUrl'] ?? recordingUrl,
      });
      state = state.copyWith(
        engagements: {...state.engagements, lectureId: updated},
        isProcessing: false,
      );
      return true;
    } catch (error) {
      state = state.copyWith(
        isProcessing: false,
        error: sanitizeApiError(error),
      );
      return false;
    }
  }

  bool _rescheduling = false;
  bool get isRescheduling => _rescheduling;

  /// Drag-and-drop is re-resolved through the backend scheduling solver; a
  /// client-side fake date change is never persisted locally. **Backend is
  /// authoritative.** Returns `true` only on server-confirmed persistence.
  ///
  /// - Supports hour-level moves + resizing via optional explicit [end]; when
  ///   [end] is null, **duration is preserved** (existing behavior).
  /// - UTC ISO `@IsDateString`; preserves existing timezone contract.
  /// - Prevents accidental duplicate submissions ([_rescheduling]).
  /// - On rejection/failure: restores previous position (no optimistic local
  ///   move retained) and **re-fetches** to reconcile; returns `false`.
  /// - On success: re-fetches schedule; returns `true`.
  Future<bool> rescheduleLectureDragDrop(
    String lectureId,
    DateTime newDate, {
    DateTime? end,
  }) async {
    if (_rescheduling) return false; // no duplicate concurrent submission
    _rescheduling = true;
    state = state.copyWith(isProcessing: true, clearMessages: true);
    try {
      DateTime start;
      DateTime endTime;
      if (end != null) {
        start = newDate;
        endTime = end;
      } else {
        final detail = await _ref
            .read(apiClientProvider)
            .get('/lectures/$lectureId') as Map;
        final originalStart =
            DateTime.tryParse(detail['startTime']?.toString() ?? '');
        final originalEnd =
            DateTime.tryParse(detail['endTime']?.toString() ?? '');
        if (originalStart == null || originalEnd == null) {
          throw const ApiException('تعذر قراءة موعد المحاضرة من الخادم');
        }
        final duration = originalEnd.difference(originalStart);
        start = newDate;
        endTime = newDate.add(duration); // duration preservation
      }
      if (!endTime.isAfter(start)) {
        throw const ApiException('وقت نهاية المحاضرة يجب أن يكون بعد وقت البداية');
      }
      // The calendar can propose a slot; persistence + conflict checks are
      // performed by the protected server endpoint (faculty/room/tenant/etc.).
      await _ref.read(apiClientProvider).patch(
            '/lectures/$lectureId/reschedule',
            body: {
              'startTime': start.toUtc().toIso8601String(),
              'endTime': endTime.toUtc().toIso8601String(),
            },
          );
      await _ref.read(lectureProvider.notifier).fetchLectures(); // reconcile
      state = state.copyWith(isProcessing: false, clearMessages: true);
      return true;
    } catch (error) {
      // rollback: no local optimistic move kept; reconcile with server truth
      try {
        await _ref.read(lectureProvider.notifier).fetchLectures();
      } catch (_) {}
      state = state.copyWith(
        isProcessing: false,
        error: sanitizeApiError(error),
      );
      return false;
    } finally {
      _rescheduling = false;
    }
  }
}

final adminLectureProvider =
    StateNotifierProvider<AdminLectureNotifier, AdminLectureState>((ref) {
  return AdminLectureNotifier(ref);
});
