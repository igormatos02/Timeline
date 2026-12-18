import { eventRepository } from '../../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { financialEventNoteRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventNoteRepository.js';
import { todoRepository } from '../../../infrastructure/database/supabase/SupabaseTodoRepository.js';
import { todoService } from '../TodoService.js';
import { followupRepository } from '../../../infrastructure/database/supabase/SupabaseFollowupRepository.js';
import { followupService } from '../FollowupService.js';
import { calcToggledStatus } from '../../../domain/entities/TimelineEvent.js';
import { EventType, TimelineType, EventStatus, FollowupStatus, isPositiveStatus, isCancelledStatus, FINANCIAL_ADVANCE_PAYMENT_TYPES, PersonRole, AuditAction, StatusChangeReason } from '../../../../shared/enums/index.js';
import { isLockableMovement } from '../../../../shared/finance/corrections.js';
import { auditService } from '../AuditService.js';
import { receiptNumberService } from '../ReceiptNumberService.js';
import { recordedMovementService } from '../RecordedMovementService.js';
import { t, toMonthNote } from './eventServiceHelpers.js';

/**
 * Part of FinancialEventService. Status of each occurrence (paid, pending, cancelled), its audit and its
 * comments. Its methods join that class.
 */
export class EventStatusChanges {
  async _syncStatus(date, eventId, status, options = {}) {
    if (!date || !eventId || !status) return;
    const dateStr = String(date);
    if (dateStr.length < 7) return;
    const year = parseInt(dateStr.substring(0, 4), 10);
    const month = parseInt(dateStr.substring(5, 7), 10);
    if (isNaN(year) || isNaN(month)) return;

    // A cancelled occurrence only comes back when asked on purpose ("Reactivate", recorded in the audit log)
    const isCancelling = status === EventStatus.CANCELLED || isCancelledStatus(status);
    if (status !== EventStatus.DELETED && !isCancelling && !options.isReactivating) {
      const ids = [eventId, ...(Array.isArray(options.aliases) ? options.aliases : [])].filter(Boolean).map(String);
      for (const rowEventId of new Set(ids)) {
        const currentRows = await financialEventStatusRepository.getAll({ year, month, eventId: rowEventId });
        if (currentRows.some((r) => r.status === EventStatus.CANCELLED || isCancelledStatus(r.status))) {
          const error = new Error(t('backend.validation.eventCancelledLocked'));
          error.code = 'EVENT_CANCELLED';
          throw error;
        }
      }
    }

    if (status === EventStatus.DELETED) {
      await financialEventStatusRepository.upsertStatus(year, month, eventId, EventStatus.DELETED, options);
    } else if (status === EventStatus.CANCELLED || isCancelledStatus(status)) {
      await financialEventStatusRepository.upsertStatus(year, month, eventId, EventStatus.CANCELLED, options);
    } else if (!isPositiveStatus(status)) {
      // Negative statuses (pending, overdue, planned, open...) are the absence of a status row:
      // remove the month's row (e.g. un-cancelling or un-paying an event) instead of storing it.
      const ids = [eventId, ...(Array.isArray(options.aliases) ? options.aliases : [])].filter(Boolean).map(String);
      await financialEventStatusRepository.deleteStatus(year, month, [...new Set(ids)]);
    } else {
      // Positive status: the payment date defaults to the event date (the date it was due),
      // unless a receipt date is given or was already chosen for this month.
      let upsertOptions = options;
      if (!options.receiptDate && !options.receipt_date) {
        const existingRows = await financialEventStatusRepository.getAll({ year, month, eventId });
        const existingReceiptDate = existingRows[0]?.receipt_date;
        upsertOptions = { ...options, receiptDate: existingReceiptDate || dateStr.substring(0, 10) };
      }
      await financialEventStatusRepository.upsertStatus(year, month, eventId, status, upsertOptions);
    }
  }

