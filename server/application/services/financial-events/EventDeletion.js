import { eventRepository } from '../../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { financialEventNoteRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventNoteRepository.js';
import { todoRepository } from '../../../infrastructure/database/supabase/SupabaseTodoRepository.js';
import { todoService } from '../TodoService.js';
import { diaryRepository } from '../../../infrastructure/database/supabase/SupabaseDiaryRepository.js';
import { diaryService } from '../DiaryService.js';
import { followupRepository } from '../../../infrastructure/database/supabase/SupabaseFollowupRepository.js';
import { followupService } from '../FollowupService.js';
import { seriesEndDate, seriesSegments } from '../../../domain/services/seriesEditPlan.js';
import { EventType, EventStatus, EventPeriodicity, EventRecurrence, EventDeletionMode, LoanEventCategory, AmortizationEventCategory, normalizeRecurrence } from '../../../../shared/enums/index.js';
import { isLockableMovement } from '../../../../shared/finance/corrections.js';
import { receiptCodeRepository } from '../../../infrastructure/database/supabase/SupabaseReceiptCodeRepository.js';
import { recordedMovementService } from '../RecordedMovementService.js';
import { t } from './eventServiceHelpers.js';

/**
 * Part of FinancialEventService. Deleting events, one occurrence, the following ones or the whole series. Its
 * methods join that class.
 */
export class EventDeletion {
  // Deleting recorded money follows RecordedMovementService: who may do it, the reason and the copy kept first
  async deleteEvent(id, options = {}) {
    const deletionMode = options.deletionMode || options.deleteScope || EventDeletionMode.ONLY_THIS;
    const rootId = String(id).split('_')[0];
    const target = await eventRepository.getById(rootId) || (await eventRepository.getSeriesRows(rootId))[0];
    const isRecorded = Boolean(target) && isLockableMovement(target);
    const recorded = isRecorded
      ? await recordedMovementService.recordDeletion(id, { ...options, deletionMode })
      : null;
    const deleted = await this._deleteEvent(id, options);
    for (const date of recorded?.dates || []) {
      await receiptCodeRepository.voidActive(recorded.seriesId, date).catch((err) => console.warn('Receipt code not voided:', err.message));
    }
    return deleted;
  }

