import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';

class FacultyAssignmentsScreen extends ConsumerStatefulWidget {
  const FacultyAssignmentsScreen({super.key});

  @override
  ConsumerState<FacultyAssignmentsScreen> createState() =>
      _FacultyAssignmentsScreenState();
}

class _FacultyAssignmentsScreenState
    extends ConsumerState<FacultyAssignmentsScreen> {
  bool _isLoading = true;
  String? _errorMessage;
  List<dynamic> _assignments = [];
  List<dynamic> _assignedCourses = [];
  String? _selectedCourseFilter; // null = All courses

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);

      // 1. Fetch courses assigned to faculty for the filter
      try {
        final coursesRes = await client.get('/faculty/courses');
        if (coursesRes is List) {
          _assignedCourses = coursesRes;
        } else if (coursesRes is Map && coursesRes['data'] is List) {
          _assignedCourses = coursesRes['data'];
        }
      } catch (_) {}

      // 2. Fetch assessments
      final queryParam = _selectedCourseFilter != null
          ? '?courseId=$_selectedCourseFilter'
          : '';
      final res = await client.get('/assessments$queryParam');

      if (res is List) {
        setState(() {
          _assignments = res;
        });
      } else if (res is Map && res['data'] is List) {
        setState(() {
          _assignments = res['data'];
        });
      } else {
        setState(() {
          _assignments = [];
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage = 'تعذر تحميل التكليفات والواجبات: ${sanitizeApiError(e)}';
      });
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  void _showCreateAssignmentDialog() {
    final manageableCourses = _assignedCourses
        .where((course) => course['canCreateAssessments'] != false)
        .toList();
    if (manageableCourses.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('لا تملك صلاحية إنشاء تكليفات في أي مقرر مسند إليك'),
          backgroundColor: AppColors.errorRed,
        ),
      );
      return;
    }

    final titleController = TextEditingController();
    final descriptionController = TextEditingController();
    final scoreController = TextEditingController(text: '20');
    String selectedCourseId =
        manageableCourses.any(
          (course) => course['id'].toString() == _selectedCourseFilter,
        )
        ? _selectedCourseFilter!
        : manageableCourses.first['id'].toString();
    DateTime selectedDueDate = DateTime.now().add(const Duration(days: 7));
    TimeOfDay selectedDueTime = const TimeOfDay(hour: 23, minute: 59);

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) {
          return AlertDialog(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
            ),
            title: const Row(
              children: [
                Icon(Icons.assignment_add, color: AppColors.electricViolet),
                SizedBox(width: 8),
                Text(
                  'إنشاء تكليف دراسي جديد',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'المقرر الدراسي:',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.deepMidnightBlue,
                    ),
                  ),
                  const SizedBox(height: 6),
                  DropdownButtonFormField<String>(
                    initialValue: selectedCourseId,
                    isExpanded: true,
                    decoration: InputDecoration(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 8,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                    items: manageableCourses.map<DropdownMenuItem<String>>((c) {
                      return DropdownMenuItem<String>(
                        value: c['id'].toString(),
                        child: Text(
                          '${c['name']} (${c['code']})',
                          style: const TextStyle(fontSize: 13),
                        ),
                      );
                    }).toList(),
                    onChanged: (val) {
                      if (val != null) {
                        setDialogState(() => selectedCourseId = val);
                      }
                    },
                  ),
                  const SizedBox(height: 14),

                  const Text(
                    'عنوان التكليف:',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.deepMidnightBlue,
                    ),
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: titleController,
                    decoration: InputDecoration(
                      hintText: 'مثال: التكليف الأول في خوارزميات البحث',
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),

                  const Text(
                    'الدرجة العظمى:',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.deepMidnightBlue,
                    ),
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: scoreController,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      hintText: 'مثال: 20',
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),

                  const Text(
                    'الموعد النهائي للتسليم (Due Date):',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.deepMidnightBlue,
                    ),
                  ),
                  const SizedBox(height: 6),
                  InkWell(
                    onTap: () async {
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: selectedDueDate,
                        firstDate: DateTime.now(),
                        lastDate: DateTime.now().add(const Duration(days: 365)),
                      );
                      if (picked != null) {
                        setDialogState(
                          () => selectedDueDate = DateTime(
                            picked.year,
                            picked.month,
                            picked.day,
                            selectedDueTime.hour,
                            selectedDueTime.minute,
                          ),
                        );
                      }
                    },
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        border: Border.all(color: Colors.grey.shade400),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            DateFormat('yyyy/MM/dd').format(selectedDueDate),
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: AppColors.electricViolet,
                            ),
                          ),
                          const Icon(
                            Icons.calendar_today,
                            size: 16,
                            color: AppColors.electricViolet,
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  InkWell(
                    onTap: () async {
                      final picked = await showTimePicker(
                        context: context,
                        initialTime: selectedDueTime,
                      );
                      if (picked != null) {
                        setDialogState(() {
                          selectedDueTime = picked;
                          selectedDueDate = DateTime(
                            selectedDueDate.year,
                            selectedDueDate.month,
                            selectedDueDate.day,
                            picked.hour,
                            picked.minute,
                          );
                        });
                      }
                    },
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      width: double.infinity,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        border: Border.all(color: Colors.grey.shade400),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'آخر موعد للتسليم: ${selectedDueTime.format(context)}',
                          ),
                          const Icon(
                            Icons.access_time,
                            size: 18,
                            color: AppColors.electricViolet,
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),

                  const Text(
                    'تعليمات وتفاصيل التكليف (اختياري):',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.deepMidnightBlue,
                    ),
                  ),
                  const SizedBox(height: 6),
                  TextField(
                    controller: descriptionController,
                    maxLines: 3,
                    decoration: InputDecoration(
                      hintText:
                          'اكتب إرشادات التكليف ومواصفات الحل المطلوب تسليمه...',
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => NavigationService.safePop(ctx),
                child: const Text('إلغاء'),
              ),
              ElevatedButton.icon(
                onPressed: () async {
                  final title = titleController.text.trim();
                  if (title.isEmpty) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('يرجى إدخال عنوان التكليف')),
                    );
                    return;
                  }

                  final maxScore =
                      double.tryParse(scoreController.text.trim()) ?? 20;

                  try {
                    final messenger = ScaffoldMessenger.of(this.context);
                    final client = ref.read(apiClientProvider);
                    await client.post(
                      '/assessments',
                      body: {
                        'title': title,
                        'description': descriptionController.text.trim(),
                        'maxScore': maxScore,
                        'dueDate': selectedDueDate.toIso8601String(),
                        'courseId': selectedCourseId,
                      },
                    );

                    if (ctx.mounted) {
                      NavigationService.safePop(ctx);
                    }

                    if (mounted) {
                      messenger.showSnackBar(
                        const SnackBar(
                          content: Text(
                            'تم إنشاء التكليف الدراسي بنجاح وإتاحته للطلاب',
                          ),
                          backgroundColor: Colors.green,
                        ),
                      );
                      _loadData();
                    }
                  } catch (e) {
                    if (ctx.mounted) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        SnackBar(
                          content: Text('فشل إنشاء التكليف: ${sanitizeApiError(e)}'),
                          backgroundColor: AppColors.errorRed,
                        ),
                      );
                    }
                  }
                },
                icon: const Icon(Icons.check, size: 16),
                label: const Text('اعتماد التكليف'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.electricViolet,
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'التكليفات',
      roleOverride: UserRole.faculty,
      floatingActionButton: _assignedCourses.any((course) => course['canCreateAssessments'] != false)
          ? FloatingActionButton.extended(
              onPressed: _showCreateAssignmentDialog,
              backgroundColor: AppColors.electricViolet,
              foregroundColor: Colors.white,
              icon: const Icon(Icons.add_task_rounded),
              label: const Text(
                'إنشاء تكليف جديد',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
            )
          : null,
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
              'جارٍ تحميل التكليفات والواجبات الأكاديمية...',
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
                onPressed: _loadData,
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

    return RefreshIndicator(
      onRefresh: _loadData,
      color: AppColors.electricViolet,
      child: ListView(
        padding: const EdgeInsets.all(16.0),
        children: [
          // 1. Header Banner with Assignments Count
          _buildBanner(_assignments.length),
          const SizedBox(height: 16),

          // 2. Course Filter Chips
          _buildCourseFilterSection(),
          const SizedBox(height: 16),

          // 3. Assignments List or Empty State
          if (_assignments.isEmpty)
            Container(
              padding: const EdgeInsets.all(32),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Colors.grey.shade200),
              ),
              child: Column(
                children: [
                  const Icon(
                    Icons.assignment_turned_in_outlined,
                    size: 54,
                    color: AppColors.warmGold,
                  ),
                  const SizedBox(height: 16),
                  const Text(
                    'لا توجد تكليفات دراسية مسجلة حالياً',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: AppColors.deepMidnightBlue,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'يمكنك إنشاء تكليف جديد وتحديد موعد التسليم والدرجة العظمى لطلاب مقرراتك المكلف بها.',
                    style: TextStyle(
                      fontSize: 12,
                      color: AppColors.lightTextMuted,
                    ),
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 18),
                  ElevatedButton.icon(
                    onPressed: _showCreateAssignmentDialog,
                    icon: const Icon(Icons.add, size: 16),
                    label: const Text('إنشاء أول تكليف'),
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
            ..._assignments.map(
              (item) => Padding(
                padding: const EdgeInsets.only(bottom: 14.0),
                child: _buildAssignmentCard(item as Map<String, dynamic>),
              ),
            ),
          const SizedBox(height: 80), // Fab padding
        ],
      ),
    );
  }

  Widget _buildBanner(int count) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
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
        borderRadius: BorderRadius.circular(18),
        boxShadow: [
          BoxShadow(
            color: AppColors.deepMidnightBlue.withValues(alpha: 0.25),
            blurRadius: 12,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.warmGold, width: 1.5),
            ),
            child: const Icon(
              Icons.assignment_outlined,
              color: AppColors.warmGold,
              size: 30,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'إدارة التكليفات والواجبات الدراسية',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'إجمالي التكليفات النشطة: $count تكليف',
                  style: const TextStyle(fontSize: 12, color: Colors.white70),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCourseFilterSection() {
    if (_assignedCourses.isEmpty) return const SizedBox.shrink();

    return SizedBox(
      height: 38,
      child: ListView(
        scrollDirection: Axis.horizontal,
        children: [
          ChoiceChip(
            label: const Text('كافة المقررات'),
            selected: _selectedCourseFilter == null,
            selectedColor: AppColors.electricViolet,
            backgroundColor: Colors.grey.shade100,
            labelStyle: TextStyle(
              color: _selectedCourseFilter == null
                  ? Colors.white
                  : AppColors.deepMidnightBlue,
              fontWeight: _selectedCourseFilter == null
                  ? FontWeight.bold
                  : FontWeight.w500,
              fontSize: 12,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10),
            ),
            showCheckmark: false,
            onSelected: (selected) {
              setState(() {
                _selectedCourseFilter = null;
              });
              _loadData();
            },
          ),
          const SizedBox(width: 8),
          ..._assignedCourses.map((c) {
            final id = c['id']?.toString();
            final name = c['name']?.toString() ?? 'مقرر';
            final isSelected = _selectedCourseFilter == id;

            return Padding(
              padding: const EdgeInsets.only(left: 8.0),
              child: ChoiceChip(
                label: Text(name),
                selected: isSelected,
                selectedColor: AppColors.electricViolet,
                backgroundColor: Colors.grey.shade100,
                labelStyle: TextStyle(
                  color: isSelected ? Colors.white : AppColors.deepMidnightBlue,
                  fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                  fontSize: 12,
                ),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
                showCheckmark: false,
                onSelected: (selected) {
                  setState(() {
                    _selectedCourseFilter = selected ? id : null;
                  });
                  _loadData();
                },
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildAssignmentCard(Map<String, dynamic> item) {
    final id = item['id']?.toString() ?? '';
    final title = item['title']?.toString() ?? 'تكليف بدون عنوان';
    final courseName = item['courseName']?.toString() ?? 'مقرر دراسي';
    final courseCode = item['courseCode']?.toString() ?? '';
    final maxScore = item['maxScore']?.toString() ?? '100';
    final submissionsCount = item['submissionsCount']?.toString() ?? '0';

    final dueDateStr = item['dueDate']?.toString();
    DateTime? dueDt = dueDateStr != null
        ? DateTime.tryParse(dueDateStr)?.toLocal()
        : null;
    final isPastDue = dueDt != null && dueDt.isBefore(DateTime.now());
    final dueFormatted = dueDt != null
        ? DateFormat('yyyy/MM/dd - hh:mm a').format(dueDt)
        : 'غير محدد';

    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Colors.grey.shade200),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => context.push('/faculty-assignments/$id'),
        child: Padding(
          padding: const EdgeInsets.all(16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Row 1: Course & Status Badge
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        if (courseCode.isNotEmpty) ...[
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.electricViolet.withValues(
                                alpha: 0.1,
                              ),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              courseCode,
                              style: const TextStyle(
                                fontSize: 10,
                                fontWeight: FontWeight.bold,
                                color: AppColors.electricViolet,
                              ),
                            ),
                          ),
                          const SizedBox(width: 8),
                        ],
                        Flexible(
                          child: Text(
                            courseName,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.lightTextSecondary,
                            ),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: isPastDue
                          ? Colors.red.shade50
                          : Colors.green.shade50,
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      isPastDue ? 'منتهي الموعد' : 'متاح للتسليم',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.bold,
                        color: isPastDue
                            ? Colors.red.shade700
                            : Colors.green.shade700,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),

              // Title of Assignment
              Text(
                title,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.bold,
                  color: AppColors.deepMidnightBlue,
                ),
              ),
              const SizedBox(height: 12),
              const Divider(height: 1),
              const SizedBox(height: 12),

              // Bottom Stats Row
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      _buildInfoBadge(
                        Icons.people_outline_rounded,
                        '$submissionsCount تسليم',
                        Colors.indigo,
                      ),
                      const SizedBox(width: 8),
                      _buildInfoBadge(
                        Icons.star_outline_rounded,
                        '$maxScore درجة',
                        AppColors.warmGold,
                      ),
                    ],
                  ),
                  Row(
                    children: [
                      const Icon(
                        Icons.timer_outlined,
                        size: 14,
                        color: AppColors.lightTextMuted,
                      ),
                      const SizedBox(width: 4),
                      Text(
                        dueFormatted,
                        style: const TextStyle(
                          fontSize: 11,
                          color: AppColors.lightTextMuted,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildInfoBadge(IconData icon, String text, Color color) {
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
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
