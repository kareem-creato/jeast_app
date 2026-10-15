enum UserRole {
  student,
  faculty,
  admin,
}

extension UserRoleExtension on UserRole {
  String get nameCode {
    switch (this) {
      case UserRole.student:
        return 'STUDENT';
      case UserRole.faculty:
        return 'FACULTY';
      case UserRole.admin:
        return 'ADMIN';
    }
  }

  String get titleAr {
    switch (this) {
      case UserRole.student:
        return 'طالب (Student)';
      case UserRole.faculty:
        return 'عضو هيئة تدريس (Faculty)';
      case UserRole.admin:
        return 'مسؤول المؤسسة (Admin)';
    }
  }

  static UserRole fromString(String roleStr) {
    switch (roleStr.toUpperCase()) {
      case 'ADMIN':
        return UserRole.admin;
      case 'FACULTY':
      case 'TEACHER':
        return UserRole.faculty;
      case 'STUDENT':
      default:
        return UserRole.student;
    }
  }
}
