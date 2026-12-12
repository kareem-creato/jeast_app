import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/network/api_client.dart';
import '../../../core/theme/app_theme.dart';
import '../domain/student_status_model.dart';
import '../providers/student_status_provider.dart';

import '../../../packages/design_system/jeasr_app_shell.dart';

class StudentStatusScreen extends ConsumerWidget {
  const StudentStatusScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final statusAsync = ref.watch(studentStatusProvider);

    return JeasrAppShell(
      title: 'حالة الطالب والإنجاز الأكاديمي',
      actions: [
        IconButton(
          tooltip: 'تحديث البيانات',
          icon: const Icon(Icons.refresh),
          onPressed: () {
            ref.read(studentStatusProvider.notifier).fetchStudentStatus();
          },
        ),
      ],
      body: statusAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, stack) => Center(child: Text(sanitizeApiError(err))),
        data: (status) => SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            children: [
              _buildOverviewBanner(context, status),
              const SizedBox(height: 20),
              LayoutBuilder(
                builder: (context, constraints) {
                  if (constraints.maxWidth > 900) {
                    return _buildWideDesktopGrid(context, ref, status);
                  } else {
                    return _buildCompactMobileStack(context, ref, status);
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildOverviewBanner(BuildContext context, StudentStatusModel status) {
    return Card(
      color: AppTheme.primaryTeal,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.15),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.person_rounded, size: 40, color: Colors.white),
            ),
            const SizedBox(width: 20),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    status.studentName,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 22,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'البريد الإلكتروني: ${status.studentEmail}',
                    style: const TextStyle(color: Colors.white70, fontSize: 13),
                  ),
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: Colors.amber,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                children: [
                  const Text('المعدل التراكمي', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.black87)),
                  Text(
                    '${status.overallGpa}',
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Colors.black),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // Layout 1: Wide Desktop / Web View (3 Columns)
  Widget _buildWideDesktopGrid(BuildContext context, WidgetRef ref, StudentStatusModel status) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Column 1: Attendance Section
        Expanded(
          flex: 4,
          child: Column(
            children: [
              _buildAttendanceOverviewCard(context, status),
              const SizedBox(height: 20),
              _buildCourseAttendanceList(context, status),
            ],
          ),
        ),
        const SizedBox(width: 20),

        // Column 2: Grades Section
        Expanded(
          flex: 4,
          child: _buildCourseGradesCard(context, status),
        ),
        const SizedBox(width: 20),

        // Column 3: Pending Assessments Section
        Expanded(
          flex: 3,
          child: _buildPendingAssessmentsCard(context, ref, status),
        ),
      ],
    );
  }

  // Layout 2: Compact Mobile View (Stacked Cards)
  Widget _buildCompactMobileStack(BuildContext context, WidgetRef ref, StudentStatusModel status) {
    return Column(
      children: [
        _buildAttendanceOverviewCard(context, status),
        const SizedBox(height: 20),
        _buildCourseAttendanceList(context, status),
        const SizedBox(height: 20),
        _buildCourseGradesCard(context, status),
        const SizedBox(height: 20),
        _buildPendingAssessmentsCard(context, ref, status),
      ],
    );
  }

  // Attendance Overall Card
  Widget _buildAttendanceOverviewCard(BuildContext context, StudentStatusModel status) {
    final pct = status.totalAttendancePercentage;
    final color = pct >= 90 ? Colors.green : (pct >= 75 ? Colors.orange : Colors.red);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.how_to_reg_rounded, color: AppTheme.primaryTeal),
                SizedBox(width: 10),
                Text(
                  'نسبة الحضور الإجمالية',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox(
                      width: 70,
                      height: 70,
                      child: CircularProgressIndicator(
                        value: pct / 100,
                        strokeWidth: 8,
                        color: color,
                        backgroundColor: Colors.grey.shade200,
                      ),
                    ),
                    Text(
                      '$pct%',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: color),
                    ),
                  ],
                ),
                const SizedBox(width: 20),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        pct >= 90 ? 'ممتاز! التزام تام بالمحاضرات' : 'حالة الحضور مستقرة',
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'إجمالي المقررات المسجلة: ${status.totalCoursesCount} مواد دراسية',
                        style: TextStyle(color: Colors.grey[600], fontSize: 12),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  // Attendance per Subject List
  Widget _buildCourseAttendanceList(BuildContext context, StudentStatusModel status) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'نسبة الحضور لكل مادة',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            ...status.attendances.map((item) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 14.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${item.courseName} (${item.courseCode})',
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                        ),
                        Text(
                          '${item.attendancePercentage}%',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            color: item.attendancePercentage >= 90 ? Colors.green : Colors.orange,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    LinearProgressIndicator(
                      value: item.attendancePercentage / 100,
                      minHeight: 6,
                      borderRadius: BorderRadius.circular(4),
                      color: item.attendancePercentage >= 90 ? Colors.green : Colors.orange,
                      backgroundColor: Colors.grey.shade200,
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'حضور: ${item.presentCount} | غياب: ${item.absentCount} | تأخير: ${item.lateCount}',
                      style: TextStyle(fontSize: 11, color: Colors.grey[600]),
                    ),
                  ],
                ),
              );
            }),
          ],
        ),
      ),
    );
  }

  // Grades Card
  Widget _buildCourseGradesCard(BuildContext context, StudentStatusModel status) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Row(
              children: [
                Icon(Icons.grade_rounded, color: Colors.amber),
                SizedBox(width: 10),
                Text(
                  'الدرجات والتقديرات في كل مادة',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                ),
              ],
            ),
            const SizedBox(height: 16),
            ...status.grades.map((grade) {
              return ExpansionTile(
                tilePadding: EdgeInsets.zero,
                leading: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(
                    color: AppTheme.primaryTeal.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    grade.letterGrade,
                    style: const TextStyle(fontWeight: FontWeight.bold, color: AppTheme.primaryDark),
                  ),
                ),
                title: Text(
                  grade.courseName,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                subtitle: Text('المعدل: ${grade.averageScore}%'),
                children: grade.gradeItems.map((item) {
                  return ListTile(
                    dense: true,
                    title: Text(item.title),
                    trailing: Text(
                      '${item.score} / ${item.maxScore} (${item.percentage}%)',
                      style: const TextStyle(fontWeight: FontWeight.bold),
                    ),
                  );
                }).toList(),
              );
            }),
          ],
        ),
      ),
    );
  }

  // Pending Assessments Card
  Widget _buildPendingAssessmentsCard(BuildContext context, WidgetRef ref, StudentStatusModel status) {
    final pending = status.pendingAssessments;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(20.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Row(
                  children: [
                    Icon(Icons.assignment_outlined, color: Colors.redAccent),
                    SizedBox(width: 8),
                    Text(
                      'التقييمات المتبقية',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                    ),
                  ],
                ),
                Chip(
                  label: Text('${pending.length}', style: const TextStyle(color: Colors.white, fontSize: 11)),
                  backgroundColor: Colors.redAccent,
                  padding: EdgeInsets.zero,
                ),
              ],
            ),
            const SizedBox(height: 16),
            if (pending.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 20.0),
                child: Center(
                  child: Text('رائع! أتممت جميع التقييمات والواجبات المطلوب تسليمها'),
                ),
              )
            else
              ...pending.map((item) {
                return Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.red.shade100),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        item.courseName,
                        style: TextStyle(fontSize: 11, color: Colors.red.shade800, fontWeight: FontWeight.bold),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        item.title,
                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              const Icon(Icons.timer_outlined, size: 14, color: Colors.red),
                              const SizedBox(width: 4),
                              Text(
                                'متبقي ${item.daysRemaining} أيام (${item.dueDate})',
                                style: const TextStyle(fontSize: 11, color: Colors.red),
                              ),
                            ],
                          ),
                          TextButton(
                            style: TextButton.styleFrom(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                              minimumSize: Size.zero,
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                            ),
                            onPressed: () async {
                              final text =
                                  await showDialog<String>(
                                context: context,
                                builder: (_) => _AssessmentSubmissionDialog(
                                  assessmentTitle: item.title,
                                ),
                              );
                              if (!context.mounted || text == null) return;
                              final messenger =
                                  ScaffoldMessenger.of(context);
                              final error = await ref
                                  .read(studentStatusProvider.notifier)
                                  .submitAssessment(
                                    item.id,
                                    submissionText: text,
                                  );
                              messenger.showSnackBar(
                                SnackBar(
                                  content: Text(
                                    error ??
                                        'تم تسليم التقييم وتسجيله لدى الخادم بنجاح.',
                                  ),
                                ),
                              );
                            },
                            child: const Text('تسليم الآن', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                          ),
                        ],
                      ),
                    ],
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}

