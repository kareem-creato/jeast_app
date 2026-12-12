import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/admin/presentation/hourly_scheduler.dart';
import 'package:mobile/features/admin/presentation/hourly_scheduling.dart';

void main() {
  HourlyScheduleItem item({
    String id = 'lec-1',
    DateTime? start,
    DateTime? end,
    String facultyId = 'fac-1',
    String? locationName = 'A101',
    bool isInPerson = true,
  }) {
    final s = start ?? DateTime(2026, 12, 1, 8, 0);
    return HourlyScheduleItem(
      id: id,
      title: 'محاضرة',
      start: s,
      end: end ?? s.add(const Duration(hours: 2)),
      facultyId: facultyId,
      locationName: locationName,
      institutionId: 'inst-1',
      isInPerson: isInPerson,
    );
  }

  group('hourly rendering + time labels', () {
    test('24 hourly slots 00:00..23:00', () {
      expect(HourlyScheduling.hourlySlots().length, 24);
      expect(HourlyScheduling.hourlySlots().first, 0);
      expect(HourlyScheduling.hourlySlots().last, 23);
      expect(HourlyScheduling.hourLabel(0), '00:00');
      expect(HourlyScheduling.hourLabel(8), '08:00');
      expect(HourlyScheduling.hourLabel(23), '23:00');
      expect(HourlyScheduling.formatHour(DateTime(2026, 1, 1, 9, 30)), '09:00');
    });

    test('formatDuration', () {
      expect(HourlyScheduling.formatDuration(const Duration(hours: 2)), '2 س');
      expect(HourlyScheduling.formatDuration(const Duration(hours: 1, minutes: 30)), '1 س 30 د');
      expect(HourlyScheduling.formatDuration(const Duration(minutes: 45)), '45 د');
    });

    testWidgets('HourlyScheduler renders hourly labels + events', (tester) async {
      await tester.pumpWidget(MaterialApp(
        home: Scaffold(
          body: HourlyScheduler(
            day: DateTime(2026, 12, 1),
            items: [item(start: DateTime(2026, 12, 1, 9), end: DateTime(2026, 12, 1, 10))],
            onReschedule: (d) async => true,
          ),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.text('00:00'), findsWidgets);
      expect(find.text('09:00'), findsWidgets);
      expect(find.text('23:00'), findsWidgets);
      expect(find.text('محاضرة'), findsWidgets);
      expect(find.textContaining('09:00–10:00'), findsWidgets);
    });
  });

  group('snapping', () {
    test('snapToHour floors to hour preserving isUtc', () {
      expect(HourlyScheduling.snapToHour(DateTime(2026, 12, 1, 8, 47)), DateTime(2026, 12, 1, 8));
      expect(HourlyScheduling.snapToHourPreservingZone(DateTime.utc(2026, 12, 1, 8, 59)).isUtc, isTrue);
      expect(HourlyScheduling.snapToHourPreservingZone(DateTime.utc(2026, 12, 1, 8, 59)).minute, 0);
      expect(HourlyScheduling.snapMinute(47, intervalMinutes: 60), 0);
    });
  });

  group('drag to another hour', () {
    test('moveTo snaps target + preserves duration', () {
      final d = HourlyScheduling.moveTo(
        item: item(start: DateTime(2026, 12, 1, 8, 0), end: DateTime(2026, 12, 1, 10, 0)),
        targetSlotStart: DateTime(2026, 12, 1, 13, 42),
      );
      expect(d.proposedStart, DateTime(2026, 12, 1, 13, 0)); // snapped to hour
      expect(d.proposedEnd, DateTime(2026, 12, 1, 15, 0)); // +2h preserved
      expect(d.duration, const Duration(hours: 2));
      expect(d.isValid, isTrue);
    });

    test('duration preservation incl non-whole-hour original', () {
      final d = HourlyScheduling.moveTo(
        item: item(start: DateTime(2026, 12, 1, 8, 30), end: DateTime(2026, 12, 1, 10, 30)),
        targetSlotStart: DateTime(2026, 12, 2, 9, 0),
      );
      expect(d.duration, const Duration(hours: 2));
      expect(d.proposedEnd.difference(d.proposedStart), const Duration(hours: 2));
    });
  });

  group('moving between days', () {
    test('moveAcrossDayPreservingTime keeps exact time-of-day + duration + date change', () {
      final d = HourlyScheduling.moveAcrossDayPreservingTime(
        item: item(start: DateTime(2026, 12, 1, 8, 45), end: DateTime(2026, 12, 1, 10, 45)),
        targetDay: DateTime(2026, 12, 3, 22, 22), // targetDay time ignored; only date used
      );
      expect(d.proposedStart, DateTime(2026, 12, 3, 8, 45));
      expect(d.proposedStart.day, 3);
      expect(d.proposedStart.hour, 8);
      expect(d.proposedStart.minute, 45); // exact time preserved
      expect(d.duration, const Duration(hours: 2));
    });

    test('moveToWeekdayAndHour', () {
      final d = HourlyScheduling.moveToWeekdayAndHour(
        item: item(start: DateTime(2026, 12, 1, 8), end: DateTime(2026, 12, 1, 9)),
        referenceWeekStart: DateTime(2026, 11, 29), // Sunday
        weekday: DateTime.wednesday,
        hour: 14,
      );
      expect(d.proposedStart.weekday, DateTime.wednesday);
      expect(d.proposedStart.hour, 14);
      expect(d.duration, const Duration(hours: 1));
    });
  });

  group('resizing (model permits precise end; end>start)', () {
    test('resizeEnd snaps + keeps start', () {
      final d = HourlyScheduling.resizeEnd(item: item(start: DateTime(2026, 12, 1, 8), end: DateTime(2026, 12, 1, 10)), newEnd: DateTime(2026, 12, 1, 12, 30));
      expect(d.proposedEnd, DateTime(2026, 12, 1, 12));
      expect(d.proposedStart, DateTime(2026, 12, 1, 8));
      expect(d.isValid, isTrue);
    });

    test('resizeStart snaps + keeps end', () {
      final d = HourlyScheduling.resizeStart(item: item(start: DateTime(2026, 12, 1, 8), end: DateTime(2026, 12, 1, 10)), newStart: DateTime(2026, 12, 1, 9, 45));
      expect(d.proposedStart, DateTime(2026, 12, 1, 9));
      expect(d.proposedEnd, DateTime(2026, 12, 1, 10));
    });

    test('rejected drop / invalid order / zero duration', () {
      final d = HourlyScheduling.resizeEnd(item: item(start: DateTime(2026, 12, 1, 8), end: DateTime(2026, 12, 1, 10)), newEnd: DateTime(2026, 12, 1, 8)); // end==start
      expect(d.validity, HourlyDropValidity.invalidOrder);
      expect(d.isValid, isFalse);
    });
  });

  group('timezone + boundaries (no contract change)', () {
    test('UTC ISO body matching @IsDateString /reschedule; end>start', () {
      final d = HourlyScheduling.moveTo(item: item(start: DateTime.utc(2026, 12, 1, 8), end: DateTime.utc(2026, 12, 1, 9)), targetSlotStart: DateTime.utc(2026, 12, 1, 10));
      final body = d.toRescheduleBody();
      expect(body['startTime']!.endsWith('Z'), isTrue);
      expect(DateTime.tryParse(body['startTime']!), isNotNull);
      expect(DateTime.tryParse(body['endTime']!)!.isAfter(DateTime.tryParse(body['startTime']!)!), isTrue);
      // no arbitrary duration cap
      expect(d.duration, const Duration(hours: 1));
    });

    test('midnight + cross-day boundary; no zero-duration', () {
      final d = HourlyScheduling.moveTo(
        item: item(start: DateTime(2026, 12, 1, 22), end: DateTime(2026, 12, 2, 1)), // 3h cross-midnight
        targetSlotStart: DateTime(2026, 12, 1, 23),
      );
      expect(d.proposedEnd.day, 2); // crosses midnight
      expect(d.duration, const Duration(hours: 3));
      expect(d.isValid, isTrue);
    });

    test('midnight target snaps to 00:00 next/prev day correctly', () {
      final d = HourlyScheduling.moveTo(item: item(start: DateTime(2026, 12, 1, 8), end: DateTime(2026, 12, 1, 9)), targetSlotStart: DateTime(2026, 12, 2, 0, 0));
      expect(d.proposedStart, DateTime(2026, 12, 2, 0));
    });
  });

  group('client conflict preview (non-authoritative)', () {
    test('rangesOverlap', () {
      expect(HourlyScheduling.rangesOverlap(DateTime(2026, 1, 1, 9), DateTime(2026, 1, 1, 10), DateTime(2026, 1, 1, 9, 30), DateTime(2026, 1, 1, 11)), isTrue);
      expect(HourlyScheduling.rangesOverlap(DateTime(2026, 1, 1, 9), DateTime(2026, 1, 1, 10), DateTime(2026, 1, 1, 10), DateTime(2026, 1, 1, 11)), isFalse); // touching not overlap
    });
  });

  group('HourlyRescheduleController: rollback + no duplicate + server-confirmed', () {
    HourlyRescheduleDraft draft() => HourlyScheduling.moveTo(item: item(), targetSlotStart: DateTime(2026, 12, 1, 10));

    test('successful backend persistence marks confirmed only after server true', () async {
      var calls = 0;
      final c = HourlyRescheduleController(submit: (d) async {
        calls++;
        return true;
      });
      expect(c.lastConfirmed, isNull);
      final ok = await c.apply(draft());
      expect(ok, isTrue);
      expect(calls, 1);
      expect(c.lastConfirmed, isNotNull);
      expect(c.pending, isNull); // not local-only
      expect(c.isSubmitting, isFalse);
    });

    test('rejected drop + rollback: server false restores previous (no pending, no confirmed)', () async {
      final c = HourlyRescheduleController(submit: (d) async => false);
      final ok = await c.apply(draft());
      expect(ok, isFalse);
      expect(c.pending, isNull);
      expect(c.lastConfirmed, isNull);
    });

    test('server throws -> rollback, no raw error leak', () async {
      final c = HourlyRescheduleController(submit: (d) async => throw Exception('secret token leak'));
      final ok = await c.apply(draft());
      expect(ok, isFalse);
      expect(c.pending, isNull);
      expect(c.lastConfirmed, isNull);
    });

    test('invalid draft rejected without submit', () async {
      var calls = 0;
      final c = HourlyRescheduleController(submit: (d) async {
        calls++;
        return true;
      });
      final invalid = HourlyScheduling.resizeEnd(item: item(), newEnd: DateTime(2026, 12, 1, 8)); // order invalid
      expect(await c.apply(invalid), isFalse);
      expect(calls, 0);
    });

    test('concurrent duplicate submission prevented', () async {
      var calls = 0;
      final c = HourlyRescheduleController(submit: (d) async {
        calls++;
        await Future<void>.delayed(const Duration(milliseconds: 20));
        return true;
      });
      final first = c.apply(draft());
      final second = c.apply(draft()); // while in flight
      expect(await second, isFalse);
      expect(await first, isTrue);
      expect(calls, 1);
    });

    test('disposal', () async {
      var calls = 0;
      final c = HourlyRescheduleController(submit: (d) async {
        calls++;
        return true;
      });
      c.dispose();
      expect(await c.apply(draft()), isFalse);
      expect(calls, 0);
    });
  });
}
