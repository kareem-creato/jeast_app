/// Pure, hardware-free hour-level scheduling logic for JEASR.
///
/// Builds on the existing precise `DateTime` start/end contract. **Backend
/// remains authoritative** for conflicts, tenant isolation, authorization and
/// `end > start`. This layer only snaps UI drops to a supported interval,
/// preserves duration, computes move/resize drafts, provides non-authoritative
/// conflict preview, prevents duplicate submissions, and rolls back on rejection.
/// No QR token is touched. No institution-timezone change; submit UTC ISO like
/// the existing `/lectures/:id/reschedule` caller.
library;

/// Supported drag snapping interval. Hour-level scheduling snaps to 1 hour.
/// (Backend does NOT impose this; it accepts any `end>start` `@IsDateString`.
/// No arbitrary duration limit is introduced; duration is preserved.)
const Duration hourlySnapInterval = Duration(hours: 1);

enum HourlyDropValidity { valid, invalidOrder, zeroDuration, invalidTarget, conflict }

class HourlyScheduleItem {
  const HourlyScheduleItem({
    required this.id,
    required this.title,
    required this.start,
    required this.end,
    this.facultyId = '',
    this.locationName,
    this.institutionId = '',
    this.isInPerson = true,
  });

  final String id;
  final String title;
  final DateTime start;
  final DateTime end;
  final String facultyId;
  final String? locationName;
  final String institutionId;
  final bool isInPerson;

  Duration get duration => end.difference(start);

  /// Parse existing serialized model without changing the timezone contract.
  /// `DateTime.tryParse` keeps an offset if present; `.toUtc()` is applied at
  /// submission time, mirroring the current drag caller.
  static HourlyScheduleItem? tryParse({
    required String id,
    required String title,
    required String startTime,
    required String endTime,
    String facultyId = '',
    String? locationName,
    String institutionId = '',
    bool isInPerson = true,
  }) {
    final s = DateTime.tryParse(startTime);
    final e = DateTime.tryParse(endTime);
    if (s == null || e == null) return null;
    return HourlyScheduleItem(
      id: id,
      title: title,
      start: s,
      end: e,
      facultyId: facultyId,
      locationName: locationName,
      institutionId: institutionId,
      isInPerson: isInPerson,
    );
  }
}

class HourlyRescheduleDraft {
  const HourlyRescheduleDraft({
    required this.lectureId,
    required this.originalStart,
    required this.originalEnd,
    required this.proposedStart,
    required this.proposedEnd,
    required this.validity,
  });

  final String lectureId;
  final DateTime originalStart;
  final DateTime originalEnd;
  final DateTime proposedStart;
  final DateTime proposedEnd;
  final HourlyDropValidity validity;

  bool get isValid => validity == HourlyDropValidity.valid;
  Duration get duration => proposedEnd.difference(proposedStart);

  /// UTC ISO body matching existing `/lectures/:id/reschedule` (`@IsDateString`).
  Map<String, String> toRescheduleBody() => {
        'startTime': proposedStart.toUtc().toIso8601String(),
        'endTime': proposedEnd.toUtc().toIso8601String(),
      };
}

class HourlyScheduling {
  const HourlyScheduling._();

  /// Floor a timestamp to the start of its hour, preserving `isUtc`.
  static DateTime snapToHour(DateTime value) => snapToHourPreservingZone(value);

  /// Hour-floor preserving `isUtc`.
  static DateTime snapToHourPreservingZone(DateTime value) {
    if (value.isUtc) {
      return DateTime.utc(value.year, value.month, value.day, value.hour);
    }
    return DateTime(value.year, value.month, value.day, value.hour);
  }

  static int snapMinute(int minute, {int intervalMinutes = 60}) {
    if (intervalMinutes <= 0) return minute;
    return (minute ~/ intervalMinutes) * intervalMinutes;
  }

  /// Snap any target to the hourly grid.
  static DateTime snapTarget(DateTime target) => snapToHourPreservingZone(target);

  /// Hourly labels `HH:00`. [hour] 0-23.
  static String hourLabel(int hour) {
    final h = hour % 24;
    final two = h.toString().padLeft(2, '0');
    return '$two:00';
  }

  static String formatHour(DateTime value) => hourLabel(value.hour);

  /// Hourly slots for a day `[0,24)`.
  static List<int> hourlySlots() => List<int>.generate(24, (i) => i);

  /// Human duration `Xh Ym`.
  static String formatDuration(Duration d) {
    final h = d.inHours;
    final m = d.inMinutes.remainder(60);
    if (h == 0) return '$m د';
    if (m == 0) return '$h س';
    return '$h س $m د';
  }

  /// Move an event to [targetSlotStart]; snap to hour; **preserve exact
  /// duration** and time-of-day when moving across days. `end > start`.
  static HourlyRescheduleDraft moveTo({
    required HourlyScheduleItem item,
    required DateTime targetSlotStart,
  }) {
    final duration = item.duration;
    final snapped = snapTarget(targetSlotStart);
    final proposedStart = snapped;
    final proposedEnd = snapped.add(duration);
    return HourlyRescheduleDraft(
      lectureId: item.id,
      originalStart: item.start,
      originalEnd: item.end,
      proposedStart: proposedStart,
      proposedEnd: proposedEnd,
      validity: _orderValidity(proposedStart, proposedEnd),
    );
  }

