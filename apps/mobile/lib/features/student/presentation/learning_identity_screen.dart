import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';

class LearningIdentityScreen extends ConsumerStatefulWidget {
  const LearningIdentityScreen({super.key});

  @override
  ConsumerState<LearningIdentityScreen> createState() => _LearningIdentityScreenState();
}

class _LearningIdentityScreenState extends ConsumerState<LearningIdentityScreen> {
  bool _isLoading = false;
  String? _errorMessage;

  Map<String, dynamic>? _currentAnalysis;
  List<dynamic> _historySnapshots = [];

  @override
  void initState() {
    super.initState();
    // Loading the timeline is a cheap database read. An AI analysis is a paid
    // gateway call, so it only runs when the student explicitly asks for it.
    _loadHistory();
  }

  Future<void> _loadHistory() async {
    try {
      final history = await ref.read(apiClientProvider).get(
            '/learning-identity/history',
          );
      if (mounted && history is List) {
        setState(() => _historySnapshots = history);
      }
    } catch (_) {
      // A failed history read must not erase a successful analysis result.
    }
  }

  Future<void> _analyze() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final response = await ref
          .read(apiClientProvider)
          .post('/learning-identity/analyze', body: {});
      if (mounted && response is Map<String, dynamic>) {
        setState(() => _currentAnalysis = response);
      }
      await _loadHistory();
    } catch (error) {
      if (mounted) {
        final isUnavailable =
            error is ApiException && error.statusCode == 503;
        setState(() {
          _errorMessage = isUnavailable
              ? 'تحليل الهوية التعليمية غير متاح حالياً. البيانات الرسمية محفوظة ويمكن المحاولة لاحقاً.'
              : sanitizeApiError(
                  error,
                  fallback:
                      'تعذر الحصول على الهوية التعليمية حالياً. حاول مجدداً لاحقاً.',
                );
        });
      }
    } finally {
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('الهوية التعليمية الفردية (Learning Identity)'),
        backgroundColor: AppColors.deepMidnightBlue,
        foregroundColor: Colors.white,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadHistory,
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20.0),
                physics: const AlwaysScrollableScrollPhysics(),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _buildHeaderBanner(),
                    const SizedBox(height: 20),

                    if (_errorMessage != null)
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: Colors.red.shade50,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.red.shade200),
                        ),
                        child: Text(_errorMessage!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                      ),

                    if (_currentAnalysis != null) ...[
                      _buildMetricsSummaryCard(),
                      if (_currentAnalysis!['isAvailable'] == false) ...[
                        const SizedBox(height: 16),
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: Colors.amber.shade50,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: Colors.amber.shade300),
                          ),
                          child: const Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(Icons.info_outline, color: Colors.orange, size: 20),
                              SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  'التحليل النصي الذكي غير متاح حالياً. الأرقام أدناه صادرة مباشرة من قاعدة البيانات الرسمية ويمكن إعادة المحاولة لاحقاً.',
                                  style: TextStyle(fontSize: 12, height: 1.5),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ] else ...[
                        const SizedBox(height: 20),
                        _buildSectionCard(
                          title: 'نقاط القوة والأداء البارز (Strengths)',
                          icon: Icons.star,
                          iconColor: Colors.amber,
                          items: (_currentAnalysis!['strengths'] as List?)?.cast<String>() ?? [],
                        ),
                        const SizedBox(height: 16),
                        _buildSectionCard(
                          title: 'نقاط الضعف والتنبيهات الأكاديمية (Weaknesses)',
                          icon: Icons.warning_amber_rounded,
                          iconColor: Colors.orange.shade800,
                          items: (_currentAnalysis!['weaknesses'] as List?)?.cast<String>() ?? [],
                        ),
                        const SizedBox(height: 16),
                        _buildSectionCard(
                          title: 'الأنماط والمسارات التعليمية المتكررة (Recurring Patterns)',
                          icon: Icons.psychology_outlined,
                          iconColor: AppColors.electricViolet,
                          items: (_currentAnalysis!['recurringPatterns'] as List?)?.cast<String>() ?? [],
                        ),
                        const SizedBox(height: 16),
                        _buildRecommendationCard(_currentAnalysis!['recommendation'] ?? ''),
                      ],
                      const SizedBox(height: 28),
                    ],

                    if (_historySnapshots.isNotEmpty) _buildHistoryTimelineSection(),
                  ],
                ),
              ),
            ),
    );
  }

  Widget _buildHeaderBanner() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppColors.deepMidnightBlue,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.fingerprint, color: AppColors.warmGold, size: 30),
              SizedBox(width: 12),
              Text(
                'هويتك التعليمية المستخلصة',
                style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
              ),
            ],
          ),
          const SizedBox(height: 8),
          const Text(
            'تحليل تاريخي ومباشر لسجلك الأكاديمي، درجاتك الموزونة، نسبة حضورك، وتفاعلاتك الموثوقة الصادرة مباشرة من قاعدة البيانات وتوصيات الذكاء الاصطناعي عبر بوابة المؤسسة.',
            style: TextStyle(color: Colors.white70, fontSize: 12, height: 1.5),
          ),
          const SizedBox(height: 12),
          JeasrButton(
            label: 'تحليل الهوية التعليمية الآن',
            icon: Icons.auto_awesome,
            isLoading: _isLoading,
            onPressed: _analyze,
          ),
        ],
      ),
    );
  }

  Widget _buildMetricsSummaryCard() {
    final metrics = _currentAnalysis!['metricsSummary'] ?? {};
    final avg = metrics['weightedGradeAveragePercentage'];
    final att = metrics['attendancePercentage'];

    return Card(
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: [
            _buildMetricItem('المعدل الموزون', avg != null ? '$avg%' : 'غير متاح', Colors.green),
            _buildMetricItem('نسبة الحضور', att != null ? '$att%' : 'غير متاح', Colors.blue),
            _buildMetricItem('عدد المقررات', '${metrics['coursesCount'] ?? 0}', Colors.purple),
          ],
        ),
      ),
    );
  }

  Widget _buildMetricItem(String title, String value, Color color) {
    return Column(
      children: [
        Text(title, style: const TextStyle(fontSize: 11, color: Colors.grey, fontWeight: FontWeight.bold)),
        const SizedBox(height: 4),
        Text(value, style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: color)),
      ],
    );
  }

  Widget _buildSectionCard({
    required String title,
    required IconData icon,
    required Color iconColor,
    required List<String> items,
  }) {
    return Card(
      elevation: 3,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: Padding(
        padding: const EdgeInsets.all(18.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: iconColor, size: 24),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue)),
                ),
              ],
            ),
            const Divider(height: 24),
            if (items.isEmpty)
              const Text('لا توجد ملاحظات مسجلة حالياً', style: TextStyle(color: Colors.grey, fontSize: 12))
            else
              ...items.map((item) => Padding(
                    padding: const EdgeInsets.only(bottom: 8.0),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('• ', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14)),
                        Expanded(child: Text(item, style: const TextStyle(fontSize: 13, height: 1.4))),
                      ],
                    ),
                  )),
          ],
        ),
      ),
    );
  }

  Widget _buildRecommendationCard(String rec) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppColors.deepMidnightBlue,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.warmGold.withValues(alpha: 0.5)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.lightbulb_outline, color: AppColors.warmGold, size: 24),
              SizedBox(width: 10),
              Text('التوصية التعليمية العملية القابلة للتنفيذ:', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14)),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            rec,
            style: const TextStyle(color: Colors.white70, fontSize: 13, height: 1.5),
          ),
        ],
      ),
    );
  }

  Widget _buildHistoryTimelineSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'سجل التحليلات السابقة (Snapshot Timeline):',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue),
        ),
        const SizedBox(height: 12),
        ListView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: _historySnapshots.length,
          itemBuilder: (context, index) {
            final snap = _historySnapshots[index];
            final date = snap['createdAt'] ?? '';

            return Card(
              margin: const EdgeInsets.only(bottom: 10),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: ListTile(
                leading: const Icon(Icons.history, color: AppColors.deepMidnightBlue),
                title: Text('تحليل رقم #${_historySnapshots.length - index}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                subtitle: Text('تاريخ التحليل: $date | Model: ${snap['modelUsed'] ?? ''}', style: const TextStyle(fontSize: 11, color: Colors.grey)),
                trailing: const Icon(Icons.chevron_right, size: 20),
              ),
            );
          },
        ),
      ],
    );
  }
}
