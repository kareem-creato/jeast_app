import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../core/router/navigation_service.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class InstitutionAccountsScreen extends ConsumerStatefulWidget {
  const InstitutionAccountsScreen({super.key});
  @override
  ConsumerState<InstitutionAccountsScreen> createState() => _InstitutionAccountsScreenState();
}

class _InstitutionAccountsScreenState extends ConsumerState<InstitutionAccountsScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _username = TextEditingController();
  final _password = TextEditingController();
  final _title = TextEditingController();
  String _kind = 'students';
  String? _departmentId, _levelId;
  List<dynamic> _departments = [], _levels = [], _deliveries = [];
  final Map<String, dynamic> _accounts = {};
  Map<String, dynamic>? _report;
  bool _busy = false;

  @override
  void initState() { super.initState(); _load(); }
  @override
  void dispose() { _name.dispose(); _email.dispose(); _username.dispose(); _password.dispose(); _title.dispose(); super.dispose(); }

  void _notify(String message) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message))); }

  Future<void> _load() async {
    try {
      final api = ref.read(apiClientProvider);
      final result = await Future.wait([api.get('/departments'), api.get('/academic-levels'), api.get('/institution-admin/account-email-deliveries')]);
      final jobs = result[2] is List ? result[2] as List : <dynamic>[];
      await Future.wait(jobs.map((job) async {
        final id = job['accountId']?.toString();
        if (id == null || id.isEmpty) return;
        try { _accounts[id] = await api.get('/institution-admin/accounts/$id'); } catch (_) { /* keep delivery visible if account detail is unavailable */ }
      }));
      if (!mounted) return;
      setState(() { _departments = result[0] is List ? result[0] : []; _levels = result[1] is List ? result[1] : []; _deliveries = jobs; });
    } catch (e) { _notify(sanitizeApiError(e)); }
  }

  Future<(bool, bool)?> _confirmDuplicates(Map result) => showDialog<(bool, bool)>(context: context, builder: (ctx) {
    final names = (result['duplicateAccounts'] as List? ?? []).map((x) => x['name']).join('، ');
    final emails = (result['duplicateEmailAccounts'] as List? ?? []).map((x) => x['name']).join('، ');
    return AlertDialog(title: const Text('تأكيد البيانات المتكررة'), content: Text('أسماء متشابهة: ${names.isEmpty ? 'لا يوجد' : names}\nبريد مستخدم: ${emails.isEmpty ? 'لا يوجد' : emails}'), actions: [
      TextButton(onPressed: () => NavigationService.safePop(ctx), child: const Text('إلغاء')),
      FilledButton(onPressed: () => NavigationService.safePop(ctx, (names.isNotEmpty, emails.isNotEmpty)), child: const Text('تأكيد الإنشاء')),
    ]);
  });

  Future<void> _create({bool confirmName = false, bool confirmEmail = false}) async {
    setState(() => _busy = true);
    try {
      final body = <String, dynamic>{'name': _name.text.trim(), 'email': _email.text.trim(), 'username': _username.text.trim(), 'password': _password.text,
        if (_kind == 'students') ...{'departmentId': _departmentId, 'academicLevelId': _levelId} else 'academicTitle': _title.text.trim(),
        'confirmDuplicate': confirmName, 'confirmDuplicateEmail': confirmEmail};
      final result = await ref.read(apiClientProvider).post('/institution-admin/accounts/$_kind', body: body);
      if (result is Map && result['requiresConfirmation'] == true) {
        final confirmation = await _confirmDuplicates(result);
        if (confirmation != null) { await _create(confirmName: confirmation.$1 || confirmName, confirmEmail: confirmation.$2 || confirmEmail); return; }
        return;
      }
      final user = result is Map ? (result['user'] as Map? ?? {}) : {};
      _notify('تم إنشاء الحساب. الكود: ${user['publicId'] ?? '—'}، البريد: ${result is Map ? result['emailDelivery'] ?? 'failed' : 'failed'}');
      _name.clear(); _email.clear(); _username.clear(); _password.clear(); _title.clear(); await _load();
    } catch (e) { _notify(sanitizeApiError(e)); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _resend(String id) async {
    final password = TextEditingController();
    final value = await showDialog<String>(context: context, builder: (ctx) => AlertDialog(title: const Text('إعادة إرسال بيانات الدخول'), content: TextField(controller: password, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة المرور الجديدة')), actions: [
      TextButton(onPressed: () => NavigationService.safePop(ctx), child: const Text('إلغاء')),
      FilledButton(onPressed: () => NavigationService.safePop(ctx, password.text), child: const Text('إرسال')),
    ]));
    if (value == null || value.isEmpty) { password.dispose(); return; }
    setState(() => _busy = true);
    try { final r = await ref.read(apiClientProvider).post('/institution-admin/accounts/$id/resend-credentials', body: {'password': value}); _notify('حالة الإرسال: ${r is Map ? r['emailDelivery'] : 'pending'}'); await _load(); }
    catch (e) { _notify(sanitizeApiError(e)); }
    finally { password.clear(); password.dispose(); if (mounted) setState(() => _busy = false); }
  }

  Future<void> _importCsv() async {
    final selection = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: const ['csv'], withData: true);
    if (selection == null || selection.files.single.bytes == null) return;
    if (!mounted) return;
    final file = selection.files.single;
    if (file.size > 1048576) { _notify('حجم الملف يتجاوز 1 ميغابايت'); return; }
    final confirmed = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(title: const Text('تأكيد الاستيراد'), content: const Text('هل تؤكد متابعة الاستيراد مع السماح بتكرار الأسماء؟'), actions: [
      TextButton(onPressed: () => NavigationService.safePop(ctx, false), child: const Text('إلغاء')),
      FilledButton(onPressed: () => NavigationService.safePop(ctx, true), child: const Text('متابعة')),
    ]));
    if (confirmed != true) return;
    setState(() => _busy = true);
    try { final r = await ref.read(apiClientProvider).postMultipartBytes('/institution-admin/accounts/import/$_kind?confirmDuplicateNames=true', bytes: file.bytes!, filename: file.name); if (mounted) setState(() => _report = Map<String, dynamic>.from(r as Map)); await _load(); }
    catch (e) { _notify(sanitizeApiError(e)); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  Widget build(BuildContext context) => JeasrAppShell(title: 'حسابات المؤسسة', showBackButton: true, body: _busy ? const Center(child: CircularProgressIndicator()) : ListView(padding: const EdgeInsets.all(20), children: [
    SegmentedButton<String>(segments: const [ButtonSegment(value: 'students', label: Text('الطلاب')), ButtonSegment(value: 'faculty', label: Text('هيئة التدريس'))], selected: {_kind}, onSelectionChanged: (v) => setState(() => _kind = v.first)),
    const SizedBox(height: 16), const Text('إنشاء حساب', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
    TextField(controller: _name, decoration: const InputDecoration(labelText: 'الاسم')),
    TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'البريد الشخصي')),
    TextField(controller: _username, decoration: const InputDecoration(labelText: 'اسم المستخدم')),
    TextField(controller: _password, obscureText: true, decoration: const InputDecoration(labelText: 'كلمة المرور المؤقتة')),
    if (_kind == 'faculty') TextField(controller: _title, decoration: const InputDecoration(labelText: 'اللقب الأكاديمي')),
    if (_kind == 'students') ...[
      DropdownButtonFormField<String>(initialValue: _departmentId, decoration: const InputDecoration(labelText: 'القسم'), items: _departments.map((x) => DropdownMenuItem(value: x['id']?.toString(), child: Text(x['name']?.toString() ?? ''))).toList(), onChanged: (v) => setState(() => _departmentId = v)),
      DropdownButtonFormField<String>(initialValue: _levelId, decoration: const InputDecoration(labelText: 'السنة الدراسية'), items: _levels.map((x) => DropdownMenuItem(value: x['id']?.toString(), child: Text(x['name']?.toString() ?? x['level']?.toString() ?? ''))).toList(), onChanged: (v) => setState(() => _levelId = v)),
    ],
    const SizedBox(height: 12), FilledButton.icon(onPressed: _create, icon: const Icon(Icons.person_add), label: const Text('إنشاء الحساب')),
    const Divider(height: 32), const Text('استيراد CSV (حتى 500 صف / 1 MiB)', style: TextStyle(fontWeight: FontWeight.bold)),
    Text('الأعمدة: name,email,${_kind == 'students' ? 'departmentId,academicLevelId' : 'academicTitle'},username,password'),
    OutlinedButton.icon(onPressed: _importCsv, icon: const Icon(Icons.upload_file), label: const Text('اختيار ملف CSV')),
    if (_report != null) ...[Text('تم إنشاء ${_report!['createdRows']} من ${_report!['totalRows']} صف'), for (final row in (_report!['rows'] as List? ?? [])) ListTile(title: Text('صف ${row['row']}: ${row['status']}'), subtitle: Text((row['errors'] as List? ?? const []).join('، ')), trailing: row['code'] == null ? null : Text('الكود ${row['code']}'))],
    const Divider(height: 32), Row(children: [const Expanded(child: Text('حالة رسائل بيانات الدخول', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold))), IconButton(onPressed: _load, icon: const Icon(Icons.refresh))]),
    for (final row in _deliveries) ListTile(title: Text('${_accounts[row['accountId']]?['name'] ?? row['recipient'] ?? ''} · ${row['status'] ?? 'pending'}'), subtitle: Text('الكود: ${_accounts[row['accountId']]?['publicId'] ?? '…'} · محاولات: ${row['attemptCount'] ?? 0} · إعادات: ${row['resendCount'] ?? 0}'), trailing: IconButton(tooltip: 'إعادة إرسال', icon: const Icon(Icons.mark_email_unread_outlined), onPressed: () => _resend(row['accountId'].toString()))),
  ]));
}
