import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';

class FacultyAssignmentDetailsScreen extends ConsumerStatefulWidget {
  final String assignmentId;

  const FacultyAssignmentDetailsScreen({
    super.key,
    required this.assignmentId,
  });

  @override
  ConsumerState<FacultyAssignmentDetailsScreen> createState() => _FacultyAssignmentDetailsScreenState();
}

class _FacultyAssignmentDetailsScreenState extends ConsumerState<FacultyAssignmentDetailsScreen> {
  bool _isLoading = true;
  bool _isForbidden = false;
  String? _errorMessage;
  Map<String, dynamic>? _assignmentData;

  @override
  void initState() {
    super.initState();
    _loadDetails();
  }

  Future<void> _loadDetails() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _isForbidden = false;
    });

    try {
      final client = ref.read(apiClientProvider);
      final res = await client.get('/assessments/${widget.assignmentId}');

      if (res is Map<String, dynamic>) {
        setState(() {
          _assignmentData = res;
        });
      } else if (res is Map) {
        setState(() {
          _assignmentData = Map<String, dynamic>.from(res);
        });
      }
    } catch (e) {
      final errStr = e.toString();
      final safeErr = sanitizeApiError(e);
      if (errStr.contains('403') || errStr.contains('غير مصرح') || errStr.contains('Forbidden')) {
        setState(() {
          _isForbidden = true;
          _errorMessage = 'غير مصرح لك باستعراض هذا التكليف لعدم تكليفك بتدريس هذا المقرر.';
        });
      } else {
        setState(() {
          _errorMessage = 'تعذر تحميل بيانات التكليف: $safeErr';
        });
      }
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
    final title = _assignmentData != null
        ? (_assignmentData!['title']?.toString() ?? 'تفاصيل التكليف')
        : 'تفاصيل التكليف';

    return JeasrAppShell(
      title: title,
      showBackButton: true,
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
              'جارٍ تحميل تفاصيل التكليف والبيانات الأكاديمية...',
              style: TextStyle(fontSize: 14, color: AppColors.neutralTextMuted),
            ),
          ],
        ),
      );
    }

    if (_isForbidden) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(28.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: AppColors.errorRed.withValues(alpha: 0.1),
                  shape: BoxShape.circle,
                ),
                child: const Icon(Icons.lock_person_outlined, color: AppColors.errorRed, size: 54),
              ),
              const SizedBox(height: 20),
              const Text(
                'وصول غير مصرح (403 Forbidden)',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue),
              ),
              const SizedBox(height: 10),
              Text(
                _errorMessage ?? 'غير مصرح لك باستعراض هذا التكليف.',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.lightTextMuted, height: 1.5),
              ),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: () => context.go('/faculty-assignments'),
                icon: const Icon(Icons.arrow_back_rounded),
                label: const Text('العودة للتكليفات'),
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
                onPressed: _loadDetails,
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

    final data = _assignmentData ?? {};
    final title = data['title']?.toString() ?? 'تكليف';
    final description = data['description']?.toString() ?? 'لا يوجد وصف مضاف لهذا التكليف.';
    final courseName = data['courseName']?.toString() ?? 'مقرر دراسي';
    final courseCode = data['courseCode']?.toString() ?? '';
    final maxScore = data['maxScore']?.toString() ?? '100';
    final submissionsCount = data['submissionsCount']?.toString() ?? '0';
    final academicYear = data['academicYearName']?.toString() ?? 'غير محدد';
    final facultyName = data['facultyName']?.toString() ?? 'عضو هيئة التدريس';

    final dueDateStr = data['dueDate']?.toString();
    DateTime? dueDt = dueDateStr != null ? DateTime.tryParse(dueDateStr)?.toLocal() : null;
    final isPastDue = dueDt != null && dueDt.isBefore(DateTime.now());
    final dueFormatted = dueDt != null ? DateFormat('yyyy/MM/dd - hh:mm a').format(dueDt) : 'غير محدد';

    return RefreshIndicator(
      onRefresh: _loadDetails,
      color: AppColors.electricViolet,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(18.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 1. Header Banner
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [AppColors.deepMidnightBlue, Color(0xFF3B1E7E), AppColors.electricViolet],
                  begin: Alignment.topRight,
                  end: Alignment.bottomLeft,
                ),
                borderRadius: BorderRadius.circular(18),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.deepMidnightBlue.withValues(alpha: 0.25),
                    blurRadius: 12,
                    offset: const Offset(0, 5),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: AppColors.warmGold.withValues(alpha: 0.2),
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: AppColors.warmGold),
                        ),
                        child: Text(
                          courseCode,
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.warmGold),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: isPastDue ? Colors.red.shade900 : Colors.green.shade800,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          isPastDue ? 'منتهي الموعد' : 'متاح للتسليم',
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Text(
                    title,
                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    courseName,
                    style: const TextStyle(fontSize: 13, color: Colors.white70),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),

            // 2. Metrics Grid
            Row(
              children: [
                Expanded(
                  child: _buildMetricCard('الدرجة العظمى', '$maxScore درجة', Icons.star_outline_rounded, AppColors.warmGold),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _buildMetricCard('تسليمات الطلاب', '$submissionsCount تسليم', Icons.people_outline_rounded, Colors.indigo),
                ),
              ],
            ),
            const SizedBox(height: 18),

            // 3. Due Date Card
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(color: Colors.grey.shade200),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16.0),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.electricViolet.withValues(alpha: 0.1),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.access_time_rounded, color: AppColors.electricViolet, size: 22),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('الموعد النهائي للتسليم (Deadline):', style: TextStyle(fontSize: 12, color: AppColors.lightTextMuted)),
                          const SizedBox(height: 3),
                          Text(dueFormatted, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),

            // 4. Assignment Description
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(color: Colors.grey.shade200),
              ),
              child: Padding(
                padding: const EdgeInsets.all(18.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.description_outlined, size: 18, color: AppColors.electricViolet),
                        SizedBox(width: 8),
                        Text('تفاصيل ومتطلبات التكليف:', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue)),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      description,
                      style: const TextStyle(fontSize: 13, color: AppColors.lightTextSecondary, height: 1.6),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),

            // 5. Academic Metadata
            Card(
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: BorderSide(color: Colors.grey.shade200),
              ),
              child: Padding(
                padding: const EdgeInsets.all(16.0),
                child: Column(
                  children: [
                    _buildMetaRow(Icons.school_outlined, 'المقرر الدراسي', courseName),
                    const Divider(height: 18),
                    _buildMetaRow(Icons.calendar_month_outlined, 'العام الأكاديمي', academicYear),
                    const Divider(height: 18),
                    _buildMetaRow(Icons.badge_outlined, 'أستاذ المادة المشرف', facultyName),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMetricCard(String label, String value, IconData icon, Color color) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.grey.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: color)),
              Icon(icon, size: 20, color: color),
            ],
          ),
          const SizedBox(height: 6),
          Text(label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: AppColors.lightTextMuted)),
        ],
      ),
    );
  }

  Widget _buildMetaRow(IconData icon, String label, String value) {
    return Row(
      children: [
        Icon(icon, size: 16, color: AppColors.lightTextMuted),
        const SizedBox(width: 8),
        Text(label, style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted)),
        const Spacer(),
        Text(value, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue)),
      ],
    );
  }
}
