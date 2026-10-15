import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../features/auth/domain/user_role.dart';
import 'navigation_service.dart';

/// Central Navigation Helper delegating to NavigationService for safe back navigation.
class NavigationHelper {
  static void safeBack(BuildContext context, WidgetRef ref) {
    NavigationService.safeBack(context, ref);
  }

  static void navigateToRoleHome(BuildContext context, UserRole role) {
    NavigationService.navigateToRoleHome(context, role);
  }
}