  async _deleteEvent(id, options = {}) {
    const followupItem = await followupRepository.getById(id);
    if (followupItem) {
      return followupService.deleteFollowup(id);
    }

    const todoItem = await todoRepository.getById(id);
    if (todoItem) {
      return todoService.deleteTodo(id);
    }

    const diaryItem = await diaryRepository.getById(id);
    if (diaryItem) {
      return diaryService.deleteDiary(id);
    }

    const deletionMode = options.deletionMode || options.deleteScope || EventDeletionMode.ONLY_THIS;
    const directEvent = await eventRepository.getById(id);

    if (directEvent && (directEvent.isAmortizationEvent?.() || directEvent.eventType === EventType.AMORTIZATION || directEvent.category === AmortizationEventCategory.REDUCE_TERM || directEvent.category === AmortizationEventCategory.REDUCE_INSTALLMENT)) {
      if (directEvent.date) {
        const year = parseInt(directEvent.date.substring(0, 4), 10);
        const month = parseInt(directEvent.date.substring(5, 7), 10);
        await financialEventStatusRepository.deleteStatus(year, month, [id, directEvent.eventId].filter(Boolean));
      }
      return eventRepository.delete(id);
    }

    const isLoan = directEvent && (
      directEvent.isLoanEvent?.() ||
      directEvent.isSystemLoanEvent ||
      directEvent.eventType === EventType.LOAN_INSTALLMENT ||
      directEvent.category === LoanEventCategory.LOAN_INSTALLMENT
    );
    if (isLoan) {
      if (directEvent.date) {
        const year = parseInt(directEvent.date.substring(0, 4), 10);
        const month = parseInt(directEvent.date.substring(5, 7), 10);
        await financialEventStatusRepository.deleteStatus(year, month, [id, directEvent.eventId].filter(Boolean));
      }
      return eventRepository.delete(id);
    }

    const targetSeriesId = directEvent?.eventId || directEvent?.event_id || directEvent?.sobrepositionOver || options.eventId || (id && id.includes('_') ? id.split('_')[0] : id);
    const targetDate = options.date || directEvent?.date || (id && id.includes('_') ? id.split('_')[1] : null);
    const allRawEvents = await this._rowsOf(targetSeriesId, id, directEvent?.eventId);

    const rootEvent = directEvent || allRawEvents.find((ev) => (ev.eventId && ev.eventId === targetSeriesId) || ev.id === targetSeriesId || ev.id === id) || {};

    const rootNormRec = normalizeRecurrence(rootEvent);
    const isRecurringSeries =
      rootNormRec === EventRecurrence.RECURRING ||
      rootNormRec === EventRecurrence.LIMITED ||
      Boolean(id && String(id).includes('_')) ||
      allRawEvents.some((ev) => {
        const evRec = normalizeRecurrence(ev);
        return ((ev.eventId && ev.eventId === targetSeriesId) || ev.id === targetSeriesId) && (evRec === EventRecurrence.RECURRING || evRec === EventRecurrence.LIMITED);
      });

    const isAll = deletionMode === EventDeletionMode.EVERYTHING || options.deleteSeries;
    const isSubsequent = deletionMode === EventDeletionMode.FROM_NOW_ON;
    const isOnlyThis = deletionMode === EventDeletionMode.ONLY_THIS;

    if (isAll) {
      const effectiveSeriesId = targetSeriesId || rootEvent.id;
      const allRelatedEvents = allRawEvents.filter(
        (ev) => (effectiveSeriesId && (ev.eventId === effectiveSeriesId || ev.id === effectiveSeriesId || ev.sobrepositionOver === effectiveSeriesId)) ||
          (id && (ev.id === id || ev.eventId === id)) ||
          (directEvent && (ev.id === directEvent.id || ev.eventId === directEvent.eventId))
      );

      const targetIds = Array.from(new Set([
        effectiveSeriesId,
        rootEvent?.id,
        directEvent?.id,
        id,
        ...(allRelatedEvents.map(e => e.id)),
        ...(allRelatedEvents.map(e => e.eventId))
      ].filter(Boolean)));

      // 1. Delete all records from financial_event_status table (and the comments of every occurrence)
      await financialEventStatusRepository.deleteAllStatusForEvent(targetIds);
      await financialEventNoteRepository.deleteAllForEvent(targetIds);

      // 2. Delete all records from financial_events table
      await eventRepository.deleteByEventId(targetIds);

      for (const singleId of targetIds) {
        await eventRepository.delete(singleId);
      }

      return true;
    }

    if (isSubsequent && (targetSeriesId || rootEvent.id)) {
      const effectiveSeriesId = targetSeriesId || rootEvent.id;
      const seriesVersions = allRawEvents.filter(
        (ev) => (ev.eventId && ev.eventId === effectiveSeriesId) || ev.id === effectiveSeriesId || ev.sobrepositionOver === effectiveSeriesId
      );
      const currentHighestVersion = seriesVersions.reduce((max, v) => Math.max(max, Number(v.version !== undefined ? v.version : (v.eventVersion !== undefined ? v.eventVersion : (v.event_version || 0)))), 0);
      const nextVersion = currentHighestVersion + 1;

      const endDate = targetDate ? seriesEndDate(seriesVersions, targetDate) : targetDate;
      const newVersionPayload = {
        tenantId: rootEvent?.tenantId || rootEvent?.tenant_id,
        timeboardId: rootEvent?.timeboardId || rootEvent?.timeboard_id,
        timelineId: rootEvent?.timelineId || rootEvent?.timeline_id,
        timelineOriginId: rootEvent?.timelineOriginId || rootEvent?.timelineId || rootEvent?.timeline_id,
        name: rootEvent?.name || rootEvent?.title ? `${rootEvent?.name || rootEvent?.title} ${t('backend.event.seriesClosedSuffix')}` : t('backend.event.seriesClosed'),
        title: rootEvent?.title || rootEvent?.name ? `${rootEvent?.title || rootEvent?.name} ${t('backend.event.seriesClosedSuffix')}` : t('backend.event.seriesClosed'),
        description: rootEvent?.description || '',
        eventType: rootEvent?.eventType || rootEvent?.event_type || EventType.EXPENSE,
        category: rootEvent?.category,
        amount: rootEvent?.amount || rootEvent?.installmentAmount || 0,
        installmentAmount: rootEvent?.installmentAmount || rootEvent?.amount || 0,
        eventId: effectiveSeriesId,
        event_id: effectiveSeriesId,
        version: nextVersion,
        eventVersion: nextVersion,
        date: endDate,
        isTerminated: true,
        isDeleted: true,
        isRecurring: true,
        recurrence: EventRecurrence.RECURRING,
        periodicity: rootEvent?.periodicity || EventPeriodicity.MONTHLY,
        status: EventStatus.DELETED
      };

      const newVersionRow = await eventRepository.create(newVersionPayload);
      // A raise planned for later would start the series again after its end
      for (const later of seriesSegments(seriesVersions).filter((row) => endDate && row.date > endDate)) {
        await eventRepository.delete(later.id);
      }

      if (targetDate) {
        const year = parseInt(targetDate.substring(0, 4), 10);
        const month = parseInt(targetDate.substring(5, 7), 10);
        const aliases = Array.from(new Set([effectiveSeriesId, rootEvent?.id, directEvent?.id, id, newVersionRow?.id].filter(Boolean)));
        // Exclui da tabela de status todos os status deste evento com mês/ano igual ou superior à data da exclusão
        await financialEventStatusRepository.deleteStatusFromMonthOnward(year, month, aliases);
      }
      return true;
    }

    if ((isOnlyThis || isRecurringSeries) && (targetSeriesId || rootEvent.id)) {
      const effectiveSeriesId = targetSeriesId || rootEvent.id;
      const seriesVersions = allRawEvents.filter(
        (ev) => (ev.eventId && ev.eventId === effectiveSeriesId) || ev.id === effectiveSeriesId || ev.sobrepositionOver === effectiveSeriesId
      );
      const currentHighestVersion = seriesVersions.reduce((max, v) => Math.max(max, Number(v.version !== undefined ? v.version : (v.eventVersion !== undefined ? v.eventVersion : (v.event_version || 0)))), 0);
      const nextVersion = currentHighestVersion + 1;

      const existingOverride = allRawEvents.find(
        (ev) => ((ev.eventId && ev.eventId === effectiveSeriesId) || ev.id === effectiveSeriesId || ev.sobrepositionOver === effectiveSeriesId) &&
          ev.date === targetDate &&
          !ev.isRecurring
      );

      let savedRow;
      if (existingOverride) {
        savedRow = await eventRepository.update(existingOverride.id, {
          isDeleted: true,
          isTerminated: true,
          status: EventStatus.DELETED,
          version: nextVersion,
          eventVersion: nextVersion,
          isRecurring: false
        });
      } else {
        const tombstonePayload = {
          tenantId: rootEvent?.tenantId || rootEvent?.tenant_id,
          timeboardId: rootEvent?.timeboardId || rootEvent?.timeboard_id,
          timelineId: rootEvent?.timelineId || rootEvent?.timeline_id,
          timelineOriginId: rootEvent?.timelineOriginId || rootEvent?.timelineId || rootEvent?.timeline_id,
          name: rootEvent?.name || rootEvent?.title ? `${rootEvent?.name || rootEvent?.title} ${t('backend.event.occurrenceDeletedSuffix')}` : t('backend.event.occurrenceDeleted'),
          title: rootEvent?.title || rootEvent?.name ? `${rootEvent?.title || rootEvent?.name} ${t('backend.event.occurrenceDeletedSuffix')}` : t('backend.event.occurrenceDeleted'),
          description: rootEvent?.description || '',
          eventType: rootEvent?.eventType || rootEvent?.event_type || EventType.EXPENSE,
          category: rootEvent?.category,
          amount: rootEvent?.amount || rootEvent?.installmentAmount || 0,
          installmentAmount: rootEvent?.installmentAmount || rootEvent?.amount || 0,
          eventId: effectiveSeriesId,
          event_id: effectiveSeriesId,
          sobrepositionOver: effectiveSeriesId,
          date: targetDate,
          version: nextVersion,
          eventVersion: nextVersion,
          isDeleted: true,
          isTerminated: true,
          status: EventStatus.DELETED,
          isRecurring: false,
          periodicity: EventPeriodicity.ONCE
        };
        savedRow = await eventRepository.create(tombstonePayload);
      }

      if (targetDate) {
        const year = parseInt(targetDate.substring(0, 4), 10);
        const month = parseInt(targetDate.substring(5, 7), 10);
        const aliases = Array.from(new Set([effectiveSeriesId, rootEvent?.id, directEvent?.id, id, savedRow?.id].filter(Boolean)));
        await financialEventStatusRepository.deleteStatus(year, month, aliases);
      }
      return true;
    }

    if (directEvent?.date || targetDate) {
      const d = directEvent?.date || targetDate;
      const year = parseInt(d.substring(0, 4), 10);
      const month = parseInt(d.substring(5, 7), 10);
      await financialEventStatusRepository.deleteStatus(year, month, id);
      if (targetSeriesId) {
        await financialEventStatusRepository.deleteStatus(year, month, targetSeriesId);
      }
    }

    return eventRepository.delete(id);
  }
}
