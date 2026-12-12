import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_provider.dart';
import '../../../core/network/api_client.dart';
import '../../../core/tenancy/tenancy_provider.dart';
import '../../../core/theme/app_theme.dart';
import '../domain/user_role.dart';
import '../domain/auth_validation.dart';
import '../providers/auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifierController = TextEditingController();
  final _passwordController = TextEditingController();
  late TextEditingController _slugController;
  UserRole _selectedRole = UserRole.student;
  bool _obscurePassword = true;

  // Populated only from the protected backend institution directory.
  final List<Map<String, String>> _institutions = [];

  @override
  void initState() {
    super.initState();
    final tenancy = ref.read(tenancyProvider);
    _slugController = TextEditingController(text: tenancy.institutionSlug);
    _fetchInstitutions();
  }

  Future<void> _fetchInstitutions() async {
    try {
      final data = await ref
          .read(apiClientProvider)
          .get('/auth/institutions', requiresAuth: false) as List;
      if (!mounted) return;
      setState(() {
        _institutions
          ..clear()
          ..addAll(
            data.whereType<Map>().map(
              (item) => {
                'name': (item['name'] ?? '').toString(),
                'slug': (item['slug'] ?? '').toString(),
              },
            ),
          );
      });
    } catch (_) {
      // Leave the manual slug field available when the directory is offline.
    }
  }

  @override
  void dispose() {
    _identifierController.dispose();
    _passwordController.dispose();
    _slugController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    if (_formKey.currentState?.validate() ?? false) {
      final slug = _slugController.text.trim();

      ref
          .read(tenancyProvider.notifier)
          .updateInstitution(
            slug: slug,
            id: 'inst_${slug}_id',
            name: 'مؤسسة ($slug)',
          );

      final notifier = ref.read(authProvider.notifier);
      final success = _selectedRole == UserRole.admin
          ? await notifier.loginInstitutionAdmin(
              email: _identifierController.text.trim(),
              password: _passwordController.text,
              institutionSlug: slug,
            )
          : await notifier.loginWithAccountCode(
              accountCode: _identifierController.text.trim(),
              password: _passwordController.text,
              institutionSlug: slug,
              expectedRole: _selectedRole,
            );

      if (success && mounted) {
        context.go(
          ref.read(authProvider).mustChangePassword
              ? '/change-password'
              : '/dashboard',
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final authState = ref.watch(authProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.appTitle),
        actions: [
          TextButton.icon(
            onPressed: () {
              ref.read(localeProvider.notifier).toggleLocale();
            },
            icon: const Icon(Icons.language, color: Colors.white),
            label: Text(
              strings.switchLanguage,
              style: const TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 500),
            child: Card(
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(20),
              ),
              child: Padding(
                padding: const EdgeInsets.all(32.0),
                child: Form(
                  key: _formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Branding & Header
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: AppTheme.primaryTeal.withValues(alpha: 0.1),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.school_rounded,
                          size: 48,
                          color: AppTheme.primaryTeal,
                        ),
                      ),
                      const SizedBox(height: 16),
                      Text(
                        strings.appTitle,
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.headlineSmall
                            ?.copyWith(
                              fontWeight: FontWeight.bold,
                              color: AppTheme.primaryDark,
                            ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        strings.loginTitle,
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: Colors.grey[600],
                        ),
                      ),
                      const SizedBox(height: 24),

                      if (authState.errorMessage != null) ...[
                        Text(
                          authState.errorMessage!,
                          style: const TextStyle(color: Colors.red),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 12),
                      ],

                      // Step 1: Institution Selection / Slug Field (institutionSlug)
                      Text(
                        strings.institutionSlugLabel,
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _slugController,
                        decoration: InputDecoration(
                          prefixIcon: const Icon(Icons.business_rounded),
                          suffixIcon: PopupMenuButton<String>(
                            icon: const Icon(
                              Icons.arrow_drop_down_circle_outlined,
                            ),
                            onSelected: (String slug) {
                              setState(() {
                                _slugController.text = slug;
                              });
                            },
                            itemBuilder: (BuildContext context) {
                              return _institutions.map((inst) {
                                return PopupMenuItem<String>(
                                  value: inst['slug'],
                                  child: Text(
                                    '${inst['name']} (${inst['slug']})',
                                  ),
                                );
                              }).toList();
                            },
                          ),
                          hintText: 'معرف المؤسسة',
                        ),
                        validator: (value) => value == null || value.isEmpty
                            ? 'يرجى إدخال رمز المؤسسة (institutionSlug)'
                            : null,
                      ),
                      const SizedBox(height: 16),

                      // Account code for student/faculty; personal email for institution admin.
                      Text(
                        _selectedRole == UserRole.admin
                            ? strings.emailLabel
                            : 'الكود الفريد (5 أحرف و5 أرقام)',
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _identifierController,
                        keyboardType: _selectedRole == UserRole.admin
                            ? TextInputType.emailAddress
                            : TextInputType.text,
                        decoration: InputDecoration(
                          prefixIcon: Icon(
                            _selectedRole == UserRole.admin
                                ? Icons.email_outlined
                                : Icons.badge_outlined,
                          ),
                          hintText: _selectedRole == UserRole.admin
                              ? 'admin@jeasr.edu'
                              : 'A1b2C3d4E5',
                        ),
                        validator: (value) {
                          if (value == null || value.trim().isEmpty) {
                            return 'هذا الحقل مطلوب';
                          }
                          if (_selectedRole != UserRole.admin &&
                              !isValidAccountCode(value.trim())) {
                            return 'أدخل 5 أحرف إنجليزية و5 أرقام';
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 16),

                      // Password Field
                      Text(
                        strings.passwordLabel,
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 6),
                      TextFormField(
                        controller: _passwordController,
                        obscureText: _obscurePassword,
                        decoration: InputDecoration(
                          prefixIcon: const Icon(Icons.lock_outline),
                          suffixIcon: IconButton(
                            icon: Icon(
                              _obscurePassword
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                            onPressed: () {
                              setState(() {
                                _obscurePassword = !_obscurePassword;
                              });
                            },
                          ),
                        ),
                        validator: (value) => value == null || value.isEmpty
                            ? 'يرجى إدخال كلمة المرور'
                            : null,
                      ),
                      const SizedBox(height: 20),

                      // 3 Roles Selector (student, faculty, admin)
                      Text(
                        strings.roleSelectLabel,
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _buildRoleChoiceChip(
                            UserRole.student,
                            strings.roleStudent,
                          ),
                          _buildRoleChoiceChip(
                            UserRole.faculty,
                            strings.roleFaculty,
                          ),
                          _buildRoleChoiceChip(
                            UserRole.admin,
                            strings.roleAdmin,
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),

                      // Security Storage Indicator Badge
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.teal.shade50,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: Colors.teal.shade200),
                        ),
                        child: Row(
                          children: [
                            const Icon(
                              Icons.security_rounded,
                              size: 16,
                              color: AppTheme.primaryTeal,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                strings.secureStorageBadge,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                  color: AppTheme.primaryDark,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 24),

                      // Submit Button
                      ElevatedButton(
                        onPressed: _handleLogin,
                        child: Text(
                          strings.loginButton,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildRoleChoiceChip(UserRole role, String label) {
    final isSelected = _selectedRole == role;
    return ChoiceChip(
      label: Text(label),
      selected: isSelected,
      selectedColor: AppTheme.primaryTeal.withValues(alpha: 0.2),
      checkmarkColor: AppTheme.primaryTeal,
      onSelected: (selected) {
        if (selected) {
          setState(() {
            _selectedRole = role;
          });
        }
      },
    );
  }
}