  /// Move to another day **preserving exact time-of-day and duration** (no
  /// hour-snapping on pure cross-day move). Cross-day boundary safe; `end>start`.
  static HourlyRescheduleDraft moveAcrossDayPreservingTime({
    required HourlyScheduleItem item,
    required DateTime targetDay,
  }) {
    final s = item.start;
    final e = item.end;
    final start = item.start.isUtc
        ? DateTime.utc(targetDay.year, targetDay.month, targetDay.day, s.hour, s.minute, s.second, s.millisecond, s.microsecond)
        : DateTime(targetDay.year, targetDay.month, targetDay.day, s.hour, s.minute, s.second, s.millisecond, s.microsecond);
    final end = start.add(item.duration);
    // Ensure end ordering even if original crossed day; never zero-duration.
    final safeEnd = end.isAfter(start) ? end : start.add(item.duration);
    return HourlyRescheduleDraft(
      lectureId: item.id,
      originalStart: s,
      originalEnd: e,
      proposedStart: start,
      proposedEnd: safeEnd,
      validity: _orderValidity(start, safeEnd),
    );
  }

  /// Move to another day at the same local time (weekday + hour-level hybrid).
  /// `weekday` 1=Monday..7=Sunday (Dart). Preserves duration + time-of-day.
  static HourlyRescheduleDraft moveToWeekdayAndHour({
    required HourlyScheduleItem item,
    required DateTime referenceWeekStart,
    required int weekday, // DateTime.monday..DateTime.sunday
    required int hour,
    int minute = 0,
  }) {
    final base = referenceWeekStart;
    // Find `weekday` within/after reference week start without shifting time.
    var day = DateTime(base.year, base.month, base.day);
    final delta = (weekday - day.weekday + 7) % 7;
    day = day.add(Duration(days: delta));
    final target = DateTime(day.year, day.month, day.day, hour, minute);
    return moveTo(item: item, targetSlotStart: target);
  }

  /// Resize duration by moving end; snap end to hour; keep start; `end>start`.
  static HourlyRescheduleDraft resizeEnd({
    required HourlyScheduleItem item,
    required DateTime newEnd,
  }) {
    final snappedEnd = snapTarget(newEnd);
    return HourlyRescheduleDraft(
      lectureId: item.id,
      originalStart: item.start,
      originalEnd: item.end,
      proposedStart: item.start,
      proposedEnd: snappedEnd,
      validity: _orderValidity(item.start, snappedEnd),
    );
  }

  /// Resize duration by moving start; snap start to hour; keep end; `end>start`.
  static HourlyRescheduleDraft resizeStart({
    required HourlyScheduleItem item,
    required DateTime newStart,
  }) {
    final snappedStart = snapTarget(newStart);
    return HourlyRescheduleDraft(
      lectureId: item.id,
      originalStart: item.start,
      originalEnd: item.end,
      proposedStart: snappedStart,
      proposedEnd: item.end,
      validity: _orderValidity(snappedStart, item.end),
    );
  }

  static HourlyDropValidity _orderValidity(DateTime start, DateTime end) {
    if (!end.isAfter(start)) return HourlyDropValidity.invalidOrder;
    return HourlyDropValidity.valid;
  }

  static bool rangesOverlap(DateTime s1, DateTime e1, DateTime s2, DateTime e2) =>
      s1.isBefore(e2) && e1.isAfter(s2);

  /// Non-authoritative client conflict preview (mirrors backend `scheduleConflictReason`:
  /// faculty OR IN_PERSON same room). Backend re-checks server-side + tenant.
  static bool conflictsWith(
    HourlyRescheduleDraft draft,
    HourlyScheduleItem other, {
    String? excludeId,
  }) {
    if (excludeId != null && other.id == excludeId) return false;
    if (!rangesOverlap(draft.proposedStart, draft.proposedEnd, other.start, other.end)) {
      return false;
    }
    // faculty of draft comes from original item context; caller filters.
    return true;
  }
}

/// Server-confirmed outcome of a hour-level reschedule.
typedef HourlyRescheduleSubmit = Future<bool> Function(HourlyRescheduleDraft draft);

class HourlyRescheduleController {
  HourlyRescheduleController({required HourlyRescheduleSubmit submit}) : _submit = submit;

  final HourlyRescheduleSubmit _submit;

  bool _submitting = false;
  bool get isSubmitting => _submitting;

  bool _disposed = false;

  HourlyRescheduleDraft? _pending; // optimistic preview; rolled back on rejection
  HourlyRescheduleDraft? get pending => _pending;

  HourlyRescheduleDraft? _lastConfirmed;
  HourlyRescheduleDraft? get lastConfirmed => _lastConfirmed;

  /// Preview a drop WITHOUT persisting. Returns null if invalid.
  HourlyRescheduleDraft? preview(HourlyRescheduleDraft draft) => draft.isValid ? draft : null;

  /// Apply a server-confirmed reschedule. Never marks success locally; only a
  /// `true` from [HourlyRescheduleSubmit] confirms. On rejection/failure,
  /// restore previous position (rollback) and do not retain optimistic move.
  /// Prevents accidental duplicate submissions while in flight.
  Future<bool> apply(HourlyRescheduleDraft draft) async {
    if (_disposed) return false;
    if (_submitting) return false; // no duplicate submission
    if (!draft.isValid) return false; // rejected drop; no optimistic change

    _submitting = true;
    _pending = draft; // visual feedback; rolled back if server rejects
    try {
      final ok = await _submit(draft);
      if (_disposed) return false;
      if (ok) {
        _lastConfirmed = draft;
        _pending = null;
        return true;
      }
      _pending = null; // rollback to previous position
      return false;
    } catch (_) {
      _pending = null; // rollback; never surface raw secrets
      return false;
    } finally {
      _submitting = false;
    }
  }

  void dispose() => _disposed = true;
}
