import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class AdminCourseManagementScreen extends ConsumerStatefulWidget {
  const AdminCourseManagementScreen({super.key});

  @override
  ConsumerState<AdminCourseManagementScreen> createState() =>
      _AdminCourseManagementScreenState();
}

class _AdminCourseManagementScreenState
    extends ConsumerState<AdminCourseManagementScreen> {
  List<dynamic> _courses = [];
  List<dynamic> _departments = [];
  List<dynamic> _academicLevels = [];
  List<dynamic> _academicYears = [];

  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadInitialData();
  }

  Future<void> _loadInitialData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final crses = await client.get('/institution-admin/courses');
      final depts = await client.get('/departments');
      final levels = await client.get('/academic-levels');
      final years = await client.get('/academic-years');

      if (mounted) {
        setState(() {
          _courses = crses is List ? crses : [];
          _departments = depts is List ? depts : [];
          _academicLevels = levels is List ? levels : [];
          _academicYears = years is List ? years : [];
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = sanitizeApiError(e);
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

  void _showAddEditCourseDialog({Map<String, dynamic>? course}) {
    final isEdit = course != null;
    final nameCtrl = TextEditingController(text: course?['name'] ?? '');
    final codeCtrl = TextEditingController(text: course?['code'] ?? '');
    final descCtrl = TextEditingController(text: course?['description'] ?? '');

    String? selectedDeptId =
        course?['departmentId'] ?? course?['department']?['id'];
    String? selectedLevelId =
        course?['academicLevelId'] ?? course?['academicLevel']?['id'];
    String? selectedYearId =
        course?['academicYearId'] ?? course?['academicYear']?['id'];

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (dialogCtx, setDialogState) => AlertDialog(
          title: Text(
            isEdit ? 'تعديل المادة الدراسية' : 'إضافة مادة دراسية جديدة',
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                JeasrTextField(
                  label: 'اسم المادة الدراسية',
                  hint: 'برمجة بالحاسوب 1',
                  controller: nameCtrl,
                ),
                const SizedBox(height: 12),
                JeasrTextField(
                  label: 'كود المادة (Unique Code)',
                  hint: 'CS101',
                  controller: codeCtrl,
                ),
                const SizedBox(height: 12),
                JeasrTextField(
                  label: 'الوصف (اختياري)',
                  hint: 'مقدمة في أساسيات البرمجة والهياكل',
                  controller: descCtrl,
                ),
                const SizedBox(height: 16),

                // Department Dropdown
                DropdownButtonFormField<String>(
                  initialValue: selectedDeptId,
                  decoration: const InputDecoration(
                    labelText: 'القسم الدراسي (اختياري)',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    const DropdownMenuItem<String>(
                      value: null,
                      child: Text('غير محدد (قسم عام)'),
                    ),
                    ..._departments.map<DropdownMenuItem<String>>((d) {
                      return DropdownMenuItem<String>(
                        value: d['id'],
                        child: Text('${d['name']} (${d['code'] ?? ''})'),
                      );
                    }),
                  ],
                  onChanged: (val) {
                    setDialogState(() {
                      selectedDeptId = val;
                    });
                  },
                ),
                const SizedBox(height: 12),

                // Academic Level Dropdown
                DropdownButtonFormField<String>(
                  initialValue: selectedLevelId,
                  decoration: const InputDecoration(
                    labelText: 'المستوى / السنة الأكاديمية (اختياري)',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    const DropdownMenuItem<String>(
                      value: null,
                      child: Text('غير محدد'),
                    ),
                    ..._academicLevels.map<DropdownMenuItem<String>>((l) {
                      return DropdownMenuItem<String>(
                        value: l['id'],
                        child: Text(l['name']),
                      );
                    }),
                  ],
                  onChanged: (val) {
                    setDialogState(() {
                      selectedLevelId = val;
                    });
                  },
                ),
                const SizedBox(height: 12),

                // Academic Year Dropdown
                DropdownButtonFormField<String>(
                  initialValue: selectedYearId,
                  decoration: const InputDecoration(
                    labelText: 'العام الأكاديمي (اختياري)',
                    border: OutlineInputBorder(),
                  ),
                  items: [
                    const DropdownMenuItem<String>(
                      value: null,
                      child: Text('غير محدد'),
                    ),
                    ..._academicYears.map<DropdownMenuItem<String>>((y) {
                      return DropdownMenuItem<String>(
                        value: y['id'],
                        child: Text(y['name']),
                      );
                    }),
                  ],
                  onChanged: (val) {
                    setDialogState(() {
                      selectedYearId = val;
                    });
                  },
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => NavigationService.safePop(dialogCtx),
              child: const Text('إلغاء'),
            ),
            ElevatedButton(
              onPressed: () async {
                final name = nameCtrl.text.trim();
                final code = codeCtrl.text.trim();
                final desc = descCtrl.text.trim();

                if (name.isEmpty || code.isEmpty) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('يرجى إدخال اسم المادة وكود المادة'),
                    ),
                  );
                  return;
                }

                NavigationService.safePop(dialogCtx);
                final client = ref.read(apiClientProvider);

                final payload = {
                  'name': name,
                  'code': code,
                  if (desc.isNotEmpty) 'description': desc,
                  'departmentId': ?selectedDeptId,
                  'academicLevelId': ?selectedLevelId,
                  'academicYearId': ?selectedYearId,
                };

                try {
                  if (isEdit) {
                    await client.patch(
                      '/institution-admin/courses/${course['id']}',
                      body: payload,
                    );
                  } else {
                    await client.post(
                      '/institution-admin/courses',
                      body: payload,
                    );
                  }
                  _loadInitialData();
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          isEdit
                              ? 'تم تحديث المادة بنجاح'
                              : 'تم إضافة المادة الدراسية بنجاح',
                        ),
                      ),
                    );
                  }
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(sanitizeApiError(e)),
                        backgroundColor: Colors.red,
                      ),
                    );
                  }
                }
              },
              child: Text(isEdit ? 'حفظ التعديلات' : 'إضافة المادة'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showCourseDetailsDialog(
    Map<String, dynamic> courseSummary,
  ) async {
    try {
      final client = ref.read(apiClientProvider);
      final details = await client.get(
        '/institution-admin/courses/${courseSummary['id']}',
      );

      if (!mounted) return;

      final counts = details['_count'] ?? {};
      final dept = details['department']?['name'] ?? 'غير محدد';
      final level = details['academicLevel']?['name'] ?? 'غير محدد';
      final year = details['academicYear']?['name'] ?? 'غير محدد';

      showDialog(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('تفاصيل المادة: ${details['name']} (${details['code']})'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'القسم: $dept',
                style: const TextStyle(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 4),
              Text('المستوى الأكاديمي: $level'),
              const SizedBox(height: 4),
              Text('العام الأكاديمي: $year'),
              const SizedBox(height: 4),
              Text('الوصف: ${details['description'] ?? "لا يوجد وصف"}'),
              const Divider(height: 24),
              const Text(
                'إحصائيات المادة الحالية:',
                style: TextStyle(
                  fontWeight: FontWeight.bold,
                  color: AppColors.electricViolet,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                '• أعضاء هيئة التدريس المكلفون: ${counts['facultyCourses'] ?? 0}',
              ),
              Text('• الطلاب المسجلون: ${counts['enrollments'] ?? 0}'),
              Text('• المحاضرات الجارية/المسجلة: ${counts['lectures'] ?? 0}'),
              Text('• التقييمات والاختبارات: ${counts['assessments'] ?? 0}'),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => NavigationService.safePop(ctx),
              child: const Text('إغلاق'),
            ),
          ],
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(sanitizeApiError(e)), backgroundColor: Colors.red),
        );
      }
    }
  }

  void _confirmDeleteCourse(Map<String, dynamic> course) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('حذف المادة: ${course['name']}'),
        content: Text(
          'هل أنت تأكد من رغبتك في حذف المادة الدراسية (${course['code']})؟',
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(ctx),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () async {
              NavigationService.safePop(ctx);
              final client = ref.read(apiClientProvider);

              try {
                await client.delete(
                  '/institution-admin/courses/${course['id']}',
                );
                _loadInitialData();
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('تم حذف المادة الدراسية بنجاح'),
                    ),
                  );
                }
              } catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(sanitizeApiError(e)),
                      backgroundColor: Colors.red,
                    ),
                  );
                }
              }
            },
            child: const Text('تأكيد الحذف'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'إدارة المواد الدراسية (Courses)',
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showAddEditCourseDialog(),
        icon: const Icon(Icons.add),
        label: const Text('إضافة مادة جديدة'),
        backgroundColor: AppColors.electricViolet,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _errorMessage != null
          ? Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    _errorMessage!,
                    style: const TextStyle(
                      color: Colors.red,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 12),
                  ElevatedButton(
                    onPressed: _loadInitialData,
                    child: const Text('إعادة المحاولة'),
                  ),
                ],
              ),
            )
          : _courses.isEmpty
          ? Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(Icons.book_outlined, size: 64, color: Colors.grey),
                  const SizedBox(height: 16),
                  const Text(
                    'لا توجد مواد دراسية مسجلة للمؤسسة حالياً',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 8),
                  ElevatedButton.icon(
                    onPressed: () => _showAddEditCourseDialog(),
                    icon: const Icon(Icons.add),
                    label: const Text('إضافة أول مادة دراسية'),
                  ),
                ],
              ),
            )
          : ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: _courses.length,
              itemBuilder: (ctx, idx) {
                final c = _courses[idx];
                final deptName = c['department']?['name'] ?? 'عام';
                final levelName =
                    c['academicLevel']?['name'] ?? 'جميع المستويات';

                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: ListTile(
                    contentPadding: const EdgeInsets.all(16),
                    title: Text(
                      '${c['name']} (${c['code']})',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 16,
                      ),
                    ),
                    subtitle: Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text('القسم: $deptName | المستوى: $levelName'),
                    ),
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          icon: const Icon(
                            Icons.info_outline,
                            color: AppColors.electricViolet,
                          ),
                          tooltip: 'عرض التفاصيل والإحصائيات',
                          onPressed: () => _showCourseDetailsDialog(c),
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.edit_outlined,
                            color: Colors.blue,
                          ),
                          tooltip: 'تعديل',
                          onPressed: () => _showAddEditCourseDialog(course: c),
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.delete_outline,
                            color: Colors.red,
                          ),
                          tooltip: 'حذف',
                          onPressed: () => _confirmDeleteCourse(c),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
    );
  }
}
