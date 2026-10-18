import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_provider.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/providers/auth_provider.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  void _showLogoutConfirmation(BuildContext context, WidgetRef ref) {
    final strings = AppStrings.of(context);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(strings.logoutConfirmTitle),
        content: Text(strings.logoutConfirmMessage),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(ctx),
            child: Text(strings.cancel),
          ),
          ElevatedButton(
            onPressed: () async {
              NavigationService.safePop(ctx);
              await ref.read(authProvider.notifier).logout();
            },
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: Text(strings.navLogout),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final strings = AppStrings.of(context);
    final authState = ref.watch(authProvider);
    final themeMode = ref.watch(themeProvider);
    final locale = ref.watch(localeProvider);

    return JeasrAppShell(
      title: strings.navSettings,
      showBackButton: true,
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 650),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // 1. Account Section Card
                Card(
                  elevation: 1.5,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(
                              Icons.person_outline,
                              color: AppColors.electricViolet,
                            ),
                            const SizedBox(width: 8),
                            Text(
                              strings.navProfile,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 16,
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 24),
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(
                            authState.userName ?? 'المستخدم',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          subtitle: Text(
                            '${authState.email ?? ""} • ${authState.role.titleAr}',
                          ),
                          trailing: ElevatedButton.icon(
                            onPressed: () => context.go('/profile'),
                            icon: const Icon(Icons.edit_outlined, size: 16),
                            label: const Text('الملف الشخصي'),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.electricViolet,
                              foregroundColor: Colors.white,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 8,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // 2. Appearance Section Card (Dark / Light Mode)
                Card(
                  elevation: 1.5,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: RadioGroup<ThemeMode>(
                      groupValue: themeMode,
                      onChanged: (value) {
                        if (value != null) {
                          ref.read(themeProvider.notifier).setThemeMode(value);
                        }
                      },
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Row(
                            children: [
                              Icon(
                                Icons.palette_outlined,
                                color: AppColors.warmGold,
                              ),
                              SizedBox(width: 8),
                              Text(
                                'المظهر والثيم (Appearance & Theme)',
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 16,
                                ),
                              ),
                            ],
                          ),
                          const Divider(height: 24),
                          RadioListTile<ThemeMode>(
                            title: Text(strings.themeSystem),
                            secondary: const Icon(Icons.brightness_auto),
                            value: ThemeMode.system,
                          ),
                          RadioListTile<ThemeMode>(
                            title: Text(strings.themeLight),
                            secondary: const Icon(Icons.light_mode_outlined),
                            value: ThemeMode.light,
                          ),
                          RadioListTile<ThemeMode>(
                            title: Text(strings.themeDark),
                            secondary: const Icon(Icons.dark_mode_outlined),
                            value: ThemeMode.dark,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // 3. Language Section Card (Arabic / English)
                Card(
                  elevation: 1.5,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: RadioGroup<String>(
                      groupValue: locale.languageCode,
                      onChanged: (value) {
                        if (value != null) {
                          ref
                              .read(localeProvider.notifier)
                              .setLocale(Locale(value));
                        }
                      },
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Row(
                            children: [
                              Icon(Icons.language_outlined, color: Colors.blue),
                              SizedBox(width: 8),
                              Text(
                                'اللغة والمنطقة (Language & Region)',
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 16,
                                ),
                              ),
                            ],
                          ),
                          const Divider(height: 24),
                          RadioListTile<String>(
                            title: const Row(
                              children: [
                                Text('العربية'),
                                SizedBox(width: 8),
                                Text('🇪🇬', style: TextStyle(fontSize: 18)),
                              ],
                            ),
                            value: 'ar',
                          ),
                          RadioListTile<String>(
                            title: const Row(
                              children: [
                                Text('English'),
                                SizedBox(width: 8),
                                Text('🇬🇧', style: TextStyle(fontSize: 18)),
                              ],
                            ),
                            value: 'en',
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // 4. Security & Privacy Card
                Card(
                  elevation: 1.5,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Row(
                          children: [
                            Icon(Icons.security_outlined, color: Colors.green),
                            SizedBox(width: 8),
                            Text(
                              'الأمان والخصوصية (Security & Multi-Tenancy)',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 16,
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 24),
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(
                            Icons.shield_outlined,
                            color: AppColors.electricViolet,
                          ),
                          title: const Text(
                            'نظام التوثيق المتعدد (Multi-Tenancy)',
                          ),
                          subtitle: Text(
                            'بياناتك معزولة بأمان تحت المؤسسة: ${authState.institutionSlug}',
                          ),
                        ),
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(
                            authState.emailVerified
                                ? Icons.verified_user
                                : Icons.gpp_maybe_outlined,
                            color: authState.emailVerified
                                ? Colors.green
                                : Colors.amber,
                          ),
                          title: const Text('حالة توثيق البريد الإلكتروني'),
                          subtitle: Text(
                            authState.emailVerified
                                ? 'موثق رسـمياً (Verified)'
                                : 'غير موثق (Unverified)',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 24),

                // 5. Logout Button
                ElevatedButton.icon(
                  onPressed: () => _showLogoutConfirmation(context, ref),
                  icon: const Icon(Icons.logout),
                  label: Text(strings.navLogout),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.red.shade700,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 16),
                  ),
                ),
                const SizedBox(height: 20),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
