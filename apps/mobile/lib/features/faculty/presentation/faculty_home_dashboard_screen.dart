import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/providers/auth_provider.dart';

class FacultyHomeDashboardScreen extends ConsumerStatefulWidget {
  const FacultyHomeDashboardScreen({super.key});

  @override
  ConsumerState<FacultyHomeDashboardScreen> createState() =>
      _FacultyHomeDashboardScreenState();
}

class _FacultyHomeDashboardScreenState
    extends ConsumerState<FacultyHomeDashboardScreen> {
  bool _isLoading = true;
  String? _errorMessage;
  Map<String, dynamic>? _dashboardData;

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final res = await client.get('/faculty/dashboard');
      if (res is Map<String, dynamic>) {
        setState(() {
          _dashboardData = res;
        });
      } else if (res is Map) {
        setState(() {
          _dashboardData = Map<String, dynamic>.from(res);
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage =
            'تعذر الاتصال بالخادم وتحميل بيانات البوابة الأكاديمية: ${sanitizeApiError(e)}';
      });
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  String _formatStatus(String? status) {
    switch (status?.toUpperCase()) {
      case 'SCHEDULED':
        return 'مجدولة';
      case 'IN_PROGRESS':
        return 'جارية الآن';
      case 'COMPLETED':
        return 'مكتملة';
      case 'CANCELLED':
        return 'ملغاة';
      default:
        return status ?? 'غير محدد';
    }
  }

  Color _statusColor(String? status) {
    switch (status?.toUpperCase()) {
      case 'IN_PROGRESS':
        return AppColors.successGreen;
      case 'SCHEDULED':
        return AppColors.electricViolet;
      case 'COMPLETED':
        return Colors.blueGrey;
      case 'CANCELLED':
        return AppColors.errorRed;
      default:
        return AppColors.neutralTextMuted;
    }
  }

  String _formatDateTime(String? dateStr) {
    if (dateStr == null || dateStr.isEmpty) return 'غير محدد';
    try {
      final dt = DateTime.parse(dateStr).toLocal();
      final year = dt.year;
      final month = dt.month.toString().padLeft(2, '0');
      final day = dt.day.toString().padLeft(2, '0');
      final hour = dt.hour > 12 ? dt.hour - 12 : (dt.hour == 0 ? 12 : dt.hour);
      final minute = dt.minute.toString().padLeft(2, '0');
      final period = dt.hour >= 12 ? 'م' : 'ص';
      return '$year/$month/$day - $hour:$minute $period';
    } catch (_) {
      return dateStr;
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);

    return JeasrAppShell(
      title: 'بوابة عضو هيئة التدريس',
      roleOverride: UserRole.faculty,
      body: _buildBody(context, authState),
    );
  }

  Widget _buildBody(BuildContext context, AuthState authState) {
    if (_isLoading) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CircularProgressIndicator(color: AppColors.electricViolet),
            SizedBox(height: 16),
            Text(
              'جارٍ تحميل بيانات الداشبورد الأكاديمي...',
              style: TextStyle(fontSize: 14, color: AppColors.neutralTextMuted),
            ),
          ],
        ),
      );
    }

    if (_errorMessage != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(
                Icons.error_outline_rounded,
                color: AppColors.errorRed,
                size: 48,
              ),
              const SizedBox(height: 16),
              Text(
                _errorMessage!,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: _loadDashboard,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('إعادة المحاولة'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.electricViolet,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 24,
                    vertical: 12,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                ),
              ),
            ],
          ),
        ),
      );
    }

    final data = _dashboardData ?? {};
    final faculty = data['faculty'] as Map? ?? {};
    final metrics = data['metrics'] as Map? ?? {};
    final assignedLevels =
        (data['assignedLevels'] as List?)?.cast<dynamic>() ?? [];
    final courses = (data['courses'] as List?)?.cast<dynamic>() ?? [];
    final upcomingLectures =
        (data['upcomingLectures'] as List?)?.cast<dynamic>() ?? [];
    final pastLectures = (data['pastLectures'] as List?)?.cast<dynamic>() ?? [];

    final facultyName =
        faculty['name']?.toString() ?? authState.userName ?? 'دكتور المادة';
    final deptName = faculty['departmentName']?.toString() ?? 'غير محدد';
    final instSlug = authState.institutionSlug;

    return RefreshIndicator(
      onRefresh: _loadDashboard,
      color: AppColors.electricViolet,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 1. Doctor Profile Header Banner
            _buildHeaderBanner(facultyName, deptName, instSlug),
            const SizedBox(height: 24),

            // 2. Summary Metric Cards
            _buildMetricGrid(metrics),
            const SizedBox(height: 24),

            _buildAssignedCohortsSection(assignedLevels),
            const SizedBox(height: 24),

            // 3. Quick Actions
            _buildQuickActions(context),
            const SizedBox(height: 28),

            // 4. Today's / Upcoming Lectures
            _buildUpcomingLecturesSection(context, upcomingLectures),
            const SizedBox(height: 28),

            // 5. Assigned Courses Section
            _buildAssignedCoursesSection(context, courses),
            const SizedBox(height: 28),

            // 6. Recent Lectures / Weekly Agenda Preview
            if (pastLectures.isNotEmpty) ...[
              _buildRecentActivitySection(pastLectures),
              const SizedBox(height: 24),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildAssignedCohortsSection(List<dynamic> levels) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'الدفعات المكلف بها',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
            color: AppColors.deepMidnightBlue,
          ),
        ),
        const SizedBox(height: 10),
        if (levels.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: const Text(
              'لا توجد دفعات مسندة إلى حسابك بعد.',
              style: TextStyle(color: AppColors.lightTextMuted),
            ),
          )
        else
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: levels.map((item) {
              final level = item is Map ? item : <String, dynamic>{};
              final department = level['department'] is Map
                  ? level['department'] as Map
                  : const {};
              final departmentName = department['name']?.toString();
              return Chip(
                avatar: const Icon(
                  Icons.groups_2_outlined,
                  size: 18,
                  color: AppColors.electricViolet,
                ),
                label: Text(
                  '${level['name'] ?? 'دفعة'}${departmentName == null ? '' : ' · $departmentName'}',
                ),
                backgroundColor: AppColors.electricViolet.withValues(
                  alpha: 0.08,
                ),
                side: BorderSide(
                  color: AppColors.electricViolet.withValues(alpha: 0.2),
                ),
              );
            }).toList(),
          ),
      ],
    );
  }

  Widget _buildHeaderBanner(
    String facultyName,
    String deptName,
    String instSlug,
  ) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(22.0),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [
            AppColors.deepMidnightBlue,
            Color(0xFF3B1E7E),
            AppColors.electricViolet,
          ],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: AppColors.deepMidnightBlue.withValues(alpha: 0.3),
            blurRadius: 14,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.15),
              shape: BoxShape.circle,
              border: Border.all(color: AppColors.warmGold, width: 2),
            ),
            child: const Icon(
              Icons.school_rounded,
              color: AppColors.warmGold,
              size: 36,
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Text(
                      facultyName,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.warmGold,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Text(
                        'عضو هيئة تدريس',
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                          color: AppColors.deepMidnightBlue,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  'القسم الأكاديمي: $deptName | المؤسسة: $instSlug',
                  style: const TextStyle(fontSize: 12, color: Colors.white70),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMetricGrid(Map metrics) {
    final assignedCoursesCount =
        metrics['assignedCoursesCount']?.toString() ?? '0';
    final assignedDepartmentsCount =
        metrics['assignedDepartmentsCount']?.toString() ?? '0';
    final assignedLevelsCount =
        metrics['assignedLevelsCount']?.toString() ?? '0';
    final totalLecturesCount = metrics['totalLecturesCount']?.toString() ?? '0';

    return LayoutBuilder(
      builder: (context, constraints) {
        final crossAxisCount = constraints.maxWidth > 650 ? 4 : 2;
        return GridView.count(
          crossAxisCount: crossAxisCount,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 14,
          crossAxisSpacing: 14,
          childAspectRatio: constraints.maxWidth > 650 ? 1.6 : 1.3,
          children: [
            _buildMetricCard(
              title: 'المواد المكلف بها',
              value: assignedCoursesCount,
              icon: Icons.book_rounded,
              color: AppColors.electricViolet,
            ),
            _buildMetricCard(
              title: 'الأقسام المعتمدة',
              value: assignedDepartmentsCount,
              icon: Icons.domain_rounded,
              color: AppColors.burgundy,
            ),
            _buildMetricCard(
              title: 'المستويات الدراسية',
              value: assignedLevelsCount,
              icon: Icons.military_tech_rounded,
              color: AppColors.warmGold,
            ),
            _buildMetricCard(
              title: 'إجمالي المحاضرات',
              value: totalLecturesCount,
              icon: Icons.video_library_rounded,
              color: Colors.teal.shade700,
            ),
          ],
        );
      },
    );
  }

  Widget _buildMetricCard({
    required String title,
    required String value,
    required IconData icon,
    required Color color,
  }) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withValues(alpha: 0.2)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.lightTextSecondary,
                ),
              ),
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(icon, size: 18, color: color),
              ),
            ],
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 26,
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildQuickActions(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'الوصول السريع والإجراءات الأكاديمية',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
            color: AppColors.deepMidnightBlue,
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _buildActionTile(
                title: 'موادي الدراسية',
                subtitle: 'المقررات والتكليف',
                icon: Icons.school_outlined,
                color: AppColors.electricViolet,
                onTap: () => context.go('/faculty-courses'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _buildActionTile(
                title: 'إدارة المحاضرات',
                subtitle: 'إنشاء وجدولة الحصص',
                icon: Icons.video_library_outlined,
                color: Colors.teal.shade700,
                onTap: () => context.go('/faculty-lectures'),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _buildActionTile(
                title: 'قاعدة المعرفة RAG',
                subtitle: 'البحث في المراجع',
                icon: Icons.menu_book_outlined,
                color: AppColors.burgundy,
                onTap: () => context.go('/faculty-knowledge-search'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            onPressed: () => context.go('/faculty-application-status'),
            icon: const Icon(Icons.history),
            label: const Text('حالة طلبات الانضمام وسجلها'),
          ),
        ),
      ],
    );
  }

  Widget _buildActionTile({
    required String title,
    required String subtitle,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: color.withValues(alpha: 0.3)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: color, size: 22),
            const SizedBox(height: 8),
            Text(
              title,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.bold,
                color: color,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              subtitle,
              style: const TextStyle(
                fontSize: 10,
                color: AppColors.lightTextMuted,
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildUpcomingLecturesSection(
    BuildContext context,
    List<dynamic> lectures,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'المحاضرات القادمة والجدول اليومي',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppColors.deepMidnightBlue,
              ),
            ),
            TextButton.icon(
              onPressed: () => context.go('/faculty-schedule'),
              icon: const Icon(
                Icons.calendar_month_outlined,
                size: 16,
                color: AppColors.electricViolet,
              ),
              label: const Text(
                'الجدول الأسبوعي الكامل',
                style: TextStyle(fontSize: 12, color: AppColors.electricViolet),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (lectures.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.purple.shade50.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Colors.purple.shade100),
            ),
            child: Column(
              children: [
                Icon(
                  Icons.event_available_rounded,
                  size: 36,
                  color: Colors.purple.shade300,
                ),
                const SizedBox(height: 8),
                const Text(
                  'لا توجد محاضرات قادمة مجدولة حالياً',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: AppColors.deepMidnightBlue,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'يمكنك إنشاء وجدولة محاضرة جديدة للطلاب في أي وقت',
                  style: TextStyle(
                    fontSize: 11,
                    color: AppColors.lightTextMuted,
                  ),
                ),
                const SizedBox(height: 14),
                ElevatedButton.icon(
                  onPressed: () => context.go('/faculty-lectures'),
                  icon: const Icon(Icons.add, size: 16),
                  label: const Text('إنشاء محاضرة جديدة'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.electricViolet,
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                ),
              ],
            ),
          )
        else
          ListView.separated(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: lectures.length,
            separatorBuilder: (ctx, idx) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final lec = lectures[index];
              final course = lec['course'] as Map? ?? {};
              final courseName =
                  course['name']?.toString() ??
                  lec['courseName']?.toString() ??
                  'مقرر دراسي';
              final courseCode = course['code']?.toString() ?? '';
              final title = lec['title']?.toString() ?? 'محاضرة';
              final location =
                  lec['locationName']?.toString() ?? 'قاعة افتراضية';
              final status = lec['status']?.toString();
              final startTime = lec['startTime']?.toString();

              return Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.grey.shade200),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.03),
                      blurRadius: 6,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: _statusColor(status).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(
                        Icons.play_circle_outline_rounded,
                        color: _statusColor(status),
                        size: 24,
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  title,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.bold,
                                    color: AppColors.deepMidnightBlue,
                                  ),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 2,
                                ),
                                decoration: BoxDecoration(
                                  color: _statusColor(
                                    status,
                                  ).withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(
                                  _formatStatus(status),
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: _statusColor(status),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '$courseName ${courseCode.isNotEmpty ? "($courseCode)" : ""} | المكان: $location',
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.lightTextSecondary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Row(
                            children: [
                              const Icon(
                                Icons.schedule,
                                size: 12,
                                color: AppColors.lightTextMuted,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                _formatDateTime(startTime),
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppColors.lightTextMuted,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildAssignedCoursesSection(
    BuildContext context,
    List<dynamic> courses,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'المقررات الدراسية المكلف بها',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppColors.deepMidnightBlue,
              ),
            ),
            TextButton.icon(
              onPressed: () => context.go('/faculty-courses'),
              icon: const Icon(Icons.arrow_forward_ios_rounded, size: 12),
              label: const Text('عرض كل المواد'),
              style: TextButton.styleFrom(
                foregroundColor: AppColors.electricViolet,
                textStyle: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (courses.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.amber.shade50.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Colors.amber.shade200),
            ),
            child: const Column(
              children: [
                Icon(
                  Icons.info_outline_rounded,
                  size: 32,
                  color: AppColors.warningOrange,
                ),
                SizedBox(height: 8),
                Text(
                  'لم يتم إسناد مقررات دراسية لك حتى الآن',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: AppColors.deepMidnightBlue,
                  ),
                ),
                SizedBox(height: 4),
                Text(
                  'يتم اعتماد وتكليف المقررات الدراسية بواسطة إدارة المؤسسة التعليمية',
                  style: TextStyle(
                    fontSize: 11,
                    color: AppColors.lightTextMuted,
                  ),
                ),
              ],
            ),
          )
        else
          ListView.separated(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: courses.length,
            separatorBuilder: (ctx, idx) => const SizedBox(height: 12),
            itemBuilder: (context, index) {
              final c = courses[index];
              final name = c['name']?.toString() ?? 'مقرر';
              final code = c['code']?.toString() ?? '';
              final dept = c['departmentName']?.toString() ?? 'عام';
              final level = c['academicLevelName']?.toString() ?? 'عام';
              final studentsCount = c['studentsCount']?.toString() ?? '0';
              final lecturesCount = c['lecturesCount']?.toString() ?? '0';
              final docsCount = c['documentsCount']?.toString() ?? '0';

              final id = c['id']?.toString() ?? '';
              return Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: Colors.grey.shade200),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.03),
                      blurRadius: 8,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => context.push('/faculty-courses/$id'),
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                '$name ($code)',
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.bold,
                                  color: AppColors.deepMidnightBlue,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.electricViolet.withValues(
                                  alpha: 0.1,
                                ),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                level,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                  color: AppColors.electricViolet,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'القسم: $dept',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.lightTextSecondary,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                _buildCourseBadge(
                                  Icons.people_outline_rounded,
                                  '$studentsCount طالب',
                                  Colors.indigo,
                                ),
                                const SizedBox(width: 8),
                                _buildCourseBadge(
                                  Icons.video_library_outlined,
                                  '$lecturesCount محاضرة',
                                  Colors.purple,
                                ),
                                const SizedBox(width: 8),
                                _buildCourseBadge(
                                  Icons.description_outlined,
                                  '$docsCount ملف',
                                  Colors.teal,
                                ),
                              ],
                            ),
                            ElevatedButton.icon(
                              onPressed: () =>
                                  context.push('/faculty-courses/$id'),
                              icon: const Icon(
                                Icons.arrow_forward_ios_rounded,
                                size: 10,
                              ),
                              label: const Text('التفاصيل'),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppColors.electricViolet,
                                foregroundColor: Colors.white,
                                elevation: 0,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 6,
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(8),
                                ),
                                textStyle: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildCourseBadge(IconData icon, String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
          Text(
            text,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRecentActivitySection(List<dynamic> pastLectures) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'أحدث المحاضرات المنعقدة',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
            color: AppColors.deepMidnightBlue,
          ),
        ),
        const SizedBox(height: 10),
        ListView.separated(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: pastLectures.take(3).length,
          separatorBuilder: (ctx, idx) => const SizedBox(height: 8),
          itemBuilder: (context, index) {
            final lec = pastLectures[index];
            final title = lec['title']?.toString() ?? 'محاضرة سابقة';
            final course = lec['course'] as Map? ?? {};
            final courseName = course['name']?.toString() ?? '';
            final startTime = lec['startTime']?.toString();

            return Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: Colors.grey.shade200),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.check_circle_outline_rounded,
                    color: AppColors.successGreen,
                    size: 20,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.deepMidnightBlue,
                          ),
                        ),
                        if (courseName.isNotEmpty)
                          Text(
                            courseName,
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppColors.lightTextMuted,
                            ),
                          ),
                      ],
                    ),
                  ),
                  Text(
                    _formatDateTime(startTime),
                    style: const TextStyle(
                      fontSize: 10,
                      color: AppColors.lightTextMuted,
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ],
    );
  }
}
