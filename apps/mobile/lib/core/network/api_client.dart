import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'http_client_stub.dart'
    if (dart.library.io) 'http_client_io.dart';
import '../storage/secure_storage_service.dart';

class ApiException implements Exception {
  final String message;
  final int statusCode;

  const ApiException(this.message, {this.statusCode = 500});

  @override
  String toString() => message;
}

const Duration jeasrConnectTimeout = Duration(seconds: 15);
const Duration jeasrSendTimeout = Duration(seconds: 30);
const Duration jeasrReceiveTimeout = Duration(seconds: 30);

/// Removes tokens, stack frames and raw URLs before any backend text reaches UI.
String sanitizeApiText(Object? value) {
  if (value == null) return '';
  var text = value.toString().replaceAll('\r', ' ').replaceAll('\n', ' ');
  text = text.replaceAll(
    RegExp(r'Bearer\s+[A-Za-z0-9._\-]+', caseSensitive: false),
    'Bearer [مخفي]',
  );
  text = text.replaceAll(
    RegExp(
      r'(token|apikey|api_key|secret|password|authorization)\s*[=:]\s*\S+',
      caseSensitive: false,
    ),
    '[بيانات حساسة مخفية]',
  );
  text = text.replaceAll(
    RegExp(r'sk-[A-Za-z0-9_\-]+'),
    '[مفتاح مخفي]',
  );
  text = text.replaceAll(
    RegExp(r'https?://\S+', caseSensitive: false),
    '[رابط مخفي]',
  );
  if (text.length > 240) {
    text = '${text.substring(0, 240)}…';
  }
  return text;
}

String sanitizeApiError(
  Object error, {
  String fallback = 'تعذر إكمال الطلب. حاول مجدداً.',
}) {
  if (error is ApiException) {
    return error.message.isEmpty ? fallback : sanitizeApiText(error.message);
  }
  if (error is TimeoutException) {
    return 'انتهت مهلة الاتصال بالخادم. حاول مجدداً.';
  }
  if (error is SocketException) {
    return 'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.';
  }
  if (error is http.ClientException) {
    final message = sanitizeApiText(error.message);
    return message.isEmpty ? fallback : message;
  }
  final text = sanitizeApiText(error);
  if (text.isEmpty || text.length > 160 || text.contains('Stack')) {
    return fallback;
  }
  return text;
}

class ApiClient {
  final SecureStorageService _storage;
  final http.Client _client;
  final Duration connectTimeout;
  final Duration sendTimeout;
  final Duration receiveTimeout;
  VoidCallback? onSessionExpired;

  static String _normalizeBase(Uri uri) {
    final path = uri.path.replaceFirst(RegExp(r'/$'), '');
    return '${uri.scheme}://${uri.authority}$path';
  }

  static String get baseUrl {
    const configured = String.fromEnvironment('JEASR_API_BASE_URL');
    if (configured.isNotEmpty) {
      final uri = Uri.tryParse(configured);
      final validScheme =
          uri != null &&
          (uri.scheme.toLowerCase() == 'https' ||
              uri.scheme.toLowerCase() == 'http');
      if (uri == null ||
          !validScheme ||
          uri.host.isEmpty ||
          uri.userInfo.isNotEmpty ||
          uri.query.isNotEmpty ||
          uri.fragment.isNotEmpty) {
        throw ApiException(
          'JEASR_API_BASE_URL يجب أن يكون رابط API صالحاً بدون بيانات اعتماد أو استعلام.',
          statusCode: 400,
        );
      }
      if (kReleaseMode && uri.scheme.toLowerCase() != 'https') {
        throw ApiException(
          'JEASR_API_BASE_URL في الإصدار النهائي يجب أن يكون رابط HTTPS صالحاً.',
          statusCode: 400,
        );
      }
      return _normalizeBase(uri);
    }
    if (kReleaseMode) {
      throw ApiException(
        'يجب ضبط JEASR_API_BASE_URL برابط HTTPS قبل بناء الإصدار النهائي.',
        statusCode: 400,
      );
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000';
    }
    return 'http://127.0.0.1:3000';
  }

  static http.Client _createDefaultClient(Duration timeout) {
    return createJeasrHttpClient(timeout);
  }

  ApiClient(
    this._storage, {
    http.Client? client,
    this.connectTimeout = jeasrConnectTimeout,
    this.sendTimeout = jeasrSendTimeout,
    this.receiveTimeout = jeasrReceiveTimeout,
  }) : _client = client ?? _createDefaultClient(connectTimeout);

  Uri _resolveEndpoint(
    String path, {
    Map<String, String>? queryParams,
  }) {
    if (path.isEmpty ||
        !path.startsWith('/') ||
        path.startsWith('//') ||
        path.contains('://') ||
        path.contains('?') ||
        path.contains('#') ||
        path.split('/').contains('..')) {
      throw ApiException('مسار API غير صالح.', statusCode: 400);
    }
    final base = Uri.parse(baseUrl);
    final normalizedBase = base.path.replaceFirst(RegExp(r'/$'), '');
    final uri = Uri.parse('${base.origin}$normalizedBase$path');
    if (uri.scheme != base.scheme ||
        uri.host != base.host ||
        uri.port != base.port ||
        uri.userInfo.isNotEmpty) {
      throw ApiException('مسار API خارج نطاق الخادم المصرح به.', statusCode: 400);
    }
    return uri.replace(queryParameters: queryParams);
  }

