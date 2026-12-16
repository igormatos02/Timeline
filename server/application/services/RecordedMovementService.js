import { endOfMonth, format, parseISO } from 'date-fns';
import { eventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { financialEventNoteRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventNoteRepository.js';
import { auditService } from './AuditService.js';
import { projectEvents } from '../../domain/services/ProjectionEngine.js';
import { planSeriesEdit, seriesSegments } from '../../domain/services/seriesEditPlan.js';
import { AuditAction, EventDeletionMode, EventUpdateMode, PersonRole, isCancelledStatus, isPositiveStatus } from '../../../shared/enums/index.js';
import { isLockableMovement } from '../../../shared/finance/corrections.js';
import { correctionChanges, correctionFields } from '../../../shared/finance/correctionChanges.js';
import { effectiveStatusFor } from '../../../shared/finance/statusRules.js';
import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');
const ISO_DATE = 'yyyy-MM-dd';
const OCCURRENCE_ID = /^(.*)_(\d{4}-\d{2}-\d{2})$/;
const monthOf = (date) => String(date || '').substring(0, 7);
const monthOfRow = (row) => `${row.year}-${String(row.month).padStart(2, '0')}`;
const fail = (key, code, status = 409) => Object.assign(new Error(t(`backend.validation.${key}`)), { code, status });

/**
 * Changes to money already recorded: correcting a movement, ending or deleting a series, reactivating a cancelled
 * month. The audit entry is always written before the change: when it cannot be written, nothing changes.
 */
export class RecordedMovementService {
  /** Stored row of an event, of a month of a series or of the series itself (its first one); null when there is none. */
  async rowOf(id) {
    const [, baseId = String(id)] = String(id).match(OCCURRENCE_ID) || [];
    return await eventRepository.getById(baseId) || (await eventRepository.getSeriesRows(baseId))[0] || null;
  }

  /** One occurrence with the rows, statuses and values of its series (or of the one-time movement). */
  async load(id, date = null) {
    const [, baseId = String(id), idDate = null] = String(id).match(OCCURRENCE_ID) || [];
    const direct = await eventRepository.getById(baseId);
    const seriesId = direct?.eventId || baseId;
    const rows = await eventRepository.getSeriesRows(seriesId);
    if (direct && !rows.some((row) => row.id === direct.id)) rows.push(direct);
    if (rows.length === 0) throw fail('eventNotFound', 'NOT_FOUND', 404);

    const keys = [...new Set([seriesId, baseId, ...rows.map((row) => row.id)].map(String))];
    const statuses = await financialEventStatusRepository.getForEvents(keys);
    const isSeries = seriesSegments(rows).length > 0;
    const occurrenceDate = String(date || idDate || (direct || rows[0]).date).substring(0, 10);
    const statusOf = (day) => statuses.find((row) => monthOfRow(row) === monthOf(day)) || null;

    const months = [occurrenceDate, format(new Date(), ISO_DATE), ...statuses.map((row) => `${monthOfRow(row)}-01`)];
    const until = format(endOfMonth(parseISO(months.sort().pop())), ISO_DATE);
    const occurrences = (isSeries ? projectEvents(rows, { endDate: until, recurringEndDate: until }) : [direct || rows[0]])
      .map((ev) => {
        const recorded = statusOf(ev.date);
        return { ...ev, status: recorded?.status || ev.status, receiptNumber: Number(recorded?.cont_year) || null, receiptDate: recorded?.receipt_date || null };
      });
    const occurrence = occurrences.find((ev) => ev.date === occurrenceDate)
      || occurrences.find((ev) => monthOf(ev.date) === monthOf(occurrenceDate))
      || { ...(direct || rows[0]), date: occurrenceDate, status: statusOf(occurrenceDate)?.status || null };
    return { seriesId, rows, keys, statuses, isSeries, occurrences, occurrence, occurrenceDate };
  }

  /** What a deletion takes away: the months already done, their total and their receipts. */
  async deletionImpact(id, { date = null, deletionMode } = {}, loaded = null) {
    const movement = loaded || await this.load(id, date);
    const fromHere = deletionMode === EventDeletionMode.FROM_NOW_ON;
    const done = movement.occurrences.filter((ev) => (
      isPositiveStatus(ev.status) && (!fromHere || monthOf(ev.date) >= monthOf(movement.occurrenceDate))
    ));
    return {
      doneCount: done.length,
      doneTotal: Math.round(done.reduce((sum, ev) => sum + Math.abs(Number(ev.amount || 0)), 0) * 100) / 100,
      receiptCount: done.filter((ev) => ev.receiptNumber).length,
      dates: done.map((ev) => ev.date)
    };
  }

  /**
   * Checks and records a deletion. Answers the dates of the months already done that disappear (their receipts are
   * voided), or null when the event is not recorded money (reminders, loans...: their own rules apply).
   */
  async recordDeletion(id, { date = null, deletionMode, actor = null, reason = '' } = {}) {
    const movement = await this.load(id, date);
    const { rows, statuses, isSeries, occurrence, occurrenceDate, keys, seriesId } = movement;
    if (!isLockableMovement(rows[0])) return null;
    // A month of a series is cancelled, never deleted: the series would have an unexplained gap
    if (isSeries && deletionMode === EventDeletionMode.ONLY_THIS) throw fail('seriesMonthNotDeletable', 'SERIES_MONTH');

    const mode = isSeries ? deletionMode : EventDeletionMode.EVERYTHING;
    const impact = await this.deletionImpact(id, { deletionMode: mode }, movement);
    const cleanReason = String(reason || '').trim();
    if (impact.doneCount > 0) {
      if (actor?.role !== PersonRole.ADMIN) throw fail('eventLockedDelete', 'EVENT_LOCKED');
      if (!cleanReason) throw fail('reasonRequired', 'REASON_REQUIRED', 400);
    }
    const action = !isSeries ? AuditAction.DELETE_EVENT
      : (mode === EventDeletionMode.FROM_NOW_ON ? AuditAction.END_SERIES : AuditAction.DELETE_SERIES);
    const notes = await financialEventNoteRepository.getForEvents(keys);
    await auditService.record({
      actor,
      required: true,
      timeboardId: rows[0].timeboardId,
      action,
      event: { ...occurrence, eventId: seriesId },
      occurrenceDate,
      details: {
        deletionMode: mode,
        reason: cleanReason || null,
        touchesEffective: impact.doneCount > 0,
        doneCount: impact.doneCount,
        doneTotal: impact.doneTotal,
        receiptCount: impact.receiptCount,
        occurrenceStatus: occurrence.status || null
      },
      // Full copy: every row, status (payment date and receipt number) and comment, and the value of each month done
      snapshot: {
        rows,
        statuses,
        notes,
        done: movement.occurrences
          .filter((ev) => impact.dates.includes(ev.date))
          .map(({ date: day, amount, status, receiptNumber, receiptDate }) => ({ date: day, amount, status, receiptNumber, receiptDate }))
      }
    });
    return { seriesId, dates: impact.dates };
  }

  /**
   * Corrects a movement already done, in place: it keeps its month, its series and its payment date. The receipt
   * number is released, because the old receipt no longer says the truth (the caller voids its code).
   */
  async correct(id, { date = null, updates = {}, reason = '', actor = null } = {}) {
    const { seriesId, rows, isSeries, statuses, occurrence, occurrenceDate } = await this.load(id, date);
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) throw fail('reasonRequired', 'REASON_REQUIRED', 400);
    if (!isLockableMovement(occurrence) || !isPositiveStatus(occurrence.status) || isCancelledStatus(occurrence.status)) {
      throw fail('correctOnlyDone', 'NOT_DONE');
    }
    const fields = correctionFields(updates);
    const newDate = String(fields.date || occurrenceDate).substring(0, 10);
    if (isSeries && monthOf(newDate) !== monthOf(occurrenceDate)) throw fail('correctSameMonth', 'OTHER_MONTH', 400);
    const changes = correctionChanges(occurrence, fields);
    if (changes.length === 0) throw fail('correctNothingChanged', 'NOTHING_CHANGED', 400);

    // Another space of the account is another movement: cancel this one and create the right one
    if (changes.some(({ field }) => field === 'pocketId' || field === 'targetPocketId')) throw fail('correctSameSpace', 'OTHER_SPACE', 400);

    const recorded = statuses.filter((row) => monthOfRow(row) === monthOf(occurrenceDate));
    await auditService.record({
      actor,
      required: true,
      timeboardId: rows[0].timeboardId,
      action: AuditAction.CORRECT,
      event: { ...occurrence, eventId: seriesId },
      occurrenceDate,
      details: { reason: cleanReason, changes, receiptNumber: occurrence.receiptNumber || null },
      snapshot: { event: occurrence, statuses: recorded }
    });

    const amount = fields.amount !== undefined ? { installmentAmount: fields.amount } : {};
    const stored = rows.find((row) => row.id === occurrence.id);
    if (stored && !seriesSegments([stored]).length) {
      await eventRepository.update(stored.id, { ...fields, ...amount, date: newDate });
    } else {
      const version = Math.max(0, ...rows.map((row) => Number(row.version || 0))) + 1;
      const plan = planSeriesEdit({
        rows, seriesId, occurrenceDate: occurrence.date, updates: { ...fields, date: newDate }, scope: EventUpdateMode.SINGLE, version
      });
      for (const row of plan.creates) await eventRepository.create(row);
    }

    // The month's status is written again without the receipt number
    const [year, month] = monthOf(occurrenceDate).split('-').map(Number);
    const [newYear, newMonth] = monthOf(newDate).split('-').map(Number);
    const status = effectiveStatusFor({ ...occurrence, ...fields });
    const paidOn = occurrence.receiptDate && String(occurrence.receiptDate).substring(0, 10) !== occurrenceDate ? occurrence.receiptDate : newDate;
    const ids = [...new Set([seriesId, ...recorded.map((row) => String(row.event_id))])];
    await financialEventStatusRepository.deleteStatus(year, month, ids);
    await financialEventStatusRepository.upsertStatus(newYear, newMonth, seriesId, status, {
      receiptDate: paidOn, timelineId: occurrence.timelineId, timeboardId: rows[0].timeboardId
    });
    if (monthOf(newDate) !== monthOf(occurrenceDate)) await financialEventNoteRepository.moveMonth(year, month, newYear, newMonth, ids);
    return { id, date: newDate, previousDate: occurrenceDate, status, hadReceipt: Boolean(occurrence.receiptNumber), changes };
  }

  /** A movement cancelled by an old correction has a replacement: bringing it back would count the money twice. */
  async assertCanReactivate(seriesId, occurrenceDate) {
    const last = await auditService.lastFor(seriesId, occurrenceDate);
    if (last?.action === AuditAction.CORRECT) throw fail('reactivateReplaced', 'REPLACED');
  }
}

export const recordedMovementService = new RecordedMovementService();
