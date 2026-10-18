import '../../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/network/network_info_service.dart';
import '../../providers/lecture_provider.dart';

class QrScannerDialog extends ConsumerStatefulWidget {
  final String lectureId;
  final String lectureTitle;

  const QrScannerDialog({
    super.key,
    required this.lectureId,
    required this.lectureTitle,
  });

  @override
  ConsumerState<QrScannerDialog> createState() => _QrScannerDialogState();
}

class _QrScannerDialogState extends ConsumerState<QrScannerDialog> {
  bool _isSimulating = false;

  Future<void> _simulateQrScan() async {
    setState(() {
      _isSimulating = true;
    });

    final networkInfo = await ref.read(networkInfoServiceProvider).getWifiNetworkInfo();
    final wifiSsid = networkInfo['ssid'] as String? ?? 'JEASR_CAMPUS_WIFI_5G';

    // Simulated scanned 60s dynamic QR code token
    final nowBucket = Math.floor(DateTime.now().millisecondsSinceEpoch / 60000);
    final simulatedToken = 'QR_LECTURE:${widget.lectureId}:$nowBucket:hash_simulated_ok';

    final result = await ref.read(lectureProvider.notifier).checkInWithQrToken(
          lectureId: widget.lectureId,
          qrToken: simulatedToken,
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
            child: const Icon(Icons.qr_code_scanner_rounded, size: 40, color: AppTheme.primaryTeal),
          ),
          const SizedBox(height: 12),
          const Text(
            'مسح رمز الـ QR بالكاميرا',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
          ),
        ],
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            widget.lectureTitle,
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.grey[700], fontSize: 13),
          ),
          const SizedBox(height: 16),

          // QR Frame simulation box
          Container(
            width: 200,
            height: 200,
            decoration: BoxDecoration(
              color: Colors.black87,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: AppTheme.primaryTeal, width: 3),
            ),
            child: Stack(
              alignment: Alignment.center,
              children: [
                const Icon(Icons.qr_code_2_rounded, size: 100, color: Colors.white70),
                if (_isSimulating)
                  const CircularProgressIndicator(color: Colors.white),
              ],
            ),
          ),
          const SizedBox(height: 12),
          const Text(
            'وجّه الكاميرا نحو رمز الـ QR المعروض بقاعة المحاضرة (يتغير تلقائياً كل 60 ثانية لضمان الأمان)',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: Colors.grey),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => NavigationService.safePop(context),
          child: const Text('إلغاء'),
        ),
        ElevatedButton.icon(
          onPressed: _isSimulating ? null : _simulateQrScan,
          icon: const Icon(Icons.camera_alt_outlined),
          label: const Text('محاكاة مسح الكاميرا'),
        ),
      ],
    );
  }
}