  // When a single (non-recurring) event moves to another month, its status row must follow it:
  // delete the old month's row and, unless a new status is being set, recreate it in the new month.
  async _moveMonthStatus(ids, fromDate, toDate, newStatus, options = {}) {
    if (!fromDate || !toDate) return;
    const fromKey = String(fromDate).substring(0, 7);
    const toKey = String(toDate).substring(0, 7);
    if (fromKey === toKey) return;
    const cleanIds = [...new Set((ids || []).filter(Boolean).map(String))];
    if (cleanIds.length === 0) return;

    const fromYear = parseInt(fromKey.substring(0, 4), 10);
    const fromMonth = parseInt(fromKey.substring(5, 7), 10);
    let previousStatus = null;
    for (const eventId of cleanIds) {
      const rows = await financialEventStatusRepository.getAll({ year: fromYear, month: fromMonth, eventId });
      if (rows.length > 0 && !previousStatus) previousStatus = rows[0].status;
    }
    await financialEventStatusRepository.deleteStatus(fromYear, fromMonth, cleanIds);
    // Comments belong to the occurrence: they follow it to the new month
    await financialEventNoteRepository.moveMonth(
      fromYear, fromMonth, parseInt(toKey.substring(0, 4), 10), parseInt(toKey.substring(5, 7), 10), cleanIds
    );

    if (!newStatus && previousStatus) {
      await this._syncStatus(toDate, cleanIds[0], previousStatus, options);
    }
  }

  // Status recorded for a month: the first of these ids that has one
  async _monthStatus(year, month, ids) {
    const keys = [...new Set(ids.filter(Boolean).map(String))];
    const rows = (await financialEventStatusRepository.getForEvents(keys))
      .filter((row) => Number(row.year) === year && Number(row.month) === month);
    return keys.map((key) => rows.find((row) => String(row.event_id) === key)?.status).find(Boolean) || null;
  }

  _sanitizeFutureEventStatus(data) {
    if (!data || !data.date) return data;
    const todayStr = new Date().toISOString().substring(0, 10);
    const isFuture = data.date > todayStr;
    if (!isFuture) return data;
    // Income, expense and investment events can be paid / received in advance
    if (FINANCIAL_ADVANCE_PAYMENT_TYPES.includes(data.eventType) || Boolean(data.isWithdrawal)) return data;

    if (isPositiveStatus(data.status) || data.status === FollowupStatus.FINISHED || Boolean(data.isCompleted)) {
      let pendingStatus = EventStatus.PENDING;
      const evType = data.eventType;
      const tlType = data.timelineType || data.timeline_type;
      if (evType === EventType.INVESTMENT) pendingStatus = EventStatus.PLANNED;
      else if (evType === EventType.REMINDER || tlType === TimelineType.REMINDER || evType === EventType.REGISTER || tlType === TimelineType.DIARY) pendingStatus = EventStatus.OPEN;
      else if (evType === EventType.FOLLOWUP || tlType === TimelineType.FOLLOWUP) pendingStatus = FollowupStatus.IN_PROGRESS;

      return {
        ...data,
        status: pendingStatus,
        isCompleted: false,
        completedAtTime: null
      };
    }
    return data;
  }

  // Status and date of the occurrence being edited: occurrence ids of recurring series end with '_yyyy-MM-dd' and
  // the status of each occurrence lives in the status table (the row status is only a fallback)
  async _getOccurrenceState(id, existing) {
    const match = String(id || '').match(/^(.*)_(\d{4}-\d{2}-\d{2})$/);
    const date = match ? match[2] : (existing?.date || null);
    if (!date) return { status: existing?.status || null, date: null };
    const year = parseInt(date.substring(0, 4), 10);
    const month = parseInt(date.substring(5, 7), 10);
    const found = await this._monthStatus(year, month, [existing?.eventId, existing?.id, match?.[1], id]);
    return { status: found || existing?.status || null, date: match ? date : null };
  }

