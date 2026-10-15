import 'dart:async';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../domain/ai_assistant_model.dart';

class AiAssistantState {
  final List<ChatMessageModel> messages;
  final List<ChatSessionModel> sessions;
  final bool isStreaming;
  final String activeStreamingText;
  final String? activeSessionId;

  const AiAssistantState({
    required this.messages,
    required this.sessions,
    required this.isStreaming,
    required this.activeStreamingText,
    this.activeSessionId,
  });

  AiAssistantState copyWith({
    List<ChatMessageModel>? messages,
    List<ChatSessionModel>? sessions,
    bool? isStreaming,
    String? activeStreamingText,
    String? activeSessionId,
  }) {
    return AiAssistantState(
      messages: messages ?? this.messages,
      sessions: sessions ?? this.sessions,
      isStreaming: isStreaming ?? this.isStreaming,
      activeStreamingText: activeStreamingText ?? this.activeStreamingText,
      activeSessionId: activeSessionId ?? this.activeSessionId,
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
          isStreaming: false,
          activeStreamingText: '',
        )) {
    fetchSessions();
  }

  void initializeWithContext({String? docTitle, String? contextText, String? sourceChunkId}) {
    _selectedSourceChunkId = sourceChunkId;
    if (state.messages.isEmpty) {
      state = state.copyWith(messages: [
        ChatMessageModel(
          id: 'ai_init',
          sender: 'ai',
          text: sourceChunkId == null
              ? 'أهلاً بك في مساعد جسور. سأجيب بالاستناد إلى ملفات PDF المعتمدة لمؤسستك فقط.'
              : 'تم اختيار مقطع من ملف المؤسسة. اطرح سؤالك وسأطلب من الخادم التحقق من المصدر والإجابة منه.',
          timestamp: DateTime.now().toIso8601String(),
          modelCombo: 'Gemini 3.3',
        ),
      ]);
    }
  }

  Future<void> fetchSessions() async {
    try {
      final response = await _api.get('/ai-assistant/sessions') as List;
      state = state.copyWith(sessions: response.map((item) => ChatSessionModel.fromJson(Map<String, dynamic>.from(item as Map))).toList());
    } catch (_) {
      state = state.copyWith(sessions: []);
    }
  }

  Future<void> askQuestionStream(String question, {String? docTitle, String? contextText, String? sourceChunkId}) async {
    if (question.trim().isEmpty) return;

    final userMsg = ChatMessageModel(
      id: 'msg_${DateTime.now().millisecondsSinceEpoch}',
      sender: 'user',
      text: question,
      timestamp: DateTime.now().toIso8601String(),
    );

    state = state.copyWith(
      messages: [...state.messages, userMsg],
      isStreaming: true,
      activeStreamingText: '',
    );

    try {
      final response = await _api.post('/ai-assistant/chat', body: {
        'question': question,
        if (state.activeSessionId != null) 'sessionId': state.activeSessionId,
        if ((sourceChunkId ?? _selectedSourceChunkId) != null) 'sourceChunkId': sourceChunkId ?? _selectedSourceChunkId,
      }) as Map;
      final answer = response['answer']?.toString() ?? '';
      final words = answer.split(' ');
      String accumulated = '';
      for (int i = 0; i < words.length; i++) {
        await Future.delayed(const Duration(milliseconds: 15));
        accumulated += '${i == 0 ? '' : ' '}${words[i]}';
        state = state.copyWith(activeStreamingText: accumulated);
      }
      final aiMsg = ChatMessageModel(
      id: 'ai_${DateTime.now().millisecondsSinceEpoch}',
      sender: 'ai',
      text: answer,
      timestamp: DateTime.now().toIso8601String(),
      modelCombo: response['modelCombo']?.toString() ?? 'مصادر المؤسسة المعتمدة',
      isRefused: response['refused'] == true,
      docTitle: response['docTitle']?.toString(),
      );

    state = state.copyWith(
      messages: [...state.messages, aiMsg],
      isStreaming: false,
      activeStreamingText: '',
      activeSessionId: response['sessionId']?.toString(),
      );
    } catch (error) {
      final errorMsg = ChatMessageModel(id: 'err_${DateTime.now().millisecondsSinceEpoch}', sender: 'ai',
        text: 'تعذر إكمال الطلب إلى الخادم: $error', timestamp: DateTime.now().toIso8601String(), isRefused: true);
      state = state.copyWith(messages: [...state.messages, errorMsg], isStreaming: false, activeStreamingText: '');
    }
  }
}

final aiAssistantProvider = StateNotifierProvider<AiAssistantNotifier, AiAssistantState>((ref) {
  return AiAssistantNotifier(ref.watch(apiClientProvider));
});
