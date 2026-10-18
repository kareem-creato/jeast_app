import '../../../core/router/navigation_service.dart';
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/l10n/app_localizations.dart';
import '../../../core/network/api_client.dart';
import '../../../packages/design_system/app_colors.dart';
import '../../../packages/design_system/jeasr_app_shell.dart';
import '../../../packages/design_system/jeasr_ui_components.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/providers/auth_provider.dart';

class UserProfileScreen extends ConsumerStatefulWidget {
  const UserProfileScreen({super.key});

  @override
  ConsumerState<UserProfileScreen> createState() => _UserProfileScreenState();
}

class _UserProfileScreenState extends ConsumerState<UserProfileScreen> {
  final _otpController = TextEditingController();
  final _secondaryEmailController = TextEditingController();
  final _secondaryOtpController = TextEditingController();
  final _googleTokenController = TextEditingController();
  bool _isProcessing = false;
  Timer? _resendTimer;
  int _resendCooldown = 0;

  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      ref.read(authProvider.notifier).refreshProfile();
    });
  }

  @override
  void dispose() {
    _resendTimer?.cancel();
    _otpController.dispose();
    _secondaryEmailController.dispose();
    _secondaryOtpController.dispose();
    _googleTokenController.dispose();
    super.dispose();
  }

  void _startResendCooldown() {
    setState(() => _resendCooldown = 60);
    _resendTimer?.cancel();
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return;
      if (_resendCooldown > 1) {
        setState(() => _resendCooldown--);
      } else {
        setState(() => _resendCooldown = 0);
        timer.cancel();
      }
    });
  }

  // --- Edit Profile Name Handler ---

  void _showEditProfileDialog() {
    final authState = ref.read(authProvider);
    final strings = AppStrings.of(context);
    final nameController = TextEditingController(text: authState.userName);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(strings.editProfileTitle),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: nameController,
              decoration: InputDecoration(
                labelText: strings.nameLabel,
                hintText: 'أدخل الاسم الكامل',
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            Text(
              'الدور الحالي (${authState.role.titleAr}) والمؤسسة (${authState.institutionSlug}) محميّان أمنياً ولا يمكن تعديلهما من الواجهة.',
              style: const TextStyle(fontSize: 11, color: Colors.grey),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(ctx),
            child: Text(strings.cancel),
          ),
          ElevatedButton(
            onPressed: () async {
              final newName = nameController.text.trim();
              if (newName.length < 2) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(
                    content: Text('الاسم يجب أن يكون حرفين على الأقل'),
                  ),
                );
                return;
              }
              NavigationService.safePop(ctx);
              setState(() => _isProcessing = true);
              final success = await ref
                  .read(authProvider.notifier)
                  .updateUserProfile(name: newName);
              setState(() => _isProcessing = false);

              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                      success
                          ? '🎉 تم تحديث بيانات الملف الشخصي بنجاح!'
                          : (ref.read(authProvider).errorMessage ??
                                'فشل تحديث البيانات'),
                    ),
                    backgroundColor: success ? Colors.green : Colors.red,
                  ),
                );
              }
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.electricViolet,
            ),
            child: Text(strings.save),
          ),
        ],
      ),
    );
  }

  // --- Avatar Selection & Upload Handler ---

  Future<void> _handlePickAvatar() async {
    final picker = ImagePicker();
    final XFile? pickedFile = await picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1024,
      maxHeight: 1024,
      imageQuality: 85,
    );

    if (pickedFile == null) return;

    final bytes = await pickedFile.readAsBytes();
    if (!mounted) return;

    // Show Preview Dialog before upload
    final shouldUpload = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('معاينة صورة الملف الشخصي'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ClipOval(
              child: Image.memory(
                bytes,
                width: 140,
                height: 140,
                fit: BoxFit.cover,
              ),
            ),
            const SizedBox(height: 16),
            const Text(
              'هل ترغب في اعتماد هذه الصورة كصورة شخصية لحسابك؟',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(context, false),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => NavigationService.safePop(context, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.electricViolet,
            ),
            child: const Text('تأكيد الرفع'),
          ),
        ],
      ),
    );

    if (shouldUpload == true) {
      setState(() => _isProcessing = true);
      final success = await ref
          .read(authProvider.notifier)
          .uploadAvatarBytes(bytes, pickedFile.name);
      setState(() => _isProcessing = false);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              success
                  ? 'تم تحديث صورة الملف الشخصي بنجاح'
                  : (ref.read(authProvider).errorMessage ?? 'فشل رفع الصورة'),
            ),
            backgroundColor: success ? Colors.green : Colors.red,
          ),
        );
      }
    }
  }

  Future<void> _handleDeleteAvatar() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('حذف صورة الملف الشخصي'),
        content: const Text(
          'هل أنت أخيرًا متأكد من حذف الصورة والعودة للشعار الافتراضي؟',
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(context, false),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => NavigationService.safePop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('حذف الصورة'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      setState(() => _isProcessing = true);
      final success = await ref.read(authProvider.notifier).deleteAvatar();
      setState(() => _isProcessing = false);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              success ? 'تم حذف صورة الملف الشخصي' : 'فشل حذف الصورة',
            ),
            backgroundColor: success ? Colors.grey.shade800 : Colors.red,
          ),
        );
      }
    }
  }

  // --- Email OTP Verification Handlers ---

  Future<void> _handleSendOtp() async {
    setState(() => _isProcessing = true);
    final success = await ref.read(authProvider.notifier).sendOtp();
    setState(() => _isProcessing = false);

    if (mounted) {
      if (success) {
        _startResendCooldown();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'تم إرسال كود التحقق OTP إلى بريدك الإلكتروني (صالِح 10 دقائق)',
            ),
            backgroundColor: Colors.green,
          ),
        );
        _showOtpInputDialog();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              ref.read(authProvider).errorMessage ?? 'فشل إرسال كود التحقق',
            ),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  Future<void> _handleLinkSecondaryEmail({required bool organization}) async {
    _secondaryEmailController.clear();
    final messenger = ScaffoldMessenger.of(context);
    final email = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(
          organization ? 'إضافة بريد المؤسسة' : 'إضافة البريد الجامعي',
        ),
        content: TextField(
          controller: _secondaryEmailController,
          keyboardType: TextInputType.emailAddress,
          decoration: const InputDecoration(
            labelText: 'البريد الإلكتروني',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(dialogContext),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => NavigationService.safePop(
              dialogContext,
              _secondaryEmailController.text.trim(),
            ),
            child: const Text('إرسال رمز التحقق'),
          ),
        ],
      ),
    );
    if (email == null || email.isEmpty || !mounted) return;

    setState(() => _isProcessing = true);
    final sent = await ref
        .read(authProvider.notifier)
        .sendSecondaryEmailOtp(email: email, organization: organization);
    if (mounted) setState(() => _isProcessing = false);
    if (!sent) {
      if (mounted) {
        messenger.showSnackBar(
          SnackBar(
            content: Text(
              ref.read(authProvider).errorMessage ?? 'تعذر إرسال رمز التحقق',
            ),
          ),
        );
      }
      return;
    }
    if (!mounted) return;

    _secondaryOtpController.clear();
    final otp = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('تأكيد ملكية البريد'),
        content: TextField(
          controller: _secondaryOtpController,
          keyboardType: TextInputType.number,
          maxLength: 6,
          decoration: const InputDecoration(
            labelText: 'رمز التحقق',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(dialogContext),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => NavigationService.safePop(
              dialogContext,
              _secondaryOtpController.text.trim(),
            ),
            child: const Text('تأكيد'),
          ),
        ],
      ),
    );
    if (otp == null || !mounted) return;

    setState(() => _isProcessing = true);
    final verified = await ref
        .read(authProvider.notifier)
        .verifySecondaryEmailOtp(
          email: email,
          otp: otp,
          organization: organization,
        );
    if (mounted) setState(() => _isProcessing = false);
    if (mounted) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            verified
                ? 'تم التحقق من البريد وربطه بالحساب'
                : (ref.read(authProvider).errorMessage ??
                      'فشل التحقق من البريد'),
          ),
          backgroundColor: verified ? Colors.green : Colors.red,
        ),
      );
    }
  }

  void _showOtpInputDialog() {
    _otpController.clear();
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('إدخال كود التحقق OTP'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'أدخل الرمز المكون من 6 أرقام المرسل إلى بريدك الإلكتروني:',
              style: TextStyle(fontSize: 13),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _otpController,
              keyboardType: TextInputType.number,
              maxLength: 6,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.bold,
                letterSpacing: 8,
              ),
              decoration: const InputDecoration(
                hintText: '123456',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(context),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () async {
              final screenMessenger = ScaffoldMessenger.of(context);
              final dialogMessenger = ScaffoldMessenger.of(dialogContext);
              final otp = _otpController.text.trim();
              if (otp.length != 6) {
                dialogMessenger.showSnackBar(
                  const SnackBar(content: Text('يرجى إدخال كود من 6 أرقام')),
                );
                return;
              }
              NavigationService.safePop(dialogContext);
              setState(() => _isProcessing = true);
              final success = await ref
                  .read(authProvider.notifier)
                  .verifyOtp(otp);
              if (!mounted) return;
              setState(() => _isProcessing = false);

              if (mounted) {
                screenMessenger.showSnackBar(
                  SnackBar(
                    content: Text(
                      success
                          ? '🎉 تم توثيق البريد الإلكتروني بنجاح!'
                          : (ref.read(authProvider).errorMessage ??
                                'كود التحقق غير صحيح'),
                    ),
                    backgroundColor: success ? Colors.green : Colors.red,
                  ),
                );
              }
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.electricViolet,
            ),
            child: const Text('تأكيد التحقق'),
          ),
        ],
      ),
    );
  }

  // --- Google OAuth Handlers ---

  Future<void> _handleGoogleSignIn() async {
    try {
      final googleSignIn = GoogleSignIn();
      final account = await googleSignIn.signIn();
      final authentication = await account?.authentication;
      final idToken = authentication?.idToken;

      if (idToken == null || idToken.isEmpty) {
        _showManualIdTokenDialog();
        return;
      }

      setState(() => _isProcessing = true);
      final success = await ref
          .read(authProvider.notifier)
          .linkGoogleAccount(idToken);
      setState(() => _isProcessing = false);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              success
                  ? '🎉 تم ربط حساب Google بنجاح!'
                  : (ref.read(authProvider).errorMessage ??
                        'فشل ربط حساب Google'),
            ),
            backgroundColor: success ? Colors.blue : Colors.red,
          ),
        );
      }
    } catch (_) {
      _showManualIdTokenDialog();
    }
  }

  void _showManualIdTokenDialog() {
    _googleTokenController.clear();
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('ربط حساب Google OAuth 2.0'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'أدخل Google OAuth ID Token المحصل عليه من مزود الخدمة:',
              style: TextStyle(fontSize: 12),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _googleTokenController,
              maxLines: 3,
              decoration: const InputDecoration(
                hintText: 'eyJhbGciOiJSUzI1NiIs...',
                border: OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(context),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () async {
              final screenMessenger = ScaffoldMessenger.of(context);
              final token = _googleTokenController.text.trim();
              if (token.isEmpty) return;
              NavigationService.safePop(dialogContext);
              setState(() => _isProcessing = true);
              final success = await ref
                  .read(authProvider.notifier)
                  .linkGoogleAccount(token);
              if (!mounted) return;
              setState(() => _isProcessing = false);

              if (mounted) {
                screenMessenger.showSnackBar(
                  SnackBar(
                    content: Text(
                      success
                          ? '🎉 تم ربط حساب Google بنجاح!'
                          : (ref.read(authProvider).errorMessage ??
                                'توكن غير صالحة من Google'),
                    ),
                    backgroundColor: success ? Colors.blue : Colors.red,
                  ),
                );
              }
            },
            child: const Text('تأكيد التوكن والربط'),
          ),
        ],
      ),
    );
  }

  Future<void> _handleUnlinkGoogle() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('إلغاء ربط حساب Google'),
        content: const Text(
          'هل أنت متأكد من إلغاء ربط حساب Google الحالي؟ يمكنك إعادة الربط في أي وقت.',
        ),
        actions: [
          TextButton(
            onPressed: () => NavigationService.safePop(context, false),
            child: const Text('إلغاء'),
          ),
          ElevatedButton(
            onPressed: () => NavigationService.safePop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('إلغاء الربط'),
          ),
        ],
      ),
    );

    if (confirm == true) {
      setState(() => _isProcessing = true);
      final success = await ref
          .read(authProvider.notifier)
          .unlinkGoogleAccount();
      setState(() => _isProcessing = false);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              success ? 'تم إلغاء ربط حساب Google' : 'فشل إلغاء الربط',
            ),
            backgroundColor: success ? Colors.grey.shade800 : Colors.red,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authProvider);
    final strings = AppStrings.of(context);
    final linksOrganizationEmail = authState.role == UserRole.admin;
    final secondaryEmail = linksOrganizationEmail
        ? authState.organizationEmail
        : authState.institutionalEmail;
    final secondaryEmailVerified = linksOrganizationEmail
        ? authState.organizationEmailVerified
        : authState.institutionalEmailVerified;
    final secondaryEmailLabel = linksOrganizationEmail
        ? 'بريد المؤسسة'
        : 'البريد الجامعي';

    return JeasrAppShell(
      title: strings.navProfile,
      showBackButton: true,
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 600),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // Avatar & Profile Header Card
                Card(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(20),
                  ),
                  elevation: 2,
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      children: [
                        Stack(
                          alignment: Alignment.bottomRight,
                          children: [
                            GestureDetector(
                              onTap: _showAvatarOptionsBottomSheet,
                              child: CircleAvatar(
                                radius: 56,
                                backgroundColor: AppColors.deepMidnightBlue,
                                backgroundImage:
                                    (authState.avatarUrl != null &&
                                        authState.avatarUrl!.isNotEmpty)
                                    ? NetworkImage(
                                        authState.avatarUrl!.startsWith('http')
                                            ? authState.avatarUrl!
                                            : '${ApiClient.baseUrl}${authState.avatarUrl!}',
                                      )
                                    : null,
                                child:
                                    (authState.avatarUrl == null ||
                                        authState.avatarUrl!.isEmpty)
                                    ? Text(
                                        (authState.userName ?? 'U')
                                            .substring(0, 1)
                                            .toUpperCase(),
                                        style: const TextStyle(
                                          fontSize: 40,
                                          fontWeight: FontWeight.bold,
                                          color: AppColors.warmGold,
                                        ),
                                      )
                                    : null,
                              ),
                            ),
                            InkWell(
                              onTap: _showAvatarOptionsBottomSheet,
                              child: Container(
                                padding: const EdgeInsets.all(8),
                                decoration: const BoxDecoration(
                                  color: AppColors.electricViolet,
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(
                                  Icons.camera_alt,
                                  size: 18,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        Text(
                          authState.userName ?? 'المستخدم',
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          authState.role.titleAr,
                          style: const TextStyle(
                            fontSize: 14,
                            color: AppColors.electricViolet,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'المؤسسة: ${authState.institutionSlug}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Colors.grey,
                          ),
                        ),
                        if (authState.accountCode != null) ...[
                          const SizedBox(height: 4),
                          SelectableText(
                            'كود الحساب: ${authState.accountCode}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Colors.grey,
                            ),
                          ),
                        ],
                        const SizedBox(height: 16),

                        // Edit Profile Button
                        OutlinedButton.icon(
                          onPressed: _isProcessing
                              ? null
                              : _showEditProfileDialog,
                          icon: const Icon(Icons.edit_outlined, size: 18),
                          label: Text(strings.editProfileTitle),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppColors.electricViolet,
                            side: const BorderSide(
                              color: AppColors.electricViolet,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                if (_isProcessing) ...[
                  const LinearProgressIndicator(
                    color: AppColors.electricViolet,
                  ),
                  const SizedBox(height: 16),
                ],

                // Email Verification Security Card
                Card(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  elevation: 1.5,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(
                              Icons.email_outlined,
                              color: AppColors.deepMidnightBlue,
                            ),
                            const SizedBox(width: 8),
                            const Text(
                              'توثيق البريد الإلكتروني (Email Verification)',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 15,
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 24),
                        Text(
                          'البريد الحالي: ${authState.email ?? "غير محدد"}',
                          style: const TextStyle(fontSize: 13),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            if (authState.emailVerified)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.green.shade50,
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(color: Colors.green),
                                ),
                                child: const Row(
                                  children: [
                                    Icon(
                                      Icons.check_circle,
                                      size: 16,
                                      color: Colors.green,
                                    ),
                                    SizedBox(width: 6),
                                    Text(
                                      'موثق رسـمياً (Verified)',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.green,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ],
                                ),
                              )
                            else ...[
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.amber.shade50,
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(
                                    color: Colors.amber.shade700,
                                  ),
                                ),
                                child: Row(
                                  children: [
                                    Icon(
                                      Icons.warning_amber_rounded,
                                      size: 16,
                                      color: Colors.amber.shade800,
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      'غير موثق (Unverified)',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.amber.shade900,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const Spacer(),
                              ElevatedButton.icon(
                                onPressed:
                                    (_isProcessing || _resendCooldown > 0)
                                    ? null
                                    : _handleSendOtp,
                                icon: const Icon(
                                  Icons.mark_email_read_outlined,
                                  size: 18,
                                ),
                                label: Text(
                                  _resendCooldown > 0
                                      ? 'إعادة الإرسال ($_resendCooldownث)'
                                      : 'إرسال كود OTP',
                                ),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: AppColors.electricViolet,
                                  foregroundColor: Colors.white,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                Card(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'ربط $secondaryEmailLabel',
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                        const Divider(height: 24),
                        Text(
                          '$secondaryEmailLabel: ${secondaryEmail ?? "لم تتم الإضافة"}',
                        ),
                        const SizedBox(height: 8),
                        Text(
                          secondaryEmailVerified
                              ? 'تم التحقق من البريد'
                              : 'يحتاج البريد إلى التحقق برمز OTP',
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton.icon(
                          onPressed: _isProcessing
                              ? null
                              : () => _handleLinkSecondaryEmail(
                                  organization: linksOrganizationEmail,
                                ),
                          icon: const Icon(Icons.add_link),
                          label: Text(
                            secondaryEmail == null
                                ? 'إضافة $secondaryEmailLabel'
                                : 'تغيير $secondaryEmailLabel',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // Google OAuth Integration Card
                Card(
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                  ),
                  elevation: 1.5,
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(
                              Icons.g_mobiledata_rounded,
                              size: 28,
                              color: Colors.red,
                            ),
                            const SizedBox(width: 8),
                            const Text(
                              'حساب Google (OAuth 2.0 Integration)',
                              style: TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 15,
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 24),
                        Row(
                          children: [
                            if (authState.isGoogleLinked) ...[
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 12,
                                  vertical: 6,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.blue.shade50,
                                  borderRadius: BorderRadius.circular(20),
                                  border: Border.all(color: Colors.blue),
                                ),
                                child: const Row(
                                  children: [
                                    Icon(
                                      Icons.link,
                                      size: 16,
                                      color: Colors.blue,
                                    ),
                                    SizedBox(width: 6),
                                    Text(
                                      'مرتبط بحساب Google',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Colors.blue,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const Spacer(),
                              OutlinedButton(
                                onPressed: _isProcessing
                                    ? null
                                    : _handleUnlinkGoogle,
                                style: OutlinedButton.styleFrom(
                                  foregroundColor: Colors.red,
                                ),
                                child: const Text('إلغاء الربط'),
                              ),
                            ] else ...[
                              const Text(
                                'غير مرتبط بحساب Google حقيقي',
                                style: TextStyle(
                                  fontSize: 13,
                                  color: Colors.grey,
                                ),
                              ),
                              const Spacer(),
                              ElevatedButton.icon(
                                onPressed: _isProcessing
                                    ? null
                                    : _handleGoogleSignIn,
                                icon: const Icon(Icons.login, size: 18),
                                label: const Text('ربط حساب Google'),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: Colors.red.shade700,
                                  foregroundColor: Colors.white,
                                ),
                              ),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 24),

                // Logout Button
                JeasrButton(
                  label: strings.navLogout,
                  onPressed: () async {
                    await ref.read(authProvider.notifier).logout();
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showAvatarOptionsBottomSheet() {
    final authState = ref.read(authProvider);

    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const ListTile(
              title: Text(
                'صورة الملف الشخصي',
                style: TextStyle(fontWeight: FontWeight.bold),
              ),
            ),
            ListTile(
              leading: const Icon(
                Icons.photo_library_outlined,
                color: AppColors.electricViolet,
              ),
              title: const Text('اختيار صورة من الجهاز'),
              onTap: () {
                NavigationService.safePop(context);
                _handlePickAvatar();
              },
            ),
            if (authState.avatarUrl != null && authState.avatarUrl!.isNotEmpty)
              ListTile(
                leading: const Icon(Icons.delete_outline, color: Colors.red),
                title: const Text(
                  'حذف الصورة الحالية',
                  style: TextStyle(color: Colors.red),
                ),
                onTap: () {
                  NavigationService.safePop(context);
                  _handleDeleteAvatar();
                },
              ),
            ListTile(
              leading: const Icon(Icons.close),
              title: const Text('إلغاء'),
              onTap: () => NavigationService.safePop(context),
            ),
          ],
        ),
      ),
    );
  }
}
