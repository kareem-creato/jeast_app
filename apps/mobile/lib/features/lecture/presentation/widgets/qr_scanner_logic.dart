/// Pure, hardware-free scanning state machine for JEASR QR attendance.
///
/// The camera layer (mobile_scanner) feeds decoded QR strings into
/// [QrScanController.onBarcodeDetected]. The controller never trusts decoded
/// content as proof of attendance: it performs only client-side *pre-validation*
/// (format + lecture match) and forwards the token to [QrCheckInSubmit], which
/// must call the existing authenticated server check-in. Only a server-confirmed
/// outcome marks success. No QR token is ever logged.
library;

/// Server-authoritative check-in outcome supplied by the gateway.
enum QrSubmissionOutcome {
  success,
  alreadyCheckedIn,
  invalidQr,
  expiredQr,
  networkError,
  serverError,
}

/// UI-facing scanner states. Camera permission / availability states are
/// independent of submission states.
enum QrScanState {
  noQrDetected,
  detecting,
  validating,
  success,
  invalidQr,
  expiredQr,
  alreadyCheckedIn,
  permissionDenied,
  permanentlyDenied,
  cameraUnavailable,
  networkError,
  serverError,
}

typedef QrCheckInSubmit = Future<QrSubmissionOutcome> Function(String token);

/// Matches the backend `CheckInDto.qrToken` contract exactly:
/// `QR_LECTURE:<lectureId>:<timeBucket>:<10 lower-hex>`. Lecture id may not
/// contain `:`. Server re-validates HMAC + bucket; this is only pre-filtering.
final RegExp qrTokenPattern = RegExp(r'^QR_LECTURE:[^:]+:\d{1,12}:[a-f0-9]{10}$');

const int qrBucketSeconds = 60;

/// Current 60-second bucket, identical to backend `getTimeBucket()`.
int currentQrBucket(DateTime now) => now.millisecondsSinceEpoch ~/ 60000;

class _ParsedQr {
  _ParsedQr(this.lectureId, this.bucket);
  final String lectureId;
  final int bucket;
}

_ParsedQr? _parseQr(String token) {
  if (!qrTokenPattern.hasMatch(token)) return null;
  final parts = token.split(':');
  if (parts.length != 4) return null;
  final bucket = int.tryParse(parts[2]);
  if (bucket == null) return null;
  return _ParsedQr(parts[1], bucket);
}

class QrScanController {
  QrScanController({
    required QrCheckInSubmit submit,
    required String expectedLectureId,
    DateTime Function()? clock,
    this.dedupWindow = const Duration(seconds: 3),
  })  : _submit = submit,
        _expectedLectureId = expectedLectureId,
        _clock = clock ?? DateTime.now;

  final QrCheckInSubmit _submit;
  final String _expectedLectureId;
  final DateTime Function() _clock;
  final Duration dedupWindow;

  QrScanState _state = QrScanState.noQrDetected;
  QrScanState get state => _state;

  bool _submitting = false;
  bool get isSubmitting => _submitting;

  bool _disposed = false;
  bool get isDisposed => _disposed;

  bool _permissionDenied = false;
  bool _permanentlyDenied = false;
  bool _cameraUnavailable = false;

  String? _lastProcessedToken;
  DateTime? _lastProcessedAt;
  String? _submittingToken;

  /// Whether a repeated emission of the same token should be ignored right now.
  bool get _hasTerminalSuccess =>
      _state == QrScanState.success || _state == QrScanState.alreadyCheckedIn;

  void _setState(QrScanState value) {
    if (_disposed) return;
    _state = value;
  }

  // --- Camera permission / availability (driven by widget + permission_handler) ---

  void onCameraPermissionGranted() {
    if (_disposed) return;
    _permissionDenied = false;
    _permanentlyDenied = false;
    _cameraUnavailable = false;
    if (_state == QrScanState.permissionDenied ||
        _state == QrScanState.permanentlyDenied ||
        _state == QrScanState.cameraUnavailable) {
      _setState(QrScanState.noQrDetected);
    }
  }

