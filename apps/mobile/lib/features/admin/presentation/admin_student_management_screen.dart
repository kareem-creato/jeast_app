import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class AdminStudentManagementScreen extends ConsumerStatefulWidget {
  const AdminStudentManagementScreen({super.key});

  @override
  ConsumerState<AdminStudentManagementScreen> createState() => _AdminStudentManagementScreenState();
}

class _AdminStudentManagementScreenState extends ConsumerState<AdminStudentManagementScreen> {
  List<dynamic> _students = [];
  List<dynamic> _departments = [];
  List<dynamic> _academicLevels = [];
  List<dynamic> _courses = [];

  final _searchController = TextEditingController();
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadInitialData();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadInitialData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final depts = await client.get('/departments');
      final levels = await client.get('/academic-levels');
      final crses = await client.get('/institution-admin/courses');
      _departments = depts is List ? depts : [];
      _academicLevels = levels is List ? levels : [];
      _courses = crses is List ? crses : [];

      await _fetchStudents();
    } catch (e) {
      setState(() {
        _errorMessage = sanitizeApiError(e);
      });
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _fetchStudents() async {
    try {
      final client = ref.read(apiClientProvider);
      final q = _searchController.text.trim();
      final list = await client.get('/institution-admin/students', queryParams: q.isNotEmpty ? {'search': q} : null);
      if (mounted) {
        setState(() {
          _students = list is List ? list : [];
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(sanitizeApiError(e))),
        );
      }
    }
  }

  void _showTransferDialog(Map<String, dynamic> student) {
    String? selectedDeptId = student['department']?['id'] ?? (_departments.isNotEmpty ? _departments.first['id'] : null);
    String? selectedLevelId = student['academicLevel']?['id'] ?? (_academicLevels.isNotEmpty ? _academicLevels.first['id'] : null);

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('نقل وتسكين الطالب: ${student['name']}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Text('القسم الجديد:', style: TextStyle(fontWeight: FontWeight.bold)),
              DropdownButtonFormField<String>(
                initialValue: selectedDeptId,
                items: _departments.map<DropdownMenuItem<String>>((d) {
                  return DropdownMenuItem<String>(value: d['id'], child: Text(d['name']));
                }).toList(),
                onChanged: (val) {
                  setDialogState(() {
                    selectedDeptId = val;
                  });
                },
              ),
              const SizedBox(height: 16),
              const Text('السنة/المستوى الجديد:', style: TextStyle(fontWeight: FontWeight.bold)),
              DropdownButtonFormField<String>(
                initialValue: selectedLevelId,
                items: _academicLevels.map<DropdownMenuItem<String>>((l) {
                  return DropdownMenuItem<String>(value: l['id'], child: Text(l['name']));
                }).toList(),
                onChanged: (val) {
                  setDialogState(() {
                    selectedLevelId = val;
                  });
                },
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => NavigationService.safePop(ctx), child: const Text('إلغاء')),
            ElevatedButton(
              onPressed: () async {
                if (selectedDeptId == null || selectedLevelId == null) return;
                NavigationService.safePop(ctx);

                try {
                  final client = ref.read(apiClientProvider);
                  await client.put(
                    '/institution-admin/students/${student['id']}/transfer',
                    body: {'newDepartmentId': selectedDeptId, 'newAcademicLevelId': selectedLevelId},
                  );
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('تم نقل الطالب وتعديل تسكينه الأكاديمي بنجاح')),
                    );
                  }
                  _fetchStudents();
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text(sanitizeApiError(e))),
                    );
                  }
                }
              },
              child: const Text('تأكيد النقل'),
            ),
          ],
        ),
      ),
    );
  }

  void _showEnrollmentDialog(Map<String, dynamic> student) {
    final existingEnrollments = (student['enrollments'] as List? ?? []).map((e) => e['course']['id']).toSet();
    final selectedCourseIds = Set<String>.from(existingEnrollments);

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text('تسجيل مواد الطالب: ${student['name']}'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('اختر المواد الدراسية للتسجيل:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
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
            TextButton(onPressed: () => NavigationService.safePop(ctx), child: const Text('إلغاء')),
            ElevatedButton(
              onPressed: () async {
                NavigationService.safePop(ctx);
                try {
                  final client = ref.read(apiClientProvider);
                  await client.post(
                    '/institution-admin/students/${student['id']}/enroll',
                    body: {'courseIds': selectedCourseIds.toList()},
                  );
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      const SnackBar(content: Text('تم تحديث وتسجيل المواد الدراسية للطالب بنجاح')),
                    );
                  }
                  _fetchStudents();
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(content: Text(sanitizeApiError(e))),
                    );
                  }
                }
              },
              child: const Text('حفظ التسجيل'),
            ),
          ],
        ),
      ),
    );
  }

  void _toggleStudentStatus(Map<String, dynamic> student) async {
    final currentStatus = student['status'];
    final newStatus = currentStatus == 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';

    try {
      final client = ref.read(apiClientProvider);
      await client.put(
        '/institution-admin/students/${student['id']}/status',
        body: {'status': newStatus},
      );
      _fetchStudents();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(sanitizeApiError(e))),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'إدارة ونقل وتسجيل الطلاب',
      showBackButton: true,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16.0),
            child: Row(
              children: [
                Expanded(
                  child: JeasrTextField(
                    label: 'البحث باسم الطالب أو البريد',
                    hint: 'ابحث عن طالب...',
                    controller: _searchController,
                    prefixIcon: Icons.search,
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  icon: const Icon(Icons.search, color: AppColors.deepMidnightBlue),
                  onPressed: _fetchStudents,
                ),
              ],
            ),
          ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator())
                : _errorMessage != null
                    ? Center(child: Text(_errorMessage!, style: const TextStyle(color: Colors.red)))
                    : _students.isEmpty
                        ? const Center(child: Text('لا يوجد طلاب ينطبق عليهم هذا البحث'))
                        : ListView.builder(
                            padding: const EdgeInsets.symmetric(horizontal: 16),
                            itemCount: _students.length,
                            itemBuilder: (ctx, i) {
                              final st = _students[i];
                              final isActive = st['status'] == 'ACTIVE';
                              final enrolledCourses = (st['enrollments'] as List? ?? []).map((e) => e['course']['name']).join('، ');

                              return Card(
                                margin: const EdgeInsets.only(bottom: 12),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                                child: ListTile(
                                  leading: CircleAvatar(
                                    backgroundColor: isActive ? Colors.green.shade100 : Colors.red.shade100,
                                    child: Icon(
                                      Icons.person,
                                      color: isActive ? Colors.green.shade900 : Colors.red.shade900,
                                    ),
                                  ),
                                  title: Text(st['name'] ?? '', style: const TextStyle(fontWeight: FontWeight.bold)),
                                  subtitle: Text(
                                    'البريد: ${st['email']}\nالقسم: ${st['department']?['name'] ?? 'غير محدد'} | المستوى: ${st['academicLevel']?['name'] ?? 'غير محدد'}\nالمواد المسجل بها: ${enrolledCourses.isEmpty ? 'لا توجد' : enrolledCourses}',
                                    style: const TextStyle(fontSize: 12, color: Colors.grey),
                                  ),
                                  isThreeLine: true,
                                  trailing: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      IconButton(
                                        icon: const Icon(Icons.library_add_check, color: AppColors.electricViolet),
                                        tooltip: 'تسجيل وتسكين المواد الدراسية',
                                        onPressed: () => _showEnrollmentDialog(st),
                                      ),
                                      IconButton(
                                        icon: const Icon(Icons.swap_horiz, color: Colors.blue),
                                        tooltip: 'نقل وتعديل تسكين الطالب',
                                        onPressed: () => _showTransferDialog(st),
                                      ),
                                      IconButton(
                                        icon: Icon(isActive ? Icons.block : Icons.check_circle, color: isActive ? Colors.red : Colors.green),
                                        tooltip: isActive ? 'تعطيل الحساب' : 'تفعيل الحساب',
                                        onPressed: () => _toggleStudentStatus(st),
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}
