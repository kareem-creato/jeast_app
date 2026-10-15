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
      studentName: json['studentName'] ?? 'طالب تجريبي',
      studentEmail: json['studentEmail'] ?? 'student@jeasr.edu',
      totalAttendancePercentage: json['totalAttendancePercentage'] ?? 90,
      totalCoursesCount: json['totalCoursesCount'] ?? 4,
      overallGpa: (json['overallGpa'] as num?)?.toDouble() ?? 3.8,
      attendances: attList.map((a) => CourseAttendanceModel.fromJson(a)).toList(),
      grades: gradeList.map((g) => CourseGradeModel.fromJson(g)).toList(),
      pendingAssessments: assessList.map((p) => PendingAssessmentModel.fromJson(p)).toList(),
    );
  }

  factory StudentStatusModel.demo() {
    return StudentStatusModel(
      studentName: 'أحمد محمود',
      studentEmail: 'ahmed@jeasr.edu',
      totalAttendancePercentage: 94,
      totalCoursesCount: 4,
      overallGpa: 3.85,
      attendances: [
        CourseAttendanceModel(
          courseId: 'c1',
          courseName: 'برمجة النظم المتقدمة',
          courseCode: 'CS301',
          totalSessions: 14,
          presentCount: 13,
          absentCount: 1,
          lateCount: 0,
          attendancePercentage: 93,
        ),
        CourseAttendanceModel(
          courseId: 'c2',
          courseName: 'قواعد البيانات والـ Multi-Tenancy',
          courseCode: 'CS302',
          totalSessions: 12,
          presentCount: 12,
          absentCount: 0,
          lateCount: 0,
          attendancePercentage: 100,
        ),
        CourseAttendanceModel(
          courseId: 'c3',
          courseName: 'الذكاء الاصطناعي وتعلم الآلة',
          courseCode: 'AI401',
          totalSessions: 10,
          presentCount: 9,
          absentCount: 1,
          lateCount: 0,
          attendancePercentage: 90,
        ),
        CourseAttendanceModel(
          courseId: 'c4',
          courseName: 'شبكات الحاسب والأمن السيبراني',
          courseCode: 'NET202',
          totalSessions: 12,
          presentCount: 11,
          absentCount: 1,
          lateCount: 0,
          attendancePercentage: 92,
        ),
      ],
      grades: [
        CourseGradeModel(
          courseId: 'c1',
          courseName: 'برمجة النظم المتقدمة',
          courseCode: 'CS301',
          averageScore: 93,
          letterGrade: 'A',
          gradeItems: [
            GradeItemModel(title: 'الاختبار النصفي (Midterm)', score: 28, maxScore: 30, percentage: 93),
            GradeItemModel(title: 'المشروع العملي (Flutter App)', score: 19, maxScore: 20, percentage: 95),
            GradeItemModel(title: 'الواجبات والأنشطة', score: 9.5, maxScore: 10, percentage: 95),
          ],
        ),
        CourseGradeModel(
          courseId: 'c2',
          courseName: 'قواعد البيانات والـ Multi-Tenancy',
          courseCode: 'CS302',
          averageScore: 97,
          letterGrade: 'A+',
          gradeItems: [
            GradeItemModel(title: 'الاختبار النصفي', score: 29.5, maxScore: 30, percentage: 98),
            GradeItemModel(title: 'مشروع Prisma Extension', score: 20, maxScore: 20, percentage: 100),
          ],
        ),
        CourseGradeModel(
          courseId: 'c3',
          courseName: 'الذكاء الاصطناعي وتعلم الآلة',
          courseCode: 'AI401',
          averageScore: 89,
          letterGrade: 'B+',
          gradeItems: [
            GradeItemModel(title: 'اختبار النماذج والـ Vector', score: 26, maxScore: 30, percentage: 87),
            GradeItemModel(title: 'تطبيق خوارزميات pgvector', score: 18.5, maxScore: 20, percentage: 92),
          ],
        ),
        CourseGradeModel(
          courseId: 'c4',
          courseName: 'شبكات الحاسب والأمن السيبراني',
          courseCode: 'NET202',
          averageScore: 86,
          letterGrade: 'B+',
          gradeItems: [
            GradeItemModel(title: 'الجانب العملي والـ Labs', score: 17, maxScore: 20, percentage: 85),
            GradeItemModel(title: 'الاختبار النصفي', score: 25.5, maxScore: 30, percentage: 85),
          ],
        ),
      ],
      pendingAssessments: [
        PendingAssessmentModel(
          id: 'a1',
          courseName: 'برمجة النظم المتقدمة (CS301)',
          title: 'تسليم شاشة حالة الطالب المتجاوبة مع Riverpod',
          dueDate: '2026-08-18',
          daysRemaining: 5,
          isSubmitted: false,
        ),
        PendingAssessmentModel(
          id: 'a2',
          courseName: 'الذكاء الاصطناعي (AI401)',
          title: 'تطبيق نماذج البحث المتجهي في NestJS',
          dueDate: '2026-08-21',
          daysRemaining: 8,
          isSubmitted: false,
        ),
        PendingAssessmentModel(
          id: 'a3',
          courseName: 'قواعد البيانات (CS302)',
          title: 'تقرير عزل البيانات والـ Security Tests',
          dueDate: '2026-08-24',
          daysRemaining: 11,
          isSubmitted: false,
        ),
      ],
    );
  }
}
