import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../domain/knowledge_base_model.dart';

class KnowledgeBaseState {
  final List<KnowledgeDocumentModel> documents;
  final List<KnowledgeSearchHit> searchResults;
  final bool isLoadingDocuments, isUploading, isSearching;
  final String? activeSearchQuery;
  final String? error;

  const KnowledgeBaseState({
    required this.documents,
    required this.searchResults,
    required this.isLoadingDocuments,
    required this.isUploading,
    required this.isSearching,
    this.activeSearchQuery,
    this.error,
  });

  KnowledgeBaseState copyWith({
    List<KnowledgeDocumentModel>? documents,
    List<KnowledgeSearchHit>? searchResults,
    bool? isLoadingDocuments,
    bool? isUploading,
    bool? isSearching,
    String? activeSearchQuery,
    String? error,
    bool clearError = false,
  }) =>
      KnowledgeBaseState(
        documents: documents ?? this.documents,
        searchResults: searchResults ?? this.searchResults,
        isLoadingDocuments: isLoadingDocuments ?? this.isLoadingDocuments,
        isUploading: isUploading ?? this.isUploading,
        isSearching: isSearching ?? this.isSearching,
        activeSearchQuery: activeSearchQuery ?? this.activeSearchQuery,
        error: clearError ? null : error,
      );
}

class KnowledgeBaseNotifier extends StateNotifier<KnowledgeBaseState> {
  final ApiClient _api;

  KnowledgeBaseNotifier(this._api)
      : super(const KnowledgeBaseState(
          documents: [],
          searchResults: [],
          isLoadingDocuments: false,
          isUploading: false,
          isSearching: false,
        ));

  Future<void> fetchDocuments() async {
    state = state.copyWith(isLoadingDocuments: true, clearError: true);
    try {
      final data = await _api.get('/knowledge-base/documents') as List;
      state = state.copyWith(
        documents: data
            .map(
              (e) => KnowledgeDocumentModel.fromJson(
                Map<String, dynamic>.from(e as Map),
              ),
            )
            .toList(),
        isLoadingDocuments: false,
      );
    } catch (error) {
      state = state.copyWith(
        isLoadingDocuments: false,
        error: sanitizeApiError(error),
      );
    }
  }

  Future<void> uploadDocument({
    required String title,
    required String fileName,
    required List<int> bytes,
  }) async {
    state = state.copyWith(isUploading: true, clearError: true);
    String? failure;
    try {
      await _api.postMultipartBytes(
        '/knowledge-base/upload',
        bytes: bytes,
        filename: fileName,
        fields: {'title': title},
        fieldName: 'file',
      );
      await fetchDocuments();
    } catch (error) {
      failure = sanitizeApiError(error);
    }
    state = state.copyWith(isUploading: false, error: failure);
  }

  /// Student search is role-scoped on the backend. The request deliberately
  /// contains only the query and pagination: institution/department/course
  /// scope is derived from the authenticated student in the JWT.
  Future<void> searchStudentDocuments(
    String query, {
    int page = 1,
    int pageSize = 10,
  }) async {
    final normalized = query.trim();
    if (normalized.length < 3 || normalized.length > 200) {
      state = state.copyWith(
        searchResults: const [],
        isSearching: false,
        activeSearchQuery: normalized,
        error: 'اكتب بين 3 و200 حرف للبحث.',
      );
      return;
    }
    state = state.copyWith(
      isSearching: true,
      activeSearchQuery: normalized,
      clearError: true,
    );
    try {
      final data = await _api.post(
        '/knowledge-base/student-search',
        body: {
          'query': normalized,
          'page': page,
          'pageSize': pageSize,
        },
      ) as Map;
      final results = <KnowledgeSearchHit>[];
      for (final rawDocument in (data['results'] as List? ?? [])) {
        if (rawDocument is! Map) continue;
        final document = Map<String, dynamic>.from(rawDocument);
        for (final rawMatch in (document['matches'] as List? ?? [])) {
          if (rawMatch is! Map) continue;
          results.add(
            KnowledgeSearchHit.fromStudentMatch(
              document,
              Map<String, dynamic>.from(rawMatch),
            ),
          );
        }
      }
      state = state.copyWith(searchResults: results, isSearching: false);
    } catch (error) {
      state = state.copyWith(
        searchResults: const [],
        isSearching: false,
        error: sanitizeApiError(error),
      );
    }
  }

  /// Faculty/admin search remains on the privileged institution-wide route.
  Future<void> searchSemantic(String query) async {
    final normalized = query.trim();
    if (normalized.isEmpty) return;
    state = state.copyWith(
      isSearching: true,
      activeSearchQuery: normalized,
      clearError: true,
    );
    try {
      final data = await _api.post(
        '/knowledge-base/search',
        body: {'query': normalized, 'topK': 8},
      ) as Map;
      final results = (data['results'] as List? ?? [])
          .whereType<Map>()
          .map(
            (e) => KnowledgeSearchHit.fromAdminJson(
              Map<String, dynamic>.from(e),
            ),
          )
          .toList();
      state = state.copyWith(searchResults: results, isSearching: false);
    } catch (error) {
      state = state.copyWith(
        searchResults: const [],
        isSearching: false,
        error: sanitizeApiError(error),
      );
    }
  }
}

final knowledgeBaseProvider =
    StateNotifierProvider<KnowledgeBaseNotifier, KnowledgeBaseState>((ref) {
  return KnowledgeBaseNotifier(ref.watch(apiClientProvider));
});
