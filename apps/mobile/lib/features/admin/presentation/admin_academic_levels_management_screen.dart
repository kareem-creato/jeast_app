import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class AdminAcademicLevelsManagementScreen extends ConsumerStatefulWidget {
  const AdminAcademicLevelsManagementScreen({super.key});

  @override
  ConsumerState<AdminAcademicLevelsManagementScreen> createState() =>
      _AdminAcademicLevelsManagementScreenState();
}

class _AdminAcademicLevelsManagementScreenState
    extends ConsumerState<AdminAcademicLevelsManagementScreen> {
  List<dynamic> _levels = [];
  List<dynamic> _departments = [];
  String? _selectedDeptFilter;
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadDepartmentsAndLevels();
  }

  Future<void> _loadDepartmentsAndLevels() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final depts = await client.get('/departments');
      _departments = depts is List ? depts : [];

      final queryParams = _selectedDeptFilter != null
          ? {'departmentId': _selectedDeptFilter!}
          : null;
      final list = await client.get(
        '/academic-levels',
        queryParams: queryParams,
      );
      setState(() {
        _levels = list is List ? list : [];
      });
    } catch (e) {
      setState(() {
        _errorMessage = sanitizeApiError(e);
      });
    } finally {
      setState(() {
        _isLoading = false;
      });
    }
  }

  void _showAddEditDialog({Map<String, dynamic>? level}) {
    final nameCtrl = TextEditingController(text: level?['name'] ?? '');
    final orderCtrl = TextEditingController(
      text: level?['orderIndex']?.toString() ?? '1',
    );
    String? selectedDeptId =
        level?['departmentId'] ??
        (_departments.isNotEmpty ? _departments.first['id'] : null);
    final isEdit = level != null;

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(
            isEdit ? 'تعديل المستوى الأكاديمي' : 'إضافة مستوى/سنة دراسية',
          ),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (!isEdit) ...[
                const Text(
                  'القسم التابع له المستوى:',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
                const SizedBox(height: 6),
                DropdownButtonFormField<String>(
                  initialValue: selectedDeptId,
                  items: _departments.map<DropdownMenuItem<String>>((d) {
                    return DropdownMenuItem<String>(
                      value: d['id'],
                      child: Text(d['name']),
                    );
                  }).toList(),
                  onChanged: (val) =>
                      setDialogState(() => selectedDeptId = val),
                ),
                const SizedBox(height: 12),
              ],
              JeasrTextField(
                label: 'اسم المستوى أو السنة الدراسية',
                hint: 'الفرقة الأولى / ماجستير',
                controller: nameCtrl,
              ),
              const SizedBox(height: 12),
              JeasrTextField(
                label: 'الترتيب السنوي (Order Index)',
                hint: '1',
                controller: orderCtrl,
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => NavigationService.safePop(ctx),
              child: const Text('إلغاء'),
            ),
            ElevatedButton(
              onPressed: () async {
                final name = nameCtrl.text.trim();
                final order = int.tryParse(orderCtrl.text.trim()) ?? 1;
                if (name.isEmpty || selectedDeptId == null) return;

                NavigationService.safePop(ctx);
                final client = ref.read(apiClientProvider);

                try {
                  if (isEdit) {
                    await client.put(
                      '/academic-levels/${level['id']}',
                      body: {'name': name, 'orderIndex': order},
                    );
                  } else {
                    await client.post(
                      '/academic-levels',
                      body: {
                        'name': name,
                        'departmentId': selectedDeptId,
                        'orderIndex': order,
                      },
                    );
                  }
                  _loadDepartmentsAndLevels();
                } catch (e) {
                  if (mounted) {
                    ScaffoldMessenger.of(
                      context,
                    ).showSnackBar(SnackBar(content: Text(sanitizeApiError(e))));
                  }
                }
              },
              child: Text(isEdit ? 'حفظ التعديلات' : 'إضافة'),
            ),
          ],
        ),
      ),
    );
  }

  void _deleteLevel(String id) async {
    final client = ref.read(apiClientProvider);
    try {
      await client.delete('/academic-levels/$id');
      _loadDepartmentsAndLevels();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(sanitizeApiError(e))));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'إدارة المستويات والسنوات الأكاديمية',
      showBackButton: true,
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showAddEditDialog(),
        backgroundColor: AppColors.electricViolet,
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text(
          'إضافة مستوى جديد',
          style: TextStyle(color: Colors.white),
        ),
      ),
      body: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            color: Colors.white,
            child: Row(
              children: [
                const Text(
                  'تصفية حسب القسم: ',
                  style: TextStyle(fontWeight: FontWeight.bold),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: DropdownButton<String?>(
                    value: _selectedDeptFilter,
                    isExpanded: true,
                    items: [
                      const DropdownMenuItem<String?>(
                        value: null,
                        child: Text('جميع الأقسام'),
                      ),
                      ..._departments.map(
                        (d) => DropdownMenuItem<String?>(
                          value: d['id'],
                          child: Text(d['name']),
                        ),
                      ),
                    ],
                    onChanged: (val) {
                      setState(() {
                        _selectedDeptFilter = val;
                      });
                      _loadDepartmentsAndLevels();
                    },
                  ),
                ),
              ],
            ),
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
                : _levels.isEmpty
                ? const Center(
                    child: Text(
                      'لا توجد مستويات أكاديمية مضافة لهذا الاستعلام',
                    ),
                  )
                : ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: _levels.length,
                    itemBuilder: (ctx, i) {
                      final lvl = _levels[i];
                      final counts = lvl['_count'] ?? {};
                      return Card(
                        margin: const EdgeInsets.only(bottom: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: ListTile(
                          leading: CircleAvatar(
                            backgroundColor: AppColors.warmGold.withValues(
                              alpha: 0.2,
                            ),
                            child: Text(
                              '${lvl['orderIndex'] ?? 1}',
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                color: AppColors.deepMidnightBlue,
                              ),
                            ),
                          ),
                          title: Text(
                            lvl['name'] ?? '',
                            style: const TextStyle(fontWeight: FontWeight.bold),
                          ),
                          subtitle: Text(
                            'القسم: ${lvl['department']?['name'] ?? ''} | الطلاب المسجلين: ${counts['students'] ?? 0}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Colors.grey,
                            ),
                          ),
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                icon: const Icon(
                                  Icons.edit,
                                  color: Colors.blue,
                                ),
                                onPressed: () => _showAddEditDialog(level: lvl),
                              ),
                              IconButton(
                                icon: const Icon(
                                  Icons.delete,
                                  color: Colors.red,
                                ),
                                onPressed: () => _deleteLevel(lvl['id']),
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
