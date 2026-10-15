import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../domain/student_status_model.dart';

class StudentStatusNotifier extends StateNotifier<AsyncValue<StudentStatusModel>> {
  final Ref _ref;

  StudentStatusNotifier(this._ref) : super(const AsyncValue.loading()) {
    fetchStudentStatus();
  }

  Future<void> fetchStudentStatus() async {
    state = const AsyncValue.loading();
    try {
      final client = _ref.read(apiClientProvider);
      final json = await client.get('/users/student-status');

      if (json is Map<String, dynamic>) {
        final model = StudentStatusModel.fromJson(json);
        state = AsyncValue.data(model);
      } else {
        state = AsyncValue.data(StudentStatusModel.demo());
      }
    } catch (e) {
      // Fallback to demo model on error for clean UI experience if offline
      state = AsyncValue.data(StudentStatusModel.demo());
    }
  }

  void markAssessmentSubmitted(String assessmentId) {
    state.whenData((currentData) {
      final updatedAssessments = currentData.pendingAssessments.map((a) {
        if (a.id == assessmentId) {
          return PendingAssessmentModel(
            id: a.id,
            courseName: a.courseName,
            title: a.title,
            dueDate: a.dueDate,
            daysRemaining: a.daysRemaining,
            isSubmitted: true,
          );
        }
        return a;
      }).where((a) => !a.isSubmitted).toList();

      final updatedModel = StudentStatusModel(
        studentName: currentData.studentName,
        studentEmail: currentData.studentEmail,
        totalAttendancePercentage: currentData.totalAttendancePercentage,
        totalCoursesCount: currentData.totalCoursesCount,
        overallGpa: currentData.overallGpa,
        attendances: currentData.attendances,
        grades: currentData.grades,
        pendingAssessments: updatedAssessments,
      );

      state = AsyncValue.data(updatedModel);
    });
  }
}

final studentStatusProvider =
    StateNotifierProvider<StudentStatusNotifier, AsyncValue<StudentStatusModel>>((ref) {
  return StudentStatusNotifier(ref);
});
