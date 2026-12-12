import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/providers/auth_provider.dart';

class FacultySplashScreen extends ConsumerStatefulWidget {
  const FacultySplashScreen({super.key});

  @override
  ConsumerState<FacultySplashScreen> createState() => _FacultySplashScreenState();
}

class _FacultySplashScreenState extends ConsumerState<FacultySplashScreen> {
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
      target = '/faculty-login';
    } else if (authState.otpPending) {
      target = '/login-otp';
    } else if (authState.isAuthenticated &&
        authState.role != UserRole.faculty) {
      target = '/faculty-login';
    } else if (authState.isAuthenticated && authState.mustChangePassword) {
      target = '/change-password';
    } else if (authState.isAuthenticated) {
      target = '/faculty-home';
    } else {
      target = '/faculty-login';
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
                color: AppColors.electricViolet.withValues(alpha: 0.2),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.electricViolet.withValues(alpha: 0.3),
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
                  border: Border.all(color: AppColors.electricViolet, width: 2),
                ),
                child: const Icon(Icons.school_rounded, size: 64, color: AppColors.electricViolet),
              ),
              const SizedBox(height: 24),
              const Text(
                'جسر عضو هيئة التدريس',
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'jeasr Faculty',
                style: TextStyle(
                  fontSize: 16,
                  color: AppColors.electricViolet,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: 32),
              const CircularProgressIndicator(color: AppColors.electricViolet, strokeWidth: 2.5),
            ],
          ),
        ],
      ),
    );
  }
}

