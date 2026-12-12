import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/presentation/admin_central_scheduling_screen.dart';

void main() {
  group('REPAIR-001 applyAcademicYearId', () {
    final base = <Map<String, dynamic>>[
      {'title': 'x', 'courseId': 'c', 'academicLevelId': 'al', 'departmentId': 'd'},
    ];

    test('injects actual academicYearId into every batch item', () {
      final out = applyAcademicYearId(base, 'ay-123');
      expect(out.length, 1);
      expect(out.first['academicYearId'], 'ay-123');
      // preserves existing fields; uses ID not label
      expect(out.first['academicLevelId'], 'al');
      expect(out.first['departmentId'], 'd');
      expect(out.first.containsKey('_selectedAcademicYear'), isFalse);
    });

    test('applies to all items', () {
      final two = [...base, {'title': 'y'}];
      final out = applyAcademicYearId(two, 'ay-9');
      expect(out.every((e) => e['academicYearId'] == 'ay-9'), isTrue);
    });

    test('omits field when no academic year id (backward compatibility)', () {
      final out = applyAcademicYearId(base, null);
      expect(out.first.containsKey('academicYearId'), isFalse);
    });

    test('does not mutate input', () {
      final src = base.map((e) => {...e}).toList();
      applyAcademicYearId(src, 'ay-1');
      expect(src.first.containsKey('academicYearId'), isFalse);
    });
  });
}
