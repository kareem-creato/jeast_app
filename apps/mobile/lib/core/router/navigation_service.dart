import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/providers/auth_provider.dart';

/// Centralized Navigation Service providing deterministic back navigation and role-based routing.
class NavigationService {
  /// Pops only when a route exists; otherwise recovers to the active role home.
  static void safePop(BuildContext context, [Object? result]) {
    final navigator = Navigator.of(context);
    if (navigator.canPop()) {
      navigator.pop(result);
      return;
    }
    var fallback = '/institution-home';
    try {
      final location = GoRouterState.of(context).matchedLocation;
      if (location.startsWith('/faculty-')) fallback = '/faculty-home';
      if (location.startsWith('/student-')) fallback = '/student-home';
    } catch (_) {}
    try { GoRouter.of(context).go(fallback); } catch (_) {}
  }

  /// Checks whether the given location is a top-level Home Dashboard.
  static bool isHomeLocation(String location) {
    return location == '/institution-home' ||
        location == '/faculty-home' ||
        location == '/student-home' ||
        location == '/dashboard';
  }

  /// Safely performs back navigation:
  /// 1. If a stacked route exists (canPop == true), pops the stack (`context.pop()`).
  /// 2. If no stacked route exists and current location is already Home Dashboard, returns safely (no-op).
  /// 3. If no stacked route exists and on a top-level page, navigates directly to the user's Role Home via `context.go()`.
  /// Performs exactly one deterministic action. Never attempts to pop to an unhandled '/' route.
  static void safeBack(BuildContext context, WidgetRef ref) {
    if (context.canPop()) {
      context.pop();
      return;
    }

    final String currentLocation = GoRouterState.of(context).matchedLocation;
    if (isHomeLocation(currentLocation)) {
      return;
    }

    final bool isFacultyLocation = currentLocation.startsWith('/faculty-');
    final bool isInstitutionLocation = currentLocation.startsWith('/institution-') ||
        currentLocation.startsWith('/admin-') ||
        currentLocation == '/central-scheduling' ||
        currentLocation == '/cohort-report' ||
        currentLocation == '/knowledge-upload';
    final bool isStudentLocation = currentLocation.startsWith('/student-') ||
        currentLocation == '/student-learning-identity' ||
        currentLocation == '/student-lectures' ||
        currentLocation == '/student-ai-assistant' ||
        currentLocation == '/ai-assistant';

    final role = isFacultyLocation
        ? UserRole.faculty
        : (isInstitutionLocation
            ? UserRole.admin
            : (isStudentLocation
                ? UserRole.student
                : ref.read(authProvider).role));

    navigateToRoleHome(context, role);
  }

  /// Navigates directly to the top-level Home Dashboard for the given [UserRole].
  static void navigateToRoleHome(BuildContext context, UserRole role) {
    switch (role) {
      case UserRole.admin:
        context.go('/institution-home');
        break;
      case UserRole.faculty:
        context.go('/faculty-home');
        break;
      case UserRole.student:
        context.go('/student-home');
        break;
    }
  }
}
