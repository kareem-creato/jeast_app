import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class AdminDepartmentManagementScreen extends ConsumerStatefulWidget {
  const AdminDepartmentManagementScreen({super.key});

  @override
  ConsumerState<AdminDepartmentManagementScreen> createState() => _AdminDepartmentManagementScreenState();
}

class _AdminDepartmentManagementScreenState extends ConsumerState<AdminDepartmentManagementScreen> {
  List<dynamic> _departments = [];
  bool _isLoading = false;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    _loadDepartments();
  }

  Future<void> _loadDepartments() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final list = await client.get('/departments');
      setState(() {
        _departments = list is List ? list : [];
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

  void _showAddEditDialog({Map<String, dynamic>? dept}) {
    final nameCtrl = TextEditingController(text: dept?['name'] ?? '');
    final codeCtrl = TextEditingController(text: dept?['code'] ?? '');
    final isEdit = dept != null;

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isEdit ? 'تعديل القسم الدراسي' : 'إضافة قسم دراسي جديد'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            JeasrTextField(
              label: 'اسم القسم / البرنامج',
              hint: 'قسم علوم الحاسب',
              controller: nameCtrl,
            ),
            const SizedBox(height: 12),
            JeasrTextField(
              label: 'كود القسم الفريد',
              hint: 'CS_DEPT',
              controller: codeCtrl,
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
              final code = codeCtrl.text.trim();
              if (name.isEmpty || code.isEmpty) return;

              NavigationService.safePop(ctx);
              final client = ref.read(apiClientProvider);

              try {
                if (isEdit) {
                  await client.put('/departments/${dept['id']}', body: {'name': name, 'code': code});
                } else {
                  await client.post('/departments', body: {'name': name, 'code': code});
                }
                _loadDepartments();
              } catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text(sanitizeApiError(e))),
                  );
                }
              }
            },
            child: Text(isEdit ? 'حفظ التعديلات' : 'إضافة'),
          ),
        ],
      ),
    );
  }

  void _deleteDepartment(String id) async {
    final client = ref.read(apiClientProvider);
    try {
      await client.delete('/departments/$id');
      _loadDepartments();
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
      title: 'إدارة الأقسام والبرامج الدراسية',
      showBackButton: true,
      actions: [
        IconButton(
          icon: const Icon(Icons.refresh),
          onPressed: _loadDepartments,
        ),
      ],
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showAddEditDialog(),
        backgroundColor: AppColors.electricViolet,
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text('إضافة قسم جديد', style: TextStyle(color: Colors.white)),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _errorMessage != null
              ? Center(child: Text(_errorMessage!, style: const TextStyle(color: Colors.red)))
              : _departments.isEmpty
                  ? const Center(child: Text('لا توجد أقسام مضافة بعد داخل هذه المؤسسة'))
                  : ListView.builder(
                      padding: const EdgeInsets.all(16),
                      itemCount: _departments.length,
                      itemBuilder: (ctx, i) {
                        final d = _departments[i];
                        final counts = d['_count'] ?? {};
                        return Card(
                          margin: const EdgeInsets.only(bottom: 12),
                          elevation: 2,
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                          child: ListTile(
                            leading: Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: AppColors.deepMidnightBlue.withValues(alpha: 0.1),
                                shape: BoxShape.circle,
                              ),
                              child: const Icon(Icons.account_tree_outlined, color: AppColors.deepMidnightBlue),
                            ),
                            title: Text(
                              d['name'] ?? '',
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                            ),
                            subtitle: Text(
                              'كود القسم: ${d['code']} | المستويات: ${counts['academicLevels'] ?? 0} | الطلاب: ${counts['students'] ?? 0}',
                              style: const TextStyle(fontSize: 13, color: Colors.grey),
                            ),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                IconButton(
                                  icon: const Icon(Icons.edit, color: Colors.blue),
                                  onPressed: () => _showAddEditDialog(dept: d),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.delete, color: Colors.red),
                                  onPressed: () => _deleteDepartment(d['id']),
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
