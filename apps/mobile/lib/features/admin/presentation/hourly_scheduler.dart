import 'dart:async';

import 'package:flutter/material.dart';

import 'hourly_scheduling.dart';

/// Hour-level drag scheduler.
///
/// Renders a clear 24-hour timeline with readable labels; hourly cells are
/// `DragTarget`s snapped to 1 hour. Dragging preserves duration; the backend
/// remains authoritative. Valid/invalid drop targets are shown; duplicate
/// submissions are blocked; rejected drops roll back (parent reconciles).
/// Scrolling uses a `ScrollController` that is preserved across rebuilds; drag
/// state is not tied to scroll offset.
class HourlyScheduler extends StatefulWidget {
  const HourlyScheduler({
    super.key,
    required this.day,
    required this.items,
    required this.onReschedule,
    this.hourHeight = 56,
    this.conflictingIds = const <String>{},
  });

  /// The day rendered (local midnight normalized).
  final DateTime day;

  /// Items occurring on [day].
  final List<HourlyScheduleItem> items;

  /// Called with a server-ready draft. Return/throw handled by parent; this
  /// widget never marks success itself. Returns a future for duplicate block.
  final Future<bool> Function(HourlyRescheduleDraft draft) onReschedule;

  final double hourHeight;

  /// IDs the parent flags as conflicting (non-authoritative preview).
  final Set<String> conflictingIds;

  @override
  State<HourlyScheduler> createState() => _HourlySchedulerState();
}

class _HourlySchedulerState extends State<HourlyScheduler> {
  final ScrollController _scroll = ScrollController();
  bool _submitting = false;
  String? _hoverHour; // hour cell currently targeted

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  DateTime _cellTime(int hour) => DateTime(
        widget.day.year,
        widget.day.month,
        widget.day.day,
        hour,
      );

  double _topFor(DateTime start) {
    final local = start.toLocal();
    final minutes = local.hour * 60 + local.minute;
    return (minutes / 60.0) * widget.hourHeight;
  }

  double _heightFor(HourlyScheduleItem item) {
    final mins = item.duration.inMinutes.clamp(1, 24 * 60);
    return (mins / 60.0) * widget.hourHeight;
  }

  Future<void> _accept(String lectureId, int hour) async {
    if (_submitting) return; // prevent accidental duplicate submissions
    HourlyScheduleItem? item;
    for (final i in widget.items) {
      if (i.id == lectureId) {
        item = i;
        break;
      }
    }
    if (item == null) return;

    final draft = HourlyScheduling.moveTo(item: item, targetSlotStart: _cellTime(hour));
    if (!draft.isValid) return; // rejected drop; no optimistic persistence

    setState(() => _submitting = true);
    try {
      await widget.onReschedule(draft); // server-authoritative; parent rolls back on rejection
    } catch (_) {
      // parent restores previous position; nothing local kept
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final totalHeight = widget.hourHeight * 24;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 8),
          child: Text(
            'جدول الساعات — اسحب لنقل المحاضرة لساعة أخرى/يوم آخر؛ الخادم يتحقق من التعارضات.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
        SizedBox(
          height: 360,
          child: SingleChildScrollView(
            controller: _scroll, // preserved across rebuilds; drag not reset
            child: SizedBox(
              height: totalHeight,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // hourly labels
                  SizedBox(
                    width: 56,
                    child: Column(
                      children: List.generate(24, (h) {
                        return SizedBox(
                          height: widget.hourHeight,
                          child: Align(
                            alignment: Alignment.topRight,
                            child: Padding(
                              padding: const EdgeInsets.only(top: 2, right: 4),
                              child: Text(
                                HourlyScheduling.hourLabel(h),
                                style: const TextStyle(fontSize: 11, color: Colors.grey),
                              ),
                            ),
                          ),
                        );
                      }),
                    ),
                  ),
                  // hourly drop cells + events
                  Expanded(
                    child: Stack(
                      children: [
                        // grid + drop targets
                        Column(
                          children: List.generate(24, (h) {
                            final targeted = _hoverHour == '$h';
                            return DragTarget<String>(
                              onWillAcceptWithDetails: (d) {
                                final ok = d.data.isNotEmpty;
                                setState(() => _hoverHour = ok ? '$h' : null);
                                return ok; // client preview; server re-checks
                              },
                              onLeave: (_) => setState(() => _hoverHour = null),
                              onAcceptWithDetails: (d) {
                                setState(() => _hoverHour = null);
                                unawaited(_accept(d.data, h));
                              },
                              builder: (context, candidate, rejected) {
                                final active = candidate.isNotEmpty || targeted;
                                final invalid = rejected.isNotEmpty;
                                return Container(
                                  height: widget.hourHeight,
                                  decoration: BoxDecoration(
                                    color: invalid
                                        ? Colors.red.withValues(alpha: 0.10)
                                        : active
                                            ? Colors.green.withValues(alpha: 0.12)
                                            : null,
                                    border: Border(
                                      top: BorderSide(color: Colors.grey.shade300),
                                      left: invalid
                                          ? const BorderSide(color: Colors.red, width: 2)
                                          : active
                                              ? const BorderSide(color: Colors.green, width: 2)
                                              : BorderSide.none,
                                    ),
                                  ),
                                );
                              },
                            );
                          }),
                        ),
                        // events
                        ...widget.items.map((item) {
                          final conflict = widget.conflictingIds.contains(item.id);
                          return Positioned(
                            top: _topFor(item.start),
                            left: 4,
                            right: 4,
                            height: _heightFor(item),
                            child: LongPressDraggable<String>(
                              data: item.id,
                              feedback: Material(
                                elevation: 6,
                                borderRadius: BorderRadius.circular(8),
                                child: _eventChip(item, conflict, dragging: true),
                              ),
                              childWhenDragging: Opacity(opacity: 0.4, child: _eventChip(item, conflict)),
                              child: _eventChip(item, conflict),
                            ),
                          );
                        }),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        if (_submitting)
          const Padding(
            padding: EdgeInsets.all(8),
            child: Row(
              children: [
                SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
                SizedBox(width: 8),
                Text('جارٍ التحقق من الخادم وحفظ الجدولة…'),
              ],
            ),
          ),
      ],
    );
  }

  Widget _eventChip(HourlyScheduleItem item, bool conflict, {bool dragging = false}) {
    final start = item.start.toLocal();
    final end = item.end.toLocal();
    final timeLabel =
        '${HourlyScheduling.formatHour(start)}–${HourlyScheduling.formatHour(end)} • ${HourlyScheduling.formatDuration(item.duration)}';
    return Container(
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: conflict ? Colors.red.shade100 : Colors.teal.shade50,
        border: Border.all(color: conflict ? Colors.red : Colors.teal),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(item.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12)),
          Text(timeLabel, style: const TextStyle(fontSize: 11)),
        ],
      ),
    );
  }
}
