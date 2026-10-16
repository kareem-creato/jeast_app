import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/network/api_client.dart';

void main() {
  tearDown(() {
    debugDefaultTargetPlatformOverride = null;
  });

  test('Android emulator uses the host loopback bridge for the backend', () {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;

    expect(ApiClient.baseUrl, 'http://10.0.2.2:3000');
  });

  test('desktop uses loopback for a backend running on the same machine', () {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;

    expect(ApiClient.baseUrl, 'http://127.0.0.1:3000');
  });
}
