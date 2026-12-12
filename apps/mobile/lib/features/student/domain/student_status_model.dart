class CourseAttendanceModel {
  final String courseId;
  final String courseName;
  final String courseCode;
  final int totalSessions;
  final int presentCount;
  final int absentCount;
  final int lateCount;
  final int attendancePercentage;

  CourseAttendanceModel({
    required this.courseId,
    required this.courseName,
    required this.courseCode,
    required this.totalSessions,
    required this.presentCount,
    required this.absentCount,
    required this.lateCount,
    required this.attendancePercentage,
  });

  factory CourseAttendanceModel.fromJson(Map<String, dynamic> json) {
    return CourseAttendanceModel(
      courseId: json['courseId'] ?? '',
      courseName: json['courseName'] ?? '',
      courseCode: json['courseCode'] ?? '',
      totalSessions: json['totalSessions'] ?? 10,
      presentCount: json['presentCount'] ?? 0,
      absentCount: json['absentCount'] ?? 0,
      lateCount: json['lateCount'] ?? 0,
      attendancePercentage: json['attendancePercentage'] ?? 0,
    );
  }
}

class GradeItemModel {
  final String title;
  final double score;
  final double maxScore;
  final int percentage;

  GradeItemModel({
    required this.title,
    required this.score,
    required this.maxScore,
    required this.percentage,
  });

  factory GradeItemModel.fromJson(Map<String, dynamic> json) {
    return GradeItemModel(
      title: json['title'] ?? '',
      score: (json['score'] as num?)?.toDouble() ?? 0.0,
      maxScore: (json['maxScore'] as num?)?.toDouble() ?? 100.0,
      percentage: json['percentage'] ?? 0,
    );
  }
}

class CourseGradeModel {
  final String courseId;
  final String courseName;
  final String courseCode;
  final int averageScore;
  final String letterGrade;
  final List<GradeItemModel> gradeItems;

  CourseGradeModel({
    required this.courseId,
    required this.courseName,
    required this.courseCode,
    required this.averageScore,
    required this.letterGrade,
    required this.gradeItems,
  });

  factory CourseGradeModel.fromJson(Map<String, dynamic> json) {
    var rawItems = json['gradeItems'] as List? ?? [];
    return CourseGradeModel(
      courseId: json['courseId'] ?? '',
      courseName: json['courseName'] ?? '',
      courseCode: json['courseCode'] ?? '',
      averageScore: json['averageScore'] ?? 0,
      letterGrade: json['letterGrade'] ?? 'N/A',
      gradeItems: rawItems.map((i) => GradeItemModel.fromJson(i)).toList(),
    );
  }
}

class PendingAssessmentModel {
  final String id;
  final String courseName;
  final String title;
  final String dueDate;
  final int daysRemaining;
  final bool isSubmitted;

  PendingAssessmentModel({
    required this.id,
    required this.courseName,
    required this.title,
    required this.dueDate,
    required this.daysRemaining,
    required this.isSubmitted,
  });

  factory PendingAssessmentModel.fromJson(Map<String, dynamic> json) {
    return PendingAssessmentModel(
      id: json['id'] ?? '',
      courseName: json['courseName'] ?? '',
      title: json['title'] ?? '',
      dueDate: json['dueDate'] ?? '',
      daysRemaining: json['daysRemaining'] ?? 0,
      isSubmitted: json['isSubmitted'] ?? false,
    );
  }
}

class StudentStatusModel {
  final String studentName;
  final String studentEmail;
  final int totalAttendancePercentage;
  final int totalCoursesCount;
  final double overallGpa;
  final List<CourseAttendanceModel> attendances;
  final List<CourseGradeModel> grades;
  final List<PendingAssessmentModel> pendingAssessments;

  StudentStatusModel({
    required this.studentName,
    required this.studentEmail,
    required this.totalAttendancePercentage,
    required this.totalCoursesCount,
    required this.overallGpa,
    required this.attendances,
    required this.grades,
    required this.pendingAssessments,
  });

  factory StudentStatusModel.fromJson(Map<String, dynamic> json) {
    var attList = json['attendances'] as List? ?? [];
    var gradeList = json['grades'] as List? ?? [];
    var assessList = json['pendingAssessments'] as List? ?? [];

    return StudentStatusModel(
      studentName: (json['studentName'] ?? '').toString(),
      studentEmail: (json['studentEmail'] ?? '').toString(),
      totalAttendancePercentage:
          (json['totalAttendancePercentage'] as num?)?.toInt() ?? 0,
      totalCoursesCount: (json['totalCoursesCount'] as num?)?.toInt() ?? 0,
      overallGpa: (json['overallGpa'] as num?)?.toDouble() ?? 0,
      attendances: attList.map((a) => CourseAttendanceModel.fromJson(a)).toList(),
      grades: gradeList.map((g) => CourseGradeModel.fromJson(g)).toList(),
      pendingAssessments: assessList.map((p) => PendingAssessmentModel.fromJson(p)).toList(),
    );
  }

}
