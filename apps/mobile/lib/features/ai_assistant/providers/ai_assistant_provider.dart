import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../domain/ai_assistant_model.dart';

const String aiUnavailableMessage =
    'المساعد الذكي غير متاح حالياً. الإحصاءات الرسمية من قاعدة البيانات معروضة أدناه، '
    'ويمكنك المحاولة لاحقاً.';

class AiAssistantState {
  final List<ChatMessageModel> messages;
  final List<ChatSessionModel> sessions;
  /// True only while one ordinary request/response call is in flight.
  /// There is no SSE or token-by-token delivery in this client.
  final bool isAwaitingAnswer;
  final String? activeSessionId;
  final bool isBackendAvailable;

  const AiAssistantState({
    required this.messages,
    required this.sessions,
    required this.isAwaitingAnswer,
    this.activeSessionId,
    this.isBackendAvailable = true,
  });

  AiAssistantState copyWith({
    List<ChatMessageModel>? messages,
    List<ChatSessionModel>? sessions,
    bool? isAwaitingAnswer,
    String? activeSessionId,
    bool? isBackendAvailable,
  }) {
    return AiAssistantState(
      messages: messages ?? this.messages,
      sessions: sessions ?? this.sessions,
      isAwaitingAnswer: isAwaitingAnswer ?? this.isAwaitingAnswer,
      activeSessionId: activeSessionId ?? this.activeSessionId,
      isBackendAvailable: isBackendAvailable ?? this.isBackendAvailable,
    );
  }
}

class AiAssistantNotifier extends StateNotifier<AiAssistantState> {
  final ApiClient _api;
  String? _selectedSourceChunkId;

  AiAssistantNotifier(this._api)
      : super(const AiAssistantState(
          messages: [],
          sessions: [],
          isAwaitingAnswer: false,
        )) {
    fetchSessions();
  }

  void initializeWithContext({
    String? docTitle,
    String? contextText,
    String? sourceChunkId,
  }) {
    _selectedSourceChunkId = sourceChunkId;
    if (state.messages.isEmpty) {
      state = state.copyWith(
        messages: [
          ChatMessageModel(
            id: 'ai_init',
            sender: 'ai',
            text: sourceChunkId == null
                ? 'أهلاً بك في مساعد جسر. سأجيب بالاستناد إلى ملفات PDF المعتمدة لمؤسستك فقط.'
                : 'تم اختيار مقطع من ملف المؤسسة. اطرح سؤالك وسأطلب من الخادم التحقق من المصدر والإجابة منه.',
            timestamp: DateTime.now().toIso8601String(),
          ),
        ],
      );
    }
  }

  Future<void> fetchSessions() async {
    try {
      final response = await _api.get('/ai-assistant/sessions') as List;
      state = state.copyWith(
        sessions: response
            .map(
              (item) => ChatSessionModel.fromJson(
                Map<String, dynamic>.from(item as Map),
              ),
            )
            .toList(),
      );
    } catch (_) {
      state = state.copyWith(sessions: []);
    }
  }

  /// Flutter never calls an AI gateway directly. Every answer comes from the
  /// protected NestJS endpoint, which is the only component that knows the
  /// configured model identifier. This is a single non-streaming request; no
  /// client-side word-by-word simulation or SSE endpoint is involved.
  Future<void> askQuestion(
    String question, {
    String? docTitle,
    String? contextText,
    String? sourceChunkId,
  }) async {
    if (question.trim().isEmpty) return;

    final userMsg = ChatMessageModel(
      id: 'msg_${DateTime.now().millisecondsSinceEpoch}',
      sender: 'user',
      text: question,
      timestamp: DateTime.now().toIso8601String(),
    );

    state = state.copyWith(
      messages: [...state.messages, userMsg],
      isAwaitingAnswer: true,
    );

    final resolvedDocTitle = docTitle?.trim();
    final resolvedContextText = contextText?.trim();

    try {
      final response = await _api.post('/ai-assistant/chat', body: {
        'question': question,
        if (state.activeSessionId != null) 'sessionId': state.activeSessionId,
        if ((sourceChunkId ?? _selectedSourceChunkId) != null)
          'sourceChunkId': sourceChunkId ?? _selectedSourceChunkId,
        if (resolvedDocTitle != null && resolvedDocTitle.isNotEmpty)
          'docTitle': resolvedDocTitle,
        if (resolvedContextText != null && resolvedContextText.isNotEmpty)
          'contextText': resolvedContextText,
      }) as Map;

      // The backend may return authoritative database statistics with
      // isAvailable:false instead of throwing. Never fabricate an answer and
      // never call a fallback model from the client.
      if (response['isAvailable'] == false) {
        final unavailable = ChatMessageModel(
          id: 'ai_unavailable_${DateTime.now().millisecondsSinceEpoch}',
          sender: 'ai',
          text: aiUnavailableMessage,
          timestamp: DateTime.now().toIso8601String(),
          isRefused: true,
        );
        state = state.copyWith(
          messages: [...state.messages, unavailable],
          isAwaitingAnswer: false,
          isBackendAvailable: false,
        );
        return;
      }

      final answer = response['answer']?.toString() ?? '';
      final aiMsg = ChatMessageModel(
        id: 'ai_${DateTime.now().millisecondsSinceEpoch}',
        sender: 'ai',
        text: answer,
        timestamp: DateTime.now().toIso8601String(),
        modelCombo: response['modelCombo']?.toString(),
        isRefused: response['refused'] == true,
        docTitle: response['docTitle']?.toString(),
      );

      state = state.copyWith(
        messages: [...state.messages, aiMsg],
        isAwaitingAnswer: false,
        activeSessionId: response['sessionId']?.toString(),
        isBackendAvailable: true,
      );
    } on ApiException catch (error) {
      final unavailable = error.statusCode == 503;
      final errorMsg = ChatMessageModel(
        id: 'err_${DateTime.now().millisecondsSinceEpoch}',
        sender: 'ai',
        text: unavailable ? aiUnavailableMessage : sanitizeApiError(error),
        timestamp: DateTime.now().toIso8601String(),
        isRefused: true,
      );
      state = state.copyWith(
        messages: [...state.messages, errorMsg],
        isAwaitingAnswer: false,
        isBackendAvailable: !unavailable,
      );
    } catch (error) {
      final errorMsg = ChatMessageModel(
        id: 'err_${DateTime.now().millisecondsSinceEpoch}',
        sender: 'ai',
        text: sanitizeApiError(error),
        timestamp: DateTime.now().toIso8601String(),
        isRefused: true,
      );
      state = state.copyWith(
        messages: [...state.messages, errorMsg],
        isAwaitingAnswer: false,
      );
    }
  }
}

final aiAssistantProvider =
    StateNotifierProvider<AiAssistantNotifier, AiAssistantState>((ref) {
  return AiAssistantNotifier(ref.watch(apiClientProvider));
});
