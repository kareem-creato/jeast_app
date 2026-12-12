import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/network/api_client.dart';
import 'package:mobile/core/storage/secure_storage_service.dart';
import 'package:mobile/features/ai_assistant/presentation/ai_assistant_screen.dart';
import 'package:mobile/features/knowledge_base/presentation/student_knowledge_search_screen.dart';

class _TestStorage extends SecureStorageService {}

class _KnowledgeApi extends ApiClient {
  _KnowledgeApi() : super(_TestStorage());
  Map<String, dynamic>? submittedQuestion;
  Map<String, dynamic>? studentSearchBody;
  Map<String, dynamic>? facultySearchBody;

  @override
  Future<dynamic> get(String path, {bool requiresAuth = true, Map<String, String>? queryParams}) async {
    if (path == '/ai-assistant/sessions') return [];
    if (path == '/knowledge-base/documents') return [];
    return [];
  }

  @override
  Future<dynamic> post(String path, {dynamic body, bool requiresAuth = true}) async {
    if (path == '/knowledge-base/student-search') {
      studentSearchBody = Map<String, dynamic>.from(body as Map);
      return {
        'page': 1,
        'pageSize': 10,
        'results': [
          {
            'documentId': 'document-1',
            'title': 'لائحة الدراسة والتقييم الأكاديمي 2026',
            'course': 'القانون الأكاديمي',
            'matches': [
              {
                'chunkId': 'chunk-1',
                'page': 3,
                'excerpt': 'يشترط حضور 75% من المحاضرات حسب اللائحة الأكاديمية.',
                'highlights': [],
                'score': 0.95,
              },
            ],
          },
        ],
      };
    }
    if (path == '/knowledge-base/search') {
      facultySearchBody = Map<String, dynamic>.from(body as Map);
      return {
        'results': [
          {
            'chunkId': 'chunk-1',
            'documentId': 'document-1',
            'documentTitle': 'لائحة الدراسة والتقييم الأكاديمي 2026',
            'fileName': 'regulations.pdf',
            'fileType': 'PDF',
            'chunkIndex': 2,
            'similarityScore': 95,
            'content': 'يشترط حضور 75% من المحاضرات حسب اللائحة الأكاديمية.',
          },
        ],
      };
    }
    if (path == '/ai-assistant/chat') {
      submittedQuestion = Map<String, dynamic>.from(body as Map);
      return {
        'sessionId': 'session-1',
        'answer': 'النسبة المطلوبة 75%. المصادر المعتمدة: [1] لائحة الدراسة والتقييم الأكاديمي 2026، المقطع 3',
        'refused': false,
        'modelCombo': 'مصادر المؤسسة المعتمدة',
      };
    }
    throw StateError('Unexpected API path: $path');
  }
}

void main() {
  testWidgets('search opens chat with a server-validated source and sends question to backend', (tester) async {
    tester.view.physicalSize = const Size(1440, 1200);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    final api = _KnowledgeApi();
    final router = GoRouter(
      initialLocation: '/dashboard',
      routes: [
        GoRoute(path: '/dashboard', builder: (context, state) => Scaffold(
          body: Builder(builder: (context) => ElevatedButton(
            onPressed: () => context.go('/knowledge-base'), child: const Text('منصة البحث'))))),
        GoRoute(path: '/knowledge-base', builder: (context, state) => const StudentKnowledgeSearchScreen()),
        GoRoute(path: '/ai-assistant', builder: (context, state) => AiAssistantScreen(
          initialSourceChunkId: state.uri.queryParameters['sourceChunkId'],
          initialDocTitle: state.uri.queryParameters['docTitle'],
          initialContextText: state.uri.queryParameters['contextText'],
          initialQuestion: state.uri.queryParameters['question'],
        )),
      ],
    );

    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(api)],
      child: MaterialApp.router(routerConfig: router),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('منصة البحث'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, 'شروط الحضور');
    await tester.tap(find.text('بحث'));
    await tester.pumpAndSettle();
    expect(api.studentSearchBody, isNotNull);
    expect(api.studentSearchBody!['query'], isNotEmpty);
    expect(api.studentSearchBody!.containsKey('institutionId'), isFalse);
    expect(api.studentSearchBody!.keys,
        unorderedEquals(['query', 'page', 'pageSize']));
    expect(find.textContaining('تطابق كلمات'), findsOneWidget);

    await tester.tap(find.textContaining('ناقشني في النتيجة دي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('تم اختيار مقطع من ملف المؤسسة'), findsOneWidget);
    expect(find.byType(TextField).last, findsOneWidget);

    await tester.enterText(find.byType(TextField).last, 'ما نسبة الحضور المطلوبة؟');
    await tester.tap(find.byIcon(Icons.send_rounded));
    await tester.pumpAndSettle();
    expect(api.submittedQuestion?['question'], 'ما نسبة الحضور المطلوبة؟');
    expect(api.submittedQuestion?['sourceChunkId'], 'chunk-1');
    expect(api.submittedQuestion?['docTitle'],
        'لائحة الدراسة والتقييم الأكاديمي 2026');
    expect(api.submittedQuestion?['contextText'],
        'يشترط حضور 75% من المحاضرات حسب اللائحة الأكاديمية.');
    expect(find.textContaining('المصادر المعتمدة: [1]'), findsOneWidget);
    expect(find.textContaining('لائحة الدراسة والتقييم الأكاديمي'), findsOneWidget);
  });

  testWidgets('faculty scope uses the privileged institution-wide search route', (tester) async {
    final api = _KnowledgeApi();
    await tester.pumpWidget(ProviderScope(
      overrides: [apiClientProvider.overrideWithValue(api)],
      child: const MaterialApp(
        home: StudentKnowledgeSearchScreen(facultyScope: true),
      ),
    ));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField).first, 'شروط الحضور');
    await tester.tap(find.text('بحث'));
    await tester.pumpAndSettle();

    expect(api.facultySearchBody, isNotNull);
    expect(api.facultySearchBody!['query'], 'شروط الحضور');
    expect(api.studentSearchBody, isNull);
    expect(find.textContaining('تطابق كلمات'), findsOneWidget);
  });
}
