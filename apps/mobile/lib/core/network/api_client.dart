import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import '../storage/secure_storage_service.dart';

class ApiException implements Exception {
  final String message;
  final int statusCode;

  ApiException(this.message, {this.statusCode = 500});

  @override
  String toString() => message;
}

class ApiClient {
  final SecureStorageService _storage;
  final http.Client _client;
  VoidCallback? onSessionExpired;
  static String get baseUrl {
    const configured = String.fromEnvironment('JEASR_API_BASE_URL');
    if (configured.isNotEmpty) return configured;
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000';
    }
    return 'http://127.0.0.1:3000';
  }

  ApiClient(this._storage, {http.Client? client})
    : _client = client ?? http.Client();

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
    } catch (_) {
      decoded = response.body;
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
      final msg = decoded is Map && decoded['message'] != null
          ? decoded['message'].toString()
          : 'بيانات الدخول غير صحيحة';
      throw ApiException(msg, statusCode: 401);
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return decoded;
    }

    String message = 'حدث خطأ في الاتصال بالخادم (${response.statusCode})';
    if (decoded is Map && decoded['message'] != null) {
      final serverMsg = decoded['message'];
      if (serverMsg is List) {
        message = serverMsg.join('\n');
      } else {
        message = serverMsg.toString();
      }
    }

    throw ApiException(message, statusCode: response.statusCode);
  }

  Future<dynamic> get(
    String path, {
    bool requiresAuth = true,
    Map<String, String>? queryParams,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = Uri.parse(
        '$baseUrl$path',
      ).replace(queryParameters: queryParams);
      final response = await _client.get(uri, headers: headers);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on SocketException catch (_) {
      throw ApiException(
        'تعذر الاتصال بخادم Backend على ($baseUrl). يرجى التأكد من تشغيل الخادم.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException('خطأ في شبكة الاتصال: ${e.message}', statusCode: 503);
    }
  }

  Future<dynamic> post(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = Uri.parse('$baseUrl$path');
      final response = await _client.post(
        uri,
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      );
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on SocketException catch (_) {
      throw ApiException(
        'تعذر الاتصال بخادم Backend على ($baseUrl). يرجى التأكد من تشغيل الخادم.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException('خطأ في شبكة الاتصال: ${e.message}', statusCode: 503);
    }
  }

  Future<dynamic> put(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = Uri.parse('$baseUrl$path');
      final response = await _client.put(
        uri,
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      );
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on SocketException catch (_) {
      throw ApiException(
        'تعذر الاتصال بخادم Backend على ($baseUrl). يرجى التأكد من تشغيل الخادم.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException('خطأ في شبكة الاتصال: ${e.message}', statusCode: 503);
    }
  }

  Future<dynamic> patch(
    String path, {
    dynamic body,
    bool requiresAuth = true,
  }) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = Uri.parse('$baseUrl$path');
      final response = await _client.patch(
        uri,
        headers: headers,
        body: body != null ? jsonEncode(body) : null,
      );
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on SocketException catch (_) {
      throw ApiException(
        'تعذر الاتصال بخادم Backend على ($baseUrl). يرجى التأكد من تشغيل الخادم.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException('خطأ في شبكة الاتصال: ${e.message}', statusCode: 503);
    }
  }

  Future<dynamic> delete(String path, {bool requiresAuth = true}) async {
    try {
      final headers = await _getHeaders(requiresAuth: requiresAuth);
      final uri = Uri.parse('$baseUrl$path');
      final response = await _client.delete(uri, headers: headers);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on SocketException catch (_) {
      throw ApiException(
        'تعذر الاتصال بخادم Backend على ($baseUrl). يرجى التأكد من تشغيل الخادم.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException('خطأ في شبكة الاتصال: ${e.message}', statusCode: 503);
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
      final uri = Uri.parse('$baseUrl$path');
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

      final streamedResponse = await _client.send(request);
      final response = await http.Response.fromStream(streamedResponse);
      return _processResponse(response, path: path, requiresAuth: requiresAuth);
    } on SocketException catch (_) {
      throw ApiException(
        'تعذر الاتصال بخادم Backend على ($baseUrl). يرجى التأكد من تشغيل الخادم.',
        statusCode: 503,
      );
    } on http.ClientException catch (e) {
      throw ApiException('خطأ في شبكة الاتصال: ${e.message}', statusCode: 503);
    }
  }
}

final apiClientProvider = Provider<ApiClient>((ref) {
  final storage = ref.watch(secureStorageProvider);
  return ApiClient(storage);
});
