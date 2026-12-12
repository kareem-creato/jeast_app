import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/l10n/locale_provider.dart';
import '../../core/network/api_client.dart';
import '../../core/router/navigation_service.dart';
import '../../core/theme/theme_provider.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/providers/auth_provider.dart';
import 'app_colors.dart';

class JeasrAppShell extends ConsumerWidget {
  final String title;
  final Widget body;
  final List<Widget>? actions;
  final Widget? floatingActionButton;
  final bool showBackButton;
  final UserRole? roleOverride;

  const JeasrAppShell({
    super.key,
    required this.title,
    required this.body,
    this.actions,
    this.floatingActionButton,
    this.showBackButton = false,
    this.roleOverride,
  });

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
    final currentTheme = ref.watch(themeProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final accent = AppColors.accentForRole((roleOverride ?? authState.role).nameCode);

    final String currentLocation = GoRouterState.of(context).matchedLocation;
    final bool isHomeLocation = NavigationService.isHomeLocation(currentLocation);
    final bool shouldShowBack = showBackButton || (!isHomeLocation);
    final roleTheme = Theme.of(context).copyWith(
      colorScheme: Theme.of(context).colorScheme.copyWith(primary: accent, secondary: accent),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(backgroundColor: accent, foregroundColor: Colors.white),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(foregroundColor: accent, side: BorderSide(color: accent)),
      ),
      listTileTheme: Theme.of(context).listTileTheme.copyWith(
        iconColor: accent,
        selectedColor: accent,
      ),
      inputDecorationTheme: Theme.of(context).inputDecorationTheme.copyWith(
        prefixIconColor: accent,
        floatingLabelStyle: TextStyle(color: accent, fontWeight: FontWeight.bold),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: accent, width: 2),
        ),
      ),
    );

    return Theme(
      data: roleTheme,
      child: PopScope(
      canPop: isHomeLocation && !context.canPop(),
        onPopInvokedWithResult: (didPop, result) {
          if (didPop) return;
          if (isHomeLocation && !context.canPop()) {
            return;
          }
          NavigationService.safeBack(context, ref);
        },
        child: Scaffold(
        appBar: AppBar(
          backgroundColor: isDark ? AppColors.deepMidnightBlue : AppColors.lightSurface,
          foregroundColor: isDark ? Colors.white : AppColors.deepMidnightBlue,
          iconTheme: IconThemeData(color: isDark ? Colors.white : accent),
          actionsIconTheme: IconThemeData(color: isDark ? Colors.white : accent),
          titleTextStyle: TextStyle(
            color: isDark ? Colors.white : AppColors.deepMidnightBlue,
            fontSize: 18,
            fontWeight: FontWeight.bold,
          ),
          title: Text(title),
          leading: shouldShowBack
              ? IconButton(
                  icon: const Icon(Icons.arrow_back),
                  onPressed: () => NavigationService.safeBack(context, ref),
                )
              : MediaQuery.sizeOf(context).width >= 1100
                  ? const SizedBox.shrink()
                  : Builder(
                  builder: (ctx) => IconButton(
                    icon: const Icon(Icons.menu),
                    onPressed: () => Scaffold.of(ctx).openDrawer(),
                  ),
                ),
          actions: [
            ...?actions,
            // Quick Theme Toggle
            IconButton(
              tooltip: currentTheme == ThemeMode.dark
                  ? strings.themeDark
                  : (currentTheme == ThemeMode.light ? strings.themeLight : strings.themeSystem),
              icon: Icon(
                currentTheme == ThemeMode.dark
                    ? Icons.dark_mode
                    : (currentTheme == ThemeMode.light ? Icons.light_mode : Icons.brightness_auto),
                color: isDark ? Colors.white : accent,
              ),
              onPressed: () {
                final nextMode = currentTheme == ThemeMode.light
                    ? ThemeMode.dark
                    : (currentTheme == ThemeMode.dark ? ThemeMode.system : ThemeMode.light);
                ref.read(themeProvider.notifier).setThemeMode(nextMode);
              },
            ),
            // Language Switcher
            IconButton(
              tooltip: strings.switchLanguage,
              icon: Icon(Icons.language, color: isDark ? Colors.white : accent),
              onPressed: () => ref.read(localeProvider.notifier).toggleLocale(),
            ),
            // Profile Avatar Quick Link (Top-Level Page: context.go)
            IconButton(
              tooltip: strings.navProfile,
              icon: CircleAvatar(
                radius: 14,
                backgroundColor: accent.withValues(alpha: 0.14),
                backgroundImage: (authState.avatarUrl != null && authState.avatarUrl!.isNotEmpty)
                    ? NetworkImage(
                        authState.avatarUrl!.startsWith('http')
                            ? authState.avatarUrl!
                            : '${ApiClient.baseUrl}${authState.avatarUrl!}',
                      )
                    : null,
                child: (authState.avatarUrl == null || authState.avatarUrl!.isEmpty)
                    ? Text(
                        (authState.userName ?? 'U').substring(0, 1).toUpperCase(),
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: accent),
                      )
                    : null,
              ),
              onPressed: () => context.go('/profile'),
            ),
          ],
        ),
        drawer: _buildRoleGatedDrawer(context, ref, authState, strings),
        body: LayoutBuilder(
          builder: (context, constraints) {
            if (constraints.maxWidth < 1100) return body;
            return Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _buildRoleGatedDrawer(context, ref, authState, strings),
                const VerticalDivider(width: 1, thickness: 1),
                Expanded(
                  child: ColoredBox(
                    color: isDark ? AppColors.darkBackground : AppColors.lightBackground,
                    child: body,
                  ),
                ),
              ],
            );
          },
        ),
        floatingActionButton: floatingActionButton,
        ),
      ),
    );
  }

  Widget _buildRoleGatedDrawer(
    BuildContext context,
    WidgetRef ref,
    AuthState authState,
    AppStrings strings,
  ) {
    final String currentLocation = GoRouterState.of(context).matchedLocation;
    final bool isFacultyLocation = currentLocation.startsWith('/faculty-');
    final bool isInstitutionLocation = currentLocation.startsWith('/institution-') ||
        currentLocation.startsWith('/admin-') ||
        currentLocation == '/central-scheduling' ||
        currentLocation == '/cohort-report' ||
        currentLocation == '/knowledge-upload';
    final bool isStudentLocation = currentLocation.startsWith('/student-') ||
        currentLocation == '/student-learning-identity' ||
        currentLocation == '/student-lectures' ||
        currentLocation == '/student-ai-assistant';

    final UserRole effectiveRole = roleOverride ??
        (isFacultyLocation
            ? UserRole.faculty
            : (isInstitutionLocation
                ? UserRole.admin
                : (isStudentLocation ? UserRole.student : authState.role)));
    final accent = AppColors.accentForRole(effectiveRole.nameCode);

    return Drawer(
      width: 288,
      child: Column(
        children: [
          // Drawer Header
          UserAccountsDrawerHeader(
            decoration: BoxDecoration(
              color: AppColors.deepMidnightBlue,
              border: Border(bottom: BorderSide(color: accent, width: 4)),
            ),
            accountName: Text(
              authState.userName ?? 'المستخدم',
              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Colors.white),
            ),
            accountEmail: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(authState.email ?? '', style: const TextStyle(fontSize: 12, color: Colors.white70)),
                const SizedBox(height: 2),
                Row(
                  children: [
                    Text(
                      'المؤسسة: ${authState.institutionSlug}',
                      style: const TextStyle(fontSize: 11, color: AppColors.warmGold),
                    ),
                    const SizedBox(width: 8),
                    if (authState.emailVerified)
                      const Icon(Icons.check_circle, size: 14, color: Colors.green)
                    else
                      const Icon(Icons.warning_amber_rounded, size: 14, color: Colors.amber),
                  ],
                ),
              ],
            ),
            currentAccountPicture: CircleAvatar(
              backgroundColor: Colors.white,
              child: Padding(
                padding: const EdgeInsets.all(3),
                child: ClipOval(
                  child: Image.asset('assets/brand/jeasr_logo.jpg', fit: BoxFit.cover),
                ),
              ),
            ),
          ),

          // Role-specific Navigation Items (Top-Level Destinations: context.go)
          Expanded(
            child: ListView(
              padding: EdgeInsets.zero,
              children: [
                // Common Home Link
                ListTile(
                  leading: const Icon(Icons.home_outlined, color: AppColors.electricViolet),
                  title: Text(strings.navHome),
                  onTap: () {
                    NavigationService.safePop(context);
                    NavigationService.navigateToRoleHome(context, effectiveRole);
                  },
                ),

                // ADMIN ONLY ROUTES (Top-Level Destinations: context.go)
                if (effectiveRole == UserRole.admin) ...[
                  const Divider(),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: Text('إدارة المؤسسة (Institution Admin)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey)),
                  ),
                  ListTile(
                    leading: const Icon(Icons.calendar_month_outlined),
                    title: Text(strings.navCentralScheduling),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/central-scheduling');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.account_balance_outlined),
                    title: const Text('بيانات المؤسسة'),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/institution-settings');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.domain_outlined),
                    title: Text(strings.navDepartments),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/admin-departments');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.military_tech_outlined),
                    title: Text(strings.navLevels),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/admin-levels');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.badge_outlined),
                    title: Text(strings.navFaculty),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/admin-faculty');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.people_alt_outlined),
                    title: Text(strings.navStudents),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/admin-students');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.book_outlined),
                    title: const Text('إدارة المواد الدراسية'),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/admin-courses');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.bar_chart_outlined),
                    title: Text(strings.navReports),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/cohort-report');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.upload_file_outlined),
                    title: Text(strings.navKnowledgeBase),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/knowledge-upload');
                    },
                  ),
                ],

                // FACULTY ONLY ROUTES (Top-Level Destinations: context.go)
                if (effectiveRole == UserRole.faculty) ...[
                  const Divider(),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: Text('عضو هيئة التدريس (Faculty)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey)),
                  ),
                  ListTile(
                    leading: const Icon(Icons.school_outlined),
                    title: const Text('موادي الدراسية'),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/faculty-courses');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.calendar_month_outlined),
                    title: const Text('الجدول الأسبوعي'),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/faculty-schedule');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.video_library_outlined),
                    title: Text(strings.navLectures),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/faculty-lectures');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.assignment_outlined),
                    title: const Text('التكليفات'),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/faculty-assignments');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.menu_book_outlined),
                    title: Text(strings.navKnowledgeBase),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/student-knowledge-search');
                    },
                  ),
                ],

                // STUDENT ONLY ROUTES (Top-Level Destinations: context.go)
                if (effectiveRole == UserRole.student) ...[
                  const Divider(),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                    child: Text('خدمات الطالب (Student Services)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.grey)),
                  ),
                  ListTile(
                    leading: const Icon(Icons.psychology_outlined),
                    title: Text(strings.navLearningIdentity),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/student-learning-identity');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.class_outlined),
                    title: Text(strings.navLectures),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/student-lectures');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.manage_search_outlined),
                    title: Text(strings.navKnowledgeBase),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/student-knowledge-search');
                    },
                  ),
                  ListTile(
                    leading: const Icon(Icons.smart_toy_outlined),
                    title: const Text('المساعد الذكي Jeasr AI'),
                    onTap: () {
                      NavigationService.safePop(context);
                      context.go('/student-ai-assistant');
                    },
                  ),
                ],

                const Divider(),
                // Common Settings & Profile
                ListTile(
                  leading: const Icon(Icons.account_circle_outlined),
                  title: Text(strings.navProfile),
                  onTap: () {
                    NavigationService.safePop(context);
                    context.go('/profile');
                  },
                ),
                ListTile(
                  leading: const Icon(Icons.settings_outlined),
                  title: Text(strings.navSettings),
                  onTap: () {
                    NavigationService.safePop(context);
                    context.go('/settings');
                  },
                ),
              ],
            ),
          ),

          // Logout Button
          const Divider(height: 1),
          ListTile(
            leading: const Icon(Icons.logout, color: Colors.red),
            title: Text(strings.navLogout, style: const TextStyle(color: Colors.red, fontWeight: FontWeight.bold)),
            onTap: () {
              NavigationService.safePop(context);
              _showLogoutConfirmation(context, ref);
            },
          ),
          const SizedBox(height: 12),
        ],
      ),
    );
  }
}
