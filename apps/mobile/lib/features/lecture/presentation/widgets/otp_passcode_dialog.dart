import '../../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/network/network_info_service.dart';
import '../../providers/lecture_provider.dart';

class OtpPasscodeDialog extends ConsumerStatefulWidget {
  final String lectureId;
  final String lectureTitle;

  const OtpPasscodeDialog({
    super.key,
    required this.lectureId,
    required this.lectureTitle,
  });

  @override
  ConsumerState<OtpPasscodeDialog> createState() => _OtpPasscodeDialogState();
}

class _OtpPasscodeDialogState extends ConsumerState<OtpPasscodeDialog> {
  final _passcodeController = TextEditingController();
  bool _isSubmitting = false;
  String? _errorMsg;

  @override
  void dispose() {
    _passcodeController.dispose();
    super.dispose();
  }

  Future<void> _submitPasscode() async {
    final passcode = _passcodeController.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(passcode)) {
      setState(() {
        _errorMsg = 'يرجى إدخال كود مكون من 6 أرقام بالضبط';
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _errorMsg = null;
    });

    final networkInfo = await ref.read(networkInfoServiceProvider).getWifiNetworkInfo();
    // SSID is untrusted metadata only; the backend decides network presence.
    final wifiSsid = (networkInfo['ssid'] as String?) ?? '';

    final result = await ref.read(lectureProvider.notifier).checkInWithPasscode(
          lectureId: widget.lectureId,
          passcode: passcode,
          wifiSsid: wifiSsid,
        );

    if (mounted) {
      NavigationService.safePop(context, result);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      title: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: AppTheme.primaryTeal.withValues(alpha: 0.1),
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.pin_rounded, size: 36, color: AppTheme.primaryTeal),
          ),
          const SizedBox(height: 12),
          const Text(
            'إدخال كود الحضور (6 أرقام)',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
          ),
        ],
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            widget.lectureTitle,
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.grey[700], fontSize: 13),
          ),
          const SizedBox(height: 8),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.amber.shade50,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.amber.shade200),
            ),
            child: const Text(
              '💡 بديل الويب والديسكتاوب: ادخل الكود الذي يعرضه الدكتور على شاشة القاعة (يتغير كل 60 ثانية).',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.black87),
              textAlign: TextAlign.center,
            ),
          ),
          const SizedBox(height: 20),
          TextFormField(
            controller: _passcodeController,
            keyboardType: TextInputType.number,
            maxLength: 6,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 24, letterSpacing: 8, fontWeight: FontWeight.bold),
            decoration: InputDecoration(
              hintText: '• • • • • •',
              counterText: '',
              errorText: _errorMsg,
            ),
          ),
          const SizedBox(height: 12),
          if (_isSubmitting)
            const Center(child: CircularProgressIndicator(color: AppTheme.primaryTeal)),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => NavigationService.safePop(context),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: _isSubmitting ? null : _submitPasscode,
          child: const Text('تأكيد الحضور'),
        ),
      ],
    );
  }
}
