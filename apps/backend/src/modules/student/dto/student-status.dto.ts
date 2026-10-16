export interface CourseAttendance {
  courseId: string;
  courseName: string;
  courseCode: string;
  totalSessions: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  attendancePercentage: number;
}

export interface CourseGrade {
  courseId: string;
  courseName: string;
  courseCode: string;
  averageScore: number;
  letterGrade: string;
  gradeItems: {
    title: string;
    score: number;
    maxScore: number;
    percentage: number;
  }[];
}

export interface PendingAssessmentDto {
  id: string;
  courseName: string;
  title: string;
  dueDate: string;
  daysRemaining: number;
  isSubmitted: boolean;
}

export interface StudentStatusResponseDto {
  studentName: string;
  studentEmail: string;
  totalAttendancePercentage: number;
  totalCoursesCount: number;
  overallGpa: number;
  attendances: CourseAttendance[];
  grades: CourseGrade[];
  pendingAssessments: PendingAssessmentDto[];
}
