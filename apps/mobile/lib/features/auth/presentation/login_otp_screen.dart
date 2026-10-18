import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../providers/auth_provider.dart';

class LoginOtpScreen extends ConsumerStatefulWidget {
  const LoginOtpScreen({super.key, required this.rolePath});
  final String rolePath;

  @override
  ConsumerState<LoginOtpScreen> createState() => _LoginOtpScreenState();
}

class _LoginOtpScreenState extends ConsumerState<LoginOtpScreen> {
  final _code = TextEditingController();
  Timer? _timer;
  int _remaining = 60;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_remaining <= 0) { timer.cancel(); } else if (mounted) { setState(() => _remaining--); }
    });
  }

  @override
  void dispose() { _timer?.cancel(); _code.dispose(); super.dispose(); }

  Future<void> _verify() async {
    final ok = await ref.read(authProvider.notifier).verifyLoginOtp(_code.text);
    if (ok && mounted) {
      final auth = ref.read(authProvider);
      context.go(auth.mustChangePassword ? '/change-password' : widget.rolePath);
    }
  }

  Future<void> _resend() async {
    final ok = await ref.read(authProvider.notifier).resendLoginOtp();
    if (ok && mounted) setState(() => _remaining = 60);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('التحقق من تسجيل الدخول')),
      body: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 420), child: Padding(
        padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('أدخل رمز التحقق المرسل إلى بريدك الشخصي.'),
          const SizedBox(height: 16),
          TextField(controller: _code, keyboardType: TextInputType.number, maxLength: 6, decoration: const InputDecoration(labelText: 'رمز التحقق')),
          if (auth.errorMessage != null) Text(auth.errorMessage!, style: const TextStyle(color: Colors.red)),
          const SizedBox(height: 12),
          FilledButton(onPressed: auth.isLoading ? null : _verify, child: const Text('تحقق')),
          TextButton(onPressed: auth.isLoading || _remaining > 0 ? null : _resend,
            child: Text(_remaining > 0 ? 'إعادة الإرسال بعد $_remaining ثانية' : 'إعادة إرسال الرمز')),
        ]),
      ))),
    );
  }
}
