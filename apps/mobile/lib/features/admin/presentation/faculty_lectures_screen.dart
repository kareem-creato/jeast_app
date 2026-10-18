import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_theme.dart';
import '../../auth/domain/user_role.dart';
import '../../lecture/providers/lecture_provider.dart';
import '../providers/admin_lecture_provider.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class FacultyLecturesScreen extends ConsumerStatefulWidget {
  const FacultyLecturesScreen({super.key});

  @override
  ConsumerState<FacultyLecturesScreen> createState() => _FacultyLecturesScreenState();
}

class _FacultyLecturesScreenState extends ConsumerState<FacultyLecturesScreen> {
  void _showCreateLectureDialog() {
    final titleController = TextEditingController();
    final locationController = TextEditingController(text: 'قاعة 302 - مبنى الحاسبات');
    String typeStr = 'IN_PERSON';

    showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (ctx, setStateDialog) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: const Text('إنشاء محاضرة جديدة (دكتور المادة)'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: titleController,
                decoration: const InputDecoration(
                  labelText: 'عنوان المحاضرة',
                  hintText: 'مثال: معمارية البرمجيات المتقدمة',
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  const Text('النوع: ', style: TextStyle(fontWeight: FontWeight.bold)),
                  const SizedBox(width: 8),
                  DropdownButton<String>(
                    value: typeStr,
                    items: const [
                      DropdownMenuItem(value: 'IN_PERSON', child: Text('حضورية (قاعة)')),
                      DropdownMenuItem(value: 'ONLINE', child: Text('أونلاين (Live)')),
                    ],
                    onChanged: (val) {
                      if (val != null) {
                        setStateDialog(() => typeStr = val);
                      }
                    },
                  ),
                ],
              ),
              const SizedBox(height: 12),
              if (typeStr == 'IN_PERSON')
                TextField(
                  controller: locationController,
                  decoration: const InputDecoration(
                    labelText: 'اسم القاعة أو المختبر',
                    prefixIcon: Icon(Icons.place_outlined),
                  ),
                ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => NavigationService.safePop(ctx),
              child: const Text('إلغاء'),
            ),
            ElevatedButton(
              onPressed: () async {
                final title = titleController.text.trim();
                if (title.isEmpty) return;

                final messenger = ScaffoldMessenger.of(context);
                final parentContext = context;
                final now = DateTime.now();
                final startTime = now.add(const Duration(hours: 2));
                final endTime = now.add(const Duration(hours: 4));

                final result = await ref.read(adminLectureProvider.notifier).createLecture(
                      title: title,
                      courseName: 'برمجة النظم (CS301)',
                      typeStr: typeStr,
                      locationName: locationController.text.trim(),
                      startTime: startTime,
                      endTime: endTime,
                    );

                if (ctx.mounted) {
                  NavigationService.safePop(ctx);
                }

                if (result.hasConflict) {
                  if (parentContext.mounted) {
                    showDialog(
                      context: parentContext,
                      builder: (dialogCtx) => AlertDialog(
                        title: const Row(
                          children: [
                            Icon(Icons.warning_amber_rounded, color: Colors.red),
                            SizedBox(width: 8),
                            Text('تنبه منع تعارض الأماكن'),
                          ],
                        ),
                        content: Text(result.message),
                        actions: [
                          TextButton(
                            onPressed: () => NavigationService.safePop(dialogCtx),
                            child: const Text('موافق'),
                          ),
                        ],
                      ),
                    );
                  }
                } else {
                  messenger.showSnackBar(
                    SnackBar(content: Text(result.message)),
                  );
                }
              },
              child: const Text('إضافة وتأكيد الجدولة'),
            ),
          ],
        ),
      ),
    );
  }

  void _showUploadRecordingDialog(String lectureId, String lectureTitle) {
    final urlController = TextEditingController(
      text: 'https://r2.cloudflare.com/jeasr-bucket/recordings/$lectureId.mp4',
    );

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('رفع التسجيل السحابي للمحاضرة'),
            Text(lectureTitle, style: TextStyle(fontSize: 12, color: Colors.grey[600])),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'مزود التخزين السحابي المحتسب: Cloudflare R2 / AWS S3',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppTheme.primaryTeal),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: urlController,
              decoration: const InputDecoration(
                labelText: 'رابط التسجيل السحابي (Recording URL)',
                prefixIcon: Icon(Icons.cloud_upload_outlined),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(ctx),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () async {
              final url = urlController.text.trim();
              if (url.isEmpty) return;

              final messenger = ScaffoldMessenger.of(context);
              await ref.read(adminLectureProvider.notifier).uploadRecordingUrl(lectureId, url);

              if (ctx.mounted) {
                NavigationService.safePop(ctx);
              }
              if (!mounted) return;
              messenger.showSnackBar(
                const SnackBar(content: Text('تم ربط وتأكيد حفظ رابط التسجيل السحابي بنجاح!')),
              );
            },
            child: const Text('حفظ الرابط'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lectureState = ref.watch(lectureProvider);
    final adminState = ref.watch(adminLectureProvider);

    return JeasrAppShell(
      title: 'شاشة عضو هيئة التدريس (إدارة المحاضرات)',
      roleOverride: UserRole.faculty,
      actions: [
        IconButton(
          tooltip: 'إضافة محاضرة',
          icon: const Icon(Icons.add_circle_outline),
          onPressed: _showCreateLectureDialog,
        ),
      ],
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showCreateLectureDialog,
        backgroundColor: AppTheme.primaryTeal,
        icon: const Icon(Icons.add, color: Colors.white),
        label: const Text('محاضرة جديدة', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Card(
              color: Colors.purple.shade700,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              child: const Padding(
                padding: EdgeInsets.all(20.0),
                child: Row(
                  children: [
                    Icon(Icons.school_rounded, color: Colors.white, size: 36),
                    SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'بوابة أعضاء هيئة التدريس (Faculty Portal)',
                            style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'إنشاء المحاضرات، رفع التسجيلات السحابية (Cloudflare R2/S3)، ومتابعة تحليلات التفاعل LectureEngagement',
                            style: TextStyle(color: Colors.white70, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),
            Text(
              'قائمة المحاضرات وتحليلات التفاعل (LectureEngagement)',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: AppTheme.primaryDark,
                  ),
            ),
            const SizedBox(height: 16),
            ...lectureState.lectures.map((lecture) {
              final engagement = adminState.engagements[lecture.id];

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
                          Text(
                            lecture.title,
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                          ),
                          IconButton(
                            icon: const Icon(Icons.delete_outline, color: Colors.red),
                            onPressed: () async {
                              final confirm = await showDialog<bool>(
                                context: context,
                                builder: (_) => AlertDialog(
                                  title: const Text('حذف المحاضرة'),
                                  content: const Text('هل أنت تأكد من حذف هذه المحاضرة وإلغاء جدولتها؟'),
                                  actions: [
                                    TextButton(
                                      onPressed: () => NavigationService.safePop(context, false),
                                      child: const Text('إلغاء'),
                                    ),
                                    ElevatedButton(
                                      style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
                                      onPressed: () => NavigationService.safePop(context, true),
                                      child: const Text('تأكيد الحذف'),
                                    ),
                                  ],
                                ),
                              );

                              if (confirm == true) {
                                await ref.read(adminLectureProvider.notifier).deleteLecture(lecture.id);
                              }
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'المادة: ${lecture.courseName} | المكان: ${lecture.locationName ?? "أونلاين"}',
                        style: TextStyle(color: Colors.grey[700], fontSize: 13),
                      ),
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: Colors.purple.shade50,
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: Colors.purple.shade100),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceAround,
                          children: [
                            Column(
                              children: [
                                const Text('عدد الحاضرين', style: TextStyle(fontSize: 11, color: Colors.purple)),
                                Text(
                                  '${engagement?.totalAttendees ?? 38} طالب',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                ),
                              ],
                            ),
                            Column(
                              children: [
                                const Text('متوسط البقاء', style: TextStyle(fontSize: 11, color: Colors.purple)),
                                Text(
                                  '${engagement?.averageStayMinutes ?? 52} دقيقة',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                ),
                              ],
                            ),
                            Column(
                              children: [
                                const Text('مؤشر التفاعل', style: TextStyle(fontSize: 11, color: Colors.purple)),
                                Text(
                                  '${engagement?.engagementScore ?? 91}%',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Colors.green),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 12),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          if (engagement?.recordingUrl != null)
                            Expanded(
                              child: Row(
                                children: [
                                  const Icon(Icons.play_circle_fill, color: Colors.purple, size: 18),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      'التسجيل السحابي: ${engagement!.recordingUrl}',
                                      style: const TextStyle(fontSize: 11, color: Colors.purple),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ],
                              ),
                            )
                          else
                            const Text('لم يتم رفع تسجيل سحابي بعد', style: TextStyle(fontSize: 11, color: Colors.grey)),
                          OutlinedButton.icon(
                            onPressed: () => _showUploadRecordingDialog(lecture.id, lecture.title),
                            icon: const Icon(Icons.cloud_upload, size: 16),
                            label: const Text('رفع تسجيل سحابي (R2/S3)', style: TextStyle(fontSize: 11)),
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
