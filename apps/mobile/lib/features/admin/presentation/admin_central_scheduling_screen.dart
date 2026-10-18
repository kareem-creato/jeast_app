import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/providers/auth_provider.dart';

class ScheduledSlot {
  final String id;
  final String day;
  final String timeSlot;
  final String courseId;
  final String courseName;
  final String facultyId;
  final String facultyName;
  final String location;
  final bool hasConflict;
  final String? conflictReason;

  ScheduledSlot({
    required this.id,
    required this.day,
    required this.timeSlot,
    required this.courseId,
    required this.courseName,
    required this.facultyId,
    required this.facultyName,
    required this.location,
    this.hasConflict = false,
    this.conflictReason,
  });
}

class AdminCentralSchedulingScreen extends ConsumerStatefulWidget {
  const AdminCentralSchedulingScreen({super.key});

  @override
  ConsumerState<AdminCentralSchedulingScreen> createState() =>
      _AdminCentralSchedulingScreenState();
}

class _AdminCentralSchedulingScreenState
    extends ConsumerState<AdminCentralSchedulingScreen> {
  int _currentStep = 0;
  bool _isLoadingData = false;
  bool _isGenerating = false;
  bool _isSaving = false;
  String? _errorMessage;

  String _selectedAcademicYear = '2026/2027 - الفصل الدراسي الأول';
  String? _selectedDepartmentId;
  String? _selectedDepartmentName;
  String? _selectedLevelId;
  String? _selectedLevelName;
  String? _selectedFacultyId;
  String? _selectedFacultyName;
  final List<String> _selectedCourseIds = [];

  List<dynamic> _departments = [];
  List<dynamic> _academicLevels = [];
  List<dynamic> _facultyMembers = [];
  List<dynamic> _courses = [];

  List<ScheduledSlot> _generatedSchedule = [];
  List<String> _conflictsList = [];

  final List<String> _academicYears = [
    '2026/2027 - الفصل الدراسي الأول',
    '2026/2027 - الفصل الدراسي الثاني',
    '2026/2027 - الفصل الصيفي',
  ];

  @override
  void initState() {
    super.initState();
    _loadPrismaMetadata();
  }

  Future<void> _loadPrismaMetadata() async {
    setState(() {
      _isLoadingData = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final depts = await client.get('/departments');
      final levels = await client.get('/academic-levels');
      final courses = await client.get('/institution-admin/courses');
      final faculty = await client.get('/institution-admin/faculty');

      setState(() {
        _departments = depts is List ? depts : [];
        _academicLevels = levels is List ? levels : [];
        _courses = courses is List ? courses : [];
        _facultyMembers = faculty is List ? faculty : [];
      });
    } catch (e) {
      setState(() {
        _errorMessage = e.toString();
      });
    } finally {
      if (mounted) setState(() => _isLoadingData = false);
    }
  }

  void _generateScheduleWithConflictSolver() async {
    if (_selectedCourseIds.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يرجى اختيار مادة دراسية واحدة على الأقل لجدولتها'),
        ),
      );
      return;
    }

    setState(() {
      _isGenerating = true;
      _generatedSchedule.clear();
      _conflictsList.clear();
    });
    final messenger = ScaffoldMessenger.of(context);

    try {
      final client = ref.read(apiClientProvider);
      final response = await client.post(
        '/lectures/generate-schedule',
        body: {
          'departmentId': _selectedDepartmentId,
          'academicLevelId': _selectedLevelId,
          'courseIds': _selectedCourseIds,
          'timeSlots': [
            {'dayOfWeek': 'SUNDAY', 'startTime': '08:00', 'endTime': '10:00'},
            {'dayOfWeek': 'MONDAY', 'startTime': '10:00', 'endTime': '12:00'},
            {'dayOfWeek': 'TUESDAY', 'startTime': '12:00', 'endTime': '14:00'},
            {
              'dayOfWeek': 'WEDNESDAY',
              'startTime': '14:00',
              'endTime': '16:00',
            },
          ],
        },
      );

      final List<ScheduledSlot> schedule = [];
      final rawSchedule = response['schedule'] as List? ?? [];
      final rawConflicts = (response['conflicts'] as List? ?? [])
          .map((c) => c.toString())
          .toList();

      for (final slot in rawSchedule) {
        schedule.add(
          ScheduledSlot(
            id: slot['id'] ?? 'gen_1',
            day: slot['dayOfWeek'] == 'SUNDAY'
                ? 'الأحد'
                : slot['dayOfWeek'] == 'MONDAY'
                ? 'الإثنين'
                : 'الثلاثاء',
            timeSlot: '${slot['startTime']} - ${slot['endTime']}',
            courseId: slot['courseId'],
            courseName: slot['courseName'],
            facultyId: slot['facultyId'],
            facultyName: slot['facultyName'],
            location: slot['locationName'] ?? 'قاعة المحاضرات الرئيسية',
            hasConflict: false,
          ),
        );
      }

      setState(() {
        _generatedSchedule = schedule;
        _conflictsList = rawConflicts;
      });
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _isGenerating = false);
    }
  }

  Future<void> _saveGeneratedScheduleToBackend() async {
    if (_generatedSchedule.isEmpty) return;

    setState(() => _isSaving = true);
    final client = ref.read(apiClientProvider);

    try {
      final now = DateTime.now();
      final lecturesToBatch = _generatedSchedule.map((slot) {
        final start = DateTime(now.year, now.month, now.day + 1, 8, 0);
        final end = start.add(const Duration(hours: 2));

        return {
          'title': 'محاضرة ${slot.courseName}',
          'courseId': slot.courseId,
          'facultyId': slot.facultyId,
          'facultyName': slot.facultyName,
          'type': 'IN_PERSON',
          'startTime': start.toIso8601String(),
          'endTime': end.toIso8601String(),
          'locationName': slot.location,
          'departmentId': _selectedDepartmentId,
          'academicLevelId': _selectedLevelId,
        };
      }).toList();

      await client.post('/lectures/batch', body: {'lectures': lecturesToBatch});

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              '🎉 تم حفظ ${_generatedSchedule.length} محاضرة دراسية في داتا بيز PostgreSQL بنجاح!',
            ),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('فشل حفظ الجدول: $e'),
            backgroundColor: Colors.red,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);

    return JeasrAppShell(
      title: 'الجدولة المركزية ولوحة التحكم',
      actions: [
        IconButton(
          tooltip: 'تحديث بيانات الجدولة',
          icon: const Icon(Icons.refresh),
          onPressed: _loadPrismaMetadata,
        ),
      ],
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Card(
              elevation: 2,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(20),
              ),
              color: AppColors.deepMidnightBlue,
              child: Padding(
                padding: const EdgeInsets.all(24.0),
                child: Row(
                  children: [
                    CircleAvatar(
                      radius: 32,
                      backgroundColor: AppColors.warmGold,
                      child: Text(
                        (authState.userName ?? authState.email ?? 'A')
                            .substring(0, 1)
                            .toUpperCase(),
                        style: const TextStyle(
                          fontSize: 28,
                          fontWeight: FontWeight.bold,
                          color: AppColors.deepMidnightBlue,
                        ),
                      ),
                    ),
                    const SizedBox(width: 20),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'مرحباً، ${authState.userName ?? authState.email ?? "مسؤول المؤسسة"} 👋',
                            style: const TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.bold,
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'أهلاً بك في منصة JEASR لإدارة مؤسستك التعليمية (${authState.institutionSlug}).',
                            style: const TextStyle(
                              fontSize: 14,
                              color: AppColors.warmGold,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),

            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                ElevatedButton.icon(
                  onPressed: () => context.go('/admin-departments'),
                  icon: const Icon(Icons.account_tree, color: Colors.white),
                  label: const Text(
                    'إدارة الأقسام',
                    style: TextStyle(color: Colors.white),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.deepMidnightBlue,
                  ),
                ),
                ElevatedButton.icon(
                  onPressed: () => context.go('/admin-levels'),
                  icon: const Icon(
                    Icons.format_list_numbered,
                    color: Colors.white,
                  ),
                  label: const Text(
                    'المستويات الأكاديمية',
                    style: TextStyle(color: Colors.white),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.electricViolet,
                  ),
                ),
                ElevatedButton.icon(
                  onPressed: () => context.go('/admin-faculty'),
                  icon: const Icon(Icons.how_to_reg, color: Colors.white),
                  label: const Text(
                    'طلبات وتكليف الدكاترة',
                    style: TextStyle(color: Colors.white),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.burgundy,
                  ),
                ),
                ElevatedButton.icon(
                  onPressed: () => context.go('/admin-students'),
                  icon: const Icon(Icons.people_alt, color: Colors.white),
                  label: const Text(
                    'إدارة ونقل الطلاب',
                    style: TextStyle(color: Colors.white),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.warmGold,
                  ),
                ),
                ElevatedButton.icon(
                  onPressed: () => context.go('/institution-accounts'),
                  icon: const Icon(Icons.person_add_alt_1, color: Colors.white),
                  label: const Text('إنشاء الحسابات وبيانات الدخول', style: TextStyle(color: Colors.white)),
                  style: ElevatedButton.styleFrom(backgroundColor: Colors.indigo),
                ),
                ElevatedButton.icon(
                  onPressed: () => context.go('/cohort-report'),
                  icon: const Icon(Icons.auto_awesome, color: Colors.white),
                  label: const Text(
                    'تقرير حالة الدفعة (Cohort Report)',
                    style: TextStyle(color: Colors.white),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: Colors.teal.shade800,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 28),

            const Text(
              'نظام إنشاء الجدولة المركزية الخالي من التعارضات',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            const Text(
              'قم باتباع خطوات المعالج الخمس لاختيار بيانات السنة والأقسام والدكاترة لإنشاء جدول دراسي متوافق تلقائياً:',
              style: TextStyle(fontSize: 13, color: Colors.grey),
            ),
            const SizedBox(height: 20),

            if (_isLoadingData) ...[
              const Center(child: CircularProgressIndicator()),
              const SizedBox(height: 20),
            ] else if (_errorMessage != null) ...[
              Card(
                color: Colors.red.shade50,
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(
                    _errorMessage!,
                    style: const TextStyle(color: Colors.red),
                  ),
                ),
              ),
              const SizedBox(height: 20),
            ] else ...[
              Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Stepper(
                  currentStep: _currentStep,
                  onStepContinue: () {
                    if (_currentStep < 4) {
                      setState(() => _currentStep++);
                    } else {
                      _generateScheduleWithConflictSolver();
                    }
                  },
                  onStepCancel: () {
                    if (_currentStep > 0) {
                      setState(() => _currentStep--);
                    }
                  },
                  controlsBuilder: (context, details) {
                    return Padding(
                      padding: const EdgeInsets.only(top: 20),
                      child: Row(
                        children: [
                          ElevatedButton.icon(
                            onPressed: details.onStepContinue,
                            icon: Icon(
                              _currentStep == 4
                                  ? Icons.auto_fix_high
                                  : Icons.arrow_forward,
                            ),
                            label: Text(
                              _currentStep == 4
                                  ? 'إنشاء الجدول الخالي من التعارضات'
                                  : 'الخطوة التالية',
                            ),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.electricViolet,
                            ),
                          ),
                          if (_currentStep > 0) ...[
                            const SizedBox(width: 12),
                            OutlinedButton(
                              onPressed: details.onStepCancel,
                              child: const Text('السابق'),
                            ),
                          ],
                        ],
                      ),
                    );
                  },
                  steps: [
                    Step(
                      title: const Text('الخطوة 1: السنة الدراسية والفصل'),
                      subtitle: Text(_selectedAcademicYear),
                      isActive: _currentStep >= 0,
                      state: _currentStep > 0
                          ? StepState.complete
                          : StepState.editing,
                      content: DropdownButtonFormField<String>(
                        initialValue: _selectedAcademicYear,
                        decoration: const InputDecoration(
                          labelText: 'اختر السنة الدراسية والترم',
                        ),
                        items: _academicYears
                            .map(
                              (yr) =>
                                  DropdownMenuItem(value: yr, child: Text(yr)),
                            )
                            .toList(),
                        onChanged: (val) {
                          if (val != null) {
                            setState(() => _selectedAcademicYear = val);
                          }
                        },
                      ),
                    ),
                    Step(
                      title: const Text('الخطوة 2: القسم الأكاديمي'),
                      subtitle: Text(
                        _selectedDepartmentName ?? 'لم يتم الاختيار بعد',
                      ),
                      isActive: _currentStep >= 1,
                      state: _currentStep > 1
                          ? StepState.complete
                          : StepState.editing,
                      content: DropdownButtonFormField<String>(
                        initialValue: _selectedDepartmentId,
                        decoration: const InputDecoration(
                          labelText: 'اختر القسم الأكاديمي',
                        ),
                        items: _departments
                            .map(
                              (d) => DropdownMenuItem<String>(
                                value: d['id'].toString(),
                                child: Text('${d['name']} (${d['code']})'),
                              ),
                            )
                            .toList(),
                        onChanged: (val) {
                          final dept = _departments.firstWhere(
                            (d) => d['id'].toString() == val,
                            orElse: () => null,
                          );
                          setState(() {
                            _selectedDepartmentId = val;
                            _selectedDepartmentName = dept != null
                                ? dept['name'].toString()
                                : null;
                          });
                        },
                      ),
                    ),
                    Step(
                      title: const Text('الخطوة 3: المستوى الأكاديمي / الفرقة'),
                      subtitle: Text(
                        _selectedLevelName ?? 'لم يتم الاختيار بعد',
                      ),
                      isActive: _currentStep >= 2,
                      state: _currentStep > 2
                          ? StepState.complete
                          : StepState.editing,
                      content: DropdownButtonFormField<String>(
                        initialValue: _selectedLevelId,
                        decoration: const InputDecoration(
                          labelText: 'اختر المستوى الأكاديمي',
                        ),
                        items: _academicLevels
                            .map(
                              (l) => DropdownMenuItem<String>(
                                value: l['id'].toString(),
                                child: Text(l['name'].toString()),
                              ),
                            )
                            .toList(),
                        onChanged: (val) {
                          final level = _academicLevels.firstWhere(
                            (l) => l['id'].toString() == val,
                            orElse: () => null,
                          );
                          setState(() {
                            _selectedLevelId = val;
                            _selectedLevelName = level != null
                                ? level['name'].toString()
                                : null;
                          });
                        },
                      ),
                    ),
                    Step(
                      title: const Text(
                        'الخطوة 4: أعضاء هيئة التدريس المعنيين',
                      ),
                      subtitle: Text(
                        _selectedFacultyName ?? 'لم يتم الاختيار بعد',
                      ),
                      isActive: _currentStep >= 3,
                      state: _currentStep > 3
                          ? StepState.complete
                          : StepState.editing,
                      content: DropdownButtonFormField<String>(
                        initialValue: _selectedFacultyId,
                        decoration: const InputDecoration(
                          labelText: 'اختر الدكتور المسؤول عن الجدول',
                        ),
                        items: _facultyMembers
                            .map(
                              (f) => DropdownMenuItem<String>(
                                value: (f['facultyId'] ?? f['id']).toString(),
                                child: Text(
                                  f['faculty'] != null
                                      ? f['faculty']['name'].toString()
                                      : (f['name'] ?? 'عضو هيئة تدريس')
                                            .toString(),
                                ),
                              ),
                            )
                            .toList(),
                        onChanged: (val) {
                          final fac = _facultyMembers.firstWhere(
                            (f) =>
                                (f['facultyId'] ?? f['id']).toString() == val,
                            orElse: () => null,
                          );
                          String name = 'عضو هيئة تدريس';
                          if (fac != null) {
                            if (fac['faculty'] != null &&
                                fac['faculty']['name'] != null) {
                              name = fac['faculty']['name'].toString();
                            } else if (fac['name'] != null) {
                              name = fac['name'].toString();
                            }
                          }
                          setState(() {
                            _selectedFacultyId = val;
                            _selectedFacultyName = name;
                          });
                        },
                      ),
                    ),
                    Step(
                      title: const Text('الخطوة 5: المواد الدراسية المطلوبة'),
                      subtitle: Text(
                        '${_selectedCourseIds.length} مواد مختارة للجدولة',
                      ),
                      isActive: _currentStep >= 4,
                      state: _selectedCourseIds.isNotEmpty
                          ? StepState.complete
                          : StepState.editing,
                      content: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: _courses.map((c) {
                          final cId = c['id'].toString();
                          final isChecked = _selectedCourseIds.contains(cId);
                          return CheckboxListTile(
                            title: Text('${c['name']} (${c['code']})'),
                            subtitle: Text(
                              c['description'] ?? 'مادة أكاديمية تابعة للمؤسسة',
                            ),
                            value: isChecked,
                            onChanged: (val) {
                              setState(() {
                                if (val == true) {
                                  _selectedCourseIds.add(cId);
                                } else {
                                  _selectedCourseIds.remove(cId);
                                }
                              });
                            },
                          );
                        }).toList(),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 28),

              if (_isGenerating) ...[
                const Center(
                  child: Column(
                    children: [
                      CircularProgressIndicator(
                        color: AppColors.electricViolet,
                      ),
                      SizedBox(height: 12),
                      Text(
                        'جاري فحص تعارضات الأوقات وقاعات الدكاترة وبناء الجدول المثالي...',
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 28),
              ],

              if (_generatedSchedule.isNotEmpty && !_isGenerating) ...[
                Row(
                  children: [
                    const Icon(
                      Icons.table_chart_outlined,
                      color: AppColors.deepMidnightBlue,
                    ),
                    const SizedBox(width: 8),
                    const Text(
                      'نتيجة الجدول الدراسي المستخرج',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const Spacer(),
                    ElevatedButton.icon(
                      onPressed: _isSaving
                          ? null
                          : _saveGeneratedScheduleToBackend,
                      icon: const Icon(Icons.save_outlined),
                      label: Text(
                        _isSaving ? 'جاري الحفظ...' : 'حفظ الجدول في Database',
                      ),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.green.shade700,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),

                if (_conflictsList.isNotEmpty) ...[
                  Card(
                    color: Colors.amber.shade50,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(color: Colors.amber.shade700),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Row(
                            children: [
                              Icon(
                                Icons.warning_amber_rounded,
                                color: Colors.amber,
                              ),
                              SizedBox(width: 8),
                              Text(
                                'تنبيهات التعارض الأكاديمي المكتشفة:',
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  color: Colors.amber,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ..._conflictsList.map(
                            (msg) => Text(
                              msg,
                              style: const TextStyle(
                                fontSize: 13,
                                color: Colors.brown,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],

                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: DataTable(
                    border: TableBorder.all(
                      color: Colors.grey.shade300,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    headingRowColor: WidgetStateProperty.all(
                      AppColors.deepMidnightBlue,
                    ),
                    headingTextStyle: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                    ),
                    columns: const [
                      DataColumn(label: Text('اليوم')),
                      DataColumn(label: Text('الفترة الزمنية')),
                      DataColumn(label: Text('المادة الدراسية')),
                      DataColumn(label: Text('الدكتور / المحاضر')),
                      DataColumn(label: Text('القاعة / الموعد')),
                      DataColumn(label: Text('حالة التعارض')),
                    ],
                    rows: _generatedSchedule.map((slot) {
                      return DataRow(
                        color: WidgetStateProperty.all(
                          slot.hasConflict ? Colors.red.shade50 : Colors.white,
                        ),
                        cells: [
                          DataCell(
                            Text(
                              slot.day,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          DataCell(Text(slot.timeSlot)),
                          DataCell(
                            Text(
                              slot.courseName,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                color: AppColors.electricViolet,
                              ),
                            ),
                          ),
                          DataCell(Text(slot.facultyName)),
                          DataCell(Text(slot.location)),
                          DataCell(
                            slot.hasConflict
                                ? const Row(
                                    children: [
                                      Icon(
                                        Icons.cancel,
                                        color: Colors.red,
                                        size: 16,
                                      ),
                                      SizedBox(width: 4),
                                      Text(
                                        'تعارض!',
                                        style: TextStyle(
                                          color: Colors.red,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ],
                                  )
                                : const Row(
                                    children: [
                                      Icon(
                                        Icons.check_circle,
                                        color: Colors.green,
                                        size: 16,
                                      ),
                                      SizedBox(width: 4),
                                      Text(
                                        'متوافق ✓',
                                        style: TextStyle(
                                          color: Colors.green,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ],
                                  ),
                          ),
                        ],
                      );
                    }).toList(),
                  ),
                ),
                const SizedBox(height: 30),
              ],
            ],
          ],
        ),
      ),
    );
  }
}
