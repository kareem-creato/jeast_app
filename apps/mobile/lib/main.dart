import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'apps/student/student_app.dart';
import 'apps/faculty/faculty_app.dart';
import 'apps/institution/institution_app.dart';
import 'packages/design_system/app_colors.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    const ProviderScope(
      child: JeasrAppLauncher(),
    ),
  );
}

class JeasrAppLauncher extends StatefulWidget {
  const JeasrAppLauncher({super.key});

  @override
  State<JeasrAppLauncher> createState() => _JeasrAppLauncherState();
}

class _JeasrAppLauncherState extends State<JeasrAppLauncher> {
  // 0: launcher chooser, 1: Student, 2: Faculty, 3: Institution.
  int _selectedTargetApp = 0;

  @override
  Widget build(BuildContext context) {
    if (_selectedTargetApp == 1) {
      return const JeasrStudentApp();
    } else if (_selectedTargetApp == 2) {
      return const JeasrFacultyApp();
    } else if (_selectedTargetApp == 3) {
      return const JeasrInstitutionApp();
    }

    return MaterialApp(
      title: 'jeasr / جسر - اختيار منصة التطبيق',
      debugShowCheckedModeBanner: false,
      builder: (context, child) => Directionality(
        textDirection: TextDirection.rtl,
        child: child ?? const SizedBox.shrink(),
      ),
      home: Scaffold(
        backgroundColor: AppColors.deepMidnightBlue,
        body: Center(
          child: Container(
            constraints: const BoxConstraints(maxWidth: 520),
            margin: const EdgeInsets.all(24),
            padding: const EdgeInsets.all(32),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(24),
              boxShadow: [
                BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 20),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: const BoxDecoration(
                    color: AppColors.deepMidnightBlue,
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.school_rounded, size: 48, color: AppColors.warmGold),
                ),
                const SizedBox(height: 16),
                const Text(
                  'منظومة منصات جسر / jeasr',
                  style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue),
                ),
                const SizedBox(height: 6),
                const Text(
                  'اختر بيئة التطبيق المستقلة للتشغيل والمعاينة:',
                  style: TextStyle(fontSize: 13, color: AppColors.neutralTextMuted),
                ),
                const SizedBox(height: 28),

                // 1. jeasr Student
                ListTile(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: const BorderSide(color: AppColors.warmGold, width: 1.5),
                  ),
                  tileColor: Colors.amber.shade50,
                  leading: const Icon(Icons.person_pin_rounded, color: AppColors.burgundy, size: 32),
                  title: const Text('1. تطبيق جسر الطالب (jeasr Student)', style: TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: const Text('المساعد الذكي، حالة الطالب، الحضور والغياب، والمحاضرات', style: TextStyle(fontSize: 11)),
                  trailing: const Icon(Icons.arrow_forward_ios_rounded, size: 16),
                  onTap: () => setState(() => _selectedTargetApp = 1),
                ),
                const SizedBox(height: 14),

                // 2. jeasr Faculty
                ListTile(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: const BorderSide(color: AppColors.electricViolet, width: 1.5),
                  ),
                  tileColor: Colors.purple.shade50,
                  leading: const Icon(Icons.psychology_alt_rounded, color: AppColors.electricViolet, size: 32),
                  title: const Text('2. تطبيق جسر عضو هيئة التدريس (jeasr Faculty)', style: TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: const Text('إنشاء وتأكيد المحاضرات، رفع تسجيلات R2/S3، وتحليلات التفاعل', style: TextStyle(fontSize: 11)),
                  trailing: const Icon(Icons.arrow_forward_ios_rounded, size: 16),
                  onTap: () => setState(() => _selectedTargetApp = 2),
                ),
                const SizedBox(height: 14),

                // 3. jeasr Institution
                ListTile(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: const BorderSide(color: AppColors.burgundy, width: 1.5),
                  ),
                  tileColor: Colors.red.shade50,
                  leading: const Icon(Icons.account_balance_rounded, color: AppColors.burgundy, size: 32),
                  title: const Text('3. تطبيق جسر إدارة المؤسسة (jeasr Institution)', style: TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: const Text('لوحة التحكم، الجدولة المركزية وفحص التعارضات، وقاعدة المعرفة', style: TextStyle(fontSize: 11)),
                  trailing: const Icon(Icons.arrow_forward_ios_rounded, size: 16),
                  onTap: () => setState(() => _selectedTargetApp = 3),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
