import 'package:mobile/core/network/api_client.dart';

String registrationErrorMessage(Object error) {
  if (error is ApiException) {
    if (error.statusCode == 429) {
      return 'تم إيقاف المحاولات مؤقتاً. انتظر 15 دقيقة ثم حاول مجدداً.';
    }
    return sanitizeApiText(error.message);
  }
  return 'تعذر إكمال التسجيل أو التحقق من البريد. حاول مجدداً.';
}

final RegExp _accountCodePattern = RegExp(
  r'^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{10}$',
);
final RegExp _passwordPattern = RegExp(
  r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$',
);
const Set<String> _commonWeakPasswords = {
  '123456',
  '12345678',
  'password123!',
  'qwerty12345!',
};

bool isValidAccountCode(String value) {
  if (!_accountCodePattern.hasMatch(value)) return false;
  return value.replaceAll(RegExp(r'[^A-Za-z]'), '').length == 5 &&
      value.replaceAll(RegExp(r'[^0-9]'), '').length == 5;
}

bool isStrongAccountPassword(String value) =>
    _passwordPattern.hasMatch(value) &&
    !_commonWeakPasswords.contains(value.toLowerCase());

String authErrorMessage(Object error, {bool changingPassword = false}) {
  if (error is ApiException) {
    if (error.statusCode == 429) {
      return 'تم إيقاف المحاولات مؤقتاً. انتظر 15 دقيقة ثم حاول مجدداً.';
    }
    if (error.statusCode == 401) {
      if (changingPassword) return 'كلمة المرور الحالية غير صحيحة.';
      return 'تعذر تسجيل الدخول. تحقق من البيانات؛ وإذا أُوقفت المحاولات مؤقتاً فانتظر 15 دقيقة.';
    }
    if (changingPassword && error.statusCode == 400) return error.message;
  }
  return changingPassword
      ? 'تعذر تغيير كلمة المرور. حاول مرة أخرى.'
      : 'تعذر تسجيل الدخول الآن. تحقق من الاتصال وحاول مرة أخرى.';
}
