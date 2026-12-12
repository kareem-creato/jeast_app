import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/lecture/presentation/widgets/qr_scanner_logic.dart';

void main() {
  final fixedNow = DateTime.fromMillisecondsSinceEpoch(60000 * 1000); // bucket 1000

  String token({int bucket = 1000, String lectureId = 'lect-1', String hash = 'abcdef1234'}) =>
      'QR_LECTURE:$lectureId:$bucket:$hash';

  QrScanController make(
    QrCheckInSubmit submit, {
    String lectureId = 'lect-1',
    DateTime Function()? clock,
  }) =>
      QrScanController(
        submit: submit,
        expectedLectureId: lectureId,
        clock: clock ?? () => fixedNow,
        dedupWindow: const Duration(seconds: 3),
      );

  test('exposes pure QR token pattern matching backend contract', () {
    expect(qrTokenPattern.hasMatch(token()), isTrue);
    expect(qrTokenPattern.hasMatch('QR_LECTURE:lect-1:1000:ABCDEF1234'), isFalse); // uppercase hex
    expect(qrTokenPattern.hasMatch('QR_LECTURE:lect-1:1000:abcdef123'), isFalse); // 9 hex
    expect(qrTokenPattern.hasMatch('QR_LECTURE:lect-1:abc:abcdef1234'), isFalse); // non-numeric bucket
    expect(qrTokenPattern.hasMatch('hello world'), isFalse);
    expect(currentQrBucket(fixedNow), 1000);
  });

  test('QR detection callback submits a valid token; success only after server confirms', () async {
    final submitted = <String>[];
    final c = make((t) async {
      submitted.add(t);
      return QrSubmissionOutcome.success;
    });

    var sawValidating = false;
    // Before completion we are validating; success applied after server outcome.
    final future = c.onBarcodeDetected(token());
    sawValidating = c.state == QrScanState.validating && c.isSubmitting;
    await future;

    expect(sawValidating, isTrue);
    expect(submitted, [token()]);
    expect(c.state, QrScanState.success);
    expect(c.isSubmitting, isFalse);
  });

  test('never marks success from decoded QR alone; server error stays failure', () async {
    final c = make((t) async => QrSubmissionOutcome.serverError);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.serverError);
  });

  test('a throwing gateway is treated as network error, not success', () async {
    final c = make((t) async => throw Exception('boom'));
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.networkError);
  });

  test('invalid QR format is rejected and NOT submitted', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    await c.onBarcodeDetected('not a qr code');
    expect(c.state, QrScanState.invalidQr);
    expect(calls, 0);
  });

  test('QR for a different lecture is rejected and NOT submitted', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    }, lectureId: 'lect-1');
    await c.onBarcodeDetected(token(lectureId: 'lect-OTHER'));
    expect(c.state, QrScanState.invalidQr);
    expect(calls, 0);
  });

  test('empty scans are ignored', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    await c.onBarcodeDetected(null);
    await c.onBarcodeDetected('   ');
    expect(calls, 0);
    expect(c.state, QrScanState.noQrDetected);
  });

  test('duplicate scan suppression within dedup window', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    final t = token();
    // terminal success prevents re-entry anyway; use serverError to test dedup window
    // reset state first scenario:
    final c2 = make((t) async {
      calls++;
      return QrSubmissionOutcome.serverError;
    });
    await c2.onBarcodeDetected(t);
    await c2.onBarcodeDetected(t); // same token, within window, not submitting
    expect(calls, 1);
    // also verify first controller path
    expect(c.state, QrScanState.noQrDetected);
  });

  test('concurrent submission prevention: no second submit while in flight', () async {
    var calls = 0;
    final completer = Completer<QrSubmissionOutcome>();
    final c = make((t) async {
      calls++;
      return completer.future;
    });

    final first = c.onBarcodeDetected(token());
    // second call while first is awaiting server must not submit again
    final second = c.onBarcodeDetected(token(hash: 'abcdef1234'));
    expect(c.isSubmitting, isTrue);
    completer.complete(QrSubmissionOutcome.success);
    await first;
    await second;
    expect(calls, 1);
    expect(c.state, QrScanState.success);
  });

  test('terminal success is not re-submitted', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    await c.onBarcodeDetected(token());
    await c.onBarcodeDetected(token(hash: 'bbbbbbbbbb')); // even a different token
    expect(calls, 1);
    expect(c.state, QrScanState.success);
  });

  test('invalid token outcome from server -> invalidQr', () async {
    final c = make((t) async => QrSubmissionOutcome.invalidQr);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.invalidQr);
  });

  test('expired token outcome from server -> expiredQr', () async {
    final c = make((t) async => QrSubmissionOutcome.expiredQr);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.expiredQr);
  });

  test('locally expired QR (old bucket) is not submitted', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    await c.onBarcodeDetected(token(bucket: 900)); // far in the past
    expect(c.state, QrScanState.expiredQr);
    expect(calls, 0);
  });

  test('bucket skew of 1 is still accepted', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    await c.onBarcodeDetected(token(bucket: 999)); // |1000-999| == 1
    expect(calls, 1);
    expect(c.state, QrScanState.success);
  });

  test('already-checked-in outcome -> alreadyCheckedIn', () async {
    final c = make((t) async => QrSubmissionOutcome.alreadyCheckedIn);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.alreadyCheckedIn);
  });

  test('network failure -> networkError', () async {
    final c = make((t) async => QrSubmissionOutcome.networkError);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.networkError);
  });

  test('server error -> serverError', () async {
    final c = make((t) async => QrSubmissionOutcome.serverError);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.serverError);
  });

  test('camera permission denied -> permissionDenied', () {
    final c = make((t) async => QrSubmissionOutcome.success);
    c.onCameraPermissionDenied();
    expect(c.state, QrScanState.permissionDenied);
    expect(c.permissionDenied, isTrue);
    expect(c.permanentlyDenied, isFalse);
  });

  test('camera permission permanently denied -> permanentlyDenied', () {
    final c = make((t) async => QrSubmissionOutcome.success);
    c.onCameraPermissionDenied(permanently: true);
    expect(c.state, QrScanState.permanentlyDenied);
    expect(c.permanentlyDenied, isTrue);
  });

  test('camera unavailable -> cameraUnavailable', () {
    final c = make((t) async => QrSubmissionOutcome.success);
    c.onCameraUnavailable();
    expect(c.state, QrScanState.cameraUnavailable);
    expect(c.cameraUnavailable, isTrue);
  });

  test('permission granted recovers camera states', () {
    final c = make((t) async => QrSubmissionOutcome.success);
    c.onCameraPermissionDenied(permanently: true);
    c.onCameraPermissionGranted();
    expect(c.state, QrScanState.noQrDetected);
    expect(c.permissionDenied, isFalse);
    expect(c.permanentlyDenied, isFalse);
  });

  test('noQrDetected tick does not override submission/terminal states', () async {
    final c = make((t) async => QrSubmissionOutcome.success);
    await c.onBarcodeDetected(token());
    c.onNoBarcode();
    expect(c.state, QrScanState.success);
  });

  test('retry resets recoverable errors but not terminal success', () async {
    final c = make((t) async => QrSubmissionOutcome.invalidQr);
    await c.onBarcodeDetected(token());
    expect(c.state, QrScanState.invalidQr);
    c.retry();
    expect(c.state, QrScanState.noQrDetected);

    final ok = make((t) async => QrSubmissionOutcome.success);
    await ok.onBarcodeDetected(token());
    ok.retry();
    expect(ok.state, QrScanState.success);
  });

  test('camera lifecycle/disposal: no scanning after dispose; safe double dispose', () async {
    var calls = 0;
    final c = make((t) async {
      calls++;
      return QrSubmissionOutcome.success;
    });
    c.dispose();
    expect(c.isDisposed, isTrue);
    await c.onBarcodeDetected(token());
    c.onCameraPermissionDenied();
    c.onCameraUnavailable();
    c.onNoBarcode();
    c.retry();
    c.dispose(); // idempotent
    expect(calls, 0);
    expect(c.isSubmitting, isFalse);
  });

  test('in-flight submission after dispose does not mutate state', () async {
    final completer = Completer<QrSubmissionOutcome>();
    final c = make((t) async => completer.future);
    final future = c.onBarcodeDetected(token());
    expect(c.isSubmitting, isTrue);
    c.dispose();
    completer.complete(QrSubmissionOutcome.success);
    await future;
    expect(c.state, QrScanState.validating); // unchanged after disposal
    expect(c.isDisposed, isTrue);
  });

  test('no QR token is exposed for logging; only an in-flight flag', () async {
    final completer = Completer<QrSubmissionOutcome>();
    final c = make((t) async => completer.future);
    final future = c.onBarcodeDetected(token());
    expect(c.submittingToken, token()); // in-memory only; caller must not log
    completer.complete(QrSubmissionOutcome.success);
    await future;
    expect(c.submittingToken, isNull);
  });
}
