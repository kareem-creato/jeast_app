import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../domain/knowledge_base_model.dart';

class KnowledgeBaseState {
  final List<KnowledgeDocumentModel> documents;
  final List<SemanticSearchResultChunk> searchResults;
  final bool isLoadingDocuments, isUploading, isSearching;
  final String? activeSearchQuery;
  final String? error;
  const KnowledgeBaseState({required this.documents, required this.searchResults,
    required this.isLoadingDocuments, required this.isUploading, required this.isSearching,
    this.activeSearchQuery, this.error});
  KnowledgeBaseState copyWith({List<KnowledgeDocumentModel>? documents,
    List<SemanticSearchResultChunk>? searchResults, bool? isLoadingDocuments,
    bool? isUploading, bool? isSearching, String? activeSearchQuery, String? error}) =>
      KnowledgeBaseState(documents: documents ?? this.documents,
        searchResults: searchResults ?? this.searchResults,
        isLoadingDocuments: isLoadingDocuments ?? this.isLoadingDocuments,
        isUploading: isUploading ?? this.isUploading, isSearching: isSearching ?? this.isSearching,
        activeSearchQuery: activeSearchQuery ?? this.activeSearchQuery, error: error);
}

class KnowledgeBaseNotifier extends StateNotifier<KnowledgeBaseState> {
  final ApiClient _api;
  KnowledgeBaseNotifier(this._api) : super(const KnowledgeBaseState(
    documents: [], searchResults: [], isLoadingDocuments: true, isUploading: false, isSearching: false)) {
    fetchDocuments();
  }

  Future<void> fetchDocuments() async {
    state = state.copyWith(isLoadingDocuments: true, error: null);
    try {
      final data = await _api.get('/knowledge-base/documents') as List;
      state = state.copyWith(documents: data.map((e) => KnowledgeDocumentModel.fromJson(Map<String, dynamic>.from(e as Map))).toList(), isLoadingDocuments: false);
    } catch (e) { state = state.copyWith(isLoadingDocuments: false, error: e.toString()); }
  }

  Future<void> uploadDocument({required String title, required String fileName, required List<int> bytes}) async {
    state = state.copyWith(isUploading: true, error: null);
    String? failure;
    try {
      await _api.postMultipartBytes('/knowledge-base/upload', bytes: bytes, filename: fileName,
        fields: {'title': title}, fieldName: 'file');
      await fetchDocuments();
    } catch (e) { failure = e.toString(); }
    state = state.copyWith(isUploading: false, error: failure);
  }

  Future<void> searchSemantic(String query) async {
    if (query.trim().isEmpty) return;
    state = state.copyWith(isSearching: true, activeSearchQuery: query, error: null);
    try {
      final data = await _api.post('/knowledge-base/search', body: {'query': query, 'topK': 8}) as Map;
      final results = (data['results'] as List? ?? []).map((e) => SemanticSearchResultChunk.fromJson(Map<String, dynamic>.from(e as Map))).toList();
      state = state.copyWith(searchResults: results, isSearching: false);
    } catch (e) { state = state.copyWith(searchResults: [], isSearching: false, error: e.toString()); }
  }
}

final knowledgeBaseProvider = StateNotifierProvider<KnowledgeBaseNotifier, KnowledgeBaseState>((ref) {
  return KnowledgeBaseNotifier(ref.watch(apiClientProvider));
});
