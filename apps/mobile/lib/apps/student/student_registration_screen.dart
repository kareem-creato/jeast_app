import '../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../packages/design_system/jeasr_ui_components.dart';
import '../../core/network/api_client.dart';
import '../../features/auth/providers/auth_provider.dart';
import '../../features/auth/presentation/registration_otp_dialog.dart';

class StudentRegistrationScreen extends ConsumerStatefulWidget {
  const StudentRegistrationScreen({super.key});

  @override
  ConsumerState<StudentRegistrationScreen> createState() => _StudentRegistrationScreenState();
}

class _StudentRegistrationScreenState extends ConsumerState<StudentRegistrationScreen> {
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  List<dynamic> _institutions = [];
  String? _selectedSlug;

  List<dynamic> _departments = [];
  String? _selectedDepartmentId;

  List<dynamic> _academicLevels = [];
  List<dynamic> _allAcademicLevels = [];
  String? _selectedAcademicLevelId;

  bool _isLoadingMetaData = false;

  @override
  void initState() {
    super.initState();
    _fetchInstitutions();
  }

  @override
  void dispose() {
    _nameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _fetchInstitutions() async {
    setState(() => _isLoadingMetaData = true);
    try {
      final client = ref.read(apiClientProvider);
      final list = await client.get('/auth/institutions', requiresAuth: false);
      if (list is List) {
        setState(() {
          _institutions = list;
          if (_institutions.isNotEmpty) {
            _selectedSlug = _institutions.first['slug'];
            _fetchDepartmentsForSelectedSlug();
          }
        });
      }
    } catch (_) {
    } finally {
      setState(() => _isLoadingMetaData = false);
    }
  }

  /// Registration metadata comes from a narrow public-by-slug endpoint.
  /// The authenticated academic-structure endpoints must not be called here.
  Future<void> _fetchDepartmentsForSelectedSlug() async {
    if (_selectedSlug == null) return;
    setState(() => _isLoadingMetaData = true);
    try {
      final client = ref.read(apiClientProvider);
      final data = await client.get(
        '/auth/registration-metadata/$_selectedSlug',
        requiresAuth: false,
      );
      final payload = data is Map ? data : <String, dynamic>{};
      final depts = payload['departments'] as List? ?? [];
      final levels = payload['academicLevels'] as List? ?? [];
      setState(() {
        _departments = depts;
        _allAcademicLevels = levels;
        _selectedDepartmentId = depts.isNotEmpty ? depts.first['id'] : null;
        _academicLevels.clear();
        _selectedAcademicLevelId = null;
        if (_selectedDepartmentId != null) {
          _fetchAcademicLevelsForSelectedDept();
        }
      });
    } catch (_) {
      setState(() {
        _departments = [];
        _allAcademicLevels = [];
      });
    } finally {
      setState(() => _isLoadingMetaData = false);
    }
  }

  Future<void> _fetchAcademicLevelsForSelectedDept() async {
    if (_selectedDepartmentId == null) return;
    final deptId = _selectedDepartmentId;
    setState(() {
      _academicLevels = _allAcademicLevels
          .where((level) => level is Map && level['departmentId'] == deptId)
          .toList();
      _selectedAcademicLevelId = _academicLevels.isNotEmpty
          ? _academicLevels.first['id']
          : null;
    });
  }

  void _handleRegister() async {
    final name = _nameController.text.trim();
    final email = _emailController.text.trim();
    final password = _passwordController.text.trim();

    if (name.isEmpty ||
        email.isEmpty ||
        password.isEmpty ||
        _selectedSlug == null ||
        _selectedDepartmentId == null ||
        _selectedAcademicLevelId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('يرجى تعبئة جميع حقول تسجيل الطالب واختيار الهيكل الأكاديمي')),
      );
      return;
    }

    final success = await ref.read(authProvider.notifier).registerStudent(
          institutionSlug: _selectedSlug!,
          name: name,
          email: email,
          password: password,
          departmentId: _selectedDepartmentId!,
          academicLevelId: _selectedAcademicLevelId!,
        );

    if (!success || !mounted) return;

