import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/auth_provider.dart';

/// Registration is only complete after the public OTP endpoint is verified.
/// The dialog never stores a token itself; the auth provider does that only
/// after the backend returns a verified session.
class RegistrationOtpDialog extends ConsumerStatefulWidget {
  final RegistrationOtpKind kind;
  final VoidCallback onVerified;

  const RegistrationOtpDialog({
    super.key,
    required this.kind,
    required this.onVerified,
  });

  @override
  ConsumerState<RegistrationOtpDialog> createState() =>
      _RegistrationOtpDialogState();
}

class _RegistrationOtpDialogState extends ConsumerState<RegistrationOtpDialog> {
  final TextEditingController _codeController = TextEditingController();

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _verify() async {
    final notifier = ref.read(authProvider.notifier);
    final ok = widget.kind == RegistrationOtpKind.institution
        ? await notifier.verifyInstitutionRegistrationOtp(_codeController.text)
        : await notifier.verifyStudentRegistrationOtp(_codeController.text);
    if (!ok || !mounted) return;
    final state = ref.read(authProvider);
    if (!state.isAuthenticated || state.registrationOtpPending) return;
    Navigator.of(context).pop();
    widget.onVerified();
  }

  Future<void> _resend() async {
    if (widget.kind != RegistrationOtpKind.email) return;
    final ok = await ref
        .read(authProvider.notifier)
        .resendStudentRegistrationOtp();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(
          ok ? 'تم إرسال رمز تحقق جديد.' : 'تعذر إرسال رمز جديد. حاول مجدداً.',
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final email = authState.pendingRegistrationEmail ?? authState.email;
    final isInstitution = widget.kind == RegistrationOtpKind.institution;

    return AlertDialog(
      title: Text(isInstitution ? 'تفعيل حساب المؤسسة' : 'توثيق بريد الطالب'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'أدخل رمز التحقق المكوّن من 6 أرقام المرسل إلى ${email ?? "بريدك الإلكتروني"}. '
            'لا يصبح الحساب مفعّلاً ولا تُحفظ جلسة دخول قبل التحقق.',
          ),
          const SizedBox(height: 16),
          TextField(
            controller: _codeController,
            enabled: !authState.isLoading,
            keyboardType: TextInputType.number,
            maxLength: 6,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 22,
              letterSpacing: 6,
              fontWeight: FontWeight.bold,
            ),
            decoration: const InputDecoration(
              labelText: 'رمز التحقق',
              border: OutlineInputBorder(),
            ),
          ),
          if (authState.errorMessage != null) ...[
            const SizedBox(height: 8),
            Text(
              authState.errorMessage!,
              style: const TextStyle(color: Colors.red, fontSize: 12),
            ),
          ],
          if (!isInstitution) ...[
            const SizedBox(height: 4),
            TextButton(
              onPressed: authState.isLoading ? null : _resend,
              child: const Text('إعادة إرسال الرمز'),
            ),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: authState.isLoading
              ? null
              : () => Navigator.of(context).pop(),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: authState.isLoading ? null : _verify,
          child: authState.isLoading
              ? const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Text('تحقق ومتابعة'),
        ),
      ],
    );
  }
}
