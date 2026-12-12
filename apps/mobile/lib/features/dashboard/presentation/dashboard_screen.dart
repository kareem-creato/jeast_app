import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/tenancy/tenancy_provider.dart';
import '../../../core/theme/app_theme.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/providers/auth_provider.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class DashboardScreen extends ConsumerWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final strings = AppStrings.of(context);
    final authState = ref.watch(authProvider);
    final tenancy = ref.watch(tenancyProvider);
    final isDesktopOrWebWidth = MediaQuery.of(context).size.width > 800;
    final isAdminOrFaculty = authState.role == UserRole.admin || authState.role == UserRole.faculty;
    final isAdmin = authState.role == UserRole.admin;

    return JeasrAppShell(
      title: '${strings.dashboardTitle} - ${strings.appTitle}',
      body: Row(
        children: [
          // Sidebar navigation rail for Desktop & Web
          if (isDesktopOrWebWidth)
            NavigationRail(
              selectedIndex: 0,
              onDestinationSelected: (int index) {
                if (index == 1) {
                  context.go('/admin-scheduling');
                } else if (index == 2) {
                  context.go('/faculty-lectures');
                } else if (index == 3) {
                  context.go('/knowledge-base');
                } else if (index == 4) {
                  context.go('/lectures');
                } else if (index == 5) {
                  context.go('/student-status');
                }
              },
              labelType: NavigationRailLabelType.all,
              destinations: [
                NavigationRailDestination(
                  icon: const Icon(Icons.dashboard_rounded),
                  label: Text(strings.navHome),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.calendar_month_rounded),
                  label: Text('الجدولة المركزية'),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.school_rounded),
                  label: Text('بوابة أعضاء التدريس'),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.psychology_rounded),
                  label: Text('قاعدة المعرفة RAG'),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.qr_code_scanner_rounded),
                  label: Text('جدول المحاضرات'),
                ),
                const NavigationRailDestination(
                  icon: Icon(Icons.analytics_rounded),
                  label: Text('حالة الطالب'),
                ),
              ],
            ),

          // Main Dashboard Content
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Top Banner with User Greeting & Tenancy Info
                  Card(
                    color: AppTheme.primaryTeal,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    child: Padding(
                      padding: const EdgeInsets.all(24.0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              CircleAvatar(
                                radius: 24,
                                backgroundColor: Colors.white24,
                                child: Text(
                                  (authState.userName ?? 'U')[0].toUpperCase(),
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.bold,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 16),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'أهلاً بك، ${authState.userName ?? "المستخدم"}',
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 20,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${strings.userRoleLabel}: ${authState.role.nameCode}',
                                      style: const TextStyle(color: Colors.white70),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          const Divider(color: Colors.white24, height: 24),
                          Row(
                            children: [
                              const Icon(Icons.shield_outlined, color: Colors.amber, size: 20),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  '${strings.activeInstitution}: ${tenancy.institutionName} (${tenancy.institutionSlug})',
                                  style: const TextStyle(color: Colors.white, fontSize: 13),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),

                  const SizedBox(height: 24),

                  // Grid of System Info & Stats
                  GridView.count(
                    crossAxisCount: isDesktopOrWebWidth ? 3 : 1,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    crossAxisSpacing: 16,
                    mainAxisSpacing: 16,
                    childAspectRatio: isDesktopOrWebWidth ? 1.6 : 2.2,
                    children: [
                      // Admin Central Scheduling Card
                      InkWell(
                        onTap: () => context.go('/admin-scheduling'),
                        borderRadius: BorderRadius.circular(16),
                        child: _buildInfoCard(
                          context,
                          title: 'الجدولة المركزية للمؤسسة (Admin)',
                          value: 'تقويم كامل + فحص التعارضات الزمنية والمكانية',
                          icon: Icons.calendar_month_rounded,
                          iconColor: Colors.deepOrange,
                          badgeText: 'منع التعارض تلقائياً',
                        ),
                      ),

                      // Faculty Portal Card
                      InkWell(
                        onTap: () => context.go('/faculty-lectures'),
                        borderRadius: BorderRadius.circular(16),
                        child: _buildInfoCard(
                          context,
                          title: 'بوابة الدكتور وإدار المحاضرات',
                          value: 'إنشاء/حذف، رفع R2/S3، و LectureEngagement',
                          icon: Icons.school_rounded,
                          iconColor: Colors.purple,
                          badgeText: 'التسجيلات والتفاعل',
                        ),
                      ),

                      // RAG Knowledge Base Semantic Search Card
                      InkWell(
                        onTap: () => context.go('/knowledge-base'),
                        borderRadius: BorderRadius.circular(16),
                        child: _buildInfoCard(
                          context,
                          title: 'قاعدة معرفة المؤسسة (RAG Search)',
                          value: 'بحث دلالي في pgvector 384D + ناقشني AI',
                          icon: Icons.psychology_rounded,
                          iconColor: Colors.teal,
                          badgeText: 'مفهرس بـ pgvector',
                        ),
                      ),
                    ],
                  ),

                  const SizedBox(height: 28),

                  // Quick Action Section
                  Text(
                    'الخدمات السريعة في منصة جسور',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: AppTheme.primaryDark,
                        ),
                  ),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: [
                      if (isAdmin)
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(backgroundColor: Colors.deepOrange),
                          onPressed: () => context.go('/admin-scheduling'),
                          icon: const Icon(Icons.calendar_month_outlined),
                          label: const Text('الجدولة المركزية للمؤسسة (Admin)'),
                        ),
                      if (isAdminOrFaculty)
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(backgroundColor: Colors.purple),
                          onPressed: () => context.go('/faculty-lectures'),
                          icon: const Icon(Icons.school_outlined),
                          label: const Text('إدارة المحاضرات والتسجيلات (Faculty)'),
                        ),
                      ElevatedButton.icon(
                        onPressed: () => context.go('/knowledge-base'),
                        icon: const Icon(Icons.manage_search_outlined),
                        label: const Text('البحث الدلالي بقاعدة المعرفة (RAG)'),
                      ),
                      OutlinedButton.icon(
                        onPressed: () => context.go('/lectures'),
                        icon: const Icon(Icons.qr_code_scanner_outlined),
                        label: const Text('جدول المحاضرات وتسجيل الحضور'),
                      ),
                      OutlinedButton.icon(
                        onPressed: () => context.go('/student-status'),
                        icon: const Icon(Icons.analytics_outlined),
                        label: const Text('حالة الطالب (النسب والدرجات)'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoCard(
    BuildContext context, {
    required String title,
    required String value,
    required IconData icon,
    required Color iconColor,
    String? badgeText,
  }) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: iconColor.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(icon, color: iconColor, size: 28),
                ),
                if (badgeText != null)
                  Chip(
                    label: Text(badgeText, style: const TextStyle(fontSize: 10)),
                    backgroundColor: Colors.teal.shade50,
                    side: BorderSide(color: Colors.teal.shade200),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              title,
              style: TextStyle(color: Colors.grey[600], fontSize: 13, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            Text(
              value,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }
}
