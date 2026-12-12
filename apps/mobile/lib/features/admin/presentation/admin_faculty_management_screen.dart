import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class AdminFacultyManagementScreen extends ConsumerStatefulWidget {
  const AdminFacultyManagementScreen({super.key});

  @override
  ConsumerState<AdminFacultyManagementScreen> createState() =>
      _AdminFacultyManagementScreenState();
}

class _AdminFacultyManagementScreenState
    extends ConsumerState<AdminFacultyManagementScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  List<dynamic> _facultyMembers = [];
  List<dynamic> _requests = [];
  List<dynamic> _departments = [];
  List<dynamic> _levels = [];
  List<dynamic> _courses = [];
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _loadAllData();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadAllData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final facultyList = await client.get('/institution-admin/faculty');
      final requestsList = await client.get(
        '/institution-admin/faculty-requests',
      );
      final deptsList = await client.get('/departments');
      final levelsList = await client.get('/academic-levels');

      List<dynamic> coursesList = [];
      try {
        final crses = await client.get('/institution-admin/courses');
        coursesList = crses is List ? crses : [];
      } catch (_) {
        // Auxiliary courses query fallback
      }

      setState(() {
        _facultyMembers = facultyList is List ? facultyList : [];
        _requests = requestsList is List ? requestsList : [];
        _departments = deptsList is List ? deptsList : [];
        _levels = levelsList is List ? levelsList : [];
        _courses = coursesList;
      });
    } catch (e) {
      setState(() {
        _errorMessage = sanitizeApiError(e);
      });
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  void _approveFaculty(dynamic request, dynamic faculty) {
    final selectedDeptIds = Set<String>.from(
      (request['requestedDepartmentIds'] as List? ?? []).whereType<String>(),
    );
    final selectedLevelIds = Set<String>.from(
      (request['requestedAcademicLevelIds'] as List? ?? []).whereType<String>(),
    );
    final selectedCourseIds = Set<String>.from(
      (request['requestedCourseIds'] as List? ?? []).whereType<String>(),
    );
    var isSaving = false;

    showDialog(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('اعتماد وتكليف ${faculty['name'] ?? 'عضو هيئة التدريس'}'),
          content: SizedBox(
            width: 560,
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'اختر الأقسام التي سيعمل بها:',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    children: _departments.map<Widget>((item) {
                      final id = item['id'].toString();
                      return FilterChip(
                        label: Text(item['name']?.toString() ?? 'قسم'),
                        selected: selectedDeptIds.contains(id),
                        onSelected: (selected) => setDialogState(
                          () => selected
                              ? selectedDeptIds.add(id)
                              : selectedDeptIds.remove(id),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'اختر الدفعات / المستويات الأكاديمية:',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    children: _levels.map<Widget>((item) {
                      final id = item['id'].toString();
                      return FilterChip(
                        label: Text(item['name']?.toString() ?? 'دفعة'),
                        selected: selectedLevelIds.contains(id),
                        onSelected: (selected) => setDialogState(
                          () => selected
                              ? selectedLevelIds.add(id)
                              : selectedLevelIds.remove(id),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'اختر المقررات التي سيُكلّف بتدريسها:',
                    style: TextStyle(fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    children: _courses.map<Widget>((item) {
                      final id = item['id'].toString();
                      final academicLevel = item['academicLevel'] is Map
                          ? item['academicLevel']['name']?.toString()
                          : null;
                      return FilterChip(
                        label: Text(
                          '${item['name'] ?? 'مقرر'} (${item['code'] ?? ''}) · ${academicLevel ?? 'عام'}',
                        ),
                        selected: selectedCourseIds.contains(id),
                        onSelected: (selected) => setDialogState(
                          () => selected
                              ? selectedCourseIds.add(id)
                              : selectedCourseIds.remove(id),
                        ),
                      );
                    }).toList(),
                  ),
                  if (_courses.isEmpty)
                    const Padding(
                      padding: EdgeInsets.only(top: 8),
                      child: Text(
                        'لا توجد مقررات في المؤسسة. أضف المقررات أولًا ثم أعد فتح الاعتماد.',
                        style: TextStyle(color: Colors.red),
                      ),
                    ),
                  const SizedBox(height: 10),
                  const Text(
                    'يجب اختيار دفعة ومقرر واحد على الأقل. سيُحفظ الاعتماد والتكليف معًا في قاعدة البيانات.',
                    style: TextStyle(fontSize: 12, color: Colors.black54),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: isSaving ? null : () => NavigationService.safePop(dialogContext),
              child: const Text('إلغاء'),
            ),
            ElevatedButton.icon(
              onPressed:
                  isSaving ||
                      selectedLevelIds.isEmpty ||
                      selectedCourseIds.isEmpty
                  ? null
                  : () async {
                      final screenMessenger = ScaffoldMessenger.of(
                        this.context,
                      );
                      final dialogMessenger = ScaffoldMessenger.of(
                        dialogContext,
                      );
                      setDialogState(() => isSaving = true);
                      try {
                        final client = ref.read(apiClientProvider);
                        await client.post(
                          '/institution-admin/faculty/${faculty['id']}/approve',
                          body: {
                            'approvedDepartmentIds': selectedDeptIds.toList(),
                            'approvedAcademicLevelIds': selectedLevelIds
                                .toList(),
                            'approvedCourseIds': selectedCourseIds.toList(),
                          },
                        );
                        if (!mounted || !dialogContext.mounted) return;
                        NavigationService.safePop(dialogContext);
                        screenMessenger.showSnackBar(
                          const SnackBar(
                            content: Text(
                              'تم اعتماد العضو وحفظ الدفعات والمقررات المكلف بها',
                            ),
                          ),
                        );
                        _loadAllData();
                      } catch (e) {
                        if (!dialogContext.mounted) return;
                        setDialogState(() => isSaving = false);
                        dialogMessenger.showSnackBar(
                          SnackBar(content: Text(sanitizeApiError(e))),
                        );
                      }
                    },
              icon: isSaving
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.verified_outlined),
              label: Text(isSaving ? 'جارٍ الحفظ...' : 'اعتماد وحفظ التكليف'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _rejectFaculty(String facultyId) async {
    final reasonController = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('سبب رفض الطلب'),
        content: TextField(
          controller: reasonController,
          maxLines: 3,
          maxLength: 1000,
          decoration: const InputDecoration(
            labelText: 'اكتب سبب الرفض',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () {
              final value = reasonController.text.trim();
              if (value.isNotEmpty) Navigator.of(dialogContext).pop(value);
            },
            child: const Text('تأكيد الرفض'),
          ),
        ],
      ),
    );
    reasonController.dispose();
    if (!mounted || reason == null || reason.isEmpty) return;

    final client = ref.read(apiClientProvider);
    try {
      await client.post(
        '/institution-admin/faculty/$facultyId/reject',
        body: {'reason': reason},
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تم رفض طلب الانضمام وتعطيل الحساب')),
      );
      _loadAllData();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(sanitizeApiError(e))));
    }
  }

  void _openAssignmentsDialog(dynamic faculty) {
    final selectedDeptIds = Set<String>.from(
      (faculty['facultyDepartments'] as List? ?? []).map(
        (d) => d['department']['id'],
      ),
    );
    final selectedLevelIds = Set<String>.from(
      (faculty['facultyAcademicLevels'] as List? ?? []).map(
        (l) => l['academicLevel']['id'],
      ),
    );
    final selectedCourseIds = Set<String>.from(
      (faculty['facultyCourses'] as List? ?? []).map((c) => c['course']['id']),
    );

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('تعديل تكليفات د. ${faculty['name']}'),
          content: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'الأقسام المكلف بها:',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  children: _departments.map((dept) {
                    final isSel = selectedDeptIds.contains(dept['id']);
                    return FilterChip(
                      label: Text(dept['name']),
                      selected: isSel,
                      onSelected: (val) {
                        setDialogState(() {
                          if (val) {
                            selectedDeptIds.add(dept['id']);
                          } else {
                            selectedDeptIds.remove(dept['id']);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 16),

                const Text(
                  'السنوات / المستويات الأكاديمية:',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  children: _levels.map((lvl) {
                    final isSel = selectedLevelIds.contains(lvl['id']);
                    return FilterChip(
                      label: Text(lvl['name']),
                      selected: isSel,
                      onSelected: (val) {
                        setDialogState(() {
                          if (val) {
                            selectedLevelIds.add(lvl['id']);
                          } else {
                            selectedLevelIds.remove(lvl['id']);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 16),

                const Text(
                  'المواد التي يقوم بتدريسها:',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  children: _courses.map((crs) {
                    final isSel = selectedCourseIds.contains(crs['id']);
                    return FilterChip(
                      label: Text('${crs['name']} (${crs['code']})'),
                      selected: isSel,
                      onSelected: (val) {
                        setDialogState(() {
                          if (val) {
                            selectedCourseIds.add(crs['id']);
                          } else {
                            selectedCourseIds.remove(crs['id']);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => NavigationService.safePop(ctx),
              child: const Text('إلغاء'),
            ),
            ElevatedButton(
              onPressed: () async {
                final messenger = ScaffoldMessenger.of(this.context);
                NavigationService.safePop(ctx);
                final client = ref.read(apiClientProvider);
                try {
                  await client.put(
                    '/institution-admin/faculty/${faculty['id']}/assignments',
                    body: {
                      'departmentIds': selectedDeptIds.toList(),
                      'academicLevelIds': selectedLevelIds.toList(),
                      'courseIds': selectedCourseIds.toList(),
                    },
                  );
                  if (!mounted) return;
                  messenger.showSnackBar(
                    const SnackBar(
                      content: Text('تم حفظ وتحديث التكليفات الأكاديمية بنجاح'),
                    ),
                  );
                  _loadAllData();
                } catch (e) {
                  if (!mounted) return;
                  messenger.showSnackBar(SnackBar(content: Text(sanitizeApiError(e))));
                }
              },
              child: const Text('حفظ التكليفات'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return JeasrAppShell(
      title: 'إدارة أعضاء هيئة التدريس والتكليفات',
      showBackButton: true,
      body: Column(
        children: [
          TabBar(
            controller: _tabController,
            tabs: const [
              Tab(
                icon: Icon(Icons.badge_outlined),
                text: 'أعضاء هيئة التدريس المعتمدين',
              ),
              Tab(
                icon: Icon(Icons.how_to_reg_outlined),
                text: 'طلبات الانضمام والتكليف',
              ),
            ],
          ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _errorMessage != null
                ? Center(
                    child: Text(
                      _errorMessage!,
                      style: const TextStyle(color: Colors.red),
                    ),
                  )
                : TabBarView(
                    controller: _tabController,
                    children: [
                      // TAB 1: Approved Faculty Members List
                      _facultyMembers.isEmpty
                          ? const Center(
                              child: Text(
                                'لا يوجد أعضاء هيئة تدريس مضافين حالياً',
                              ),
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(16),
                              itemCount: _facultyMembers.length,
                              itemBuilder: (ctx, i) {
                                final fac = _facultyMembers[i];
                                final depts =
                                    (fac['facultyDepartments'] as List? ?? [])
                                        .map((d) => d['department']['name'])
                                        .join('، ');
                                final levels =
                                    (fac['facultyAcademicLevels'] as List? ??
                                            [])
                                        .map((l) => l['academicLevel']['name'])
                                        .join('، ');
                                final courses =
                                    (fac['facultyCourses'] as List? ?? [])
                                        .map((c) => c['course']['name'])
                                        .join('، ');

                                return Card(
                                  margin: const EdgeInsets.only(bottom: 12),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.all(16),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            const CircleAvatar(
                                              backgroundColor:
                                                  AppColors.deepMidnightBlue,
                                              child: Icon(
                                                Icons.person,
                                                color: AppColors.warmGold,
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    fac['name'] ??
                                                        'عضو هيئة تدريس',
                                                    style: const TextStyle(
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      fontSize: 16,
                                                    ),
                                                  ),
                                                  Text(
                                                    fac['email'] ?? '',
                                                    style: TextStyle(
                                                      color: isDark
                                                          ? AppColors
                                                                .darkTextMuted
                                                          : AppColors
                                                                .lightTextMuted,
                                                      fontSize: 13,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            IconButton(
                                              icon: const Icon(
                                                Icons.edit_note,
                                                color: AppColors.electricViolet,
                                              ),
                                              tooltip: 'تعديل التكليفات',
                                              onPressed: () =>
                                                  _openAssignmentsDialog(fac),
                                            ),
                                          ],
                                        ),
                                        const Divider(height: 20),
                                        Text(
                                          'الأقسام المكلف بها: ${depts.isEmpty ? 'غير محدد' : depts}',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: isDark
                                                ? AppColors.darkTextSecondary
                                                : AppColors.lightTextSecondary,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'الدفعات المكلف بها: ${levels.isEmpty ? 'غير محدد' : levels}',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: isDark
                                                ? AppColors.darkTextSecondary
                                                : AppColors.lightTextSecondary,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'المواد التدريسية: ${courses.isEmpty ? 'لا توجد مواد مسندة' : courses}',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: isDark
                                                ? AppColors.darkTextSecondary
                                                : AppColors.lightTextSecondary,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),

                      // TAB 2: Join Requests
                      _requests.isEmpty
                          ? const Center(
                              child: Text('لا توجد طلبات انضمام جديدة'),
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(16),
                              itemCount: _requests.length,
                              itemBuilder: (ctx, i) {
                                final req = _requests[i];
                                final faculty = req['faculty'] ?? {};
                                final status = req['status'] ?? 'PENDING';

                                return Card(
                                  margin: const EdgeInsets.only(bottom: 12),
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.all(16),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            const CircleAvatar(
                                              backgroundColor:
                                                  AppColors.deepMidnightBlue,
                                              child: Icon(
                                                Icons.school,
                                                color: AppColors.warmGold,
                                              ),
                                            ),
                                            const SizedBox(width: 12),
                                            Expanded(
                                              child: Column(
                                                crossAxisAlignment:
                                                    CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    faculty['name'] ??
                                                        'عضو هيئة تدريس',
                                                    style: const TextStyle(
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      fontSize: 16,
                                                    ),
                                                  ),
                                                  Text(
                                                    faculty['email'] ?? '',
                                                    style: const TextStyle(
                                                      color: Colors.grey,
                                                      fontSize: 13,
                                                    ),
                                                  ),
                                                ],
                                              ),
                                            ),
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                    horizontal: 10,
                                                    vertical: 4,
                                                  ),
                                              decoration: BoxDecoration(
                                                color: status == 'APPROVED'
                                                    ? Colors.green.shade100
                                                    : status == 'REJECTED'
                                                    ? Colors.red.shade100
                                                    : Colors.orange.shade100,
                                                borderRadius:
                                                    BorderRadius.circular(12),
                                              ),
                                              child: Text(
                                                status == 'APPROVED'
                                                    ? 'معتمد'
                                                    : status == 'REJECTED'
                                                    ? 'مرفوض'
                                                    : 'قيد المراجعة',
                                                style: TextStyle(
                                                  fontSize: 12,
                                                  fontWeight: FontWeight.bold,
                                                  color: status == 'APPROVED'
                                                      ? Colors.green.shade900
                                                      : status == 'REJECTED'
                                                      ? Colors.red.shade900
                                                      : Colors.orange.shade900,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        if (status == 'PENDING') ...[
                                          const Divider(height: 24),
                                          Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.end,
                                            children: [
                                              OutlinedButton(
                                                onPressed: () => _rejectFaculty(
                                                  faculty['id'],
                                                ),
                                                style: OutlinedButton.styleFrom(
                                                  foregroundColor: Colors.red,
                                                ),
                                                child: const Text('رفض الطلب'),
                                              ),
                                              const SizedBox(width: 12),
                                              ElevatedButton(
                                                onPressed: () =>
                                                    _approveFaculty(
                                                      req,
                                                      faculty,
                                                    ),
                                                style: ElevatedButton.styleFrom(
                                                  backgroundColor: Colors.green,
                                                ),
                                                child: const Text(
                                                  'اعتماد وتحديد التكليف',
                                                  style: TextStyle(
                                                    color: Colors.white,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}
