class KnowledgeDocumentModel {
  final String id;
  final String title;
  final String fileName;
  final String fileType; // PDF, DOCX, PPTX
  final int fileSize;
  final String uploadedBy;
  final String createdAt;
  final int chunksCount;

  KnowledgeDocumentModel({
    required this.id,
    required this.title,
    required this.fileName,
    required this.fileType,
    required this.fileSize,
    required this.uploadedBy,
    required this.createdAt,
    required this.chunksCount,
  });

  factory KnowledgeDocumentModel.fromJson(Map<String, dynamic> json) {
    return KnowledgeDocumentModel(
      id: json['id'] ?? '',
      title: json['title'] ?? '',
      fileName: json['fileName'] ?? '',
      fileType: json['fileType'] ?? 'PDF',
      fileSize: json['fileSize'] ?? 0,
      uploadedBy: json['uploadedBy'] ?? 'Admin',
      createdAt: json['createdAt'] ?? '',
      chunksCount: json['_count']?['chunks'] ?? json['chunksCount'] ?? 0,
    );
  }

  String get formattedSize {
    if (fileSize >= 1048576) {
      return '${(fileSize / 1048576).toStringAsFixed(1)} MB';
    }
    return '${(fileSize / 1024).toStringAsFixed(0)} KB';
  }
}

class SemanticSearchResultChunk {
  final String chunkId;
  final String documentId;
  final String documentTitle;
  final String fileType;
  final int chunkIndex;
  final String content;
  final double similarityScore;

  SemanticSearchResultChunk({
    required this.chunkId,
    required this.documentId,
    required this.documentTitle,
    required this.fileType,
    required this.chunkIndex,
    required this.content,
    required this.similarityScore,
  });

  factory SemanticSearchResultChunk.fromJson(Map<String, dynamic> json) {
    return SemanticSearchResultChunk(
      chunkId: json['chunkId'] ?? '',
      documentId: json['documentId'] ?? '',
      documentTitle: json['documentTitle'] ?? '',
      fileType: json['fileType'] ?? 'PDF',
      chunkIndex: json['chunkIndex'] ?? 0,
      content: json['content'] ?? '',
      similarityScore: (json['similarityScore'] as num?)?.toDouble() ?? 0.0,
    );
  }
}