  // Status change of an occurrence of an effective-lockable movement (shared/finance/corrections.js):
  // cancelling is recorded in the audit log (as a correction when `reason` says so); reverting an effective
  // occurrence to pending is only allowed to admins and recorded. Returns the audit entry to record after
  // the change, or null.
  async _checkStatusChange({ targetEvent, rootId, targetDate, newStatus, actor = null, reason = null }) {
    if (!newStatus || !targetDate || !isLockableMovement(targetEvent)) return null;
    const occurrenceId = `${rootId}_${String(targetDate).substring(0, 10)}`;
    const { status: currentStatus } = await this._getOccurrenceState(occurrenceId, targetEvent);
    if (isCancelledStatus(newStatus)) {
      if (isCancelledStatus(currentStatus)) return null;
      return { action: reason === StatusChangeReason.CORRECTION ? AuditAction.CORRECT : AuditAction.CANCEL, previousStatus: currentStatus };
    }
    if (isCancelledStatus(currentStatus)) {
      return reason === StatusChangeReason.REACTIVATE ? { action: AuditAction.REACTIVATE, previousStatus: currentStatus } : null;
    }
    const isRevert = !isPositiveStatus(newStatus) && newStatus !== EventStatus.DELETED && isPositiveStatus(currentStatus);
    if (!isRevert) return null;
    if (actor?.role !== PersonRole.ADMIN) {
      const error = new Error(t('backend.validation.eventLockedPositive'));
      error.code = 'EVENT_LOCKED';
      throw error;
    }
    return { action: AuditAction.REVERT_TO_PENDING, previousStatus: currentStatus };
  }

  // Another payment day for what is already paid: the money may count in another month
  async _recordPaymentDateAudit(targetEvent, targetDate, { receiptDate, receipt_date, actor = null, reason = '' }) {
    const to = String(receiptDate || receipt_date || '').substring(0, 10);
    if (!to || !isLockableMovement(targetEvent)) return;
    const { occurrence, seriesId } = await recordedMovementService.load(targetEvent.id, targetDate);
    const from = String(occurrence.receiptDate || targetDate).substring(0, 10);
    if (!isPositiveStatus(occurrence.status) || from === to) return;
    const cleanReason = String(reason || '').trim();
    await auditService.record({
      actor,
      required: true,
      timeboardId: targetEvent.timeboardId || targetEvent.timeboard_id,
      action: AuditAction.CHANGE_PAYMENT_DATE,
      event: { ...occurrence, eventId: seriesId },
      occurrenceDate: targetDate,
      details: { changes: [{ field: 'paymentDate', from, to }], ...(cleanReason && { reason: cleanReason }) }
    });
  }

  // Another category for what is already done: no money moves, but reports by category change
  async _recordCategoryAudit(targetEvent, targetDate, { from, to, actor = null }) {
    const { occurrence, seriesId } = await recordedMovementService.load(targetEvent.id, targetDate);
    await auditService.record({
      actor,
      required: true,
      timeboardId: targetEvent.timeboardId || targetEvent.timeboard_id,
      action: AuditAction.CHANGE_CATEGORY,
      event: { ...occurrence, eventId: seriesId },
      occurrenceDate: targetDate,
      details: { changes: [{ field: 'category', from, to }] }
    });
  }

  async _recordStatusAudit(audit, { actor, targetEvent, targetDate, newStatus }) {
    if (!audit) return;
    // The value in force on that month: a series keeps one row for each value it had
    const { occurrence, seriesId } = await recordedMovementService.load(targetEvent.id, targetDate);
    await auditService.record({
      actor,
      required: true,
      timeboardId: targetEvent.timeboardId || targetEvent.timeboard_id,
      action: audit.action,
      event: { ...occurrence, eventId: seriesId },
      occurrenceDate: targetDate,
      details: { previousStatus: audit.previousStatus, newStatus },
      snapshot: { event: occurrence }
    });
  }

