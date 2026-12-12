import 'dart:async';

import '../../../core/router/navigation_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/network/api_client.dart';
import '../../auth/domain/user_role.dart';
import '../../lecture/providers/lecture_provider.dart';
import '../../lecture/domain/lecture_model.dart';
import '../providers/admin_lecture_provider.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import 'hourly_scheduling.dart';
import 'hourly_scheduler.dart';

class FacultyLecturesScreen extends ConsumerStatefulWidget {
  const FacultyLecturesScreen({super.key});

  @override
  ConsumerState<FacultyLecturesScreen> createState() => _FacultyLecturesScreenState();
}

class _FacultyLecturesScreenState extends ConsumerState<FacultyLecturesScreen> {
  Future<void> _showCreateLectureDialog() async {
    // A real course assigned to staff is required by the backend.
    // Never fabricate a course name/id in the client.
    List<dynamic> courses = const [];
    List<dynamic> academicYears = const [];
    try {
      final response = await ref.read(apiClientProvider).get('/faculty/courses');
      if (response is List) courses = response;
    } catch (_) {
      courses = const [];
    }
    try {
      final years = await ref.read(apiClientProvider).get('/academic-years');
      if (years is List) academicYears = years;
    } catch (_) {
      academicYears = const [];
    }
    if (!mounted) return;
    if (courses.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('لا توجد مواد مكلّف بها لإنشاء محاضرة.')),
      );
      return;
    }

    final courseList = courses.whereType<Map>().toList();
    String courseId = (courseList.isNotEmpty ? courseList.first['id'] ?? '' : '').toString();
    // actual assigned lecturer for selected course (not assume admin is lecturer)
    String? facultyId = _assignedFacultyId(courseList.firstWhere((c) => c['id']?.toString() == courseId, orElse: () => <String, dynamic>{}));
    String? academicYearId;
    for (final y in academicYears.whereType<Map>()) {
      if (y['isCurrent'] == true) {
        academicYearId = y['id']?.toString();
        break;
      }
    }
    academicYearId ??= academicYears.whereType<Map>().isNotEmpty ? academicYears.whereType<Map>().first['id']?.toString() : null;

    final titleController = TextEditingController();
    final locationController = TextEditingController(text: 'قاعة 302 - مبنى الحاسبات');
    String typeStr = 'IN_PERSON';
    final today = DateTime.now();
    DateTime lectureDate = DateTime(today.year, today.month, today.day);
    TimeOfDay startOfDay = const TimeOfDay(hour: 8, minute: 0);
    TimeOfDay endOfDay = const TimeOfDay(hour: 10, minute: 0);
    bool submitting = false;

    DateTime combineTime(DateTime d, TimeOfDay t) => DateTime(d.year, d.month, d.day, t.hour, t.minute);

    String two(int v) => v.toString().padLeft(2, '0');
    String fmtDate(DateTime d) => '${d.year}-${two(d.month)}-${two(d.day)}';
    String fmtTime(TimeOfDay t) => '${two(t.hour)}:${two(t.minute)}';

    await showDialog(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (ctx, setStateDialog) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: const Text('إنشاء محاضرة جديدة'),
          content: SingleChildScrollView(
            child: Column(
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
                // Course selection (real assigned courses)
                DropdownButtonFormField<String>(
                  initialValue: courseId.isNotEmpty ? courseId : null,
                  decoration: const InputDecoration(labelText: 'المقرر الدراسي'),
                  items: courseList
                      .map((c) => DropdownMenuItem<String>(
                            value: c['id']?.toString(),
                            child: Text(c['name']?.toString() ?? 'مقرر'),
                          ))
                      .toList(),
                  onChanged: (val) {
                    if (val == null) return;
                    setStateDialog(() {
                      courseId = val;
                      facultyId = _assignedFacultyId(
                        courseList.firstWhere((c) => c['id']?.toString() == val, orElse: () => <String, dynamic>{}),
                      );
                    });
                  },
                ),
                const SizedBox(height: 12),
                // Academic year (real AcademicYear.id; optional; backend re-validates tenant)
                DropdownButtonFormField<String>(
                  initialValue: academicYearId,
                  decoration: const InputDecoration(labelText: 'السنة الدراسية (اختياري)'),
                  items: [
                    const DropdownMenuItem<String>(value: null, child: Text('غير محددة')),
                    ...academicYears.whereType<Map>().map(
                          (y) => DropdownMenuItem<String>(
                            value: y['id']?.toString(),
                            child: Text(y['name']?.toString() ?? 'سنة'),
                          ),
                        ),
                  ],
                  onChanged: (val) => setStateDialog(() => academicYearId = val),
                ),
                const SizedBox(height: 12),
                // Date picker
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.calendar_today),
                  title: Text('التاريخ: ${fmtDate(lectureDate)}'),
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: ctx,
                      initialDate: lectureDate,
                      firstDate: DateTime(2020),
                      lastDate: DateTime(2100),
                    );
                    if (picked != null) setStateDialog(() => lectureDate = DateTime(picked.year, picked.month, picked.day));
                  },
                ),
                // Start time picker (manual-editable via TimePicker)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.schedule),
                  title: Text('وقت البداية: ${fmtTime(startOfDay)}'),
                  onTap: () async {
                    final picked = await showTimePicker(context: ctx, initialTime: startOfDay);
                    if (picked != null) setStateDialog(() => startOfDay = picked);
                  },
                ),
                // End time picker (independent)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.schedule_send),
                  title: Text('وقت النهاية: ${fmtTime(endOfDay)}'),
                  onTap: () async {
                    final picked = await showTimePicker(context: ctx, initialTime: endOfDay);
                    if (picked != null) setStateDialog(() => endOfDay = picked);
                  },
                ),
                // Show chosen times before saving
                Text(
                  'المحاضرة: ${fmtDate(lectureDate)} ${fmtTime(startOfDay)} → ${fmtTime(endOfDay)}',
                  style: const TextStyle(fontSize: 12, color: Colors.grey),
                ),
                const SizedBox(height: 12),
                DropdownButton<String>(
                  value: typeStr,
                  items: const [
                    DropdownMenuItem(value: 'IN_PERSON', child: Text('حضورية (قاعة)')),
                    DropdownMenuItem(value: 'ONLINE', child: Text('أونلاين (Live)')),
                  ],
                  onChanged: (val) {
                    if (val != null) setStateDialog(() => typeStr = val);
                  },
                ),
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
          ),
          actions: [
            TextButton(
              onPressed: submitting ? null : () => NavigationService.safePop(ctx),
              child: const Text('إلغاء'),
            ),
            ElevatedButton(
              onPressed: submitting
                  ? null // prevent accidental duplicate submissions
                  : () async {
                      final title = titleController.text.trim();
                      if (title.isEmpty) return;
                      if (courseId.isEmpty) {
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اختر مقررًا.')));
                        return;
                      }

                      final startTime = combineTime(lectureDate, startOfDay);
                      final endTime = combineTime(lectureDate, endOfDay);
                      // End must be after start; no fixed 2h duration; no silent success.
                      if (!endTime.isAfter(startTime)) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('وقت النهاية يجب أن يكون بعد وقت البداية.')),
                        );
                        return;
                      }

                      setStateDialog(() => submitting = true);
                      final messenger = ScaffoldMessenger.of(context);
                      final parentContext = context;

                      final result = await ref.read(adminLectureProvider.notifier).createLecture(
                            title: title,
                            courseId: courseId,
                            typeStr: typeStr,
                            locationName: locationController.text.trim(),
                            startTime: startTime, // explicit, not now+2h
                            endTime: endTime, // explicit, not now+4h
                            academicYearId: academicYearId, // actual AcademicYear.id or null
                            facultyId: facultyId, // actual assigned lecturer or null
                          );

                      // reset before pop; no setState on disposed dialog
