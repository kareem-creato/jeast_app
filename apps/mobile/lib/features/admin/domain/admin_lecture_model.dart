class LectureEngagementModel {
  final String id;
  final String lectureId;
  final int totalAttendees;
  final double averageStayMinutes;
  final double engagementScore; // 0-100%
  final String? recordingUrl;

  LectureEngagementModel({
    required this.id,
    required this.lectureId,
    required this.totalAttendees,
    required this.averageStayMinutes,
    required this.engagementScore,
    this.recordingUrl,
  });

  factory LectureEngagementModel.fromJson(Map<String, dynamic> json) {
    return LectureEngagementModel(
      id: json['id'] ?? '',
      lectureId: json['lectureId'] ?? '',
      totalAttendees: json['totalAttendees'] ?? 0,
      averageStayMinutes: (json['averageStayMinutes'] as num?)?.toDouble() ?? 0.0,
      engagementScore: (json['engagementScore'] as num?)?.toDouble() ?? 0.0,
      recordingUrl: json['recordingUrl'],
    );
  }
}

class LectureConflictCheckResult {
  final bool hasConflict;
  final String message;
  /// Server-confirmed creation succeeded (not just absence of conflict).
  final bool success;

  LectureConflictCheckResult({
    required this.hasConflict,
    required this.message,
    this.success = false,
  });
}
