import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:share_plus/share_plus.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/services.dart' show rootBundle;
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class CohortStatusReportScreen extends ConsumerStatefulWidget {
  const CohortStatusReportScreen({super.key});

  @override
  ConsumerState<CohortStatusReportScreen> createState() =>
      _CohortStatusReportScreenState();
}

class _CohortStatusReportScreenState
    extends ConsumerState<CohortStatusReportScreen> {
  List<dynamic> _departments = [];
  List<dynamic> _academicLevels = [];

  String? _selectedDepartmentId;
  String? _selectedAcademicLevelId;

  bool _isLoadingMetaData = false;
  bool _isGeneratingReport = false;
  String? _errorMessage;

  Map<String, dynamic>? _reportData;

  @override
  void initState() {
    super.initState();
    _loadDepartments();
  }

  Future<void> _loadDepartments() async {
    setState(() => _isLoadingMetaData = true);
    try {
      final client = ref.read(apiClientProvider);
      final list = await client.get('/departments');
      if (mounted) {
        setState(() {
          _departments = list is List ? list : [];
          if (_departments.isNotEmpty) {
            _selectedDepartmentId = _departments.first['id'];
            _loadAcademicLevelsForDepartment(_selectedDepartmentId!);
          }
        });
      }
    } catch (e) {
      if (mounted) setState(() => _errorMessage = sanitizeApiError(e));
    } finally {
      if (mounted) setState(() => _isLoadingMetaData = false);
    }
  }

  Future<void> _loadAcademicLevelsForDepartment(String deptId) async {
    try {
      final client = ref.read(apiClientProvider);
      final list = await client.get(
        '/academic-levels',
        queryParams: {'departmentId': deptId},
      );
      if (mounted) {
        setState(() {
          _academicLevels = list is List ? list : [];
          if (_academicLevels.isNotEmpty) {
            _selectedAcademicLevelId = _academicLevels.first['id'];
          } else {
            _selectedAcademicLevelId = null;
          }
        });
      }
    } catch (_) {}
  }

  Future<void> _generateReport() async {
    if (_selectedDepartmentId == null || _selectedAcademicLevelId == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('يرجى اختيار القسم والسنة الدراسية أولاً'),
        ),
      );
      return;
    }

    setState(() {
      _isGeneratingReport = true;
      _errorMessage = null;
      _reportData = null;
    });

    try {
      final client = ref.read(apiClientProvider);
      final response = await client.post(
        '/reports/cohort-status',
        body: {
          'departmentId': _selectedDepartmentId,
          'academicLevelId': _selectedAcademicLevelId,
        },
      );

      if (mounted) {
        setState(() {
          _reportData = response is Map<String, dynamic> ? response : null;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _errorMessage = sanitizeApiError(e));
      }
    } finally {
      if (mounted) setState(() => _isGeneratingReport = false);
    }
  }

  Future<pw.Document> _buildPdfDocument() async {
    final pdf = pw.Document();
    // Arabic fonts are bundled with the app. Downloading them at report time
    // made PDF export depend on a third-party CDN and failed offline.
    final fontData = await rootBundle.load('assets/fonts/NotoNaskhArabic-Regular.ttf');
    final fontBoldData = await rootBundle.load('assets/fonts/NotoNaskhArabic-Bold.ttf');
    final font = pw.Font.ttf(fontData);
    final fontBold = pw.Font.ttf(fontBoldData);

    final meta = _reportData?['metadata'] ?? {};
    final students = _reportData?['studentsSummary'] ?? {};
    final academic = _reportData?['academicPerformance'] ?? {};
    final bestStudent = _reportData?['bestStudent'];
    final attendance = _reportData?['attendanceSummary'] ?? {};
    final ai = _reportData?['aiAnalysis'] ?? {};
    final facultyList = (_reportData?['facultyLoads'] as List?) ?? [];
    final courseDetails = (_reportData?['courseDetails'] as List?) ?? [];
    final studentDetails = (_reportData?['studentDetails'] as List?) ?? [];

    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        textDirection: pw.TextDirection.rtl,
        build: (pw.Context context) {
          return [
            pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                // Header
                pw.Container(
                  padding: const pw.EdgeInsets.all(12),
                  decoration: const pw.BoxDecoration(color: PdfColors.blue900),
                  child: pw.Row(
                    mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                    children: [
                      pw.Text(
                        'منصة جسور التعليمية (JEASR)',
                        style: pw.TextStyle(
                          font: fontBold,
                          color: PdfColors.white,
                          fontSize: 16,
                        ),
                      ),
                      pw.Text(
                        'تقرير حالة الدفعة الأكاديمية',
                        style: pw.TextStyle(
                          font: fontBold,
                          color: PdfColors.amber,
                          fontSize: 14,
                        ),
                      ),
                    ],
                  ),
                ),
                pw.SizedBox(height: 12),

                // Metadata
                pw.Text(
                  'المؤسسة: ${meta['institutionName'] ?? ''}',
                  style: pw.TextStyle(font: font, fontSize: 11),
                ),
                pw.Text(
                  'القسم: ${meta['departmentName'] ?? ''} | المستوى: ${meta['academicLevelName'] ?? ''}',
                  style: pw.TextStyle(font: font, fontSize: 11),
                ),
                pw.Text(
                  'تاريخ الإنشاء: ${meta['generatedAt'] ?? ''}',
                  style: pw.TextStyle(
                    font: font,
                    fontSize: 9,
                    color: PdfColors.grey700,
                  ),
                ),
                pw.Divider(),

                // Overview Stats
                pw.Text(
                  '1. نظرة عامة على الدفعة:',
                  style: pw.TextStyle(
                    font: fontBold,
                    fontSize: 13,
                    color: PdfColors.blue800,
                  ),
                ),
                pw.Text(
                  'إجمالي الطلاب: ${students['totalStudents'] ?? 0} (نشط: ${students['activeStudents'] ?? 0} | غير نشط: ${students['inactiveStudents'] ?? 0})',
                  style: pw.TextStyle(font: font, fontSize: 11),
                ),
                pw.Text(
                  'متوسط درجات الدفعة: ${academic['averageGradePercentage'] ?? 'غير متاح'}%',
                  style: pw.TextStyle(font: font, fontSize: 11),
                ),
                pw.Text(
                  'نسبة الحضور الإجمالية: ${attendance['attendancePercentage'] ?? 'غير متاح'}%',
                  style: pw.TextStyle(font: font, fontSize: 11),
                ),
                pw.Text(
                  'سجلات الحضور: ${attendance['totalAttendanceRecords'] ?? 0} (حاضر: ${attendance['presentCount'] ?? 0} | متأخر: ${attendance['lateCount'] ?? 0} | غائب: ${attendance['absentCount'] ?? 0} | بعذر: ${attendance['excusedCount'] ?? 0})',
                  style: pw.TextStyle(font: font, fontSize: 10),
                ),
                pw.SizedBox(height: 10),

                pw.Text(
                  'تفاصيل المقررات:',
                  style: pw.TextStyle(
                    font: fontBold,
                    fontSize: 13,
                    color: PdfColors.blue800,
                  ),
                ),
                pw.TableHelper.fromTextArray(
                  context: context,
                  headers: [
                    'المقرر',
                    'كود المقرر',
                    'المسجلون',
                    'لديهم درجات',
                    'متوسط الدرجات',
                    'الحضور',
                  ],
                  data: courseDetails
                      .map(
                        (c) => [
                          c['courseName'] ?? '',
                          c['courseCode'] ?? '',
                          '${c['enrolledStudentsCount'] ?? 0}',
                          '${c['studentsWithGradesCount'] ?? 0}',
                          c['averageGradePercentage'] == null
                              ? 'لا توجد بيانات'
                              : '${c['averageGradePercentage']}%',
                          c['attendancePercentage'] == null
                              ? 'لا توجد بيانات'
                              : '${c['attendancePercentage']}%',
                        ],
                      )
                      .toList(),
                  cellStyle: pw.TextStyle(font: font, fontSize: 8),
                  headerStyle: pw.TextStyle(
                    font: fontBold,
                    fontSize: 8,
                    color: PdfColors.white,
                  ),
                  headerDecoration: const pw.BoxDecoration(
                    color: PdfColors.blue800,
                  ),
                ),
                pw.SizedBox(height: 10),
                pw.Text(
                  'تفاصيل الطلاب:',
                  style: pw.TextStyle(
                    font: fontBold,
                    fontSize: 13,
                    color: PdfColors.blue800,
                  ),
                ),
                pw.TableHelper.fromTextArray(
                  context: context,
                  headers: [
                    'الطالب',
                    'الحالة',
                    'المقررات',
                    'متوسط الدرجات',
                    'الحضور',
                  ],
                  data: studentDetails
                      .map(
                        (s) => [
                          s['studentLabel'] ?? 'طالب',
                          s['status'] ?? '',
                          '${s['coursesEnrolledCount'] ?? 0}',
                          s['averageGradePercentage'] == null
                              ? 'لا توجد بيانات'
                              : '${s['averageGradePercentage']}%',
                          s['attendancePercentage'] == null
                              ? 'لا توجد بيانات'
                              : '${s['attendancePercentage']}%',
                        ],
                      )
                      .toList(),
                  cellStyle: pw.TextStyle(font: font, fontSize: 8),
                  headerStyle: pw.TextStyle(
                    font: fontBold,
                    fontSize: 8,
                    color: PdfColors.white,
                  ),
                  headerDecoration: const pw.BoxDecoration(
                    color: PdfColors.blue800,
                  ),
                ),
                pw.SizedBox(height: 10),

                // Best Student
                if (bestStudent != null) ...[
                  pw.Text(
                    '2. الطالب الأعلى إنجازاً بالدفعة:',
                    style: pw.TextStyle(
                      font: fontBold,
                      fontSize: 13,
                      color: PdfColors.teal800,
                    ),
                  ),
                  pw.Text(
                    'الطالب الأعلى تحصيلاً | المعدل التراكمي الموزون: ${bestStudent['averagePercentage']}%',
                    style: pw.TextStyle(font: fontBold, fontSize: 11),
                  ),
                  pw.SizedBox(height: 10),
                ],

                // Faculty Load Table
                pw.Text(
                  '3. عبء هيئة التدريس وساعات المحاضرات المجدولة:',
                  style: pw.TextStyle(
                    font: fontBold,
                    fontSize: 13,
                    color: PdfColors.purple800,
                  ),
                ),
                pw.TableHelper.fromTextArray(
                  context: context,
                  headers: [
                    'عضو هيئة التدريس',
                    'البريد الأكاديمي',
                    'المقررات',
                    'الساعات المجدولة',
                  ],
                  data: facultyList
                      .map(
                        (f) => [
                          f['name'] ?? '',
                          f['email'] ?? '',
                          '${f['coursesTaughtCount'] ?? 0}',
                          f['scheduledTeachingHours'] != null
                              ? '${f['scheduledTeachingHours']} ساعة'
                              : 'غير مجدولة',
                        ],
                      )
                      .toList(),
                  cellStyle: pw.TextStyle(font: font, fontSize: 9),
                  headerStyle: pw.TextStyle(
                    font: fontBold,
                    fontSize: 9,
                    color: PdfColors.white,
                  ),
                  headerDecoration: const pw.BoxDecoration(
                    color: PdfColors.blue800,
                  ),
                ),
                pw.SizedBox(height: 12),

                // AI Analysis Section
                pw.Text(
                  '4. التحليل الذكي التلقائي (${ai['modelUsed'] ?? 'غير محدد'}):',
                  style: pw.TextStyle(
                    font: fontBold,
                    fontSize: 13,
                    color: PdfColors.deepOrange900,
                  ),
                ),
                pw.Text(
                  ai['executiveSummary'] ?? '',
                  style: pw.TextStyle(font: font, fontSize: 10),
                ),
                pw.SizedBox(height: 6),
                pw.Text(
                  'التوصيات الإدارية والمقترحات:',
                  style: pw.TextStyle(font: fontBold, fontSize: 11),
                ),
                ...((ai['recommendations'] as List?) ?? []).map(
                  (rec) => pw.Text(
                    '• $rec',
                    style: pw.TextStyle(font: font, fontSize: 9),
                  ),
                ),
              ],
            ),
          ];
        },
      ),
    );
    return pdf;
  }

  void _sharePdfOnMobile() async {
    final pdf = await _buildPdfDocument();
    final bytes = await pdf.save();

    final meta = _reportData?['metadata'] ?? {};
    final fileName =
        'jeasr_cohort_report_${meta['departmentName']}_${meta['academicLevelName']}.pdf';

    await Share.shareXFiles([
      XFile.fromData(bytes, name: fileName, mimeType: 'application/pdf'),
    ], text: 'تقرير حالة الدفعة الأكاديمية - منصة جسور التعليمية');
  }

  void _printOrDownloadPdf() async {
    final pdf = await _buildPdfDocument();
    final bytes = await pdf.save();
    final meta = _reportData?['metadata'] ?? {};
    final fileName =
        'jeasr_cohort_report_${meta['departmentName']}_${meta['academicLevelName']}.pdf';

    await Printing.sharePdf(bytes: bytes, filename: fileName);
  }

  @override
  Widget build(BuildContext context) {
    return JeasrAppShell(
      title: 'تقرير حالة الدفعة (Cohort Status Report)',
      showBackButton: true,
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Card(
              elevation: 3,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
              child: Padding(
                padding: const EdgeInsets.all(20.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(
                          Icons.assessment_outlined,
                          color: AppColors.deepMidnightBlue,
                          size: 28,
                        ),
                        SizedBox(width: 12),
                        Text(
                          'توليد تقرير الدفعة بضغطة زر واحدة',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: AppColors.deepMidnightBlue,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'يُنشأ التقرير من سجلات الطلاب والمقررات والدرجات والحضور الفعلية في قاعدة بيانات المؤسسة. ويظهر التحليل الذكي كقسم منفصل عند توفر الخدمة.',
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.grey,
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 20),

                    if (_isLoadingMetaData)
                      const Center(child: CircularProgressIndicator())
                    else ...[
                      const Text(
                        'اختر القسم الأكاديمي:',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 6),
                      DropdownButtonFormField<String>(
                        initialValue: _selectedDepartmentId,
                        decoration: InputDecoration(
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                        ),
                        items: _departments.map<DropdownMenuItem<String>>((d) {
                          return DropdownMenuItem<String>(
                            value: d['id'],
                            child: Text(d['name']),
                          );
                        }).toList(),
                        onChanged: (val) {
                          setState(() {
                            _selectedDepartmentId = val;
                          });
                          if (val != null) {
                            _loadAcademicLevelsForDepartment(val);
                          }
                        },
                      ),
                      const SizedBox(height: 16),

                      const Text(
                        'اختر السنة / المستوى الأكاديمي:',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 13,
                        ),
                      ),
                      const SizedBox(height: 6),
                      DropdownButtonFormField<String>(
                        initialValue: _selectedAcademicLevelId,
                        decoration: InputDecoration(
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                        ),
                        items: _academicLevels.map<DropdownMenuItem<String>>((
                          l,
                        ) {
                          return DropdownMenuItem<String>(
                            value: l['id'],
                            child: Text(l['name']),
                          );
                        }).toList(),
                        onChanged: (val) {
                          setState(() {
                            _selectedAcademicLevelId = val;
                          });
                        },
                      ),
                      const SizedBox(height: 24),

                      JeasrButton(
                        label: 'إنشاء التقرير الشامل الآن (Generate Report)',
                        icon: Icons.auto_awesome,
                        isLoading: _isGeneratingReport,
                        onPressed: _generateReport,
                      ),
                    ],
                  ],
                ),
              ),
            ),

            if (_errorMessage != null) ...[
              const SizedBox(height: 20),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.red.shade50,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  _errorMessage!,
                  style: const TextStyle(color: Colors.red, fontSize: 13),
                ),
              ),
            ],

            if (_reportData != null) ...[
              const SizedBox(height: 24),
              _buildReportPreviewSection(),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildReportPreviewSection() {
    final meta = _reportData!['metadata'] ?? {};
    final students = _reportData!['studentsSummary'] ?? {};
    final academic = _reportData!['academicPerformance'] ?? {};
    final bestStudent = _reportData!['bestStudent'];
    final attendance = _reportData!['attendanceSummary'] ?? {};
    final ai = _reportData!['aiAnalysis'] ?? {};
    final facultyList = (_reportData!['facultyLoads'] as List?) ?? [];
    final courseDetails = (_reportData!['courseDetails'] as List?) ?? [];
    final studentDetails = (_reportData!['studentDetails'] as List?) ?? [];

    return Card(
      elevation: 4,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'تقرير دفعة: ${meta['departmentName']} - ${meta['academicLevelName']}',
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: AppColors.deepMidnightBlue,
                      ),
                    ),
                    Text(
                      'المؤسسة: ${meta['institutionName']} | التاريخ: ${meta['generatedAt']}',
                      style: const TextStyle(fontSize: 11, color: Colors.grey),
                    ),
                  ],
                ),
                Chip(
                  avatar: const Icon(Icons.bolt, color: Colors.amber, size: 18),
                  label: Text(
                    ai['isAvailable'] == true
                        ? 'التحليل الذكي متاح'
                        : 'التحليل الذكي غير متاح',
                    style: const TextStyle(fontSize: 11),
                  ),
                  backgroundColor: ai['isAvailable'] == true
                      ? AppColors.deepMidnightBlue
                      : Colors.grey.shade700,
                  labelStyle: const TextStyle(color: Colors.white),
                ),
              ],
            ),
            const Divider(height: 32),

            // Statistics Grid
            Wrap(
              spacing: 16,
              runSpacing: 16,
              children: [
                _buildStatBadge(
                  'إجمالي الطلاب',
                  '${students['totalStudents'] ?? 0}',
                  Colors.blue,
                ),
                _buildStatBadge(
                  'متوسط الدرجات الموزون',
                  '${academic['averageGradePercentage'] ?? "غير متاح"}%',
                  Colors.green,
                ),
                _buildStatBadge(
                  'نسبة الحضور الإجمالية',
                  '${attendance['attendancePercentage'] ?? "غير متاح"}%',
                  Colors.orange,
                ),
                _buildStatBadge(
                  'عدد المقررات',
                  '${academic['totalCoursesCount'] ?? 0}',
                  Colors.purple,
                ),
                _buildStatBadge(
                  'لديهم درجات',
                  '${academic['studentsWithGradesCount'] ?? 0}',
                  Colors.teal,
                ),
                _buildStatBadge(
                  'دون درجات',
                  '${academic['studentsWithoutGradesCount'] ?? 0}',
                  Colors.deepOrange,
                ),
              ],
            ),
            const SizedBox(height: 24),

            if (bestStudent != null) ...[
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.amber.shade300),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.workspace_premium,
                      color: Colors.amber,
                      size: 36,
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'الطالب الأعلى إنجازاً بالدفعة (Best Student)',
                            style: TextStyle(
                              fontSize: 12,
                              color: Colors.amber,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                          Text(
                            bestStudent['studentLabel'] ?? 'الطالب الأعلى تحصيلاً',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                              color: AppColors.deepMidnightBlue,
                            ),
                          ),
                          Text(
                            'المعدل التراكمي الموزون: ${bestStudent['averagePercentage']}%',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Colors.black87,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
            ],

            _buildReportSection(
              title: 'تفاصيل المقررات',
              icon: Icons.menu_book_outlined,
              emptyMessage:
                  'لا توجد مقررات مسجلة لهذا المستوى في قاعدة البيانات.',
              children: courseDetails
                  .map<Widget>(
                    (course) => _buildDetailTile(
                      title:
                          '${course['courseName'] ?? 'مقرر'} (${course['courseCode'] ?? '—'})',
                      details: [
                        'الطلاب المسجلون: ${course['enrolledStudentsCount'] ?? 0}',
                        'طلاب لديهم درجات: ${course['studentsWithGradesCount'] ?? 0}',
                        'متوسط الدرجات: ${course['averageGradePercentage'] == null ? 'لا توجد درجات' : '${course['averageGradePercentage']}%'}',
                        'سجلات الحضور: ${course['attendanceRecordsCount'] ?? 0}',
                        'الحضور: ${course['attendancePercentage'] == null ? 'لا توجد سجلات' : '${course['attendancePercentage']}%'}',
                      ],
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 20),
            _buildReportSection(
              title: 'السجل الأكاديمي للطلاب',
              icon: Icons.people_outline,
              emptyMessage: 'لا يوجد طلاب مسجلون في هذا المستوى.',
              children: studentDetails
                  .map<Widget>(
                    (student) => _buildDetailTile(
                      title: student['studentLabel'] ?? 'طالب',
                      details: [
                        'الحالة: ${student['status'] == 'ACTIVE' ? 'نشط' : 'غير نشط أو بانتظار الاعتماد'}',
                        'المقررات المسجل بها: ${student['coursesEnrolledCount'] ?? 0}',
                        'متوسط الدرجات: ${student['averageGradePercentage'] == null ? 'لا توجد درجات' : '${student['averageGradePercentage']}%'}',
                        'سجلات الحضور: ${student['attendanceRecordsCount'] ?? 0}',
                        'الحضور: ${student['attendancePercentage'] == null ? 'لا توجد سجلات' : '${student['attendancePercentage']}%'}',
                      ],
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 20),

            // Faculty Load List
            const Text(
              'عبء أعضاء هيئة التدريس والساعات المجدولة:',
              style: TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 10),
            ...facultyList.map(
              (f) => Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.grey.shade50,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      '${f['name']} (${f['email']})',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                    ),
                    Text(
                      f['scheduledTeachingHours'] != null
                          ? '${f['scheduledTeachingHours']} ساعة مجدولة'
                          : 'لا توجد بيانات ساعات تدريس مجدولة',
                      style: TextStyle(
                        fontSize: 12,
                        color: f['scheduledTeachingHours'] != null
                            ? Colors.blue.shade900
                            : Colors.red.shade700,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 24),

            // AI Executive Summary
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppColors.deepMidnightBlue,
                borderRadius: BorderRadius.circular(16),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(
                    children: [
                      Icon(
                        Icons.auto_awesome,
                        color: AppColors.warmGold,
                        size: 22,
                      ),
                      SizedBox(width: 10),
                      Text(
                        'التحليل الأكاديمي الذكي:',
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 14,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text(
                    ai['executiveSummary'] ?? '',
                    style: const TextStyle(
                      color: Colors.white70,
                      fontSize: 13,
                      height: 1.5,
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'التوصيات الإدارية:',
                    style: TextStyle(
                      color: AppColors.warmGold,
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 6),
                  ...((ai['recommendations'] as List?) ?? []).map(
                    (rec) => Padding(
                      padding: const EdgeInsets.only(bottom: 4),
                      child: Text(
                        '• $rec',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 12,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 28),

            // Action Buttons
            Row(
              children: [
                Expanded(
                  child: ElevatedButton.icon(
                    onPressed: _printOrDownloadPdf,
                    icon: const Icon(Icons.picture_as_pdf, color: Colors.white),
                    label: Text(
                      kIsWeb ? 'تنزيل PDF في المتصفح' : 'عرض ومعاينة PDF',
                      style: const TextStyle(color: Colors.white),
                    ),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.deepMidnightBlue,
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                  ),
                ),
                if (!kIsWeb) ...[
                  const SizedBox(width: 12),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _sharePdfOnMobile,
                      icon: const Icon(
                        Icons.share,
                        color: AppColors.deepMidnightBlue,
                      ),
                      label: const Text('مشاركة PDF على الموبايل'),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildReportSection({
    required String title,
    required IconData icon,
    required String emptyMessage,
    required List<Widget> children,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, color: AppColors.deepMidnightBlue),
            const SizedBox(width: 8),
            Text(
              title,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (children.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Colors.grey.shade100,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              emptyMessage,
              style: const TextStyle(color: Colors.black54),
            ),
          )
        else
          ...children,
      ],
    );
  }

  Widget _buildDetailTile({
    required String title,
    required List<String> details,
  }) {
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.grey.shade200),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 13,
              color: AppColors.deepMidnightBlue,
            ),
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 14,
            runSpacing: 6,
            children: details
                .map(
                  (detail) => Text(
                    detail,
                    style: const TextStyle(fontSize: 11, color: Colors.black87),
                  ),
                )
                .toList(),
          ),
        ],
      ),
    );
  }

  Widget _buildStatBadge(String title, String value, Color color) {
    return Container(
      width: 150,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 11,
              color: color,
              fontWeight: FontWeight.bold,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            value,
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
