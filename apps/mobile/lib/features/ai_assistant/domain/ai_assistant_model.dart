class ChatMessageModel {
  final String id;
  final String sender; // 'user', 'ai', 'system'
  final String text;
  final String timestamp;
  final bool isRefused;
  final String? modelCombo;
  final String? docTitle;
  final String? contextText;

  ChatMessageModel({
    required this.id,
    required this.sender,
    required this.text,
    required this.timestamp,
    this.isRefused = false,
    this.modelCombo,
    this.docTitle,
    this.contextText,
  });
}

class ChatSessionModel {
  final String id;
  final String title;
  final String createdAt;
  final int messagesCount;

  ChatSessionModel({
    required this.id,
    required this.title,
    required this.createdAt,
    required this.messagesCount,
  });

  factory ChatSessionModel.fromJson(Map<String, dynamic> json) {
    return ChatSessionModel(
      id: json['id'] ?? '',
      title: json['title'] ?? '',
      createdAt: json['createdAt'] ?? '',
      messagesCount: json['_count']?['messages'] ?? json['messagesCount'] ?? 0,
    );
  }
}