/// Collects the actual submission text so the student action persists real
/// work on the server instead of only hiding the item locally.
class _AssessmentSubmissionDialog extends StatefulWidget {
  final String assessmentTitle;

  const _AssessmentSubmissionDialog({required this.assessmentTitle});

  @override
  State<_AssessmentSubmissionDialog> createState() =>
      _AssessmentSubmissionDialogState();
}

class _AssessmentSubmissionDialogState
    extends State<_AssessmentSubmissionDialog> {
  final TextEditingController _controller = TextEditingController();
  String? _validationError;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _controller.text.trim();
    if (text.isEmpty) {
      setState(() => _validationError = 'اكتب نص التسليم أولاً.');
      return;
    }
    Navigator.of(context).pop(text);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('تسليم: ${widget.assessmentTitle}'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'اكتب نص التسليم الذي سيُحفظ في حسابك لدى الخادم.',
            style: TextStyle(fontSize: 12, color: Colors.grey),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _controller,
            minLines: 3,
            maxLines: 8,
            maxLength: 20000,
            textDirection: TextDirection.rtl,
            decoration: InputDecoration(
              hintText: 'نص التسليم...',
              border: const OutlineInputBorder(),
              errorText: _validationError,
            ),
            onChanged: (_) {
              if (_validationError != null) {
                setState(() => _validationError = null);
              }
            },
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          onPressed: _submit,
          child: const Text('إرسال التسليم'),
        ),
      ],
    );
  }
}
