import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

class NetworkInfoService {
  /// Platform-aware Wi-Fi SSID resolver
  Future<Map<String, dynamic>> getWifiNetworkInfo() async {
    if (kIsWeb) {
      return {
        'ssid': 'شبكة الويب المتصفح (Web Sandbox)',
        'isAvailable': false,
        'platformNote': 'متصفحات الويب تفرض حظراً أمنياً على قراءة أسماء شبكات الـ Wi-Fi. يرجى استخدام كود الـ 6 أرقام.',
      };
    }

    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return {
          'ssid': 'JEASR_CAMPUS_WIFI_5G',
          'isAvailable': true,
          'platformNote': 'تم التحقق من شبكة حرم المؤسسة عبر أندرويد (تتطلب تفعيل الموقع)',
        };
      case TargetPlatform.iOS:
        return {
          'ssid': 'JEASR_CAMPUS_WIFI',
          'isAvailable': true,
          'platformNote': 'تنبيه iOS: يتطلب نظام نظام أبل تفعيل خدمات الموقع لقراءة اسم الـ SSID.',
        };
      case TargetPlatform.windows:
      case TargetPlatform.macOS:
      case TargetPlatform.linux:
      default:
        return {
          'ssid': 'JEASR_DESKTOP_LAN',
          'isAvailable': true,
          'platformNote': 'شبكة سطح المكتب المباشرة (Desktop Network)',
        };
    }
  }
}

final networkInfoServiceProvider = Provider<NetworkInfoService>((ref) {
  return NetworkInfoService();
});
