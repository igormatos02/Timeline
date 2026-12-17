import { addMonths, format, parseISO } from 'date-fns';
import { eventRepository } from '../../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { projectEvents } from '../../../domain/services/ProjectionEngine.js';
import { activeSegment, applySeriesPlan, planSeriesEdit } from '../../../domain/services/seriesEditPlan.js';
import { canChangeFollowing } from '../../../../shared/finance/seriesEdits.js';
import { EventDeletionMode, EventUpdateMode, isPositiveStatus, isCancelledStatus, normalizePeriodicity, AuditAction } from '../../../../shared/enums/index.js';
import { isLockableMovement } from '../../../../shared/finance/corrections.js';
import { auditService } from '../AuditService.js';
import { recordedMovementService } from '../RecordedMovementService.js';
import { monthOf, refuse } from './eventServiceHelpers.js';

/**
 * Part of FinancialEventService. Changes to recurring series: new period or end, and edits of one occurrence and
 * the following ones. Its methods join that class.
 */
export class SeriesEditing {
  // Refuses a new period or end of a series that would hide the past or months already done, and records it
  async _checkSeriesStructure({ id, seriesId, rows, date, updates, structure, version, actor = null }) {
    const today = format(new Date(), 'yyyy-MM-dd');
    if (!canChangeFollowing(date, today)) refuse('seriesChangeOnlyFromNow', 'SERIES_PAST_MONTH');
    if (structure.end && monthOf(structure.end) < monthOf(date)) refuse('seriesEndBeforeMonth', 'SERIES_END_EARLY');

    const { closedMonths, doneMonths } = await this._recordedMonths([seriesId, id, ...rows.map((row) => row.id)]);
    const plan = planSeriesEdit({ rows, seriesId, occurrenceDate: date, updates, scope: EventUpdateMode.SUBSEQUENT, closedMonths, version, today });
    const until = format(addMonths(parseISO(`${[...doneMonths, monthOf(date)].sort().pop()}-01`), 1), 'yyyy-MM-dd');
    const perMonth = (series) => projectEvents(series, { endDate: until, recurringEndDate: until, today })
      .reduce((count, ev) => count.set(monthOf(ev.date), (count.get(monthOf(ev.date)) || 0) + 1), new Map());
    const before = perMonth(rows);
    const after = perMonth(applySeriesPlan(rows, plan));
    const hidden = [...doneMonths].filter((month) => (after.get(month) || 0) < (before.get(month) || 0));
    if (hidden.length > 0) refuse('seriesChangeHidesDone', 'SERIES_HIDES_DONE', { count: hidden.length });

    const active = activeSegment(rows, date);
    if (!isLockableMovement(active)) return;
    await auditService.record({
      actor,
      required: true,
      timeboardId: active.timeboardId,
      action: AuditAction.CHANGE_SERIES,
      event: { ...active, eventId: seriesId },
      occurrenceDate: date,
      details: {
        changes: [
          ...(structure.periodicity ? [{ field: 'periodicity', from: normalizePeriodicity(active.periodicity), to: structure.periodicity }] : []),
          ...(structure.end !== undefined ? [{ field: 'seriesEnd', from: monthOf(active.limitDate || ''), to: monthOf(structure.end) }] : [])
        ]
      }
    });
  }

  // Months ('yyyy-MM') of these events already done, and those done or cancelled
  async _recordedMonths(ids) {
    const statusRows = await financialEventStatusRepository.getForEvents(ids);
    const months = (test) => new Set(statusRows.filter(({ status }) => test(status)).map(({ year, month }) => `${year}-${String(month).padStart(2, '0')}`));
    return { doneMonths: months(isPositiveStatus), closedMonths: months((status) => isPositiveStatus(status) || isCancelledStatus(status)) };
  }

  // Ends a series after one of its months, which becomes the last. Months already done are never taken away here:
  // "End the series" / "Delete" do it, with their own rules (admin, reason, full copy).
  async _endSeriesAfter({ seriesId, rows, date, updates, actor = null }) {
    if (!canChangeFollowing(date, format(new Date(), 'yyyy-MM-dd'))) refuse('onceOnlyFromNow', 'ONCE_PAST_MONTH');
    if (updates.date && monthOf(updates.date) !== monthOf(date)) refuse('onceSameMonth', 'ONCE_OTHER_MONTH');

    const until = format(addMonths(parseISO(date), 13), 'yyyy-MM-dd');
    const next = projectEvents(rows, { endDate: until, recurringEndDate: until })
      .filter((ev) => ev.eventId === seriesId && ev.date > date)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!next) return;
    const ending = { date: next.date, deletionMode: EventDeletionMode.FROM_NOW_ON, actor };
    const { doneCount } = await recordedMovementService.deletionImpact(`${seriesId}_${next.date}`, ending);
    if (doneCount > 0) refuse('onceHasLaterDone', 'ONCE_LATER_DONE', { count: doneCount });
    await this.deleteEvent(`${seriesId}_${next.date}`, ending);
  }

  // Changes one occurrence of a series, and the following ones when the scope says so (plan in seriesEditPlan.js)
  async _updateSeriesOccurrence({ id, seriesId, rows, occurrenceDate, updates, scope, version }) {
    const { closedMonths } = await this._recordedMonths([seriesId, id, ...rows.map((row) => row.id)]);
    const plan = planSeriesEdit({
      rows, seriesId, occurrenceDate, updates, scope, closedMonths, version, today: format(new Date(), 'yyyy-MM-dd')
    });

    let saved = null;
    for (const row of plan.creates) saved = await eventRepository.create(row);
    for (const { id: rowId, patch } of plan.updates) saved = await eventRepository.update(rowId, patch);
    for (const rowId of plan.deletes) await eventRepository.delete(rowId);

    if (updates.status) {
      await this._syncStatus(updates.date || occurrenceDate, seriesId, updates.status, {
        timelineId: updates.timelineId || updates.timeline_id || rows[0]?.timelineId,
        timeboardId: updates.timeboardId || updates.timeboard_id || rows[0]?.timeboardId
      });
    }
    return saved;
  }
}
