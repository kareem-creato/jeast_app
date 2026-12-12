import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/apps/faculty/faculty_app.dart';
import 'package:mobile/apps/institution/institution_app.dart';
import 'package:mobile/apps/student/student_app.dart';

void main() {
  testWidgets('jeasr Student shipped entrypoint smoke test', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: JeasrStudentApp()));
    await tester.pumpAndSettle();
  });

  testWidgets('jeasr Faculty shipped entrypoint smoke test', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: JeasrFacultyApp()));
    await tester.pumpAndSettle();
  });

  testWidgets('jeasr Institution shipped entrypoint smoke test', (tester) async {
    await tester.pumpWidget(const ProviderScope(child: JeasrInstitutionApp()));
    await tester.pumpAndSettle();
  });
}
