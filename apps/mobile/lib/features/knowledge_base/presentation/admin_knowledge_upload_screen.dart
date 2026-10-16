import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:file_picker/file_picker.dart';
import '../../../core/theme/app_theme.dart';
import '../providers/knowledge_base_provider.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';

class AdminKnowledgeUploadScreen extends ConsumerStatefulWidget {
  const AdminKnowledgeUploadScreen({super.key});

  @override
  ConsumerState<AdminKnowledgeUploadScreen> createState() => _AdminKnowledgeUploadScreenState();
}

class _AdminKnowledgeUploadScreenState extends ConsumerState<AdminKnowledgeUploadScreen> {
  final _titleController = TextEditingController();
  String? _selectedFileName;
  List<int>? _selectedFileBytes;

  @override
  void dispose() {
    _titleController.dispose();
    super.dispose();
  }

  Future<void> _pickPdf() async {
    final result = await FilePicker.platform.pickFiles(type: FileType.custom,
      allowedExtensions: ['pdf'], withData: true);
    if (result == null || result.files.single.bytes == null) return;
    setState(() {
      _selectedFileName = result.files.single.name;
      _selectedFileBytes = result.files.single.bytes;
      if (_titleController.text.trim().isEmpty) {
        _titleController.text = result.files.single.name.replaceFirst(RegExp(r'\.pdf$', caseSensitive: false), '');
      }
    });
  }

  Future<void> _uploadFile() async {
    if (_selectedFileBytes == null || _selectedFileName == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اختر ملف PDF أولاً')));
      return;
    }
    await ref.read(knowledgeBaseProvider.notifier).uploadDocument(title: _titleController.text.trim(),
      fileName: _selectedFileName!, bytes: _selectedFileBytes!);
    final state = ref.read(knowledgeBaseProvider);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(state.error ?? 'تم حفظ وفهرسة ملف PDF في قاعدة البيانات')));
    if (state.error == null) {
      _titleController.clear();
      setState(() { _selectedFileName = null; _selectedFileBytes = null; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final kbState = ref.watch(knowledgeBaseProvider);

    return JeasrAppShell(
      title: 'إدارة ملفات المعرفة المعتمدة',
      showBackButton: true,
      actions: [
        IconButton(
          tooltip: 'تحديث قائمة المستندات',
          icon: const Icon(Icons.refresh, color: Colors.white),
          onPressed: () {
            ref.read(knowledgeBaseProvider.notifier).fetchDocuments();
          },
        ),
      ],
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Upload Form Card
            Card(
              child: Padding(
                padding: const EdgeInsets.all(24.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.cloud_upload_rounded, color: AppTheme.primaryTeal, size: 28),
                        SizedBox(width: 10),
                        Text(
                          'إضافة مصدر PDF إلى قاعدة المعرفة',
                          style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'ارفع ملف PDF نصياً. يُحفظ الملف ومقاطع النص المستخرجة في قاعدة بيانات المؤسسة، ولا تستخدم الإجابات مصادر خارجية.',
                      style: TextStyle(color: Colors.grey[600], fontSize: 12),
                    ),
                    const SizedBox(height: 20),

                    // Document Title Input
                    TextField(
                      controller: _titleController,
                      decoration: const InputDecoration(
                        labelText: 'عنوان المستند المستورد',
                        hintText: 'مثال: لائحة الدراسة والتقييم الأكاديمي 2026',
                        prefixIcon: Icon(Icons.description_outlined),
                      ),
                    ),
                    const SizedBox(height: 16),

                    OutlinedButton.icon(onPressed: kbState.isUploading ? null : _pickPdf,
                      icon: const Icon(Icons.picture_as_pdf), label: Text(_selectedFileName ?? 'اختيار ملف PDF')),
                    const SizedBox(height: 24),

                    // Upload Action Button
                    if (kbState.isUploading)
                      const Column(
                        children: [
                          LinearProgressIndicator(color: AppTheme.primaryTeal),
                          SizedBox(height: 8),
                          Text('جاري استخراج النص وحفظ الملف ومقاطع المصدر في قاعدة البيانات...'),
                        ],
                      )
                    else
                      ElevatedButton.icon(
                        onPressed: _uploadFile,
                        icon: const Icon(Icons.file_upload_outlined),
                        label: const Text('رفع ملف PDF وفهرسته'),
                      ),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 28),

            // Uploaded Documents Section Title
            Text(
              'ملفات PDF المعتمدة المخزنة في قاعدة بيانات المؤسسة',
              style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: AppTheme.primaryDark,
                  ),
            ),
            const SizedBox(height: 16),

            // Documents List
            if (kbState.isLoadingDocuments)
              const Center(child: CircularProgressIndicator(color: AppTheme.primaryTeal))
            else
              ...kbState.documents.map((doc) {
                return Card(
                  margin: const EdgeInsets.only(bottom: 12),
                  child: ListTile(
                    leading: Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppTheme.primaryTeal.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Icon(
                        doc.fileType == 'PDF'
                            ? Icons.picture_as_pdf_rounded
                            : (doc.fileType == 'DOCX' ? Icons.description_rounded : Icons.slideshow_rounded),
                        color: AppTheme.primaryTeal,
                      ),
                    ),
                    title: Text(doc.title, style: const TextStyle(fontWeight: FontWeight.bold)),
                    subtitle: Text('الملف: ${doc.fileName} | الحجم: ${doc.formattedSize}'),
                    trailing: Chip(
                      label: Text('${doc.chunksCount} أجزاء (Chunks)', style: const TextStyle(fontSize: 10)),
                      backgroundColor: Colors.teal.shade50,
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