  Future<Map<String, String>> _getHeaders({bool requiresAuth = true}) async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };

    if (requiresAuth) {
      final token = await _storage.getAuthToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }

    return headers;
  }

  dynamic _processResponse(
    http.Response response, {
    required String path,
    required bool requiresAuth,
  }) {
    dynamic decoded;
    try {
      decoded = jsonDecode(utf8.decode(response.bodyBytes));
    } on FormatException {
      throw ApiException(
        'استجابة غير صالحة من الخادم. حاول مجدداً.',
        statusCode: 502,
      );
    }

    if (response.statusCode == 401) {
      if (requiresAuth && path != '/auth/change-password') {
        unawaited(_storage.clearSession());
        onSessionExpired?.call();
        throw ApiException(
          'انتهت الجلسة. سجّل الدخول مجدداً للمتابعة.',
          statusCode: 401,
        );
      }
      throw ApiException('بيانات الدخول غير صحيحة', statusCode: 401);
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return decoded;
    }

    String message = 'حدث خطأ في الاتصال بالخادم (${response.statusCode})';
    if (decoded is Map && decoded['message'] != null) {
      final serverMsg = decoded['message'];
      if (serverMsg is List) {
        message = serverMsg.join('، ');
      } else {
        message = serverMsg.toString();
      }
    }
    if (response.statusCode == 503) {
      message = 'الخدمة غير متاحة حالياً. حاول مجدداً لاحقاً.';
    }

    throw ApiException(
      sanitizeApiText(message).isEmpty ? message : sanitizeApiText(message),
      statusCode: response.statusCode,
    );
  }

  Future<dynamic> get(
    String path, {
    bool requiresAuth = true,
    Map<String, String>? queryParams,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = _resolveEndpoint(path, queryParams: queryParams);
      final response = await _client
          .get(uri, headers: headers)
          .timeout(connectTimeout + receiveTimeout);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on TimeoutException {
      throw ApiException(
        'انتهت مهلة الاتصال بالخادم. حاول مجدداً.',
        statusCode: 504,
      );
    } on SocketException {
      throw ApiException(
        'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException(sanitizeApiError(e), statusCode: 503);
    }
  }

  Future<dynamic> post(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = _resolveEndpoint(path);
      final response = await _client
          .post(
            uri,
            headers: headers,
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(connectTimeout + sendTimeout + receiveTimeout);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on TimeoutException {
      throw ApiException(
        'انتهت مهلة الاتصال بالخادم. حاول مجدداً.',
        statusCode: 504,
      );
    } on SocketException {
      throw ApiException(
        'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException(sanitizeApiError(e), statusCode: 503);
    }
  }

  Future<dynamic> put(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = _resolveEndpoint(path);
      final response = await _client
          .put(
            uri,
            headers: headers,
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(connectTimeout + sendTimeout + receiveTimeout);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on TimeoutException {
      throw ApiException(
        'انتهت مهلة الاتصال بالخادم. حاول مجدداً.',
        statusCode: 504,
      );
    } on SocketException {
      throw ApiException(
        'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException(sanitizeApiError(e), statusCode: 503);
    }
  }

  Future<dynamic> patch(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = _resolveEndpoint(path);
      final response = await _client
          .patch(
            uri,
            headers: headers,
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(connectTimeout + sendTimeout + receiveTimeout);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on TimeoutException {
      throw ApiException(
        'انتهت مهلة الاتصال بالخادم. حاول مجدداً.',
        statusCode: 504,
      );
    } on SocketException {
      throw ApiException(
        'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException(sanitizeApiError(e), statusCode: 503);
    }
  }

  Future<dynamic> delete(String path, {bool requiresAuth = true}) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = _resolveEndpoint(path);
      final response = await _client
          .delete(uri, headers: headers)
          .timeout(connectTimeout + receiveTimeout);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on TimeoutException {
      throw ApiException(
        'انتهت مهلة الاتصال بالخادم. حاول مجدداً.',
        statusCode: 504,
      );
    } on SocketException {
      throw ApiException(
        'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException(sanitizeApiError(e), statusCode: 503);
    }
  }

  Future<dynamic> postMultipartBytes(
    String path, {
    required List<int> bytes,
    required String filename,
    String fieldName = 'file',
    Map<String, String> fields = const {},
    bool requiresAuth = true,
  }) async {
    try {
      final uri = _resolveEndpoint(path);
      final request = http.MultipartRequest('POST', uri);
      request.fields.addAll(fields);

      if (requiresAuth) {
        final token = await _storage.getAuthToken();
        if (token != null && token.isNotEmpty) {
          request.headers['Authorization'] = 'Bearer $token';
        }
      }

      final multipartFile = http.MultipartFile.fromBytes(
        fieldName,
        bytes,
        filename: filename,
      );
      request.files.add(multipartFile);

      final streamedResponse = await _client
          .send(request)
          .timeout(connectTimeout + sendTimeout);
      final response = await http.Response.fromStream(
        streamedResponse,
      ).timeout(receiveTimeout);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on TimeoutException {
      throw ApiException(
        'انتهت مهلة الاتصال بالخادم. حاول مجدداً.',
        statusCode: 504,
      );
    } on SocketException {
      throw ApiException(
        'تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException(sanitizeApiError(e), statusCode: 503);
    }
  }
}

final apiClientProvider = Provider<ApiClient>((ref) {
  final storage = ref.watch(secureStorageProvider);
  return ApiClient(storage);
});
