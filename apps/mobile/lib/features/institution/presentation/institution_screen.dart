import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/network/api_client.dart';
import '../../../core/router/navigation_service.dart';
import '../../../core/theme/app_theme.dart';

final _institutionIdentityProvider =
    FutureProvider.autoDispose<Map<String, String>>((ref) async {
  final response = await ref
      .read(apiClientProvider)
      .get('/institution-admin/identity');
  if (response is! Map) {
    throw const FormatException('Invalid institution profile response');
  }

  final profile = Map<String, dynamic>.from(response);
  final id = profile['id']?.toString().trim() ?? '';
  final name = profile['name']?.toString().trim() ?? '';
  final slug = profile['slug']?.toString().trim() ?? '';
  if (id.isEmpty || name.isEmpty || slug.isEmpty) {
    throw const FormatException('Institution identity is incomplete');
  }

  return {'id': id, 'name': name, 'slug': slug};
});

class InstitutionScreen extends ConsumerWidget {
  const InstitutionScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final strings = AppStrings.of(context);
    final identity = ref.watch(_institutionIdentityProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.activeInstitution),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => NavigationService.safeBack(context, ref),
        ),
      ),
      body: identity.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('تعذر تحميل بيانات المؤسسة.'),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: () => ref.invalidate(_institutionIdentityProvider),
                  child: const Text('إعادة المحاولة'),
                ),
              ],
            ),
          ),
        ),
        data: (institution) => Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Card(
                color: AppTheme.primaryTeal.withValues(alpha: 0.05),
                child: Padding(
                  padding: const EdgeInsets.all(20.0),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.account_balance_rounded,
                        size: 48,
                        color: AppTheme.primaryTeal,
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              institution['name']!,
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${strings.institutionSlugLabel}: ${institution['slug']}',
                              style: TextStyle(
                                color: Colors.grey[700],
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.amber.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.amber.shade300),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.verified_user_rounded, color: Colors.amber),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        strings.multiTenancyBadge,
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
