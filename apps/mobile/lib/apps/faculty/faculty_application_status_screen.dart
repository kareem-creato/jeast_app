import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/network/api_client.dart';

class FacultyApplicationStatusScreen extends ConsumerStatefulWidget {
  const FacultyApplicationStatusScreen({
    super.key,
    this.institutionSlug,
    this.accountCode,
    this.password,
  });

  final String? institutionSlug;
  final String? accountCode;
  final String? password;

  @override
  ConsumerState<FacultyApplicationStatusScreen> createState() =>
      _FacultyApplicationStatusScreenState();
}

class _FacultyApplicationStatusScreenState
    extends ConsumerState<FacultyApplicationStatusScreen> {
  late final _institutionController =
      TextEditingController(text: widget.institutionSlug ?? '');
  late final _accountCodeController =
      TextEditingController(text: widget.accountCode ?? '');
  late final _passwordController = TextEditingController(text: widget.password ?? '');
  Map<String, dynamic>? _result;
  String? _error;
  bool _loading = false;

  @override
  void dispose() {
    _institutionController.dispose();
    _accountCodeController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _loadHistory() async {
    if (_institutionController.text.trim().isEmpty ||
        _accountCodeController.text.trim().isEmpty ||
        _passwordController.text.isEmpty) {
      setState(() => _error = 'أدخل المؤسسة وكود الحساب وكلمة المرور.');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await ref.read(apiClientProvider).post(
        '/auth/register/faculty/status',
        requiresAuth: false,
        body: {
          'institutionSlug': _institutionController.text.trim(),
          'accountCode': _accountCodeController.text.trim(),
          'password': _passwordController.text,
        },
      );
      if (response is! Map) throw const FormatException('Invalid response');
      setState(() => _result = Map<String, dynamic>.from(response));
    } catch (_) {
      setState(() {
        _result = null;
        _error = 'تعذر التحقق من الحساب أو تحميل سجل الطلبات.';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _statusLabel(String? status) => switch (status) {
        'PENDING' || 'PENDING_APPROVAL' => 'قيد المراجعة',
        'APPROVED' || 'ACTIVE' => 'تمت الموافقة',
        'REJECTED' || 'INACTIVE' => 'مرفوض',
        _ => status ?? 'غير محدد',
      };

  @override
  Widget build(BuildContext context) {
    final applications = (_result?['applications'] as List?) ?? const [];
    return Scaffold(
      appBar: AppBar(
        title: const Text('حالة طلبات الانضمام'),
        leading: IconButton(
          tooltip: 'رجوع',
          icon: const Icon(Icons.arrow_back),
          onPressed: () => context.pop(),
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          const Text(
            'لخصوصية السجل، يلزم التحقق بكود الحساب وكلمة المرور. لا تُمنح هذه الصفحة صلاحيات البوابة الأكاديمية.',
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _institutionController,
            decoration: const InputDecoration(labelText: 'معرّف المؤسسة'),
          ),
          TextField(
            controller: _accountCodeController,
            decoration: const InputDecoration(labelText: 'كود الحساب'),
          ),
          TextField(
            controller: _passwordController,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'كلمة المرور'),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _loading ? null : _loadHistory,
            child: Text(_loading ? 'جارٍ التحقق...' : 'عرض سجل الطلبات'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ],
          if (_result != null) ...[
            const SizedBox(height: 20),
            Text('الحالة الحالية: ${_statusLabel(_result!['currentStatus']?.toString())}'),
            if (applications.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 12),
                child: Text('لا توجد طلبات محفوظة لهذا الحساب.'),
              ),
            for (final item in applications)
              if (item is Map)
                Card(
                  child: ListTile(
                    title: Text(_statusLabel(item['status']?.toString())),
                    subtitle: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('تاريخ التقديم: ${item['submittedAt'] ?? 'غير متاح'}'),
                        if (item['decidedAt'] != null)
                          Text('تاريخ القرار: ${item['decidedAt']}'),
                        if (item['rejectionReason'] != null)
                          Text('سبب الرفض: ${item['rejectionReason']}'),
                      ],
                    ),
                  ),
                ),
            if (_result!['canReapply'] == true)
              FilledButton.tonal(
                onPressed: () => context.go('/faculty-register?mode=reapply'),
                child: const Text('إعادة التقديم'),
              ),
          ],
        ],
      ),
    );
  }
}
