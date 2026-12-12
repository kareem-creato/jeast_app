import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/l10n/locale_provider.dart';
import '../../../core/router/navigation_service.dart';
import '../../../core/theme/app_theme.dart';
import '../domain/lecture_model.dart';
import '../providers/lecture_provider.dart';
import 'widgets/otp_passcode_dialog.dart';
import 'widgets/qr_scanner_dialog.dart';

class LecturesScreen extends ConsumerWidget {
  const LecturesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final strings = AppStrings.of(context);
    final lectureState = ref.watch(lectureProvider);

    // Filter lectures starting within 15 mins for Notification Banner
    final preLectureAlerts = lectureState.lectures.where((l) => l.isStartingSoon).toList();

    return Scaffold(
      appBar: AppBar(
        title: const Text('جدول المحاضرات وتسجيل الحضور'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back),
          onPressed: () => NavigationService.safeBack(context, ref),
        ),
        actions: [
          IconButton(
            tooltip: 'تحديث المحاضرات',
            icon: const Icon(Icons.refresh, color: Colors.white),
            onPressed: () {
              ref.read(lectureProvider.notifier).fetchLectures();
            },
          ),
          IconButton(
            tooltip: strings.switchLanguage,
            icon: const Icon(Icons.language, color: Colors.white),
            onPressed: () {
              ref.read(localeProvider.notifier).toggleLocale();
            },
          ),
        ],
      ),
      body: lectureState.isLoading
          ? const Center(child: CircularProgressIndicator(color: AppTheme.primaryTeal))
          : SingleChildScrollView(
              padding: const EdgeInsets.all(24.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (lectureState.error != null)
                    Container(
                      width: double.infinity,
                      margin: const EdgeInsets.only(bottom: 16),
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.red.shade50,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.red.shade200),
                      ),
                      child: Text(
                        lectureState.error!,
                        style: TextStyle(color: Colors.red.shade800, fontSize: 13),
                      ),
                    ),

                  // 15-Minute Pre-Lecture Notification Banner
                  if (preLectureAlerts.isNotEmpty) ...[
                    ...preLectureAlerts.map((alertLect) => _buildNotificationBanner(context, alertLect)),
                    const SizedBox(height: 20),
                  ],

                  // Online Heartbeat Live Status Banner (if active online session)
                  if (lectureState.activeOnlineLectureId != null) ...[
                    _buildOnlineHeartbeatBanner(context, ref, lectureState),
                    const SizedBox(height: 20),
                  ],

