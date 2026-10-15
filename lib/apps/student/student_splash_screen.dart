import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../packages/design_system/app_colors.dart';
import '../../features/auth/providers/auth_provider.dart';

class StudentSplashScreen extends ConsumerStatefulWidget {
  const StudentSplashScreen({super.key});

  @override
  ConsumerState<StudentSplashScreen> createState() => _StudentSplashScreenState();
}

class _StudentSplashScreenState extends ConsumerState<StudentSplashScreen> {
  @override
  void initState() {
    super.initState();
    _checkAuthAndNavigate();
  }

  Future<void> _checkAuthAndNavigate() async {
    await Future.delayed(const Duration(milliseconds: 1000));
    if (!mounted) return;

    final authState = ref.read(authProvider);
    if (authState.isAuthenticated) {
      context.go('/student-home');
    } else {
      context.go('/student-login');
    }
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
                color: AppColors.burgundy.withValues(alpha: 0.25),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.burgundy.withValues(alpha: 0.3),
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
                child: const Icon(Icons.school_rounded, size: 64, color: AppColors.warmGold),
              ),
              const SizedBox(height: 24),
              const Text(
                'جسر الطالب',
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                  letterSpacing: 1.2,
                ),
              ),
              const SizedBox(height: 6),
              const Text(
                'jeasr Student',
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