    final authState = ref.read(authProvider);
    if (authState.registrationOtpPending) {
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) => RegistrationOtpDialog(
          kind: authState.registrationOtpKind,
          onVerified: _showAccountCodeAndContinue,
        ),
      );
      return;
    }
    _showAccountCodeAndContinue();
  }

  Future<void> _showAccountCodeAndContinue() async {
    if (!mounted) return;
    final accountCode = ref.read(authProvider).accountCode;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('تم توثيق حساب الطالب'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('تم تأكيد بريدك الإلكتروني وتسكينك في الهيكل الأكاديمي.'),
            if (accountCode != null) ...[
              const SizedBox(height: 12),
              const Text('كود الطالب لتسجيل الدخول لاحقًا:'),
              SelectableText(accountCode,
                  style: const TextStyle(fontWeight: FontWeight.bold)),
            ],
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(dialogContext),
            child: const Text('متابعة'),
          ),
        ],
      ),
    );
    if (mounted) context.go('/student-home');
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final cardColor = isDark ? AppColors.darkSurface : AppColors.lightSurface;
    final titleColor = isDark ? AppColors.darkTextPrimary : AppColors.deepMidnightBlue;
    final subtitleColor = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final labelTextColor = isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    return Scaffold(
      backgroundColor: AppColors.deepMidnightBlue,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: Colors.white),
          onPressed: () => context.go('/student-login'),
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
                    child: const Icon(Icons.person_add_alt_1_rounded, size: 40, color: AppColors.warmGold),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'إنشاء حساب طالب جديد',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: titleColor),
                ),
                const SizedBox(height: 4),
                Text(
                  'jeasr Student Registration',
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
                  label: 'اسم الطالب الثلاثي',
                  hint: 'خالد عبد الله محمود',
                  controller: _nameController,
                  prefixIcon: Icons.person_outline,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'البريد الإلكتروني للطالب',
                  hint: 'student@institution.edu',
                  controller: _emailController,
                  prefixIcon: Icons.email_outlined,
                ),
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'كلمة المرور',
                  isPassword: true,
                  controller: _passwordController,
                  prefixIcon: Icons.lock_outline,
                ),
                const SizedBox(height: 16),

                Text('اختيار المؤسسة التعليمية:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: labelTextColor)),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  initialValue: _selectedSlug,
                  dropdownColor: cardColor,
                  style: TextStyle(color: isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary, fontSize: 14),
                  decoration: InputDecoration(
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  ),
                  items: _institutions.map<DropdownMenuItem<String>>((inst) {
                    return DropdownMenuItem<String>(
                      value: inst['slug'],
                      child: Text('${inst['name']} (${inst['slug']})'),
                    );
                  }).toList(),
                  onChanged: (val) {
                    setState(() {
                      _selectedSlug = val;
                    });
                    _fetchDepartmentsForSelectedSlug();
                  },
                ),
                const SizedBox(height: 16),

                if (_departments.isNotEmpty) ...[
                  Text('اختيار القسم / البرنامج الدراسي:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: labelTextColor)),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: _selectedDepartmentId,
                    dropdownColor: cardColor,
                    style: TextStyle(color: isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary, fontSize: 14),
                    decoration: InputDecoration(
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    ),
                    items: _departments.map<DropdownMenuItem<String>>((dept) {
                      return DropdownMenuItem<String>(
                        value: dept['id'],
                        child: Text('${dept['name']} (${dept['code']})'),
                      );
                    }).toList(),
                    onChanged: (val) {
                      setState(() {
                        _selectedDepartmentId = val;
                      });
                      _fetchAcademicLevelsForSelectedDept();
                    },
                  ),
                  const SizedBox(height: 16),
                ],

                if (_academicLevels.isNotEmpty) ...[
                  Text('اختيار السنة الدراسية / المستوى الأكاديمي:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: labelTextColor)),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: _selectedAcademicLevelId,
                    dropdownColor: cardColor,
                    style: TextStyle(color: isDark ? AppColors.darkTextPrimary : AppColors.lightTextPrimary, fontSize: 14),
                    decoration: InputDecoration(
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    ),
                    items: _academicLevels.map<DropdownMenuItem<String>>((level) {
                      return DropdownMenuItem<String>(
                        value: level['id'],
                        child: Text(level['name']),
                      );
                    }).toList(),
                    onChanged: (val) {
                      setState(() {
                        _selectedAcademicLevelId = val;
                      });
                    },
                  ),
                  const SizedBox(height: 24),
                ],

                JeasrButton(
                  label: 'تسجيل وتسكين حساب الطالب',
                  onPressed: _handleRegister,
                  isLoading: authState.isLoading || _isLoadingMetaData,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
