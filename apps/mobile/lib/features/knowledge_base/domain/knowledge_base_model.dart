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

/// A UI-neutral hit produced from either the student-scoped endpoint or the
/// admin/faculty endpoint. Both paths are protected and tenant-scoped on the
/// server; the client never sends an institution id.
class KnowledgeSearchHit {
  final String documentId;
  final String documentTitle;
  final String course;
  final String chunkId;
  final String excerpt;
  final double score;
  final int? page;

  const KnowledgeSearchHit({
    required this.documentId,
    required this.documentTitle,
    required this.course,
    required this.chunkId,
    required this.excerpt,
    required this.score,
    this.page,
  });

  factory KnowledgeSearchHit.fromAdminJson(Map<String, dynamic> json) {
    return KnowledgeSearchHit(
      documentId: (json['documentId'] ?? '').toString(),
      documentTitle: (json['documentTitle'] ?? '').toString(),
      course: (json['course'] ?? json['fileName'] ?? '').toString(),
      chunkId: (json['chunkId'] ?? '').toString(),
      excerpt: (json['content'] ?? '').toString(),
      score: (json['similarityScore'] as num?)?.toDouble() ?? 0,
      page: (json['chunkIndex'] as num?)?.toInt(),
    );
  }

  factory KnowledgeSearchHit.fromStudentMatch(
    Map<String, dynamic> document,
    Map<String, dynamic> match,
  ) {
    return KnowledgeSearchHit(
      documentId: (document['documentId'] ?? '').toString(),
      documentTitle: (document['title'] ?? '').toString(),
      course: (document['course'] ?? '').toString(),
      chunkId: (match['chunkId'] ?? '').toString(),
      excerpt: (match['excerpt'] ?? '').toString(),
      score: (match['score'] as num?)?.toDouble() ?? 0,
      page: (match['page'] as num?)?.toInt(),
    );
  }
}
