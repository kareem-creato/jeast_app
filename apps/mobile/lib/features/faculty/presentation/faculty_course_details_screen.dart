import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';

class FacultyCourseDetailsScreen extends ConsumerStatefulWidget {
  final String courseId;

  const FacultyCourseDetailsScreen({super.key, required this.courseId});

  @override
  ConsumerState<FacultyCourseDetailsScreen> createState() =>
      _FacultyCourseDetailsScreenState();
}

class _FacultyCourseDetailsScreenState
    extends ConsumerState<FacultyCourseDetailsScreen> {
  bool _isLoading = true;
  bool _isForbidden = false;
  String? _errorMessage;
  Map<String, dynamic>? _courseData;

  @override
  void initState() {
    super.initState();
    _loadCourseDetails();
  }

  Future<void> _loadCourseDetails() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _isForbidden = false;
    });

    try {
      final client = ref.read(apiClientProvider);
      final res = await client.get('/faculty/courses/${widget.courseId}');
      if (res is Map<String, dynamic>) {
        setState(() {
          _courseData = res;
        });
      } else if (res is Map) {
        setState(() {
          _courseData = Map<String, dynamic>.from(res);
        });
      }
    } catch (e) {
      final errStr = e.toString();
      final safeErr = sanitizeApiError(e);
      if (errStr.contains('403') ||
          errStr.contains('غير مصرح') ||
          errStr.contains('Forbidden')) {
        setState(() {
          _isForbidden = true;
          _errorMessage =
              'غير مصرح لك بالوصول لبيانات هذا المقرر لعدم تكليفك بتدريسه من قِبل إدارة المؤسسة.';
        });
      } else {
        setState(() {
          _errorMessage = 'تعذر تحميل بيانات المقرر الدراسي: $safeErr';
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
    final title = _courseData != null
        ? (_courseData!['name']?.toString() ?? 'تفاصيل المقرر')
        : 'تفاصيل المقرر';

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
              'جارٍ تحميل تفاصيل المقرر والبيانات الأكاديمية...',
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
                child: const Icon(
                  Icons.lock_person_outlined,
                  color: AppColors.errorRed,
                  size: 54,
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'وصول غير مصرح (403 Forbidden)',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.bold,
                  color: AppColors.deepMidnightBlue,
                ),
              ),
              const SizedBox(height: 10),
              Text(
                _errorMessage ?? 'غير مصرح لك باستعراض هذا المقرر.',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  color: AppColors.lightTextMuted,
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 24),
              ElevatedButton.icon(
                onPressed: () => context.go('/faculty-courses'),
                icon: const Icon(Icons.arrow_back_rounded),
                label: const Text('العودة لموادي الدراسية'),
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
                onPressed: _loadCourseDetails,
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

    final data = _courseData ?? {};
    final name = data['name']?.toString() ?? 'مقرر بدون اسم';
    final code = data['code']?.toString() ?? '';
    final description = data['description']?.toString();
    final deptName = data['departmentName']?.toString() ?? 'عام';
    final levelName = data['academicLevelName']?.toString() ?? 'عام';
    final yearName = data['academicYearName']?.toString() ?? 'غير محدد';
    final assignedDoctors =
        data['assignedDoctors']?.toString() ?? 'دكتور المقرر';
    final studentsCount = data['studentsCount']?.toString() ?? '0';

    final lectures = (data['lectures'] as List?)?.cast<dynamic>() ?? [];
    final documents = (data['documents'] as List?)?.cast<dynamic>() ?? [];
    final assessments = (data['assessments'] as List?)?.cast<dynamic>() ?? [];
    final assignedFaculty =
        (data['assignedFaculty'] as List?)?.cast<dynamic>() ?? [];
    final students = (data['students'] as List?)?.cast<dynamic>() ?? [];
    final myCourseRole = data['myCourseRole'] as Map? ?? {};

    return RefreshIndicator(
      onRefresh: _loadCourseDetails,
      color: AppColors.electricViolet,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(18.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // 1. Course Header Banner
            _buildHeaderBanner(name, code, description),
            const SizedBox(height: 20),

            // 2. Summary Stats Cards
            _buildStatsGrid(
              studentsCount,
              lectures.length.toString(),
              documents.length.toString(),
              assessments.length.toString(),
            ),
            const SizedBox(height: 24),

            // 3. Academic & Teaching Info
            _buildAcademicInfoCard(
              deptName,
              levelName,
              yearName,
              assignedDoctors,
              studentsCount,
            ),
            const SizedBox(height: 24),

            _buildFacultyTeamSection(assignedFaculty, myCourseRole),
            const SizedBox(height: 24),

            _buildStudentProgressSection(
              students,
              data['studentsProgressRestricted'] == true,
            ),
            const SizedBox(height: 24),

            // 4. Course Lectures Section
            _buildLecturesSection(lectures),
            const SizedBox(height: 24),

            // 5. Course Documents Section
            _buildDocumentsSection(documents),
            const SizedBox(height: 24),

            // 6. Course Assessments Section
            _buildAssessmentsSection(assessments),
            const SizedBox(height: 20),
          ],
        ),
      ),
    );
  }

  Widget _buildHeaderBanner(String name, String code, String? description) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(22),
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: AppColors.warmGold.withValues(alpha: 0.25),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: AppColors.warmGold),
                ),
                child: Text(
                  code,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.bold,
                    color: AppColors.warmGold,
                  ),
                ),
              ),
              const Icon(Icons.school_rounded, color: Colors.white70, size: 28),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            name,
            style: const TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.bold,
              color: Colors.white,
            ),
          ),
          if (description != null && description.isNotEmpty) ...[
            const SizedBox(height: 8),
            Text(
              description,
              style: const TextStyle(
                fontSize: 13,
                color: Colors.white70,
                height: 1.4,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildStatsGrid(
    String students,
    String lectures,
    String docs,
    String assessments,
  ) {
    return LayoutBuilder(
      builder: (context, constraints) {
        return GridView.count(
          crossAxisCount: constraints.maxWidth > 650 ? 4 : 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisSpacing: 12,
          mainAxisSpacing: 12,
          childAspectRatio: constraints.maxWidth > 650 ? 1.6 : 1.4,
          children: [
            _buildStatCard(
              'الطلاب المقيدون',
              students,
              Icons.people_outline_rounded,
              Colors.indigo,
            ),
            _buildStatCard(
              'المحاضرات',
              lectures,
              Icons.video_library_outlined,
              Colors.teal,
            ),
            _buildStatCard(
              'المستندات والمراجع',
              docs,
              Icons.description_outlined,
              Colors.purple,
            ),
            _buildStatCard(
              'الواجبات والتكليفات',
              assessments,
              Icons.assignment_outlined,
              AppColors.burgundy,
            ),
          ],
        );
      },
    );
  }

  Widget _buildStatCard(
    String title,
    String value,
    IconData icon,
    Color color,
  ) {
    return Container(
      padding: const EdgeInsets.all(14),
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                value,
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.bold,
                  color: color,
                ),
              ),
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: color.withValues(alpha: 0.1),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, size: 18, color: color),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            title,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: AppColors.deepMidnightBlue,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }

  Widget _buildAcademicInfoCard(
    String dept,
    String level,
    String year,
    String doctors,
    String students,
  ) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Colors.grey.shade200),
      ),
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(
                  Icons.info_outline_rounded,
                  color: AppColors.electricViolet,
                  size: 20,
                ),
                SizedBox(width: 8),
                Text(
                  'البيانات الأكاديمية والتكليف',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: AppColors.deepMidnightBlue,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            _buildInfoRow('القسم الأكاديمي:', dept, Icons.domain_rounded),
            const Divider(height: 18),
            _buildInfoRow(
              'المستوى الدراسي:',
              level,
              Icons.military_tech_rounded,
            ),
            const Divider(height: 18),
            _buildInfoRow(
              'العام الأكاديمي:',
              year,
              Icons.calendar_month_rounded,
            ),
            const Divider(height: 18),
            _buildInfoRow(
              'عضو هيئة التدريس المكلف:',
              doctors,
              Icons.badge_outlined,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow(String label, String value, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 16, color: AppColors.lightTextMuted),
        const SizedBox(width: 8),
        Text(
          label,
          style: const TextStyle(fontSize: 12, color: AppColors.lightTextMuted),
        ),
        const Spacer(),
        Text(
          value,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.bold,
            color: AppColors.deepMidnightBlue,
          ),
        ),
      ],
    );
  }

  Widget _buildFacultyTeamSection(List<dynamic> faculty, Map myCourseRole) {
    final isLead = myCourseRole['isCourseLead'] == true;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Expanded(
              child: Text(
                'فريق تدريس المادة',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: AppColors.deepMidnightBlue,
                ),
              ),
            ),
            Text(
              '${faculty.length} أعضاء',
              style: const TextStyle(
                fontSize: 12,
                color: AppColors.lightTextMuted,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (faculty.isEmpty)
          const Text(
            'لا يوجد أعضاء آخرون مكلفون بالمادة.',
            style: TextStyle(color: AppColors.lightTextMuted),
          )
        else
          ...faculty.map((memberValue) {
            final member = memberValue as Map;
            final isMemberLead = member['isCourseLead'] == true;
            final permissions = member['permissions'] as Map? ?? {};
            return Card(
              elevation: 0,
              margin: const EdgeInsets.only(bottom: 8),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(color: Colors.grey.shade200),
              ),
              child: ListTile(
                leading: CircleAvatar(
                  backgroundColor: AppColors.electricViolet.withValues(
                    alpha: 0.1,
                  ),
                  child: const Icon(
                    Icons.person_outline,
                    color: AppColors.electricViolet,
                  ),
                ),
                title: Text(
                  member['name']?.toString() ?? 'عضو هيئة تدريس',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                subtitle: Text(
                  isMemberLead
                      ? 'الدكتور المسؤول عن المادة'
                      : 'مساعد${permissions['canViewStudentProgress'] == true ? ' • متابعة الطلاب' : ''}${permissions['canManageAttendance'] == true ? ' • تسجيل الحضور' : ''}${permissions['canCreateAssessments'] == true ? ' • إنشاء تكليفات' : ''}${permissions['canGradeSubmissions'] == true ? ' • تصحيح' : ''}',
                ),
                trailing: isLead && !isMemberLead
                    ? IconButton(
                        tooltip: 'إدارة الصلاحيات',
                        icon: const Icon(
                          Icons.tune_rounded,
                          color: AppColors.electricViolet,
                        ),
                        onPressed: () => _showMemberPermissionsDialog(member),
                      )
                    : isMemberLead
                    ? const Icon(
                        Icons.verified_user_outlined,
                        color: AppColors.warmGold,
                      )
                    : null,
              ),
            );
          }),
      ],
    );
  }

  Future<void> _showMemberPermissionsDialog(Map member) async {
    final original = member['permissions'] as Map? ?? {};
    bool canView = original['canViewStudentProgress'] == true;
    bool canAttendance = original['canManageAttendance'] == true;
    bool canCreate = original['canCreateAssessments'] == true;
    bool canGrade = original['canGradeSubmissions'] == true;
    final saved = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('صلاحيات ${member['name'] ?? 'عضو هيئة التدريس'}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CheckboxListTile(
                value: canView,
                onChanged: (value) =>
                    setDialogState(() => canView = value ?? false),
                title: const Text('عرض الطلاب والحضور والتكليفات'),
              ),
              CheckboxListTile(
                value: canAttendance,
                onChanged: (value) =>
                    setDialogState(() => canAttendance = value ?? false),
                title: const Text('تسجيل حضور الطلاب'),
              ),
              CheckboxListTile(
                value: canCreate,
                onChanged: (value) =>
                    setDialogState(() => canCreate = value ?? false),
                title: const Text('إنشاء تكليفات للمادة'),
              ),
              CheckboxListTile(
                value: canGrade,
                onChanged: (value) =>
                    setDialogState(() => canGrade = value ?? false),
                title: const Text('عرض التسليمات وتصحيحها'),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => NavigationService.safePop(dialogContext, false),
              child: const Text('إلغاء'),
            ),
            FilledButton(
              onPressed: () => NavigationService.safePop(dialogContext, true),
              child: const Text('حفظ الصلاحيات'),
            ),
          ],
        ),
      ),
    );
    if (saved != true || !mounted) return;
    try {
      await ref
          .read(apiClientProvider)
          .patch(
            '/faculty/courses/${widget.courseId}/faculty/${member['id']}/permissions',
            body: {
              'canViewStudentProgress': canView,
              'canManageAttendance': canAttendance,
              'canCreateAssessments': canCreate,
              'canGradeSubmissions': canGrade,
            },
          );
      await _loadCourseDetails();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('تم تحديث صلاحيات عضو الفريق')),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(
          SnackBar(
            content: Text(
              sanitizeApiError(
                error,
                fallback: 'تعذر تحديث الصلاحيات. حاول مجدداً.',
              ),
            ),
          ),
        );
      }
    }
  }

  Widget _buildStudentProgressSection(List<dynamic> students, bool restricted) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'طلاب المادة وتقدمهم',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.bold,
            color: AppColors.deepMidnightBlue,
          ),
        ),
        const SizedBox(height: 10),
        if (restricted)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.orange.shade50,
              borderRadius: BorderRadius.circular(14),
            ),
            child: const Text(
              'لا يملك حسابك صلاحية متابعة بيانات الطلاب في هذه المادة. يمكن للدكتور المسؤول تعديل صلاحياتك.',
              style: TextStyle(color: Colors.deepOrange),
            ),
          )
        else if (students.isEmpty)
          const Text(
            'لا يوجد طلاب مقيدون بالمادة حتى الآن.',
            style: TextStyle(color: AppColors.lightTextMuted),
          )
        else
          ...students.map((studentValue) {
            final student = studentValue as Map;
            final attendance = student['attendance'] as Map? ?? {};
            final assignments =
                (student['assignments'] as List?)?.cast<dynamic>() ?? [];
            final rate = attendance['rate'];
            return Card(
              elevation: 0,
              margin: const EdgeInsets.only(bottom: 8),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(color: Colors.grey.shade200),
              ),
              child: ExpansionTile(
                leading: CircleAvatar(
                  backgroundColor: Colors.indigo.withValues(alpha: 0.08),
                  child: const Icon(
                    Icons.school_outlined,
                    color: Colors.indigo,
                  ),
                ),
                title: Text(
                  student['name']?.toString() ?? 'طالب',
                  style: const TextStyle(fontWeight: FontWeight.bold),
                ),
                subtitle: Text(
                  'الحضور: ${rate == null ? 'لا توجد محاضرات منتهية' : '$rate%'}  •  مكتمل: ${student['assignmentsSubmittedCount'] ?? 0}/${assignments.length}  •  فائت: ${student['assignmentsMissingCount'] ?? 0}',
                ),
                children: assignments.isEmpty
                    ? [const ListTile(title: Text('لا توجد تكليفات للمادة'))]
                    : assignments.map((itemValue) {
                        final item = itemValue as Map;
                        final rawDate = item['dueDate']?.toString();
                        final dueDate = rawDate == null
                            ? ''
                            : rawDate.substring(
                                0,
                                rawDate.length >= 10 ? 10 : rawDate.length,
                              );
                        return ListTile(
                          dense: true,
                          title: Text(item['title']?.toString() ?? 'تكليف'),
                          subtitle: Text(
                            'الموعد: $dueDate  •  الدرجة: ${item['score'] ?? '—'}/${item['maxScore'] ?? '—'}',
                          ),
                          trailing: Text(
                            _studentAssignmentStatus(
                              item['status']?.toString(),
                            ),
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        );
                      }).toList(),
              ),
            );
          }),
      ],
    );
  }

  String _studentAssignmentStatus(String? status) {
    switch (status) {
      case 'GRADED':
        return 'تم التصحيح';
      case 'SUBMITTED':
        return 'تم التسليم';
      case 'LATE':
        return 'تسليم متأخر';
      case 'MISSING':
        return 'لم يسلم';
      default:
        return 'بانتظار التسليم';
    }
  }

  Widget _buildLecturesSection(List<dynamic> lectures) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'محاضرات المقرر',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppColors.deepMidnightBlue,
              ),
            ),
            Text(
              '${lectures.length} محاضرة',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: AppColors.electricViolet,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (lectures.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: const Center(
              child: Text(
                'لا توجد محاضرات مجدولة لهذا المقرر حتى الآن.',
                style: TextStyle(fontSize: 13, color: AppColors.lightTextMuted),
              ),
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
              final title = lec['title']?.toString() ?? 'محاضرة بدون عنوان';
              final status = lec['status']?.toString() ?? 'SCHEDULED';
              final timeStr = lec['startTime']?.toString() ?? '';

              return Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: AppColors.electricViolet.withValues(alpha: 0.1),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.play_lesson_rounded,
                        size: 18,
                        color: AppColors.electricViolet,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.bold,
                              color: AppColors.deepMidnightBlue,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            timeStr.isNotEmpty
                                ? timeStr.substring(0, 10)
                                : 'تاريخ غير محدد',
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppColors.lightTextMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    _buildStatusChip(status),
                  ],
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildDocumentsSection(List<dynamic> documents) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'المحتوى والمراجع والمرفقات',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppColors.deepMidnightBlue,
              ),
            ),
            Text(
              '${documents.length} ملف',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: AppColors.burgundy,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (documents.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: const Center(
              child: Text(
                'لا توجد ملفات مرفقة لهذا المقرر حتى الآن.',
                style: TextStyle(fontSize: 13, color: AppColors.lightTextMuted),
              ),
            ),
          )
        else
          ListView.separated(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: documents.length,
            separatorBuilder: (ctx, idx) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final doc = documents[index];
              final title = doc['title']?.toString() ?? 'مستند';
              final fileType = doc['fileType']?.toString() ?? 'PDF';

              return Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.grey.shade200),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.picture_as_pdf_rounded,
                      color: AppColors.errorRed,
                      size: 24,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        title,
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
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
                        color: Colors.grey.shade100,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        fileType,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.bold,
                          color: AppColors.lightTextMuted,
                        ),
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

  Widget _buildAssessmentsSection(List<dynamic> assessments) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text(
              'الواجبات والتكليفات',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: AppColors.deepMidnightBlue,
              ),
            ),
            Text(
              '${assessments.length} تكليف',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: AppColors.burgundy,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (assessments.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Colors.grey.shade200),
            ),
            child: const Center(
              child: Text(
                'لا توجد تكليفات معلنة لهذا المقرر حتى الآن.',
                style: TextStyle(fontSize: 13, color: AppColors.lightTextMuted),
              ),
            ),
          )
        else
          ListView.separated(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: assessments.length,
            separatorBuilder: (ctx, idx) => const SizedBox(height: 10),
            itemBuilder: (context, index) {
              final a = assessments[index];
              final id = a['id']?.toString() ?? '';
              final title = a['title']?.toString() ?? 'تكليف';
              final dueDate = a['dueDate']?.toString();
              final maxScore = a['maxScore']?.toString() ?? '0';
              final submissionsCount = a['submissionsCount']?.toString() ?? '0';

              return Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.grey.shade200),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.02),
                      blurRadius: 4,
                      offset: const Offset(0, 1),
                    ),
                  ],
                ),
                child: Material(
                  color: Colors.transparent,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: ListTile(
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 4,
                    ),
                    leading: Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: AppColors.burgundy.withValues(alpha: 0.1),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.assignment_outlined,
                        size: 20,
                        color: AppColors.burgundy,
                      ),
                    ),
                    title: Text(
                      title,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: AppColors.deepMidnightBlue,
                      ),
                    ),
                    subtitle: Text(
                      'الدرجة: $maxScore | التسليمات: $submissionsCount${dueDate != null ? " | الاستحقاق: ${dueDate.substring(0, 10)}" : ""}',
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppColors.lightTextMuted,
                      ),
                    ),
                    trailing: const Icon(
                      Icons.arrow_forward_ios_rounded,
                      size: 14,
                      color: AppColors.lightTextMuted,
                    ),
                    onTap: () => context.push('/faculty-assignments/$id'),
                  ),
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildStatusChip(String status) {
    Color bg;
    Color fg;
    String label;

    switch (status) {
      case 'COMPLETED':
        bg = Colors.green.shade50;
        fg = Colors.green.shade700;
        label = 'مكتملة';
        break;
      case 'IN_PROGRESS':
        bg = Colors.blue.shade50;
        fg = Colors.blue.shade700;
        label = 'جارية الآن';
        break;
      case 'CANCELLED':
        bg = Colors.red.shade50;
        fg = Colors.red.shade700;
        label = 'ملغاة';
        break;
      case 'SCHEDULED':
      default:
        bg = Colors.orange.shade50;
        fg = Colors.orange.shade700;
        label = 'مجدولة';
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: fg),
      ),
    );
  }
}