  async toggleEventPayment(id, explicitStatus = null, actor = null, { receiptDate } = {}) {
    const rootId = String(id).includes('_') ? String(id).split('_')[0] : id;
    const dateSuffix = String(id).includes('_') ? String(id).split('_')[1] : null;

    // Direct lookup in financial_events first
    let targetEvent = await eventRepository.getById(rootId);
    let targetDate = dateSuffix || targetEvent?.date;

    if (!targetEvent) {
      // Check in parallel for followup or todo items
      const [followupItem, todoItem] = await Promise.all([
        followupRepository.getById(id),
        todoRepository.getById(id)
      ]);

      if (followupItem) {
        return followupService.toggleStatus(id, explicitStatus);
      }
      if (todoItem) {
        return todoService.toggleStatus(id, explicitStatus);
      }

      // Safe fallback: check candidate events
      const allCandidateEvents = await this._rowsOf(id);
      targetEvent = allCandidateEvents.find(
        (e) => e.id === id || e.eventId === id || e.id === rootId || e.eventId === rootId || e.sobrepositionOver === rootId
      );

      if (!targetEvent) {
        throw new Error(`${t('backend.validation.eventNotFound')}: ${id}`);
      }
      targetDate = dateSuffix || targetEvent.date;
    }

    if (!explicitStatus && targetDate) {
      const dateStr = String(targetDate);
      if (dateStr.length >= 7) {
        const year = parseInt(dateStr.substring(0, 4), 10);
        const month = parseInt(dateStr.substring(5, 7), 10);
        const targetEventId = targetEvent.eventId || targetEvent.id;
        const matched = await this._monthStatus(year, month, [targetEventId, targetEvent.id]);
        if (matched) {
          targetEvent = { ...targetEvent, status: matched, isCompleted: isPositiveStatus(matched) };
        }
      }
    }

    // An explicit status may cancel (recorded) or revert an effective occurrence (admins only, recorded)
    const statusAudit = explicitStatus
      ? await this._checkStatusChange({ targetEvent, rootId, targetDate, newStatus: explicitStatus, actor })
      : null;
    const toggled = calcToggledStatus(targetEvent, explicitStatus);
    const targetEventId = targetEvent.eventId || targetEvent.id;

    await this._recordStatusAudit(statusAudit, { actor, targetEvent, targetDate, newStatus: toggled.status });
    await this._syncStatus(targetDate, targetEventId, toggled.status, {
      timelineId: targetEvent.timelineId || targetEvent.timeline_id,
      timeboardId: targetEvent.timeboardId || targetEvent.timeboard_id,
      aliases: [targetEvent.id, rootId],
      receiptDate
    });

    if (targetEvent.id && !String(id).includes('_')) {
      try {
        await eventRepository.update(targetEvent.id, {
          status: toggled.status,
          isCompleted: toggled.isCompleted
        });
      } catch (e) {
        console.warn('Could not update direct event status in financial_events:', e.message);
      }
    }

    return { ...targetEvent, id, date: targetDate, ...toggled, ...(receiptDate ? { receiptDate } : {}) };
  }

  // Adds a comment to one occurrence (year / month) of an event; other months are not affected
  async addEventNote(id, options = {}) {
    const content = String(options.content || '').trim();
    if (!content) throw new Error(t('backend.validation.noteContentRequired'));

    const rootId = String(id).includes('_') ? String(id).split('_')[0] : id;
    const dateSuffix = String(id).includes('_') ? String(id).split('_')[1] : null;
    let targetEvent = await eventRepository.getById(rootId);
    if (!targetEvent) {
      const allCandidateEvents = await this._rowsOf(id);
      targetEvent = allCandidateEvents.find(
        (e) => e.id === id || e.eventId === id || e.id === rootId || e.eventId === rootId || e.sobrepositionOver === rootId
      );
      if (!targetEvent) throw new Error(`${t('backend.validation.eventNotFound')}: ${id}`);
    }
    const targetDate = String(options.date || dateSuffix || targetEvent.date || '');
    if (targetDate.length < 7) throw new Error(`${t('backend.validation.eventNotFound')}: ${id}`);

    const row = await financialEventNoteRepository.create({
      year: parseInt(targetDate.substring(0, 4), 10),
      month: parseInt(targetDate.substring(5, 7), 10),
      event_id: String(targetEvent.eventId || targetEvent.id),
      timeline_id: options.timelineId || targetEvent.timelineId || targetEvent.timeline_id || null,
      timeboard_id: options.timeboardId || targetEvent.timeboardId || targetEvent.timeboard_id || null,
      content,
      author_id: options.authorId ? String(options.authorId) : null,
      author_name: options.authorName ? String(options.authorName) : null
    });
    return toMonthNote(row);
  }

