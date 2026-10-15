import 'package:flutter/material.dart';

class AppStrings {
  final String appTitle;
  final String welcomeMessage;
  final String loginTitle;
  final String emailLabel;
  final String passwordLabel;
  final String institutionSlugLabel;
  final String roleSelectLabel;
  final String loginButton;
  final String dashboardTitle;
  final String activeInstitution;
  final String userRoleLabel;
  final String currentPlatformLabel;
  final String switchLanguage;
  final String multiTenancyBadge;
  final String secureStorageBadge;
  final String roleAdmin;
  final String roleFaculty;
  final String roleStudent;
  final String navHome;
  final String navCourses;
  final String navStudents;
  final String navSettings;
  final String navProfile;
  final String navLogout;
  final String navCentralScheduling;
  final String navDepartments;
  final String navLevels;
  final String navFaculty;
  final String navReports;
  final String navKnowledgeBase;
  final String navLearningIdentity;
  final String navLectures;
  final String themeLight;
  final String themeDark;
  final String themeSystem;
  final String logoutConfirmTitle;
  final String logoutConfirmMessage;
  final String cancel;
  final String editProfileTitle;
  final String nameLabel;
  final String save;

  const AppStrings({
    required this.appTitle,
    required this.welcomeMessage,
    required this.loginTitle,
    required this.emailLabel,
    required this.passwordLabel,
    required this.institutionSlugLabel,
    required this.roleSelectLabel,
    required this.loginButton,
    required this.dashboardTitle,
    required this.activeInstitution,
    required this.userRoleLabel,
    required this.currentPlatformLabel,
    required this.switchLanguage,
    required this.multiTenancyBadge,
    required this.secureStorageBadge,
    required this.roleAdmin,
    required this.roleFaculty,
    required this.roleStudent,
    required this.navHome,
    required this.navCourses,
    required this.navStudents,
    required this.navSettings,
    required this.navProfile,
    required this.navLogout,
    required this.navCentralScheduling,
    required this.navDepartments,
    required this.navLevels,
    required this.navFaculty,
    required this.navReports,
    required this.navKnowledgeBase,
    required this.navLearningIdentity,
    required this.navLectures,
    required this.themeLight,
    required this.themeDark,
    required this.themeSystem,
    required this.logoutConfirmTitle,
    required this.logoutConfirmMessage,
    required this.cancel,
    required this.editProfileTitle,
    required this.nameLabel,
    required this.save,
  });

  static const AppStrings ar = AppStrings(
    appTitle: 'منصة جسور التعليمية',
    welcomeMessage: 'مرحباً بك في منصة جسور - بيئة التعلم المتقدمة',
    loginTitle: 'تسجيل الدخول إلى حسابك',
    emailLabel: 'البريد الإلكتروني',
    passwordLabel: 'كلمة المرور',
    institutionSlugLabel: 'رمز / اسم المؤسسة التعليمية (institutionSlug)',
    roleSelectLabel: 'اختر دور المستخدم في المنظومة',
    loginButton: 'تسجيل الدخول',
    dashboardTitle: 'لوحة التحكم الرئيسية',
    activeInstitution: 'المؤسسة النشطة',
    userRoleLabel: 'الدور الوظيفي',
    currentPlatformLabel: 'منصة التشغيل الحالية',
    switchLanguage: 'English',
    multiTenancyBadge: 'نظام عزل البيانات (Multi-tenancy) مفعّل بنجاح',
    secureStorageBadge: 'التوكن محفوظ بأمان عبر flutter_secure_storage',
    roleAdmin: 'مدير نظام (Admin)',
    roleFaculty: 'عضو هيئة تدريس (Faculty)',
    roleStudent: 'طالب (Student)',
    navHome: 'الرئيسية',
    navCourses: 'المقررات الدراسية',
    navStudents: 'الطلاب والفصول',
    navSettings: 'الإعدادات',
    navProfile: 'الملف الشخصي',
    navLogout: 'تسجيل الخروج',
    navCentralScheduling: 'الجدولة المركزية',
    navDepartments: 'الأقسام الأكاديمية',
    navLevels: 'المستويات الدراسية',
    navFaculty: 'أعضاء هيئة التدريس',
    navReports: 'التقارير والإحصائيات',
    navKnowledgeBase: 'قاعدة المعرفة',
    navLearningIdentity: 'الهوية التعلمية',
    navLectures: 'المحاضرات والـ Engagement',
    themeLight: 'فاتح (Light)',
    themeDark: 'داكن (Dark)',
    themeSystem: 'الافتراضي للنظام (System)',
    logoutConfirmTitle: 'تأكيد تسجيل الخروج',
    logoutConfirmMessage: 'هل أنت متأكد من رغبتك في تسجيل الخروج من الحساب؟',
    cancel: 'إلغاء',
    editProfileTitle: 'تعديل بيانات الملف الشخصي',
    nameLabel: 'الاسم الكامل',
    save: 'حفظ والتحديث',
  );

  static const AppStrings en = AppStrings(
    appTitle: 'Jeasr Educational Platform',
    welcomeMessage: 'Welcome to Jeasr - Advanced Learning Environment',
    loginTitle: 'Sign in to your account',
    emailLabel: 'Email Address',
    passwordLabel: 'Password',
    institutionSlugLabel: 'Institution Code / Slug (institutionSlug)',
    roleSelectLabel: 'Select User Role',
    loginButton: 'Sign In',
    dashboardTitle: 'Main Dashboard',
    activeInstitution: 'Active Institution',
    userRoleLabel: 'User Role',
    currentPlatformLabel: 'Current Operating Platform',
    switchLanguage: 'العربية',
    multiTenancyBadge: 'Multi-Tenancy Data Isolation Active',
    secureStorageBadge: 'Token Secured via flutter_secure_storage',
    roleAdmin: 'System Admin',
    roleFaculty: 'Faculty / Teacher',
    roleStudent: 'Student',
    navHome: 'Home',
    navCourses: 'Courses',
    navStudents: 'Students',
    navSettings: 'Settings',
    navProfile: 'Profile',
    navLogout: 'Logout',
    navCentralScheduling: 'Central Scheduling',
    navDepartments: 'Academic Departments',
    navLevels: 'Academic Levels',
    navFaculty: 'Faculty Members',
    navReports: 'Reports & Analytics',
    navKnowledgeBase: 'Knowledge Base',
    navLearningIdentity: 'Learning Identity',
    navLectures: 'Lectures & Engagement',
    themeLight: 'Light Mode',
    themeDark: 'Dark Mode',
    themeSystem: 'System Default',
    logoutConfirmTitle: 'Confirm Logout',
    logoutConfirmMessage: 'Are you sure you want to log out of your account?',
    cancel: 'Cancel',
    editProfileTitle: 'Edit User Profile',
    nameLabel: 'Full Name',
    save: 'Save & Update',
  );

  static AppStrings of(BuildContext context) {
    final locale = Localizations.localeOf(context);
    return locale.languageCode == 'en' ? en : ar;
  }
}