                  // Section Title
                  Text(
                    'المحاضرات المقررة وحالة الحضور',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: AppTheme.primaryDark,
                        ),
                  ),
                  const SizedBox(height: 16),

                  // Lecture List
                  ...lectureState.lectures.map((lecture) {
                    final remainingSecs = lectureState.qrSecondsRemaining[lecture.id] ?? 60;
                    return _buildLectureCard(context, ref, lecture, remainingSecs);
                  }),
                ],
              ),
            ),
    );
  }

  // 15-Minute Pre-Lecture Alert Banner
  Widget _buildNotificationBanner(BuildContext context, LectureModel lecture) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.amber.shade50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: Colors.amber.shade400, width: 1.5),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: Colors.amber.shade200,
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.notifications_active_rounded, color: Colors.brown, size: 28),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Chip(
                      label: Text('تنبيه: متبقي أقل من 15 دقيقة', style: TextStyle(fontSize: 10, color: Colors.brown)),
                      backgroundColor: Colors.amber,
                      padding: EdgeInsets.zero,
                    ),
                    const SizedBox(width: 8),
                    Text(
                      lecture.courseName,
                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'تبدأ قريباً: ${lecture.title}',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                Text(
                  'المكان: ${lecture.locationName ?? "قاعة المحاضرات"}',
                  style: TextStyle(fontSize: 12, color: Colors.grey[700]),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // Online Active Session Heartbeat Banner
  Widget _buildOnlineHeartbeatBanner(BuildContext context, WidgetRef ref, LectureState state) {
    final secs = state.activeOnlineSeconds;
    final mins = (secs / 60).floor();
    final remainingSecs = secs % 60;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.teal.shade50,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppTheme.primaryTeal, width: 2),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: const BoxDecoration(
              color: AppTheme.primaryTeal,
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.favorite_rounded, color: Colors.white, size: 24),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'جلسة محاضرة أونلاين نشطة (Heartbeat Ping 60s)',
                  style: TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryDark, fontSize: 14),
                ),
                const SizedBox(height: 4),
                Text(
                  'مدّة التواجد الفعلي المسجلة: $mins دقيقة و $remainingSecs ثانية (يتم إرسال نبضة كل 60 ثانية)',
                  style: const TextStyle(fontSize: 12),
                ),
              ],
            ),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () {
              ref.read(lectureProvider.notifier).stopOnlineHeartbeat();
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('تم مغادرة الجلسة وحفظ مدة التواجد')),
              );
            },
            child: const Text('مغادرة الجلسة', style: TextStyle(fontSize: 12)),
          ),
        ],
      ),
    );
  }

  // Individual Lecture Card
  Widget _buildLectureCard(
    BuildContext context,
    WidgetRef ref,
    LectureModel lecture,
    int qrSecondsRemaining,
  ) {
    final isInPerson = lecture.type == LectureType.inPerson;

    return Card(
      margin: const EdgeInsets.only(bottom: 20),
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Top Badge Row
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Chip(
                  avatar: Icon(
                    isInPerson ? Icons.business_rounded : Icons.videocam_rounded,
                    size: 16,
                    color: Colors.white,
                  ),
                  label: Text(
                    isInPerson ? 'محاضرة حضورية' : 'محاضرة أونلاين (Live)',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11),
                  ),
                  backgroundColor: isInPerson ? AppTheme.primaryTeal : Colors.indigo,
                ),
                Text(
                  lecture.courseName,
                  style: TextStyle(color: Colors.grey[700], fontWeight: FontWeight.bold, fontSize: 12),
                ),
              ],
            ),
            const SizedBox(height: 12),

            // Lecture Title & Details
            Text(
              lecture.title,
              style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                const Icon(Icons.person_outline, size: 16, color: Colors.grey),
                const SizedBox(width: 6),
                Text(
                  'المحاضر: ${lecture.facultyName}',
                  style: TextStyle(color: Colors.grey[700], fontSize: 13),
                ),
                const SizedBox(width: 16),
                const Icon(Icons.place_outlined, size: 16, color: Colors.grey),
                const SizedBox(width: 6),
                Text(
                  lecture.locationName ?? 'غير محدد',
                  style: TextStyle(color: Colors.grey[700], fontSize: 13),
                ),
              ],
            ),
            const SizedBox(height: 16),
            const Divider(),

            // Actions & Dynamic 60s QR / 6-digit Passcode Section
            if (isInPerson) ...[
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.timer_outlined, size: 16, color: Colors.teal),
                      const SizedBox(width: 6),
                      Text(
                        'تحديث رمز QR والكود خلال: $qrSecondsRemaining ثانية',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.teal),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 10,
                runSpacing: 10,
                children: [
                  // Mobile Scanner Option (QR Camera)
                  ElevatedButton.icon(
                    onPressed: () async {
                      final result = await showDialog<AttendanceCheckInResult>(
                        context: context,
                        builder: (_) => QrScannerDialog(
                          lectureId: lecture.id,
                          lectureTitle: lecture.title,
                        ),
                      );

                      if (result != null && context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              result.networkVerified
                                  ? result.message
                                  : '${result.message} (لم تثبت الشبكة من التطبيق؛ القرار للخادم)',
                            ),
                          ),
                        );
                      }
                    },
                    icon: const Icon(Icons.qr_code_scanner),
                    label: const Text('مسح QR بالكاميرا (Mobile)'),
                  ),

                  // Web & Desktop Fallback Option (6-digit Passcode OTP)
                  OutlinedButton.icon(
                    onPressed: () async {
                      final result = await showDialog<AttendanceCheckInResult>(
                        context: context,
                        builder: (_) => OtpPasscodeDialog(
                          lectureId: lecture.id,
                          lectureTitle: lecture.title,
                        ),
                      );

                      if (result != null && context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(
                            content: Text(
                              result.networkVerified
                                  ? result.message
                                  : '${result.message} (لم تثبت الشبكة من التطبيق؛ القرار للخادم)',
                            ),
                          ),
                        );
                      }
                    },
                    icon: const Icon(Icons.pin),
                    label: const Text('إدخال كود الـ 6 أرقام (Web/Desktop)'),
                  ),
                ],
              ),
            ] else ...[
              // Online Lecture Join & Heartbeat Action
              Row(
                children: [
                  ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(backgroundColor: Colors.indigo),
                    onPressed: () {
                      // No fabricated QR token and no client-side presence
                      // proof. Heartbeats are sent to the protected backend
                      // endpoint and only count after a valid check-in exists.
                      ref
                          .read(lectureProvider.notifier)
                          .startOnlineHeartbeat(lecture.id);
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text(
                              'تم تفعيل نبضة المتابعة. سجّل حضورك برمز صالح من المدرس ليُحتسب التواجد.',
                            ),
                          ),
                        );
                      }
                    },
                    icon: const Icon(Icons.video_call_rounded),
                    label: const Text('دخول المحاضرة وبدء التواجد (Heartbeat 60s)'),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
