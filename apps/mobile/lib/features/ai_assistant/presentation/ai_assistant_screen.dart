import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_theme.dart';
import '../providers/ai_assistant_provider.dart';

class AiAssistantScreen extends ConsumerStatefulWidget {
  final String? initialContextText;
  final String? initialDocTitle;
  final String? initialSourceChunkId;
  final String? initialQuestion;

  const AiAssistantScreen({
    super.key,
    this.initialContextText,
    this.initialDocTitle,
    this.initialSourceChunkId,
    this.initialQuestion,
  });

  @override
  ConsumerState<AiAssistantScreen> createState() => _AiAssistantScreenState();
}

class _AiAssistantScreenState extends ConsumerState<AiAssistantScreen> {
  final _messageController = TextEditingController();
  final ScrollController _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    _messageController.text = widget.initialQuestion ?? '';
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(aiAssistantProvider.notifier).initializeWithContext(
            docTitle: widget.initialDocTitle,
            contextText: widget.initialContextText,
            sourceChunkId: widget.initialSourceChunkId,
          );
    });
  }

  @override
  void dispose() {
    _messageController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _sendMessage() {
    final text = _messageController.text.trim();
    if (text.isEmpty) return;

    ref.read(aiAssistantProvider.notifier).askQuestionStream(
          text,
          docTitle: widget.initialDocTitle,
          contextText: widget.initialContextText,
          sourceChunkId: widget.initialSourceChunkId,
        );

    _messageController.clear();
    _scrollToBottom();
  }

  void _scrollToBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scrollController.hasClients) {
        _scrollController.animateTo(
          _scrollController.position.maxScrollExtent,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final aiState = ref.watch(aiAssistantProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('المساعد الذكي (OmniRoute Gateway AI)'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => context.go('/dashboard'),
        ),
        actions: [
          Builder(
            builder: (ctx) => IconButton(
              tooltip: 'سجل الجلسات السابقة',
              icon: const Icon(Icons.history_rounded, color: Colors.white),
              onPressed: () => Scaffold.of(ctx).openEndDrawer(),
            ),
          ),
        ],
      ),
      endDrawer: Drawer(
        child: SafeArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                color: AppTheme.primaryTeal,
                width: double.infinity,
                child: const Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(Icons.psychology_rounded, size: 40, color: Colors.white),
                    SizedBox(height: 10),
                    Text(
                      'سجل جلسات المحادثة',
                      style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                    ),
                    Text(
                      'محفوظة ومفلترة بـ institutionId',
                      style: TextStyle(color: Colors.white70, fontSize: 11),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: ListView.builder(
                  padding: const EdgeInsets.all(12),
                  itemCount: aiState.sessions.length,
                  itemBuilder: (context, index) {
                    final sess = aiState.sessions[index];
                    return ListTile(
                      leading: const Icon(Icons.chat_bubble_outline_rounded, color: AppTheme.primaryTeal),
                      title: Text(sess.title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                      subtitle: Text('${sess.messagesCount} رسائل'),
                      onTap: () {
                        NavigationService.safePop(context);
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text('تم استرجاع الجلسة (${sess.title})')),
                        );
                      },
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
      body: Column(
        children: [
          // Model Combo Header Bar
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            color: Colors.teal.shade50,
            child: const Row(
              children: [
                Icon(Icons.hub_outlined, color: AppTheme.primaryTeal, size: 18),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'OmniRoute Gateway: Medium Sensitivity (Gemini 3.3)',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppTheme.primaryDark),
                  ),
                ),
              ],
            ),
          ),

          // Messages List
          Expanded(
            child: ListView.builder(
              controller: _scrollController,
              padding: const EdgeInsets.all(16),
              itemCount: aiState.messages.length + (aiState.isStreaming ? 1 : 0),
              itemBuilder: (context, index) {
                if (index == aiState.messages.length && aiState.isStreaming) {
                  // Active Progressive Stream Bubble (SSE Stream)
                  return _buildStreamingBubble(aiState.activeStreamingText);
                }

                final msg = aiState.messages[index];
                return _buildMessageBubble(context, msg);
              },
            ),
          ),

          // Input Form Box
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              boxShadow: [
                BoxShadow(color: Colors.black.withValues(alpha: 0.05), blurRadius: 4),
              ],
            ),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _messageController,
                    decoration: const InputDecoration(
                      hintText: 'اسأل المساعد الذكي عن أي لائحة أو موضوع دراسي...',
                      border: InputBorder.none,
                    ),
                    onSubmitted: (_) => _sendMessage(),
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.send_rounded, color: AppTheme.primaryTeal),
                  onPressed: aiState.isStreaming ? null : _sendMessage,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMessageBubble(BuildContext context, dynamic msg) {
    final isUser = msg.sender == 'user';
    final isSystem = msg.sender == 'system';
    final isRefused = msg.isRefused;

    if (isSystem) {
      return Container(
        margin: const EdgeInsets.symmetric(vertical: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.amber.shade50,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: Colors.amber.shade200),
        ),
        child: Text(
          msg.text,
          style: TextStyle(fontSize: 12, color: Colors.amber.shade900, height: 1.5),
        ),
      );
    }

    if (isRefused) {
      return Container(
        margin: const EdgeInsets.symmetric(vertical: 8),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: Colors.red.shade50,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: Colors.red.shade200),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.gpp_maybe_rounded, color: Colors.red, size: 20),
                SizedBox(width: 6),
                Text(
                  'رفض الاستجابة لعدم كفاية سياق الـ RAG (< 60%)',
                  style: TextStyle(fontWeight: FontWeight.bold, color: Colors.red, fontSize: 12),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              msg.text,
              style: const TextStyle(fontSize: 13, color: Colors.black87),
            ),
          ],
        ),
      );
    }

    return Align(
      alignment: isUser ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 6),
        padding: const EdgeInsets.all(14),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.82),
        decoration: BoxDecoration(
          color: isUser ? AppTheme.primaryTeal : Colors.grey.shade100,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: isUser ? AppTheme.primaryTeal : Colors.grey.shade300),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (!isUser && msg.modelCombo != null) ...[
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.auto_awesome, size: 12, color: AppTheme.primaryTeal),
                  const SizedBox(width: 4),
                  Text(
                    msg.modelCombo!,
                    style: const TextStyle(fontSize: 10, color: AppTheme.primaryTeal, fontWeight: FontWeight.bold),
                  ),
                ],
              ),
              const SizedBox(height: 6),
            ],
            Text(
              msg.text,
              style: TextStyle(
                color: isUser ? Colors.white : Colors.black87,
                fontSize: 14,
                height: 1.5,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStreamingBubble(String activeText) {
    return Align(
      alignment: Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 6),
        padding: const EdgeInsets.all(14),
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.82),
        decoration: BoxDecoration(
          color: Colors.teal.shade50,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: AppTheme.primaryTeal),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                SizedBox(
                  width: 12,
                  height: 12,
                  child: CircularProgressIndicator(strokeWidth: 2, color: AppTheme.primaryTeal),
                ),
                SizedBox(width: 6),
                Text(
                  'جاري البث التدريجي (SSE Stream)...',
                  style: TextStyle(fontSize: 10, color: AppTheme.primaryTeal, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              activeText.isEmpty ? '...' : activeText,
              style: const TextStyle(fontSize: 14, height: 1.5, color: Colors.black87),
            ),
          ],
        ),
      ),
    );
  }
}
