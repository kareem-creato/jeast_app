import 'package:flutter_riverpod/flutter_riverpod.dart';

class TenancyState {
  final String institutionSlug;
  final String institutionId;
  final String institutionName;

  const TenancyState({
    required this.institutionSlug,
    required this.institutionId,
    required this.institutionName,
  });

  TenancyState copyWith({
    String? institutionSlug,
    String? institutionId,
    String? institutionName,
  }) {
    return TenancyState(
      institutionSlug: institutionSlug ?? this.institutionSlug,
      institutionId: institutionId ?? this.institutionId,
      institutionName: institutionName ?? this.institutionName,
    );
  }
}

class TenancyNotifier extends StateNotifier<TenancyState> {
  TenancyNotifier()
      : super(const TenancyState(
          institutionSlug: 'jeasr-demo',
          institutionId: 'inst_default_1001',
          institutionName: 'جامعة جسور النموذجية',
        ));

  void updateInstitution({
    required String slug,
    required String id,
    required String name,
  }) {
    state = TenancyState(
      institutionSlug: slug,
      institutionId: id,
      institutionName: name,
    );
  }
}

final tenancyProvider = StateNotifierProvider<TenancyNotifier, TenancyState>((ref) {
  return TenancyNotifier();
});
