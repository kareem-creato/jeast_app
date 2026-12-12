import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

class NetworkInfoService {
  /// Returns Wi-Fi metadata only when a platform channel actually supplies it.
  ///
  /// Browsers and most mobile/desktop APIs no longer expose a reliable SSID to
  /// apps. Returning a hardcoded campus SSID would let the client claim a
  /// network verification it never performed. `isAvailable: false` means the
  /// backend must not treat any client-supplied SSID as proof of presence.
  Future<Map<String, dynamic>> getWifiNetworkInfo() async {
    return {
      'ssid': '',
      'isAvailable': false,
      'platformNote': kIsWeb
          ? 'متصفحات الويب لا تسمح بقراءة اسم شبكة Wi-Fi.'
          : 'لا يمكن التحقق من اسم الشبكة من التطبيق؛ تُرسل القيمة كبيانات غير موثوقة فقط.',
    };
  }
}

final networkInfoServiceProvider = Provider<NetworkInfoService>((ref) {
  return NetworkInfoService();
});
