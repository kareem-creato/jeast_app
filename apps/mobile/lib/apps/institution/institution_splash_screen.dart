import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/providers/auth_provider.dart';

class InstitutionSplashScreen extends ConsumerStatefulWidget {
  const InstitutionSplashScreen({super.key});

  @override
  ConsumerState<InstitutionSplashScreen> createState() => _InstitutionSplashScreenState();
}

class _InstitutionSplashScreenState extends ConsumerState<InstitutionSplashScreen> {
  @override
  void initState() {
    super.initState();
    _checkAuthAndNavigate();
  }

  Future<void> _checkAuthAndNavigate() async {
    await Future.delayed(const Duration(milliseconds: 1000));
    if (!mounted) return;

    final authState = ref.read(authProvider);
    final String target;
    if (!authState.isInitialized) {
      target = '/institution-login';
    } else if (authState.otpPending) {
      target = '/login-otp';
    } else if (authState.registrationOtpPending) {
      target = '/institution-register';
    } else if (authState.isAuthenticated &&
        authState.role != UserRole.admin) {
      target = '/institution-login';
    } else if (authState.isAuthenticated && authState.mustChangePassword) {
      target = '/change-password';
    } else if (authState.isAuthenticated) {
      target = '/institution-home';
    } else {
      target = '/institution-login';
    }
    context.go(target);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.deepMidnightBlue,
      body: Stack(
        alignment: Alignment.center,
        children: [
          Positioned(
            top: MediaQuery.of(context).size.height * 0.3,
            child: Container(
              width: 300,
              height: 300,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: AppColors.warmGold.withValues(alpha: 0.2),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.warmGold.withValues(alpha: 0.3),
                    blurRadius: 100,
                    spreadRadius: 20,
                  ),
                ],
              ),
            ),
          ),
          Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.1),
                  shape: BoxShape.circle,
                  border: Border.all(color: AppColors.warmGold, width: 2),
                ),
                child: const Icon(Icons.account_balance_rounded, size: 64, color: AppColors.warmGold),
              ),
              const SizedBox(height: 24),
              const Text(
                'جسر إدارة المؤسسة',
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'jeasr Institution',
                style: TextStyle(
                  fontSize: 16,
                  color: AppColors.warmGold,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 32),
              const CircularProgressIndicator(color: AppColors.warmGold, strokeWidth: 2.5),
            ],
          ),
        ],
      ),
    );
  }
}

