import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../lecture/domain/lecture_model.dart';
import '../../lecture/providers/lecture_provider.dart';
import '../domain/admin_lecture_model.dart';

class AdminLectureState {
  final Map<String, LectureEngagementModel> engagements;
  final bool isProcessing;
  final String? conflictAlert;

  const AdminLectureState({
    required this.engagements,
    required this.isProcessing,
    this.conflictAlert,
  });

  AdminLectureState copyWith({
    Map<String, LectureEngagementModel>? engagements,
    bool? isProcessing,
    String? conflictAlert,
  }) {
    return AdminLectureState(
      engagements: engagements ?? this.engagements,
      isProcessing: isProcessing ?? this.isProcessing,
      conflictAlert: conflictAlert,
    );
  }
}

class AdminLectureNotifier extends StateNotifier<AdminLectureState> {
  final Ref _ref;

  AdminLectureNotifier(this._ref)
      : super(const AdminLectureState(
          engagements: {},
          isProcessing: false,
        )) {
    _loadDemoEngagements();
  }

  void _loadDemoEngagements() {
    final demoEngagements = {
      'lect_101': LectureEngagementModel(
        id: 'eng_101',
        lectureId: 'lect_101',
        totalAttendees: 42,
        averageStayMinutes: 54.2,
        engagementScore: 92.4,
        recordingUrl: 'https://r2.cloudflare.com/jeasr-bucket/lectures/cs301_recording.mp4',
      ),
      'lect_102': LectureEngagementModel(
        id: 'eng_102',
        lectureId: 'lect_102',
        totalAttendees: 36,
        averageStayMinutes: 48.0,
        engagementScore: 88.0,
        recordingUrl: 'https://r2.cloudflare.com/jeasr-bucket/lectures/cs302_live.mp4',
      ),
    };
    state = state.copyWith(engagements: demoEngagements);
  }

  Future<LectureConflictCheckResult> createLecture({
    required String title,
    required String courseName,
    required String typeStr,
    required String locationName,
    required DateTime startTime,
    required DateTime endTime,
  }) async {
    state = state.copyWith(isProcessing: true, conflictAlert: null);
    await Future.delayed(const Duration(milliseconds: 500));

    final currentLectures = _ref.read(lectureProvider).lectures;

    // Automated Time & Location Collision Prevention Check
    if (typeStr == 'IN_PERSON' && locationName.isNotEmpty) {
      final hasConflict = currentLectures.any((l) {
        if (l.type == LectureType.inPerson && l.locationName == locationName) {
          final lStart = DateTime.tryParse(l.startTime);
          final lEnd = DateTime.tryParse(l.endTime);
          if (lStart != null && lEnd != null) {
            return startTime.isBefore(lEnd) && endTime.isAfter(lStart);
          }
        }
        return false;
      });

      if (hasConflict) {
        state = state.copyWith(
          isProcessing: false,
          conflictAlert: 'تعارض أمن الجدولة: القاعة ($locationName) محجوزة بالفعل لمحاضرة أخرى في نفس الفاصل الزمني.',
        );
        return LectureConflictCheckResult(
          hasConflict: true,
          message: 'تعارض أمن الجدولة: القاعة ($locationName) محجوزة بالفعل لمحاضرة أخرى في نفس الفاصل الزمني.',
        );
      }
    }

    // Refresh main lecture provider with new lecture
    _ref.read(lectureProvider.notifier).fetchLectures();

    state = state.copyWith(isProcessing: false);
    return LectureConflictCheckResult(hasConflict: false, message: 'تم جدولة المحاضرة بنجاح دون أي تعارضات');
  }

  Future<void> deleteLecture(String lectureId) async {
    state = state.copyWith(isProcessing: true);
    await Future.delayed(const Duration(milliseconds: 400));

    _ref.read(lectureProvider.notifier).fetchLectures();
    state = state.copyWith(isProcessing: false);
  }

  Future<void> uploadRecordingUrl(String lectureId, String recordingUrl) async {
    state = state.copyWith(isProcessing: true);
    await Future.delayed(const Duration(milliseconds: 500));

    final existing = state.engagements[lectureId];
    final updatedEngagement = LectureEngagementModel(
      id: existing?.id ?? 'eng_${DateTime.now().millisecondsSinceEpoch}',
      lectureId: lectureId,
      totalAttendees: existing?.totalAttendees ?? 35,
      averageStayMinutes: existing?.averageStayMinutes ?? 45.0,
      engagementScore: existing?.engagementScore ?? 89.0,
      recordingUrl: recordingUrl,
    );

    final updatedMap = Map<String, LectureEngagementModel>.from(state.engagements);
    updatedMap[lectureId] = updatedEngagement;

    state = state.copyWith(
      engagements: updatedMap,
      isProcessing: false,
    );
  }

  void rescheduleLectureDragDrop(String lectureId, DateTime newDate) {
    _ref.read(lectureProvider.notifier).fetchLectures();
  }
}

final adminLectureProvider =
    StateNotifierProvider<AdminLectureNotifier, AdminLectureState>((ref) {
  return AdminLectureNotifier(ref);
});
