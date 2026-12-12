import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../auth/domain/user_role.dart';

class FacultyScheduleScreen extends ConsumerStatefulWidget {
  const FacultyScheduleScreen({super.key});

  @override
  ConsumerState<FacultyScheduleScreen> createState() => _FacultyScheduleScreenState();
}

class _FacultyScheduleScreenState extends ConsumerState<FacultyScheduleScreen> {
  bool _isLoading = true;
  String? _errorMessage;
  List<dynamic> _allLectures = [];
  int _selectedDayFilter = -1; // -1 means "All Days"

  // Arabic day names mapping (DateTime.weekday: 1=Mon, ..., 6=Sat, 7=Sun)
  static const Map<int, String> _weekdayArabic = {
    6: 'السبت',
    7: 'الأحد',
    1: 'الإثنين',
    2: 'الثلاثاء',
    3: 'الأربعاء',
    4: 'الخميس',
    5: 'الجمعة',
  };

  @override
  void initState() {
    super.initState();
    _fetchSchedule();
  }

  Future<void> _fetchSchedule() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final res = await client.get('/lectures');

      if (res is List) {
        setState(() {
          _allLectures = res;
        });
      } else if (res is Map && res['data'] is List) {
        setState(() {
          _allLectures = res['data'];
        });
      } else {
        setState(() {
          _allLectures = [];
        });
      }
    } catch (e) {
      setState(() {
        _errorMessage = 'تعذر تحميل الجدول الدراسي الأسبوعي: ${sanitizeApiError(e)}';
      });
    } finally {
      if (mounted) {
        setState(() {
          _isLoading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'الجدول الأسبوعي',
      roleOverride: UserRole.faculty,
      body: _buildBody(context),
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_isLoading) {
      return const Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CircularProgressIndicator(color: AppColors.electricViolet),
            SizedBox(height: 16),
            Text(
              'جارٍ تحميل الجدول الأكاديمي الأسبوعي...',
              style: TextStyle(fontSize: 14, color: AppColors.neutralTextMuted),
            ),
          ],
        ),
      );
    }

    if (_errorMessage != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.error_outline_rounded, color: AppColors.errorRed, size: 48),
              const SizedBox(height: 16),
              Text(
                _errorMessage!,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.errorRed),
              ),
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: _fetchSchedule,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('إعادة المحاولة'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.electricViolet,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
            ],
          ),
        ),
      );
    }

    if (_allLectures.isEmpty) {
      return RefreshIndicator(
        onRefresh: _fetchSchedule,
        color: AppColors.electricViolet,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: Container(
            alignment: Alignment.center,
            padding: const EdgeInsets.all(32.0),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox(height: 60),
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: AppColors.warmGold.withValues(alpha: 0.15),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(Icons.calendar_month_outlined, size: 64, color: AppColors.warmGold),
                ),
                const SizedBox(height: 24),
                const Text(
                  'لا توجد محاضرات مجدولة لهذا الأسبوع',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 10),
                const Text(
                  'يتم تحديث الجدول الدراسي فور اعتماد المواعيد من إدارة الكلية أو عند إضافة حصة جديدة.',
                  style: TextStyle(fontSize: 13, color: AppColors.lightTextMuted, height: 1.5),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 24),
                OutlinedButton.icon(
                  onPressed: _fetchSchedule,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('تحديث البيانات'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.electricViolet,
                    side: const BorderSide(color: AppColors.electricViolet),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    // Filter lectures by selected day
    final filteredLectures = _selectedDayFilter == -1
        ? _allLectures
        : _allLectures.where((l) {
            final stStr = l['startTime']?.toString();
            if (stStr == null) return false;
            final dt = DateTime.tryParse(stStr)?.toLocal();
            return dt != null && dt.weekday == _selectedDayFilter;
          }).toList();

    return RefreshIndicator(
      onRefresh: _fetchSchedule,
      color: AppColors.electricViolet,
      child: ListView(
        padding: const EdgeInsets.all(16.0),
        children: [
          // 1. Header Banner with Total Lectures count
          _buildScheduleBanner(_allLectures.length),
          const SizedBox(height: 16),

          // 2. Day Selector Tabs (Filter chips)
          _buildDaySelector(),
          const SizedBox(height: 16),

          // 3. Lectures List or Day Empty State
          if (filteredLectures.isEmpty)
            Container(
              padding: const EdgeInsets.all(32),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Colors.grey.shade200),
              ),
              child: Column(
                children: [
                  Icon(Icons.event_busy_outlined, size: 40, color: Colors.grey.shade400),
                  const SizedBox(height: 12),
                  Text(
                    'لا توجد محاضرات مجدولة في يوم ${_weekdayArabic[_selectedDayFilter] ?? ''}',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: AppColors.deepMidnightBlue),
                  ),
                ],
              ),
            )
          else
            ...filteredLectures.map((lec) => Padding(
                  padding: const EdgeInsets.only(bottom: 14.0),
                  child: _buildLectureCard(lec as Map<String, dynamic>),
                )),
        ],
      ),
    );
  }

  Widget _buildScheduleBanner(int totalCount) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.deepMidnightBlue, Color(0xFF3B1E7E), AppColors.electricViolet],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
        borderRadius: BorderRadius.circular(18),
        boxShadow: [
          BoxShadow(
            color: AppColors.deepMidnightBlue.withValues(alpha: 0.25),
            blurRadius: 12,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.15),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: AppColors.warmGold, width: 1.5),
            ),
            child: const Icon(Icons.calendar_month_rounded, color: AppColors.warmGold, size: 30),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'الجدول الدراسي لعضو هيئة التدريس',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
                ),
                const SizedBox(height: 4),
                Text(
                  'إجمالي الحصص المجدولة: $totalCount محاضرة',
                  style: const TextStyle(fontSize: 12, color: Colors.white70),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDaySelector() {
    // Days ordered starting Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday
    final daysOrder = [-1, 6, 7, 1, 2, 3, 4];

    return SizedBox(
      height: 42,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        itemCount: daysOrder.length,
        separatorBuilder: (ctx, idx) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final dayCode = daysOrder[index];
          final isSelected = _selectedDayFilter == dayCode;
          final label = dayCode == -1 ? 'كافة الأيام' : (_weekdayArabic[dayCode] ?? '');

          return ChoiceChip(
            label: Text(label),
            selected: isSelected,
            selectedColor: AppColors.electricViolet,
            backgroundColor: Colors.grey.shade100,
            labelStyle: TextStyle(
              color: isSelected ? Colors.white : AppColors.deepMidnightBlue,
              fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
              fontSize: 12,
            ),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(
                color: isSelected ? AppColors.electricViolet : Colors.grey.shade300,
              ),
            ),
            showCheckmark: false,
            onSelected: (bool selected) {
              setState(() {
                _selectedDayFilter = selected ? dayCode : -1;
              });
            },
          );
        },
      ),
    );
  }

  Widget _buildLectureCard(Map<String, dynamic> lec) {
    final title = lec['title']?.toString() ?? 'محاضرة بدون عنوان';
    final course = lec['course'] as Map? ?? {};
    final courseName = course['name']?.toString() ?? 'مقرر دراسي';
    final courseCode = course['code']?.toString() ?? '';
    final type = lec['type']?.toString() ?? 'IN_PERSON';
    final status = lec['status']?.toString() ?? 'SCHEDULED';
    final location = lec['locationName']?.toString() ?? (type == 'ONLINE' ? 'فصل افتراضي أونلاين' : 'قاعة دراسية');

    final dept = (lec['department'] as Map?)?['name']?.toString();
    final level = (lec['academicLevel'] as Map?)?['name']?.toString();

    // Parse timing
    final startTimeStr = lec['startTime']?.toString();
    final endTimeStr = lec['endTime']?.toString();
    DateTime? startDt = startTimeStr != null ? DateTime.tryParse(startTimeStr)?.toLocal() : null;
    DateTime? endDt = endTimeStr != null ? DateTime.tryParse(endTimeStr)?.toLocal() : null;

    String dayName = '';
    String timeRange = '';
    String dateFormatted = '';

    if (startDt != null) {
      dayName = _weekdayArabic[startDt.weekday] ?? '';
      dateFormatted = DateFormat('yyyy/MM/dd').format(startDt);
      final startTimeFmt = DateFormat('hh:mm a').format(startDt);
      final endTimeFmt = endDt != null ? DateFormat('hh:mm a').format(endDt) : '';
      timeRange = endTimeFmt.isNotEmpty ? '$startTimeFmt - $endTimeFmt' : startTimeFmt;
    }

    final isOnline = type == 'ONLINE';

    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Colors.grey.shade200),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Row 1: Day & Time + Status Chip
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: AppColors.electricViolet.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.access_time_rounded, size: 14, color: AppColors.electricViolet),
                          const SizedBox(width: 6),
                          Text(
                            dayName.isNotEmpty ? '$dayName ($timeRange)' : timeRange,
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.bold,
                              color: AppColors.electricViolet,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                _buildStatusBadge(status),
              ],
            ),
            const SizedBox(height: 12),

            // Row 2: Course Name & Code
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: isOnline
                        ? Colors.teal.shade50
                        : AppColors.electricViolet.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    isOnline ? Icons.live_tv_rounded : Icons.menu_book_rounded,
                    color: isOnline ? Colors.teal.shade700 : AppColors.electricViolet,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        courseName,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.bold,
                          color: AppColors.deepMidnightBlue,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          if (courseCode.isNotEmpty) ...[
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: Colors.grey.shade100,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(color: Colors.grey.shade300),
                              ),
                              child: Text(
                                courseCode,
                                style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Colors.black87),
                              ),
                            ),
                            const SizedBox(width: 8),
                          ],
                          Text(
                            dateFormatted,
                            style: const TextStyle(fontSize: 11, color: AppColors.lightTextMuted),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Title of Lecture
            Text(
              title,
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.lightTextSecondary),
            ),
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 10),

            // Bottom metadata: Location, Type, Dept/Level
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                _buildTag(
                  isOnline ? Icons.cloud_outlined : Icons.place_outlined,
                  location,
                  isOnline ? Colors.teal.shade700 : AppColors.burgundy,
                ),
                _buildTag(
                  isOnline ? Icons.sensors_rounded : Icons.domain_rounded,
                  isOnline ? 'محاضرة أونلاين' : 'محاضرة حضورية',
                  isOnline ? Colors.teal.shade700 : Colors.indigo,
                ),
                if (dept != null && dept.isNotEmpty)
                  _buildTag(Icons.account_balance_outlined, dept, Colors.blueGrey),
                if (level != null && level.isNotEmpty)
                  _buildTag(Icons.military_tech_outlined, level, AppColors.electricViolet),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTag(IconData icon, String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: color.withValues(alpha: 0.2)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 4),
          Text(
            text,
            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
          ),
        ],
      ),
    );
  }

  Widget _buildStatusBadge(String status) {
    Color bg;
    Color fg;
    String label;

    switch (status) {
      case 'COMPLETED':
        bg = Colors.green.shade50;
        fg = Colors.green.shade700;
        label = 'مكتملة';
        break;
      case 'IN_PROGRESS':
        bg = Colors.blue.shade50;
        fg = Colors.blue.shade700;
        label = 'جارية الآن';
        break;
      case 'CANCELLED':
        bg = Colors.red.shade50;
        fg = Colors.red.shade700;
        label = 'ملغاة';
        break;
      case 'SCHEDULED':
      default:
        bg = Colors.orange.shade50;
        fg = Colors.orange.shade700;
        label = 'مجدولة';
        break;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: fg),
      ),
    );
  }
}