  async deleteEventNote(noteId) {
    return financialEventNoteRepository.delete(noteId);
  }

  async setEventStatus(id, options = {}) {
    const rootId = String(id).includes('_') ? String(id).split('_')[0] : id;
    const dateSuffix = String(id).includes('_') ? String(id).split('_')[1] : null;

    let targetEvent = await eventRepository.getById(rootId);
    let targetDate = options.date || dateSuffix || targetEvent?.date;

    if (!targetEvent) {
      const allCandidateEvents = await this._rowsOf(id);
      targetEvent = allCandidateEvents.find(
        (e) => e.id === id || e.eventId === id || e.id === rootId || e.eventId === rootId || e.sobrepositionOver === rootId
      );
      if (!targetEvent) {
        throw new Error(`${t('backend.validation.eventNotFound')}: ${id}`);
      }
      targetDate = options.date || dateSuffix || targetEvent.date;
    }

    const targetEventId = targetEvent.eventId || targetEvent.id;
    const effectiveStatus = options.status || targetEvent.status || EventStatus.PAID;

    // Effective movements only go back to pending by an admin; cancellations are recorded (audit log)
    const statusAudit = await this._checkStatusChange({
      targetEvent, rootId, targetDate, newStatus: options.status, actor: options.actor || null, reason: options.reason || null
    });

    // Manual receipt number: it must not be used by another receipt of the same series
    const requestedReceiptNumber = options.contYear !== undefined ? options.contYear : options.cont_year;
    if (options.checkReceiptNumber && requestedReceiptNumber) {
      const taken = await receiptNumberService.isTaken(targetEvent, requestedReceiptNumber, { ids: [targetEventId, targetEvent.id, rootId], date: targetDate });
      if (taken) {
        const error = new Error(`Receipt number ${requestedReceiptNumber} is already used`);
        error.code = 'RECEIPT_NUMBER_TAKEN';
        throw error;
      }
    }

    const isReactivating = options.reason === StatusChangeReason.REACTIVATE && !isPositiveStatus(effectiveStatus) && !isCancelledStatus(effectiveStatus);
    if (isReactivating) await recordedMovementService.assertCanReactivate(targetEventId, String(targetDate).substring(0, 10));
    await this._recordStatusAudit(statusAudit, { actor: options.actor || null, targetEvent, targetDate, newStatus: effectiveStatus });
    if (isPositiveStatus(effectiveStatus)) await this._recordPaymentDateAudit(targetEvent, targetDate, options);
    await this._syncStatus(targetDate, targetEventId, effectiveStatus, {
      isReactivating,
      aliases: isReactivating ? [targetEvent.id, rootId] : undefined,
      // The event's own timeline: the app may send the one it has open (the balance)
      timelineId: targetEvent.timelineId || targetEvent.timeline_id || options.timelineId,
      timeboardId: options.timeboardId || targetEvent.timeboardId || targetEvent.timeboard_id,
      contYear: options.contYear !== undefined ? options.contYear : options.cont_year,
      cont_year: options.cont_year !== undefined ? options.cont_year : options.contYear,
      receiptDate: options.receiptDate !== undefined ? options.receiptDate : options.receipt_date
    });

    const contYearVal = options.contYear !== undefined ? options.contYear : options.cont_year;
    const receiptDateVal = options.receiptDate !== undefined ? options.receiptDate : options.receipt_date;
    return {
      ...targetEvent,
      id,
      date: targetDate,
      status: effectiveStatus,
      isCompleted: isPositiveStatus(effectiveStatus),
      contYear: contYearVal !== undefined && contYearVal !== null ? Number(contYearVal) : (targetEvent.contYear || null),
      cont_year: contYearVal !== undefined && contYearVal !== null ? Number(contYearVal) : (targetEvent.cont_year || null),
      receiptDate: receiptDateVal ? String(receiptDateVal).substring(0, 10) : (targetEvent.receiptDate || null)
    };
  }
}
