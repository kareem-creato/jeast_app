import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';

class FacultyMyCoursesScreen extends ConsumerStatefulWidget {
  const FacultyMyCoursesScreen({super.key});

  @override
  ConsumerState<FacultyMyCoursesScreen> createState() => _FacultyMyCoursesScreenState();
}

class _FacultyMyCoursesScreenState extends ConsumerState<FacultyMyCoursesScreen> {
  bool _isLoading = true;
  String? _errorMessage;
  List<dynamic> _courses = [];

  @override
  void initState() {
    super.initState();
    _fetchCourses();
  }

  Future<void> _fetchCourses() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final res = await client.get('/faculty/courses');
      if (res is List) {
        setState(() {
          _courses = res;
        });
      } else if (res is Map && res['data'] is List) {
        setState(() {
          _courses = res['data'];
        });
      } else {
        setState(() {
          _courses = [];
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage = 'تعذر تحميل قائمة المواد الدراسية: ${sanitizeApiError(e)}';
      });
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'موادي الدراسية',
      roleOverride: UserRole.faculty,
      body: _buildBody(context),
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_isLoading) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CircularProgressIndicator(color: AppColors.electricViolet),
            SizedBox(height: 16),
            Text(
              'جارٍ تحميل المقررات الأكاديمية...',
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
              const Icon(Icons.error_outline_rounded, color: AppColors.errorRed, size: 48),
              const SizedBox(height: 16),
              Text(
                _errorMessage!,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: _fetchCourses,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('إعادة المحاولة'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.electricViolet,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
        ),
      );
    }

    if (_courses.isEmpty) {
      return RefreshIndicator(
        onRefresh: _fetchCourses,
        color: AppColors.electricViolet,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: Container(
            alignment: Alignment.center,
            padding: const EdgeInsets.all(32.0),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox(height: 60),
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: AppColors.warmGold.withValues(alpha: 0.15),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.school_outlined, size: 64, color: AppColors.warmGold),
                ),
                const SizedBox(height: 24),
                const Text(
                  'لا توجد مواد دراسية مسندة إليك حاليًا',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 10),
                const Text(
                  'يتم تعيين المواد الأكاديمية واعتماد التكليف بواسطة إدارة المؤسسة والكلية.',
                  style: TextStyle(fontSize: 13, color: AppColors.lightTextMuted, height: 1.5),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 24),
                OutlinedButton.icon(
                  onPressed: _fetchCourses,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('تحديث البيانات'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.electricViolet,
                    side: const BorderSide(color: AppColors.electricViolet),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _fetchCourses,
      color: AppColors.electricViolet,
      child: ListView.separated(
        padding: const EdgeInsets.all(16.0),
        itemCount: _courses.length,
        separatorBuilder: (ctx, idx) => const SizedBox(height: 14),
        itemBuilder: (context, index) {
          final course = _courses[index] as Map<String, dynamic>;
          return _buildCourseCard(context, course);
        },
      ),
    );
  }

  Widget _buildCourseCard(BuildContext context, Map<String, dynamic> course) {
    final id = course['id']?.toString() ?? '';
    final name = course['name']?.toString() ?? 'مقرر بدون اسم';
    final code = course['code']?.toString() ?? '';
    final dept = course['departmentName']?.toString() ?? 'عام';
    final level = course['academicLevelName']?.toString() ?? 'عام';
    final year = course['academicYearName']?.toString() ?? 'غير محدد';
    final studentsCount = course['enrolledStudentsCount']?.toString() ?? '0';
    final lecturesCount = course['lecturesCount']?.toString() ?? '0';
    final docsCount = course['documentsCount']?.toString() ?? '0';

    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Colors.grey.shade200),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => context.push('/faculty-courses/$id'),
        child: Padding(
          padding: const EdgeInsets.all(18.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header: Name + Code Badge
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.electricViolet.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(Icons.menu_book_rounded, color: AppColors.electricViolet, size: 24),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          name,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: AppColors.deepMidnightBlue,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.grey.shade100,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(color: Colors.grey.shade300),
                              ),
                              child: Text(
                                code,
                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.black87),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'العام: $year',
                                style: const TextStyle(fontSize: 11, color: AppColors.warmGold, fontWeight: FontWeight.w600),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),

              // Academic Info Chips: Department + Level
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  _buildTag(Icons.domain_rounded, 'القسم: $dept', AppColors.burgundy),
                  _buildTag(Icons.military_tech_rounded, 'المستوى: $level', AppColors.electricViolet),
                ],
              ),
              const SizedBox(height: 14),
              const Divider(height: 1),
              const SizedBox(height: 12),

              // Stats Row & Action Button
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      _buildMetricBadge(Icons.people_outline_rounded, '$studentsCount طالب', Colors.indigo),
                      const SizedBox(width: 8),
                      _buildMetricBadge(Icons.video_library_outlined, '$lecturesCount محاضرة', Colors.teal),
                      const SizedBox(width: 8),
                      _buildMetricBadge(Icons.description_outlined, '$docsCount ملف', Colors.purple),
                    ],
                  ),
                  ElevatedButton.icon(
                    onPressed: () => context.push('/faculty-courses/$id'),
                    icon: const Icon(Icons.arrow_forward_ios_rounded, size: 12),
                    label: const Text('التفاصيل'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.electricViolet,
                      foregroundColor: Colors.white,
                      elevation: 0,
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTag(IconData icon, String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.2)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
          Text(
            text,
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
          ),
        ],
      ),
    );
  }

  Widget _buildMetricBadge(IconData icon, String text, Color color) {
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
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: color),
          ),
        ],
      ),
    );
  }
}
