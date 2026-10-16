import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_provider.dart';
import '../../../core/theme/app_theme.dart';
import '../providers/knowledge_base_provider.dart';

class StudentKnowledgeSearchScreen extends ConsumerStatefulWidget {
  const StudentKnowledgeSearchScreen({super.key});

  @override
  ConsumerState<StudentKnowledgeSearchScreen> createState() => _StudentKnowledgeSearchScreenState();
}

class _StudentKnowledgeSearchScreenState extends ConsumerState<StudentKnowledgeSearchScreen> {
  final _searchController = TextEditingController(text: 'ما هي شروط الحضور والغياب؟');

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(knowledgeBaseProvider.notifier).searchSemantic(_searchController.text);
    });
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _executeSearch() {
    final query = _searchController.text.trim();
    if (query.isNotEmpty) {
      ref.read(knowledgeBaseProvider.notifier).searchSemantic(query);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final kbState = ref.watch(knowledgeBaseProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('البحث في ملفات المؤسسة المعتمدة'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => context.go('/dashboard'),
        ),
        actions: [
          IconButton(
            tooltip: strings.switchLanguage,
            icon: const Icon(Icons.language, color: Colors.white),
            onPressed: () {
              ref.read(localeProvider.notifier).toggleLocale();
            },
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Search Bar Input Card
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _searchController,
                            decoration: const InputDecoration(
                              labelText: 'ابحث في ملفات PDF المعتمدة لدى المؤسسة',
                              hintText: 'مثال: ما هي شروط الحضور والغياب في المقررات؟',
                              prefixIcon: Icon(Icons.manage_search_rounded, color: AppTheme.primaryTeal),
                            ),
                            onSubmitted: (_) => _executeSearch(),
                          ),
                        ),
                        const SizedBox(width: 12),
                        ElevatedButton.icon(
                          onPressed: kbState.isSearching ? null : _executeSearch,
                          icon: const Icon(Icons.search_rounded),
                          label: const Text('بحث في الملفات'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),

            // Search Results Section Title & Count
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  'مقاطع الملفات الأقرب إلى كلمات البحث',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: AppTheme.primaryDark,
                      ),
                ),
                if (kbState.searchResults.isNotEmpty)
                  Chip(
                    label: Text('${kbState.searchResults.length} نتائج مطابقة', style: const TextStyle(fontSize: 11)),
                    backgroundColor: Colors.teal.shade50,
                  ),
              ],
            ),
            const SizedBox(height: 16),

            // Search Results List
            if (kbState.isSearching)
              const Center(child: CircularProgressIndicator(color: AppTheme.primaryTeal))
            else if (kbState.searchResults.isEmpty)
              const Center(
                child: Padding(
                  padding: EdgeInsets.symmetric(vertical: 40.0),
                  child: Text('ادخل كلمة أو سؤالاً للبحث الدلالي في مستندات المؤسسة'),
                ),
              )
            else
              ...kbState.searchResults.map((result) {
                return Card(
                  margin: const EdgeInsets.only(bottom: 16),
                  child: Padding(
                    padding: const EdgeInsets.all(20.0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Result Top Row: Document Name & Similarity Badge
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Chip(
                              avatar: const Icon(Icons.picture_as_pdf, size: 14, color: AppTheme.primaryTeal),
                              label: Text(
                                result.documentTitle,
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              decoration: BoxDecoration(
                                color: Colors.green.shade50,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: Colors.green.shade300),
                              ),
                              child: Row(
                                children: [
                                  const Icon(Icons.auto_awesome, size: 14, color: Colors.green),
                                  const SizedBox(width: 4),
                                  Text(
                                    '${result.similarityScore}% تطابق كلمات',
                                    style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.green, fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),

                        // Chunk Extracted Text Content
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: Colors.grey.shade50,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: Colors.grey.shade200),
                          ),
                          child: Text(
                            result.content,
                            style: const TextStyle(fontSize: 14, height: 1.6),
                          ),
                        ),
                        const SizedBox(height: 14),

                        // Action Row: "Discuss with AI Assistant" Button
                        Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(backgroundColor: AppTheme.primaryTeal),
                              onPressed: () {
                                final searchQuery = kbState.activeSearchQuery ?? '';
                                context.go('/ai-assistant?sourceChunkId=${Uri.encodeComponent(result.chunkId)}&question=${Uri.encodeComponent(searchQuery)}');
                              },
                              icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                              label: const Text('ناقشني في النتيجة دي (AI Assistant)', style: TextStyle(fontWeight: FontWeight.bold)),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