setStateDialog(() => submitting = false);
if (ctx.mounted) NavigationService.safePop(ctx);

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
                                  child: const Text('حسنًا'),
                                ),
                              ],
                            ),
                          );
                        }
                      } else if (result.success) {
                        // success shown only after server confirms createLecture resolved
                        messenger.showSnackBar(SnackBar(content: Text(result.message)));
                      }
                      setStateDialog(() => submitting = false);
                    },
              child: submitting ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('إنشاء'),
            ),
          ],
        ),
      ),
    );
  }

  String? _assignedFacultyId(Map course) {
    final fcs = course['facultyCourses'];
    if (fcs is List && fcs.isNotEmpty) {
      final first = fcs.first;
      if (first is Map) return (first['facultyId'] ?? first['id'] ?? '').toString().isEmpty ? null : (first['facultyId'] ?? first['id']).toString();
    }
    final f = course['facultyId'];
    if (f != null && f.toString().isNotEmpty) return f.toString();
    return null;
  }

  void _showUploadRecordingDialog(String lectureId, String lectureTitle) {
    // Never prefill a guessed provider URL: the recording owner must supply
    // the real HTTPS object URL.
    final urlController = TextEditingController();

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
              final saved = await ref
                  .read(adminLectureProvider.notifier)
                  .uploadRecordingUrl(lectureId, url);

              if (ctx.mounted) {
                NavigationService.safePop(ctx);
              }
              if (!mounted) return;
              final error = ref.read(adminLectureProvider).error;
              messenger.showSnackBar(
                SnackBar(
                  content: Text(
                    saved
                        ? 'تم ربط وحفظ رابط التسجيل السحابي بنجاح.'
                        : (error ??
                            'تعذر حفظ رابط التسجيل السحابي. حاول مجدداً.'),
                  ),
                ),
              );
            },
            child: const Text('حفظ الرابط'),
          ),
        ],
      ),
    );
  }

  DateTime _nextWeekdayAt(DateTime original, int weekday) {
    final now = DateTime.now();
    final daysAhead = (weekday - now.weekday + 7) % 7;
    final offset = daysAhead == 0 ? 7 : daysAhead;
    final local = original.toLocal();
    return DateTime(
      now.year,
      now.month,
      now.day + offset,
      local.hour,
      local.minute,
    );
  }

  /// Start of current week (Monday local midnight).
  DateTime _weekStart() {
    final now = DateTime.now();
    final startOfDay = DateTime(now.year, now.month, now.day);
    return startOfDay.subtract(Duration(days: (startOfDay.weekday - DateTime.monday + 7) % 7));
  }

  List<HourlyScheduleItem> _hourlyItems() {
    final day = _weekStart().add(const Duration(days: 1));
    final dayStart = DateTime(day.year, day.month, day.day);
    final dayEnd = dayStart.add(const Duration(days: 1));
    final items = <HourlyScheduleItem>[];
    for (final lecture in ref.read(lectureProvider).lectures) {
      final parsed = HourlyScheduleItem.tryParse(
        id: lecture.id,
        title: lecture.title,
        startTime: lecture.startTime,
        endTime: lecture.endTime,
        facultyId: lecture.facultyId,
        locationName: lecture.locationName,
        institutionId: lecture.institutionId,
        isInPerson: lecture.type == LectureType.inPerson,
      );
      if (parsed == null) continue;
      final s = parsed.start.toLocal();
      // include events overlapping this day
      if (s.isBefore(dayEnd) && parsed.end.toLocal().isAfter(dayStart)) {
        items.add(parsed);
      }
    }
    return items;
  }

  /// Real drag-and-drop target row: dropping a lecture card moves it to that
  /// weekday at the same local time. Persistence and conflict checks are done
  /// by the protected `/lectures/:id/reschedule` endpoint.
  Widget _buildRescheduleDropTargets() {
    const days = <int, String>{
      DateTime.saturday: 'السبت',
      DateTime.sunday: 'الأحد',
      DateTime.monday: 'الإثنين',
      DateTime.tuesday: 'الثلاثاء',
      DateTime.wednesday: 'الأربعاء',
      DateTime.thursday: 'الخميس',
      DateTime.friday: 'الجمعة',
    };

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: days.entries.map((entry) {
        return DragTarget<String>(
          onWillAcceptWithDetails: (_) => true,
          onAcceptWithDetails: (details) async {
            final lectureId = details.data;
            for (final lecture in ref.read(lectureProvider).lectures) {
              if (lecture.id != lectureId) continue;
              final original = DateTime.tryParse(lecture.startTime);
              if (original == null) return;
              final messenger = ScaffoldMessenger.of(context);
              await ref
                  .read(adminLectureProvider.notifier)
                  .rescheduleLectureDragDrop(
                    lecture.id,
                    _nextWeekdayAt(original, entry.key),
                  );
              if (!mounted) return;
              final error = ref.read(adminLectureProvider).error;
              messenger.showSnackBar(
                SnackBar(
                  content: Text(
                    error ?? 'تم نقل المحاضرة إلى ${entry.value}.',
                  ),
                ),
              );
              return;
            }
          },
          builder: (context, candidate, rejected) {
            final highlighted = candidate.isNotEmpty;
            return Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(
                color: highlighted
                    ? AppTheme.primaryTeal
                    : AppTheme.primaryTeal.withValues(alpha: 0.08),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: AppTheme.primaryTeal),
              ),
              child: Text(
                entry.value,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  color: highlighted ? Colors.white : AppTheme.primaryTeal,
                ),
              ),
            );
          },
        );
      }).toList(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final lectureState = ref.watch(lectureProvider);
    final adminState = ref.watch(adminLectureProvider);

    // Load real engagement rows once the authenticated lecture list is ready.
    if (!lectureState.isLoading &&
        lectureState.lectures.isNotEmpty &&
        adminState.engagements.isEmpty &&
        !adminState.isProcessing) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        unawaited(ref.read(adminLectureProvider.notifier).loadEngagements());
      });
    }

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
            const SizedBox(height: 8),
            Text(
              'لإعادة الجدولة: اضغط مطولاً على بطاقة المحاضرة واسحبها إلى اليوم الجديد.',
              style: TextStyle(fontSize: 12, color: Colors.grey[700]),
            ),
            const SizedBox(height: 8),
            _buildRescheduleDropTargets(),
            const SizedBox(height: 16),
            // Phase-3 hour-level drag scheduling on top of the same protected
            // /lectures/:id/reschedule endpoint. Backend stays authoritative.
            HourlyScheduler(
              day: _weekStart().add(const Duration(days: 1)),
              items: _hourlyItems(),
              conflictingIds: const <String>{},
              onReschedule: (draft) async {
                final messenger = ScaffoldMessenger.of(context);
                final ok = await ref
                    .read(adminLectureProvider.notifier)
                    .rescheduleLectureDragDrop(
                      draft.lectureId,
                      draft.proposedStart,
                      end: draft.proposedEnd,
                    );
                if (!mounted) return ok;
                final error = ref.read(adminLectureProvider).error;
                messenger.showSnackBar(SnackBar(
                  content: Text(ok
                      ? 'تمت إعادة الجدولة وحفظها.'
                      : (error ?? 'تعذر الحفظ؛ تمت استعادة الوقت السابق.')),
                ));
                return ok;
              },
            ),
            const SizedBox(height: 20),
            ...lectureState.lectures.map((lecture) {
              final engagement = adminState.engagements[lecture.id];

              return LongPressDraggable<String>(
                data: lecture.id,
                feedback: Material(
                  elevation: 6,
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    width: 240,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      lecture.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                  ),
                ),
                child: Card(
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
                                  engagement == null
                                      ? '—'
                                      : '${engagement.totalAttendees} طالب',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                ),
                              ],
                            ),
                            Column(
                              children: [
                                const Text('متوسط البقاء', style: TextStyle(fontSize: 11, color: Colors.purple)),
                                Text(
                                  engagement == null
                                      ? '—'
                                      : '${engagement.averageStayMinutes} دقيقة',
                                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                                ),
                              ],
                            ),
                            Column(
                              children: [
                                const Text('مؤشر التفاعل', style: TextStyle(fontSize: 11, color: Colors.purple)),
                                Text(
                                  engagement == null
                                      ? '—'
                                      : '${engagement.engagementScore}%',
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
              ),
            );
          }),
          ],
        ),
      ),
    );
  }
}
