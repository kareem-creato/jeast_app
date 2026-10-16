import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../packages/design_system/jeasr_ui_components.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/providers/auth_provider.dart';

class FacultyLoginScreen extends ConsumerStatefulWidget {
  const FacultyLoginScreen({super.key});

  @override
  ConsumerState<FacultyLoginScreen> createState() => _FacultyLoginScreenState();
}

class _FacultyLoginScreenState extends ConsumerState<FacultyLoginScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _institutionSlugController = TextEditingController(text: 'jeasr-demo');

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _institutionSlugController.dispose();
    super.dispose();
  }

  void _handleLogin() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text.trim();
    final slug = _institutionSlugController.text.trim();

    if (email.isEmpty || password.isEmpty || slug.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('يرجى ملء جميع البيانات المطلوبة')),
      );
      return;
    }

    final success = await ref.read(authProvider.notifier).login(
          email: email,
          password: password,
          institutionSlug: slug,
          role: UserRole.faculty,
        );

    if (success && mounted) {
      context.go('/faculty-home');
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final cardColor = isDark ? AppColors.darkSurface : AppColors.lightSurface;
    final titleColor = isDark ? AppColors.darkTextPrimary : AppColors.deepMidnightBlue;
    final subtitleColor = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;

    return Scaffold(
      backgroundColor: AppColors.deepMidnightBlue,
      body: Theme(
        data: Theme.of(context).copyWith(
          colorScheme: Theme.of(context).colorScheme.copyWith(primary: AppColors.facultyAccent),
        ),
        child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: Container(
            constraints: const BoxConstraints(maxWidth: 440),
            padding: const EdgeInsets.all(32),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: isDark ? AppColors.darkBorder : AppColors.lightBorder),
              boxShadow: [
                BoxShadow(color: Colors.black.withValues(alpha: 0.25), blurRadius: 20),
              ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                    ),
                    child: ClipOval(
                      child: Image.asset('assets/brand/jeasr_logo.jpg', width: 72, height: 72, fit: BoxFit.cover),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'تسجيل الدخول - جسر عضو هيئة التدريس',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: titleColor),
                ),
                const SizedBox(height: 4),
                Text(
                  'jeasr Faculty Login',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: subtitleColor, fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 24),

                if (authState.errorMessage != null) ...[
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: isDark ? Colors.red.shade900.withValues(alpha: 0.3) : Colors.red.shade50,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.red.shade300),
                    ),
                    child: Text(
                      authState.errorMessage!,
                      style: TextStyle(color: isDark ? Colors.red.shade200 : Colors.red.shade900, fontSize: 13, fontWeight: FontWeight.bold),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],

                JeasrTextField(
                  label: 'معرف المؤسسة التعليمية (Slug)',
                  hint: 'jeasr-demo',
                  controller: _institutionSlugController,
                  prefixIcon: Icons.account_balance_outlined,
                ),
                const SizedBox(height: 16),
                JeasrTextField(
                  label: 'البريد الإلكتروني لعضو هيئة التدريس',
                  hint: 'faculty@jeasr.edu',
                  controller: _emailController,
                  prefixIcon: Icons.email_outlined,
                ),
                const SizedBox(height: 16),
                JeasrTextField(
                  label: 'كلمة المرور',
                  isPassword: true,
                  controller: _passwordController,
                  prefixIcon: Icons.lock_outline,
                ),
                const SizedBox(height: 24),

                JeasrButton(
                  label: 'دخول حساب عضو هيئة التدريس',
                  onPressed: _handleLogin,
                  isLoading: authState.isLoading,
                ),
                const SizedBox(height: 16),
                TextButton(
                  onPressed: () => context.go('/faculty-register'),
                  child: Text(
                    'تقديم طلب انضمام عضو هيئة تدريس جديد',
                    style: TextStyle(color: isDark ? AppColors.warmGold : AppColors.facultyAccent, fontWeight: FontWeight.bold),
                  ),
                ),
              ],
            ),
          ),
        ),
        ),
      ),
    );
  }
}
