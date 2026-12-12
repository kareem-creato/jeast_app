import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_provider.dart';
import '../../../packages/design_system/app_colors.dart';
import '../providers/knowledge_base_provider.dart';

/// The default mode is the student-scoped, JWT-derived knowledge search.
/// Faculty reuse the same UI with [facultyScope] so their session uses the
/// privileged institution-wide endpoint instead of a role-invalid student call.
class StudentKnowledgeSearchScreen extends ConsumerStatefulWidget {
  final bool facultyScope;

  const StudentKnowledgeSearchScreen({super.key, this.facultyScope = false});

  @override
  ConsumerState<StudentKnowledgeSearchScreen> createState() =>
      _StudentKnowledgeSearchScreenState();
}

class _StudentKnowledgeSearchScreenState
    extends ConsumerState<StudentKnowledgeSearchScreen> {
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _executeSearch() {
    final query = _searchController.text.trim();
    if (query.length < 3) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('اكتب ثلاثة أحرف على الأقل للبحث.')),
      );
      return;
    }
    final notifier = ref.read(knowledgeBaseProvider.notifier);
    if (widget.facultyScope) {
      notifier.searchSemantic(query);
    } else {
      // No institutionId, departmentId or studentId is sent by the client.
      notifier.searchStudentDocuments(query);
    }
  }

  @override
  Widget build(BuildContext context) {
    final strings = AppStrings.of(context);
    final kbState = ref.watch(knowledgeBaseProvider);
    final isFaculty = widget.facultyScope;

    return Directionality(
      textDirection: Directionality.of(context),
      child: Scaffold(
        appBar: AppBar(
          title: Text(
            isFaculty
                ? 'البحث في مستندات المؤسسة (هيئة التدريس)'
                : 'البحث في ملفات نطاقك الدراسي المعتمدة',
          ),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => context.go(isFaculty ? '/faculty-home' : '/student-home'),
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
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20.0),
                  child: Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _searchController,
                          textDirection: TextDirection.rtl,
                          decoration: const InputDecoration(
                            labelText: 'اكتب سؤالك أو كلمة البحث',
                            hintText: 'مثال: ما هي شروط الحضور والغياب؟',
                            prefixIcon: Icon(
                              Icons.manage_search_rounded,
                              color: AppColors.electricViolet,
                            ),
                          ),
                          onSubmitted: (_) => _executeSearch(),
                        ),
                      ),
                      const SizedBox(width: 12),
                      ElevatedButton.icon(
                        onPressed: kbState.isSearching ? null : _executeSearch,
                        icon: const Icon(Icons.search_rounded),
                        label: const Text('بحث'),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 24),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    isFaculty
                        ? 'المقاطع الأقرب من مستندات المؤسسة'
                        : 'المقاطع الأقرب من ملفات نطاقك الدراسي',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: AppColors.deepMidnightBlue,
                        ),
                  ),
                  if (kbState.searchResults.isNotEmpty)
                    Chip(
                      label: Text(
                        '${kbState.searchResults.length} نتائج مطابقة',
                        style: const TextStyle(fontSize: 11),
                      ),
                      backgroundColor: AppColors.warmGold.withValues(alpha: 0.18),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              if (kbState.error != null)
                Card(
                  color: Colors.red.shade50,
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(
                      kbState.error!,
                      style: TextStyle(color: Colors.red.shade800),
                    ),
                  ),
                ),
              if (kbState.isSearching)
                const Center(
                  child: CircularProgressIndicator(color: AppColors.electricViolet),
                )
              else if (kbState.searchResults.isEmpty && kbState.error == null)
                const Center(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 40.0),
                    child: Text('ابحث في المستندات المعتمدة لعرض النتائج.'),
                  ),
                )
              else
                ...kbState.searchResults.map((hit) {
                  return Card(
                    margin: const EdgeInsets.only(bottom: 16),
                    child: Padding(
                      padding: const EdgeInsets.all(20.0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Chip(
                                avatar: const Icon(
                                  Icons.picture_as_pdf,
                                  size: 14,
                                  color: AppColors.burgundy,
                                ),
                                label: Text(
                                  hit.documentTitle,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.bold,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: AppColors.warmGold.withValues(alpha: 0.16),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: AppColors.warmGold.withValues(alpha: 0.5),
                                  ),
                                ),
                                child: Row(
                                  children: [
                                    const Icon(
                                      Icons.auto_awesome,
                                      size: 14,
                                      color: AppColors.burgundy,
                                    ),
                                    const SizedBox(width: 4),
                                    Text(
                                      '${(hit.score * 100).round()}% تطابق كلمات',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        color: AppColors.burgundy,
                                        fontSize: 11,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                          if (hit.course.isNotEmpty) ...[
                            const SizedBox(height: 8),
                            Text(
                              'المقرر/النطاق: ${hit.course}',
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.electricViolet,
                              ),
                            ),
                          ],
                          const SizedBox(height: 12),
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: AppColors.neutralLight,
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: AppColors.lightBorder),
                            ),
                            child: Text(
                              hit.excerpt,
                              textDirection: TextDirection.rtl,
                              style: const TextStyle(fontSize: 14, height: 1.6),
                            ),
                          ),
                          const SizedBox(height: 14),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: ElevatedButton.icon(
                              style: ElevatedButton.styleFrom(
                                backgroundColor: AppColors.electricViolet,
                              ),
                              onPressed: () {
                                final searchQuery =
                                    kbState.activeSearchQuery ?? '';
                                context.go(
                                  '/ai-assistant?sourceChunkId=${Uri.encodeComponent(hit.chunkId)}' '&docTitle=${Uri.encodeComponent(hit.documentTitle)}' '&contextText=${Uri.encodeComponent(hit.excerpt)}' '&question=${Uri.encodeComponent(searchQuery)}',
                                );
                              },
                              icon: const Icon(Icons.chat_bubble_outline_rounded, size: 18),
                              label: const Text(
                                'ناقشني في النتيجة دي (AI Assistant)',
                                style: TextStyle(fontWeight: FontWeight.bold),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }),
            ],
          ),
        ),
      ),
    );
  }
}
