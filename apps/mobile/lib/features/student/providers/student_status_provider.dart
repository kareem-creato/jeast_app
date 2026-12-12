import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/api_client.dart';
import '../domain/student_status_model.dart';

class StudentStatusNotifier
    extends StateNotifier<AsyncValue<StudentStatusModel>> {
  final Ref _ref;

  StudentStatusNotifier(this._ref) : super(const AsyncValue.loading()) {
    fetchStudentStatus();
  }

  /// The authoritative student endpoint derives identity from the JWT. There
  /// is deliberately no demo/offline fallback: a failed request is shown as
  /// an error rather than fabricating academic records.
  Future<void> fetchStudentStatus() async {
    state = const AsyncValue.loading();
    try {
      final client = _ref.read(apiClientProvider);
      final json = await client.get('/student/status');

      if (json is Map<String, dynamic>) {
        state = AsyncValue.data(StudentStatusModel.fromJson(json));
      } else {
        state = AsyncValue.error(
          'استجابة غير صالحة من خدمة حالة الطالب',
          StackTrace.current,
        );
      }
    } catch (error, stackTrace) {
      state = AsyncValue.error(sanitizeApiError(error), stackTrace);
    }
  }

  /// Submits through the protected student endpoint, then reloads the
  /// authoritative status. Returns null on success or a sanitized error that
  /// the UI can display; a local-only state change is never treated as success.
  Future<String?> submitAssessment(
    String assessmentId, {
    String? submissionText,
    String? fileUrl,
  }) async {
    final body = <String, dynamic>{};
    if (submissionText != null && submissionText.trim().isNotEmpty) {
      body['submissionText'] = submissionText.trim();
    }
    if (fileUrl != null && fileUrl.trim().isNotEmpty) {
      body['fileUrl'] = fileUrl.trim();
    }
    if (body.isEmpty) {
      return 'يرجى كتابة نص التسليم قبل الإرسال.';
    }
    try {
      await _ref.read(apiClientProvider).post(
            '/assessments/$assessmentId/submit',
            body: body,
          );
      await fetchStudentStatus();
      return null;
    } catch (error) {
      return sanitizeApiError(
        error,
        fallback: 'تعذر إرسال التقييم. تحقق من الاتصال وحاول مجدداً.',
      );
    }
  }
}

final studentStatusProvider =
    StateNotifierProvider<StudentStatusNotifier, AsyncValue<StudentStatusModel>>(
  (ref) => StudentStatusNotifier(ref),
);
