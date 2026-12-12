import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http/io_client.dart' as http_io;

/// Native clients get an explicit TCP connection timeout in addition to the
/// request-level timeout applied by ApiClient.
http.Client createJeasrHttpClient(Duration connectionTimeout) {
  return http_io.IOClient(
    HttpClient()..connectionTimeout = connectionTimeout,
  );
}
