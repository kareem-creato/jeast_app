import 'package:flutter/material.dart';

/// jeasr / جسر Official Color Palette & Semantic Color Tokens
class AppColors {
  AppColors._();

  // Brand Identity Core Colors
  static const Color deepMidnightBlue = Color(0xFF011627); // Deep Midnight Blue
  static const Color burgundy = Color(0xFF800020);         // JEASR Bridge Burgundy
  static const Color warmGold = Color(0xFFD4AF37);         // Warm Gold Highlight
  static const Color warmGoldAccent = Color(0xFFE6C200);   // Vibrant Gold Accent
  static const Color electricViolet = Color(0xFF7C3AED);   // Electric Violet

  // Light Mode Colors (High Contrast & Accessibility)
  static const Color lightBackground = Color(0xFFF8FAFC);    // Slate 50
  static const Color lightSurface = Color(0xFFFFFFFF);       // Pure White Card
  static const Color lightTextPrimary = Color(0xFF011627);   // Deep Midnight Blue (Sharp text)
  static const Color lightTextSecondary = Color(0xFF334155); // Slate 700 (Legible text)
  static const Color lightTextMuted = Color(0xFF64748B);     // Slate 500 (Muted labels)
  static const Color lightBorder = Color(0xFFCBD5E1);        // Slate 300
  static const Color lightInputFill = Color(0xFFF8FAFC);     // Light fill for inputs

  // Dark Mode Colors (High Contrast & Accessibility)
  static const Color darkBackground = Color(0xFF0F172A);     // Slate 900
  static const Color darkSurface = Color(0xFF1E293B);        // Slate 800 Card
  static const Color darkTextPrimary = Color(0xFFF8FAFC);    // Slate 50 (Bright White)
  static const Color darkTextSecondary = Color(0xFFCBD5E1);  // Slate 300
  static const Color darkTextMuted = Color(0xFF94A3B8);       // Slate 400
  static const Color darkBorder = Color(0xFF475569);          // Slate 600
  static const Color darkInputFill = Color(0xFF0F172A);       // Dark fill for inputs

  // Semantic Status Colors
  static const Color successGreen = Color(0xFF10B981);
  static const Color warningOrange = Color(0xFFF59E0B);
  static const Color errorRed = Color(0xFFEF4444);
  static const Color errorRedDark = Color(0xFFDC2626);

  // App Expression Accents
  // Portal accents match the web identity: student blue, faculty green,
  // and the institutional burgundy brand color.
  static const Color studentAccent = Color(0xFF2563EB);
  static const Color facultyAccent = Color(0xFF059669);
  static const Color institutionAccent = burgundy;

  static Color accentForRole(String role) => switch (role.toUpperCase()) {
        'STUDENT' => studentAccent,
        'FACULTY' => facultyAccent,
        _ => institutionAccent,
      };

  // Legacy Compatibility Tokens
  static const Color neutralLight = lightBackground;
  static const Color neutralCard = lightSurface;
  static const Color neutralTextDark = lightTextPrimary;
  static const Color neutralTextMuted = lightTextMuted;
  static const Color neutralBorder = lightBorder;
}
