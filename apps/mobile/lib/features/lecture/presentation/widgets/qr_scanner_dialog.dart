import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:permission_handler/permission_handler.dart';

import '../../../../core/router/navigation_service.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../../core/network/network_info_service.dart';
import '../../domain/lecture_model.dart';
import '../../providers/lecture_provider.dart';
import 'qr_scanner_logic.dart';

/// Real camera QR attendance dialog.
///
/// The camera only *decodes* a QR string. Decoded content is pre-validated for
/// shape and lecture match, then sent through the existing authenticated
/// `POST /lectures/:id/check-in` flow. **Only a server-confirmed response marks
/// success.** No QR token is ever logged. Manual token entry remains as an
/// explicit, clearly-labelled fallback (not represented as camera scanning).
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

class _QrScannerDialogState extends ConsumerState<QrScannerDialog>
    with WidgetsBindingObserver {
  late final MobileScannerController _scanner;
  late final QrScanController _scan;
  final TextEditingController _tokenController = TextEditingController();

  bool _cameraReady = false;
  bool _permissionRequested = false;
  bool _torchOn = false;
  AttendanceCheckInResult? _lastResult;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);

    _scanner = MobileScannerController(
      autoStart: false,
      formats: const <BarcodeFormat>[BarcodeFormat.qrCode],
      detectionSpeed: DetectionSpeed.noDuplicates,
      facing: CameraFacing.back,
    );

    _scan = QrScanController(
      expectedLectureId: widget.lectureId,
      submit: _submitToServer,
    );

    _initCamera();
  }

  /// mobile_scanner supports Android/iOS/macOS/Web; not Windows/Linux.
  bool get _scannerUnsupported =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.windows ||
          defaultTargetPlatform == TargetPlatform.linux);

  Future<void> _initCamera() async {
    if (_permissionRequested) return;
    _permissionRequested = true;

    // mobile_scanner does not support Windows/Linux. Keep manual fallback.
    if (!kIsWeb &&
        (defaultTargetPlatform == TargetPlatform.windows ||
            defaultTargetPlatform == TargetPlatform.linux)) {
      _scan.onCameraUnavailable();
      if (mounted) setState(() {});
      return;
    }

    // Web relies on mobile_scanner's own browser permission prompt; we do not
    // hard-require permission_handler there.
    if (kIsWeb) {
      _scan.onCameraPermissionGranted();
      _startScannerScheduled();
      return;
    }

    try {
      final status = await Permission.camera.request();
      if (!mounted) return;
      if (status.isGranted || status.isLimited) {
        _scan.onCameraPermissionGranted();
        _startScannerScheduled();
      } else if (status.isPermanentlyDenied || status.isRestricted) {
        _scan.onCameraPermissionDenied(permanently: true);
      } else {
        _scan.onCameraPermissionDenied();
      }
    } on MissingPluginException {
      // Permission plugin unavailable: let mobile_scanner attempt anyway.
      _scan.onCameraPermissionGranted();
      _startScannerScheduled();
    } catch (_) {
      _scan.onCameraUnavailable();
    } finally {
      if (mounted) setState(() {});
    }
  }

  void _startScannerScheduled() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_startScanner());
    });
  }

  Future<void> _startScanner() async {
    try {
      await _scanner.start();
      if (!mounted) return;
      setState(() => _cameraReady = true);
    } on MobileScannerException catch (e) {
      if (!mounted) return;
      // Scanner not yet attached on first frame: retry once after layout.
      if (e.errorCode == MobileScannerErrorCode.controllerNotAttached) {
        await WidgetsBinding.instance.endOfFrame;
        if (!mounted) return;
        try {
          await _scanner.start();
          if (!mounted) return;
          setState(() => _cameraReady = true);
          return;
        } catch (_) {}
      }
      switch (e.errorCode) {
        case MobileScannerErrorCode.permissionDenied:
          _scan.onCameraPermissionDenied();
        case MobileScannerErrorCode.unsupported:
          _scan.onCameraUnavailable();
        case MobileScannerErrorCode.controllerAlreadyInitialized:
          // Already running; treat as ready.
          setState(() => _cameraReady = true);
          return;
        default:
          _scan.onCameraUnavailable();
      }
      setState(() => _cameraReady = false);
    } catch (_) {
      if (!mounted) return;
      _scan.onCameraUnavailable();
      setState(() => _cameraReady = false);
    }
  }

  Future<void> _retryPermission() async {
    if (kIsWeb) {
      _startScannerScheduled();
      if (mounted) setState(() {});
      return;
    }
    try {
      final status = await Permission.camera.request();
      if (!mounted) return;
      if (status.isGranted || status.isLimited) {
        _scan.onCameraPermissionGranted();
        _startScannerScheduled();
      } else if (status.isPermanentlyDenied || status.isRestricted) {
        _scan.onCameraPermissionDenied(permanently: true);
      } else {
        _scan.onCameraPermissionDenied();
      }
    } catch (_) {
      _scan.onCameraUnavailable();
    } finally {
      if (mounted) setState(() {});
    }
  }

  Future<void> _openSettings() async {
    try {
      await openAppSettings();
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // mobile_scanner(useAppLifecycleState:true) pauses/resumes; mirror our flag.
    if (state == AppLifecycleState.resumed && mounted) {
      setState(() {});
    }
  }

  /// Gateway passed to [QrScanController]. Calls the EXISTING authenticated
  /// server check-in. Never trusts decoded QR as proof; never logs the token.
  Future<QrSubmissionOutcome> _submitToServer(String token) async {
    final networkInfo = await ref.read(networkInfoServiceProvider).getWifiNetworkInfo();
    final wifiSsid = (networkInfo['ssid'] as String?) ?? '';

    final result = await ref.read(lectureProvider.notifier).checkInWithQrToken(
          lectureId: widget.lectureId,
          qrToken: token,
          wifiSsid: wifiSsid,
        );

    _lastResult = result;

    if (result.success && result.alreadyCheckedIn) {
      return QrSubmissionOutcome.alreadyCheckedIn;
    }
    if (result.success) {
      return QrSubmissionOutcome.success;
    }
    final outcome = switch (result.error) {
      AttendanceCheckInError.invalidQr => QrSubmissionOutcome.invalidQr,
      AttendanceCheckInError.expiredQr => QrSubmissionOutcome.expiredQr,
      AttendanceCheckInError.network => QrSubmissionOutcome.networkError,
      AttendanceCheckInError.server => QrSubmissionOutcome.serverError,
      _ => QrSubmissionOutcome.serverError,
    };
    return outcome;
  }

  void _onDetect(BarcodeCapture capture) {
    if (capture.barcodes.isEmpty) {
      _scan.onNoBarcode();
      if (mounted) setState(() {});
      return;
    }
    // We only need the expected token; never read/execute other fields.
    for (final barcode in capture.barcodes) {
      final raw = barcode.rawValue;
      if (raw == null || raw.trim().isEmpty) continue;
      // Sequential await; controller blocks concurrent submissions.
      unawaited(_scan.onBarcodeDetected(raw.trim()).then((_) {
        if (mounted) setState(() {});
      }));
      break;
    }
  }

  /// Manual fallback submission through the same server-confirmed path.
  Future<void> _submitManual() async {
    final token = _tokenController.text.trim();
    await _scan.onBarcodeDetected(token);
    if (mounted) setState(() {});
  }

  void _close() {
    NavigationService.safePop(context, _lastResult);
  }

  void _retry() {
    _scan.retry();
    if (mounted) setState(() {});
  }

  Future<void> _toggleTorch() async {
    try {
      await _scanner.toggleTorch();
      if (!mounted) return;
      setState(() => _torchOn = _scanner.value.torchState == TorchState.on);
    } catch (_) {}
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _scan.dispose();
    _scanner.dispose();
    _tokenController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = _scan.state;
    final cameraBlocked = state == QrScanState.permissionDenied ||
        state == QrScanState.permanentlyDenied ||
        state == QrScanState.cameraUnavailable;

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
          const Text('مسح رمز QR للحضور', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
        ],
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              widget.lectureTitle,
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.grey[700], fontSize: 13),
            ),
            const SizedBox(height: 12),

            // ---- Camera area ----
            if (!cameraBlocked && !_scannerUnsupported)
              ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: SizedBox(
                  width: 260,
                  height: 240,
                  child: MobileScanner(
                    controller: _scanner,
                    useAppLifecycleState: true,
                    fit: BoxFit.cover,
                    onDetect: _onDetect,
                    onDetectError: (_, _) {},
                    errorBuilder: (context, error) => _cameraMessage(
                      error.errorCode == MobileScannerErrorCode.permissionDenied
                          ? 'لم يتم منح إذن الكاميرا.'
                          : 'الكاميرا غير متاحة على هذا الجهاز.',
                    ),
                    placeholderBuilder: (context) => const Center(
                      child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2)),
                    ),
                    overlayBuilder: (context, constraints) => _scanFrame(),
                  ),
                ),
              ),
            if (cameraBlocked) _cameraBlockedView(state),

            const SizedBox(height: 8),

            // Flashlight where supported.
            ValueListenableBuilder<MobileScannerState>(
              valueListenable: _scanner,
              builder: (context, value, _) {
                final torchAvailable =
                    value.torchState != TorchState.unavailable && _cameraReady && !cameraBlocked;
                return OutlinedButton.icon(
                  onPressed: torchAvailable ? _toggleTorch : null,
                  icon: Icon(_torchOn ? Icons.flashlight_on : Icons.flashlight_off, size: 18),
                  label: Text(_torchOn ? 'إطفاء الفلاش' : 'تشغيل الفلاش'),
                );
              },
            ),

            const SizedBox(height: 12),
            _statusBanner(state),

            const Divider(height: 24),

            // ---- Manual fallback (NOT camera scanning) ----
            TextField(
              controller: _tokenController,
              enabled: !_scan.isSubmitting,
              textDirection: TextDirection.ltr,
              decoration: const InputDecoration(
                labelText: 'رمز QR يدوياً (احتياطي)',
                hintText: 'QR_LECTURE:...',
                border: OutlineInputBorder(),
                helperText: 'ليست مسحاً بالكاميرا',
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'الخادم يتحقق من الرمز؛ المسح بالكاميرا لا يثبت الحضور بذاته.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11, color: Colors.grey),
            ),
          ],
        ),
      ),
      actions: [
        if (_scan.isSubmitting)
          const Padding(
            padding: EdgeInsets.symmetric(horizontal: 8),
            child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
          ),
        TextButton(onPressed: () => NavigationService.safePop(context), child: const Text('إلغاء')),
        ElevatedButton.icon(
          onPressed: _scan.isSubmitting ? null : _submitManual,
          icon: const Icon(Icons.keyboard_alt_outlined),
          label: const Text('تأكيد يدوي'),
        ),
        ElevatedButton.icon(
          onPressed: _close,
          icon: const Icon(Icons.verified_user_outlined),
          label: const Text('تم'),
        ),
      ],
    );
  }

  Widget _scanFrame() {
    return Center(
      child: Container(
        width: 180,
        height: 180,
        decoration: BoxDecoration(
          border: Border.all(color: AppTheme.primaryTeal, width: 3),
          borderRadius: BorderRadius.circular(16),
        ),
      ),
    );
  }

  Widget _cameraMessage(String text) => Center(
        child: Padding(padding: const EdgeInsets.all(12), child: Text(text, textAlign: TextAlign.center)),
      );

  Widget _cameraBlockedView(QrScanState state) {
    final (String msg, bool permanently) = switch (state) {
      QrScanState.permissionDenied => ('لم يتم منح إذن الكاميرا. السماح يتيح المسح، أو استخدم الإدخال اليدوي.', false),
      QrScanState.permanentlyDenied => ('إذن الكاميرا مرفوض بشكل دائم. افتح إعدادات التطبيق لتفعيله، أو استخدم الإدخال اليدوي.', true),
      _ => ('الكاميرا غير متاحة. استخدم الإدخال اليدوي.', false),
    };
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: AppTheme.primaryTeal.withValues(alpha: 0.06),
            borderRadius: BorderRadius.circular(16),
          ),
          child: Text(msg, textAlign: TextAlign.center),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          children: [
            if (state != QrScanState.cameraUnavailable)
              OutlinedButton.icon(
                onPressed: _retryPermission,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('إعادة المحاولة'),
              ),
            if (permanently)
              OutlinedButton.icon(
                onPressed: _openSettings,
                icon: const Icon(Icons.settings, size: 18),
                label: const Text('فتح الإعدادات'),
              ),
          ],
        ),
      ],
    );
  }

  Widget _statusBanner(QrScanState state) {
    final (IconData icon, Color color, String text) = switch (state) {
      QrScanState.noQrDetected => (Icons.qr_code_2, Colors.grey, 'جارٍ البحث عن رمز QR…'),
      QrScanState.detecting => (Icons.search, Colors.teal, 'تم اكتشاف رمز QR…'),
      QrScanState.validating => (Icons.sync, Colors.teal, 'جارٍ التحقق من الخادم…'),
      QrScanState.success => (Icons.check_circle, Colors.green, 'تم تسجيل الحضور بنجاح'),
      QrScanState.invalidQr => (Icons.error_outline, Colors.red, 'رمز QR غير صالح لهذه المحاضرة'),
      QrScanState.expiredQr => (Icons.timer_off, Colors.orange, 'انتهت صلاحية رمز QR'),
      QrScanState.alreadyCheckedIn => (Icons.verified, Colors.teal, 'تم تسجيل حضورك مسبقاً'),
      QrScanState.permissionDenied => (Icons.no_photography, Colors.orange, 'لم يتم منح إذن الكاميرا'),
      QrScanState.permanentlyDenied => (Icons.block, Colors.red, 'إذن الكاميرا مرفوض بشكل دائم'),
      QrScanState.cameraUnavailable => (Icons.videocam_off, Colors.red, 'الكاميرا غير متاحة'),
      QrScanState.networkError => (Icons.wifi_off, Colors.orange, 'خطأ في الاتصال؛ حاول مجدداً'),
      QrScanState.serverError => (Icons.cloud_off, Colors.red, 'خطأ من الخادم؛ حاول مجدداً'),
    };

    final recoverable = state == QrScanState.invalidQr ||
        state == QrScanState.expiredQr ||
        state == QrScanState.networkError ||
        state == QrScanState.serverError;

    return Column(
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: color, size: 18),
            const SizedBox(width: 6),
            Flexible(child: Text(text, style: TextStyle(color: color, fontSize: 13))),
          ],
        ),
        if (recoverable)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: TextButton.icon(
              onPressed: _retry,
              icon: const Icon(Icons.refresh, size: 16),
              label: const Text('مسح مرة أخرى'),
            ),
          ),
      ],
    );
  }
}
