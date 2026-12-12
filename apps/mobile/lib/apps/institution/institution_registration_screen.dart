import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../packages/design_system/jeasr_ui_components.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/presentation/registration_otp_dialog.dart';

class InstitutionRegistrationScreen extends ConsumerStatefulWidget {
  const InstitutionRegistrationScreen({super.key});

  @override
  ConsumerState<InstitutionRegistrationScreen> createState() => _InstitutionRegistrationScreenState();
}

class _InstitutionRegistrationScreenState extends ConsumerState<InstitutionRegistrationScreen> {
  final _institutionNameController = TextEditingController();
  final _institutionSlugController = TextEditingController();
  final _institutionCodeController = TextEditingController();
  final _adminNameController = TextEditingController();
  final _adminEmailController = TextEditingController();
  final _adminPasswordController = TextEditingController();

  @override
  void dispose() {
    _institutionNameController.dispose();
    _institutionSlugController.dispose();
    _institutionCodeController.dispose();
    _adminNameController.dispose();
    _adminEmailController.dispose();
    _adminPasswordController.dispose();
    super.dispose();
  }

  void _handleRegister() async {
    final name = _institutionNameController.text.trim();
    final slug = _institutionSlugController.text.trim();
    final code = _institutionCodeController.text.trim();
    final adminName = _adminNameController.text.trim();
    final adminEmail = _adminEmailController.text.trim();
    final adminPassword = _adminPasswordController.text.trim();

    if (name.isEmpty || slug.isEmpty || code.isEmpty || adminName.isEmpty || adminEmail.isEmpty || adminPassword.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('يرجى تعبئة جميع حقول تسجيل المؤسسة')),
      );
      return;
    }

    final success = await ref.read(authProvider.notifier).registerInstitution(
          institutionName: name,
          institutionSlug: slug,
          institutionCode: code,
          adminName: adminName,
          adminEmail: adminEmail,
          adminPassword: adminPassword,
        );

    if (!success || !mounted) return;

    final authState = ref.read(authProvider);
    if (authState.registrationOtpPending) {
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => RegistrationOtpDialog(
          kind: authState.registrationOtpKind,
          onVerified: () {
            if (mounted) context.go('/institution-home');
          },
        ),
      );
      return;
    }

    if (!authState.isAuthenticated) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('لم يكتمل تفعيل الحساب. تحقق من بريد المسؤول.'),
        ),
      );
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('تم تفعيل المؤسسة وحساب المسؤول بنجاح')),
    );
    context.go('/institution-home');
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
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: Colors.white),
          onPressed: () => context.go('/institution-login'),
        ),
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: Container(
            constraints: const BoxConstraints(maxWidth: 500),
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
                    padding: const EdgeInsets.all(16),
                    decoration: const BoxDecoration(
                      color: AppColors.deepMidnightBlue,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.domain_add_rounded, size: 40, color: AppColors.warmGold),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'إنشاء حساب مؤسسة تعليمية جديدة',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: titleColor),
                ),
                const SizedBox(height: 4),
                Text(
                  'jeasr Institution Registration',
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
                  label: 'اسم المؤسسة التعليمية',
                  hint: 'جامعة التكنولوجيا والعلوم',
                  controller: _institutionNameController,
                  prefixIcon: Icons.account_balance,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'المعرف الفريد للمؤسسة (Slug)',
                  hint: 'tech-univ',
                  controller: _institutionSlugController,
                  prefixIcon: Icons.link,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'كود المؤسسة التعليمية (Code)',
                  hint: 'TECH_2026',
                  controller: _institutionCodeController,
                  prefixIcon: Icons.qr_code,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'اسم مسؤول المؤسسة',
                  hint: 'د. محمود علي',
                  controller: _adminNameController,
                  prefixIcon: Icons.person_outline,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'البريد الإلكتروني لمسؤول المؤسسة',
                  hint: 'admin@tech-univ.edu',
                  controller: _adminEmailController,
                  prefixIcon: Icons.email_outlined,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'كلمة المرور',
                  isPassword: true,
                  controller: _adminPasswordController,
                  prefixIcon: Icons.lock_outline,
                ),
                const SizedBox(height: 24),

                JeasrButton(
                  label: 'إنشاء المؤسسة وحساب المسؤول',
                  onPressed: _handleRegister,
                  isLoading: authState.isLoading,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