  void onCameraPermissionDenied({bool permanently = false}) {
    if (_disposed) return;
    _permissionDenied = true;
    _permanentlyDenied = permanently;
    _setState(permanently ? QrScanState.permanentlyDenied : QrScanState.permissionDenied);
  }

  void onCameraUnavailable() {
    if (_disposed) return;
    _cameraUnavailable = true;
    _setState(QrScanState.cameraUnavailable);
  }

  bool get permissionDenied => _permissionDenied;
  bool get permanentlyDenied => _permanentlyDenied;
  bool get cameraUnavailable => _cameraUnavailable;

  /// MobileScanner "no QR yet" tick. Only meaningful when not submitting.
  void onNoBarcode() {
    if (_disposed || _submitting || _hasTerminalSuccess) return;
    if (_permissionDenied || _cameraUnavailable) return;
    _setState(QrScanState.noQrDetected);
  }

  // --- QR detection + server-confirmed submission ---

  Future<void> onBarcodeDetected(String? rawValue) async {
    if (_disposed) return;
    final token = (rawValue ?? '').trim();
    if (token.isEmpty) return;

    // Never submit while a check-in is in flight; prevents concurrent duplicate
    // submissions from a noisy continuous scanner.
    if (_submitting) return;

    // Ignore terminal states; user can rescan explicitly via [retry].
    if (_hasTerminalSuccess) return;

    final parsed = _parseQr(token);
    if (parsed == null || parsed.lectureId != _expectedLectureId) {
      _setState(QrScanState.invalidQr);
      return;
    }

    // Suppress repeated emissions of the same token within the dedup window.
    final now = _clock();
    final lastAt = _lastProcessedAt;
    if (_lastProcessedToken == token &&
        lastAt != null &&
        now.difference(lastAt) < dedupWindow) {
      return;
    }

    // Local expiry hint (server remains authoritative). bucket skew <=1 accepted.
    if ((currentQrBucket(now) - parsed.bucket).abs() > 1) {
      _setState(QrScanState.expiredQr);
      _lastProcessedToken = token;
      _lastProcessedAt = now;
      return;
    }

    _lastProcessedToken = token;
    _lastProcessedAt = now;

    _submitting = true;
    _submittingToken = token;
    _setState(QrScanState.validating);

    QrSubmissionOutcome outcome;
    try {
      outcome = await _submit(token);
    } catch (_) {
      // Never surface raw provider/secret details; treat as transient error.
      outcome = QrSubmissionOutcome.networkError;
    }

    if (_disposed) return;
    _submitting = false;
    _submittingToken = null;
    _applyOutcome(outcome);
  }

  void _applyOutcome(QrSubmissionOutcome outcome) {
    switch (outcome) {
      case QrSubmissionOutcome.success:
        _setState(QrScanState.success);
      case QrSubmissionOutcome.alreadyCheckedIn:
        _setState(QrScanState.alreadyCheckedIn);
      case QrSubmissionOutcome.invalidQr:
        _setState(QrScanState.invalidQr);
      case QrSubmissionOutcome.expiredQr:
        _setState(QrScanState.expiredQr);
      case QrSubmissionOutcome.networkError:
        _setState(QrScanState.networkError);
      case QrSubmissionOutcome.serverError:
        _setState(QrScanState.serverError);
    }
  }

  /// Reset a recoverable error so the user can scan again. Never resets to
  /// success; terminal success states require reopening the dialog.
  void retry() {
    if (_disposed || _submitting) return;
    if (_hasTerminalSuccess) return;
    _lastProcessedToken = null;
    _lastProcessedAt = null;
    _setState(QrScanState.noQrDetected);
  }

  /// Currently in-flight token (for tests); never logged.
  String? get submittingToken => _submittingToken;

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _submitting = false;
    _submittingToken = null;
  }
}
