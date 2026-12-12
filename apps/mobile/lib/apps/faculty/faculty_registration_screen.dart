import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../packages/design_system/jeasr_ui_components.dart';
import '../../core/network/api_client.dart';
import '../../features/auth/providers/auth_provider.dart';

class FacultyRegistrationScreen extends ConsumerStatefulWidget {
  const FacultyRegistrationScreen({super.key, this.reapplyMode = false});

  final bool reapplyMode;

  @override
  ConsumerState<FacultyRegistrationScreen> createState() => _FacultyRegistrationScreenState();
}

class _FacultyRegistrationScreenState extends ConsumerState<FacultyRegistrationScreen> {
  late bool _reapplyMode = widget.reapplyMode;
  final String _idempotencyKey = _newIdempotencyKey();
  final _accountCodeController = TextEditingController();
  final _nameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  List<dynamic> _institutions = [];
  String? _selectedSlug;

  List<dynamic> _departments = [];
  List<dynamic> _academicLevels = [];

  final Set<String> _selectedDepartmentIds = {};
  final Set<String> _selectedAcademicLevelIds = {};

  bool _isLoadingMetaData = false;
  bool _registrationSubmitted = false;

  @override
  void initState() {
    super.initState();
    _fetchInstitutions();
  }

  @override
  void dispose() {
    _accountCodeController.dispose();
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
            _fetchStructureForSelectedSlug();
          }
        });
      }
    } catch (_) {
    } finally {
      if (mounted) setState(() => _isLoadingMetaData = false);
    }
  }

  Future<void> _fetchStructureForSelectedSlug() async {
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
        _academicLevels = levels;
        _selectedDepartmentIds.clear();
        _selectedAcademicLevelIds.clear();
      });
    } catch (_) {
    } finally {
      if (mounted) setState(() => _isLoadingMetaData = false);
    }
  }

  void _handleRegister() async {
    final name = _nameController.text.trim();
    final email = _emailController.text.trim();
    final password = _passwordController.text.trim();

    if (password.isEmpty ||
        _selectedSlug == null ||
        (_reapplyMode
            ? _accountCodeController.text.trim().isEmpty
            : name.isEmpty || email.isEmpty)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('يرجى اختيار المؤسسة وتعبئة البيانات الأساسية')),
      );
      return;
    }

    final notifier = ref.read(authProvider.notifier);
    final success = _reapplyMode
        ? await notifier.reapplyFaculty(
          institutionSlug: _selectedSlug!,
          accountCode: _accountCodeController.text.trim(),
          password: password,
          idempotencyKey: _idempotencyKey,
          requestedDepartmentIds: _selectedDepartmentIds.toList(),
          requestedAcademicLevelIds: _selectedAcademicLevelIds.toList(),
        )
        : await notifier.registerFaculty(
          institutionSlug: _selectedSlug!,
          name: name,
          email: email,
          password: password,
          idempotencyKey: _idempotencyKey,
          requestedDepartmentIds: _selectedDepartmentIds.toList(),
          requestedAcademicLevelIds: _selectedAcademicLevelIds.toList(),
        );

    if (success && mounted) {
      setState(() {
        _registrationSubmitted = true;
      });
    }
  }

  static String _newIdempotencyKey() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes.map((value) => value.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final cardColor = isDark ? AppColors.darkSurface : AppColors.lightSurface;
    final titleColor = isDark ? AppColors.darkTextPrimary : AppColors.deepMidnightBlue;
    final subtitleColor = isDark ? AppColors.darkTextMuted : AppColors.lightTextMuted;
    final labelTextColor = isDark ? AppColors.darkTextSecondary : AppColors.lightTextSecondary;

    if (_registrationSubmitted) {
      return Scaffold(
        backgroundColor: AppColors.deepMidnightBlue,
        body: Center(
          child: Container(
            constraints: const BoxConstraints(maxWidth: 480),
            padding: const EdgeInsets.all(32),
            margin: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: cardColor,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: isDark ? AppColors.darkBorder : AppColors.lightBorder),
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.mark_email_read_outlined, size: 64, color: AppColors.warmGold),
                const SizedBox(height: 16),
                Text(
                  'تم تقديم طلب الانضمام بنجاح',
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: titleColor),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 12),
                Text(
                  'طلب الانضمام وتكليف عضو هيئة التدريس قيد المراجعة والموافقة حالياً من قبل إدارة المؤسسة التعليمية. ستتمكن من تسجيل الدخول بعد اعتماد الطلب.',
                  style: TextStyle(fontSize: 14, color: subtitleColor, height: 1.5),
                  textAlign: TextAlign.center,
                ),
                if (authState.accountCode != null) ...[
                  const SizedBox(height: 12),
                  SelectableText(
                    'كود عضو هيئة التدريس: ${authState.accountCode}',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: titleColor),
                    textAlign: TextAlign.center,
                  ),
                ],
                const SizedBox(height: 24),
                JeasrButton(
                  label: 'عرض حالة الطلب وسجل المراجعة',
                  onPressed: () => context.go(
                    '/faculty-application-status',
                    extra: {
                      'institutionSlug': _selectedSlug,
                      'accountCode': authState.accountCode,
                    },
                  ),
                ),
                const SizedBox(height: 10),
                JeasrButton(
                  label: 'العودة لصفحة تسجيل الدخول',
                  onPressed: () => context.go('/faculty-login'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return Scaffold(
      backgroundColor: AppColors.deepMidnightBlue,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, color: Colors.white),
          onPressed: () => context.go('/faculty-login'),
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
                    child: const Icon(Icons.school_rounded, size: 40, color: AppColors.warmGold),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  _reapplyMode
                      ? 'إعادة تقديم طلب عضو هيئة التدريس'
                      : 'تسجيل طلب انضمام عضو هيئة التدريس',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: titleColor),
                ),
                const SizedBox(height: 4),
                Text(
                  'jeasr Faculty Registration',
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
                    _fetchStructureForSelectedSlug();
                  },
                ),
                const SizedBox(height: 16),

                if (_reapplyMode)
                  JeasrTextField(
                    label: 'كود عضو هيئة التدريس',
                    hint: 'A1b2C3d4E5',
                    controller: _accountCodeController,
                    prefixIcon: Icons.badge_outlined,
                  )
                else ...[
                  JeasrTextField(
                    label: 'الاسم الكامل مع اللقب العلمي',
                    hint: 'د. أحمد محمود',
                    controller: _nameController,
                    prefixIcon: Icons.person_outline,
                  ),
                  const SizedBox(height: 14),
                  JeasrTextField(
                    label: 'البريد الإلكتروني الأكاديمي',
                    hint: 'faculty@institution.edu',
                    controller: _emailController,
                    prefixIcon: Icons.email_outlined,
                  ),
                ],
                const SizedBox(height: 14),
                JeasrTextField(
                  label: 'كلمة المرور',
                  isPassword: true,
                  controller: _passwordController,
                  prefixIcon: Icons.lock_outline,
                ),
                const SizedBox(height: 16),

                if (_departments.isNotEmpty) ...[
                  Text('الأقسام المطلوبة للتكليف (اختياري):', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: labelTextColor)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _departments.map((dept) {
                      final isSelected = _selectedDepartmentIds.contains(dept['id']);
                      return FilterChip(
                        label: Text(dept['name']),
                        selected: isSelected,
                        onSelected: (selected) {
                          setState(() {
                            if (selected) {
                              _selectedDepartmentIds.add(dept['id']);
                            } else {
                              _selectedDepartmentIds.remove(dept['id']);
                            }
                          });
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 16),
                ],

                if (_academicLevels.isNotEmpty) ...[
                  Text('المستويات الأكاديمية المطلوبة (اختياري):', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: labelTextColor)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: _academicLevels.map((level) {
                      final isSelected = _selectedAcademicLevelIds.contains(level['id']);
                      return FilterChip(
                        label: Text('${level['name']} (${level['department']?['name'] ?? ''})'),
                        selected: isSelected,
                        onSelected: (selected) {
                          setState(() {
                            if (selected) {
                              _selectedAcademicLevelIds.add(level['id']);
                            } else {
                              _selectedAcademicLevelIds.remove(level['id']);
                            }
                          });
                        },
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 24),
                ],

                JeasrButton(
                  label: _reapplyMode
                      ? 'إعادة تقديم الطلب'
                      : 'تقديم طلب الانضمام للمؤسسة',
                  onPressed: _handleRegister,
                  isLoading: authState.isLoading || _isLoadingMetaData,
                ),
                TextButton(
                  onPressed: () => setState(() => _reapplyMode = !_reapplyMode),
                  child: Text(
                    _reapplyMode
                        ? 'تسجيل طلب جديد'
                        : 'إعادة التقديم باستخدام الحساب نفسه',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
