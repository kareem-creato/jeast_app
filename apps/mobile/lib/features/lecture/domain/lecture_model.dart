enum LectureType {
  inPerson,
  online,
}

extension LectureTypeExtension on LectureType {
  String get nameCode {
    return this == LectureType.inPerson ? 'IN_PERSON' : 'ONLINE';
  }

  static LectureType fromString(String str) {
    return str.toUpperCase() == 'ONLINE' ? LectureType.online : LectureType.inPerson;
  }
}

class LectureModel {
  final String id;
  final String title;
  final String courseId;
  final String courseName;
  final String facultyId;
  final String facultyName;
  final LectureType type;
  final String startTime;
  final String endTime;
  final String? locationName;
  final String? meetingUrl;
  final String institutionId;

  LectureModel({
    required this.id,
    required this.title,
    required this.courseId,
    required this.courseName,
    required this.facultyId,
    required this.facultyName,
    required this.type,
    required this.startTime,
    required this.endTime,
    this.locationName,
    this.meetingUrl,
    required this.institutionId,
  });

  factory LectureModel.fromJson(Map<String, dynamic> json) {
    return LectureModel(
      id: json['id'] ?? '',
      title: json['title'] ?? '',
      courseId: json['courseId'] ?? '',
      courseName: json['courseName'] ?? 'مادة دراسية',
      facultyId: json['facultyId'] ?? '',
      facultyName: json['facultyName'] ?? 'د. عضو هيئة تدريس',
      type: LectureTypeExtension.fromString(json['type'] ?? 'IN_PERSON'),
      startTime: json['startTime'] ?? '',
      endTime: json['endTime'] ?? '',
      locationName: json['locationName'],
      meetingUrl: json['meetingUrl'],
      institutionId: (json['institutionId'] ?? '').toString(),
    );
  }

  bool get isStartingSoon {
    try {
      final start = DateTime.parse(startTime);
      final diff = start.difference(DateTime.now()).inMinutes;
      return diff >= 0 && diff <= 15;
    } catch (_) {
      return false;
    }
  }

  bool get isActiveNow {
    try {
      final start = DateTime.parse(startTime);
      final end = DateTime.parse(endTime);
      final now = DateTime.now();
      return now.isAfter(start) && now.isBefore(end);
    } catch (_) {
      return false;
    }
  }
}

/// Machine-readable classification of a check-in failure. Server remains
/// authoritative; this only distinguishes UI states. Never carries tokens.
enum AttendanceCheckInError { invalidQr, expiredQr, network, server, unknown }

class AttendanceCheckInResult {
  final bool success;
  final String message;
  final String timestamp;
  final bool networkVerified;
  final String wifiSsid;
  final bool alreadyCheckedIn;
  final AttendanceCheckInError? error;

  AttendanceCheckInResult({
    required this.success,
    required this.message,
    required this.timestamp,
    required this.networkVerified,
    required this.wifiSsid,
    this.alreadyCheckedIn = false,
    this.error,
  });
}
