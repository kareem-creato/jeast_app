import 'package:http/http.dart' as http;

/// Web and other non-dart:io targets use the platform client provided by
/// package:http; request-level timeouts still apply in ApiClient.
http.Client createJeasrHttpClient(Duration connectionTimeout) => http.Client();
