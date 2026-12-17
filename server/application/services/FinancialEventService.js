import { format } from 'date-fns';
import { eventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { planService } from './PlanService.js';
import { PlanFeature } from '../../../shared/config/plans.js';
import { todoRepository } from '../../infrastructure/database/supabase/SupabaseTodoRepository.js';
import { todoService } from './TodoService.js';
import { diaryRepository } from '../../infrastructure/database/supabase/SupabaseDiaryRepository.js';
import { diaryService } from './DiaryService.js';
import { followupRepository } from '../../infrastructure/database/supabase/SupabaseFollowupRepository.js';
import { followupService } from './FollowupService.js';
import { activeSegment, seriesSegments, structureChanges } from '../../domain/services/seriesEditPlan.js';
import { changesOccurrence, seriesUpdateScope } from '../../../shared/finance/seriesEdits.js';
import { EventType, TimelineType, EventStatus, EventPeriodicity, EventRecurrence, EventUpdateMode, LoanEventCategory, InvestmentEventCategory, isPositiveStatus, isCancelledStatus, normalizeRecurrence, isPocketTransferEvent, PersonRole, AuditAction, normalizeTimelineType } from '../../../shared/enums/index.js';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { needsAccountingStart } from '../../../shared/finance/accountingStart.js';
import { isLockableMovement, changedLockedFields } from '../../../shared/finance/corrections.js';
import { t, wholeSeriesUpdates } from './financial-events/eventServiceHelpers.js';
import { EventQueries } from './financial-events/EventQueries.js';
import { EventStatusChanges } from './financial-events/EventStatusChanges.js';
import { SeriesEditing } from './financial-events/SeriesEditing.js';
import { EventDeletion } from './financial-events/EventDeletion.js';
import { LoanAmortization } from './financial-events/LoanAmortization.js';

export class FinancialEventService {
  // Stored rows of the series (or one-time events) these ids belong to, oldest first. Never the whole table: it
  // grows with every timeboard and the API answers at most 1000 rows.
  async _rowsOf(...ids) {
    const seriesIds = [...new Set(ids.filter(Boolean).map((id) => String(id).replace(/_\d{4}-\d{2}-\d{2}$/, '')))];
    const found = await Promise.all(seriesIds.map((id) => eventRepository.getSeriesRows(id)));
    return [...new Map(found.flat().map((row) => [row.id, row])).values()];
  }

  // Account transfers: origin and destination spaces must differ (null = General) and the amount must be positive
  _validateAccountTransfer(data) {
    if (!isPocketTransferEvent(data)) return;
    const origin = data.pocketId || data.pocket_id || null;
    const target = data.targetPocketId || data.target_pocket_id || null;
    if (String(origin || '') === String(target || '')) throw new Error(t('backend.validation.transferSameSpace'));
    if (!(Math.abs(Number(data.amount || 0)) > 0)) throw new Error(t('backend.validation.transferAmountRequired'));
  }

  async _assertAccountingStart(timeboardId) {
    if (!timeboardId) return;
    const timeboard = await timeboardRepository.getById(timeboardId);
    if (!needsAccountingStart(timeboard)) return;
    const error = new Error(t('backend.validation.startDateRequired'));
    error.code = 'START_DATE_REQUIRED';
    error.status = 409;
    throw error;
  }

  async createEvent(eventData) {
    const sanitizedData = this._sanitizeFutureEventStatus(eventData);
    this._validateAccountTransfer(sanitizedData);

    if (sanitizedData.eventType === EventType.FOLLOWUP || sanitizedData.timelineType === TimelineType.FOLLOWUP) {
      return followupService.createFollowup(sanitizedData);
    }
    if (sanitizedData.eventType === EventType.TODO || sanitizedData.timelineType === TimelineType.TODO) {
      return todoService.createTodo(sanitizedData);
    }
    // Condominium posts and reminders need a plan with notices
    const targetTimeline = sanitizedData.timelineId || sanitizedData.timeline_id
      ? await timelineRepository.getById(sanitizedData.timelineId || sanitizedData.timeline_id)
      : null;
    const isNotice = this._isDiaryPayload(sanitizedData) || normalizeTimelineType(targetTimeline?.type) === TimelineType.REMINDER;
    if (isNotice) {
      await planService.assertFeature(sanitizedData.timeboardId || sanitizedData.timeboard_id || targetTimeline?.timeboardId, PlanFeature.NOTICES);
    }
    if (this._isDiaryPayload(sanitizedData)) {
      return this._diaryToEvent(await diaryService.createDiary(sanitizedData));
    }
    // A condominium needs its accounting start date before any financial entry (posts and reminders are not)
    if (!isNotice) await this._assertAccountingStart(sanitizedData.timeboardId || sanitizedData.timeboard_id || targetTimeline?.timeboardId);

    const isRecurring =
      sanitizedData.recurrence === EventRecurrence.RECURRING ||
      sanitizedData.recurrence === EventRecurrence.LIMITED ||
      sanitizedData.periodicity === EventPeriodicity.RECURRING ||
      sanitizedData.isRecurring;
    const eventId = sanitizedData.eventId || sanitizedData.event_id || (isRecurring ? `series-${Date.now()}` : null);

    const isLoanInstallment = (
      sanitizedData.eventType === EventType.LOAN_INSTALLMENT ||
      sanitizedData.category === LoanEventCategory.LOAN_INSTALLMENT ||
      sanitizedData.isSystemLoanEvent
    );

    let timeboardId = sanitizedData.timeboardId || sanitizedData.timeboard_id || null;
    const timelineId = sanitizedData.timelineId || sanitizedData.timelineOriginId || sanitizedData.timeline_id || null;

    if (!timeboardId && timelineId) {
      try {
        const tl = await timelineRepository.getById(timelineId);
        if (tl) timeboardId = tl.timeboardId || tl.timeboard_id;
      } catch (e) {
        console.warn('Could not resolve timeboardId from timeline in createEvent:', e.message);
      }
    }

    const payload = {
      ...sanitizedData,
      timelineId,
      timelineOriginId: timelineId,
      timeboardId,
      eventId,
      version: isLoanInstallment ? 0 : (sanitizedData.version !== undefined ? Number(sanitizedData.version) : 0),
      eventVersion: isLoanInstallment ? 0 : (sanitizedData.eventVersion !== undefined ? Number(sanitizedData.eventVersion) : 0),
      event_version: isLoanInstallment ? 0 : (sanitizedData.event_version !== undefined ? Number(sanitizedData.event_version) : 0),
      recurrence: isLoanInstallment ? EventRecurrence.ONCE : (sanitizedData.recurrence || (isRecurring ? EventRecurrence.RECURRING : EventRecurrence.ONCE)),
      periodicity: sanitizedData.periodicity || EventPeriodicity.MONTHLY,
      isRecurring: isLoanInstallment ? false : Boolean(isRecurring)
    };

    const created = await eventRepository.create(payload);

    if (payload.status && payload.date) {
      await this._syncStatus(payload.date, created.eventId || created.id, payload.status, {
        timelineId: created.timelineId || created.timeline_id || payload.timelineId || payload.timeline_id,
        timeboardId: created.timeboardId || created.timeboard_id || payload.timeboardId || payload.timeboard_id
      });
    }

    // Apenas grava o registo do evento de amortização na base de dados, sem alterar as parcelas da timeline
    return created;
  }

  async updateEvent(id, updates, context = {}) {
    const { updateScope, propagateForward, ...rawDirectUpdates } = updates;
    const directUpdates = this._sanitizeFutureEventStatus(rawDirectUpdates);

    const isFollowupDirect = await followupRepository.getById(id);
    if (isFollowupDirect || directUpdates.eventType === EventType.FOLLOWUP || directUpdates.timelineType === TimelineType.FOLLOWUP) {
      return followupService.updateFollowup(id, directUpdates);
    }

    const isTodoDirect = await todoRepository.getById(id);
    if (isTodoDirect || directUpdates.eventType === EventType.TODO || directUpdates.timelineType === TimelineType.TODO) {
      return todoService.updateTodo(id, directUpdates);
    }

    const isDiaryDirect = await diaryRepository.getById(id);
    if (isDiaryDirect) {
      return this._diaryToEvent(await diaryService.updateDiary(id, directUpdates));
    }

    const existingDirect = (await eventRepository.getById(id)) || (await this._rowsOf(id)).find((e) => e.id === id);

    const loanTlId = directUpdates.timelineId || directUpdates.timelineOriginId || existingDirect?.timelineId || existingDirect?.timelineOriginId;
    const isLoan = Boolean(loanTlId && (directUpdates.isLoanEvent?.() || existingDirect?.isLoanEvent?.() || directUpdates.isSystemLoanEvent || existingDirect?.isSystemLoanEvent || directUpdates.eventType === EventType.AMORTIZATION || existingDirect?.eventType === EventType.AMORTIZATION));

    const targetSeriesId = directUpdates.eventId || directUpdates.event_id || updates.eventId || existingDirect?.eventId || (id && id.includes('_') ? id.split('_')[0] : (isLoan ? loanTlId : (existingDirect?.id || id)));

    const allRawEvents = await this._rowsOf(targetSeriesId);
    const seriesRootEvent = allRawEvents.find((e) => (e.eventId && e.eventId === targetSeriesId) || e.id === targetSeriesId);
    const existing = existingDirect || seriesRootEvent;

    if (existing && (isPocketTransferEvent(existing) || isPocketTransferEvent(directUpdates))) {
      this._validateAccountTransfer({ ...existing, ...directUpdates });
    }

    // Effective movements are locked (shared/finance/corrections.js): only cancelling, or cosmetic changes
    // (title, notes, labels, receipt data) are allowed; mistakes are fixed with "Correct"
    if (existing && isLockableMovement(existing)) {
      const { status: occurrenceStatus, date: occurrenceDate } = await this._getOccurrenceState(id, existing);
      if (isPositiveStatus(occurrenceStatus)) {
        const isCancelling = directUpdates.status === EventStatus.CANCELLED || isCancelledStatus(directUpdates.status);
        if (!isCancelling) {
          // Only admins revert an effective occurrence to pending (recorded in the audit log)
          if (directUpdates.status && !isPositiveStatus(directUpdates.status)) {
            if (context.actor?.role !== PersonRole.ADMIN) throw new Error(t('backend.validation.eventLockedPositive'));
            await this._recordStatusAudit({ action: AuditAction.REVERT_TO_PENDING, previousStatus: occurrenceStatus }, {
              actor: context.actor, targetEvent: existing, targetDate: occurrenceDate || existing.date, newStatus: directUpdates.status
            });
          }
          // A later month may have another value than the first row of the series
          const seriesRows = existingDirect ? [] : allRawEvents.filter((ev) => ev.eventId === targetSeriesId || ev.id === targetSeriesId);
          const inForce = (occurrenceDate && activeSegment(seriesRows, occurrenceDate)) || existing;
          const changed = changedLockedFields(inForce, directUpdates, { occurrenceDate });
          if (changed.length > 0) {
            const error = new Error(t('backend.validation.eventLockedFields', { fields: changed.join(', ') }));
            error.code = 'EVENT_LOCKED';
            throw error;
          }
        }
      }
    }

    const existingVersion = existing
      ? Number(existing.version !== undefined ? existing.version : (existing.eventVersion !== undefined ? existing.eventVersion : (existing.event_version || 0)))
      : 0;

    const seriesVersions = targetSeriesId
      ? allRawEvents.filter((ev) => ev.eventId === targetSeriesId || ev.sobrepositionOver === targetSeriesId || ev.id === targetSeriesId)
      : [];

    const currentHighestVersion = seriesVersions.reduce((max, v) => {
      const vNum = Number(v.version !== undefined ? v.version : (v.eventVersion !== undefined ? v.eventVersion : (v.event_version || 0)));
      return Math.max(max, vNum);
    }, existingVersion);

    const isLoanInstallment = (
      directUpdates.eventType === EventType.LOAN_INSTALLMENT ||
      existing?.eventType === EventType.LOAN_INSTALLMENT ||
      directUpdates.category === LoanEventCategory.LOAN_INSTALLMENT ||
      existing?.category === LoanEventCategory.LOAN_INSTALLMENT ||
      existing?.isSystemLoanEvent ||
      directUpdates.isSystemLoanEvent
    );

    const isRecurring = Boolean(
      directUpdates.isRecurring !== undefined ? directUpdates.isRecurring :
        (directUpdates.recurrence !== undefined ? (directUpdates.recurrence === EventRecurrence.RECURRING || directUpdates.recurrence === EventRecurrence.LIMITED) :
          (existing?.isRecurring !== undefined ? existing.isRecurring :
            (existing?.recurrence !== undefined ? (existing.recurrence === EventRecurrence.RECURRING || existing.recurrence === EventRecurrence.LIMITED) :
              (directUpdates.periodicity === EventPeriodicity.RECURRING || directUpdates.periodicity === EventPeriodicity.PERIOD))))
    );

    const isSubsequentUpdate = (
      updateScope === EventUpdateMode.SUBSEQUENT ||
      propagateForward === true ||
      directUpdates.propagateForward === true
    );

    const isSingleUpdate = (
      updateScope === EventUpdateMode.SINGLE
    );

    // 1. Prestações de empréstimo (loan_installment) são alteradas diretamente mantendo versão 0
    if (isLoanInstallment) {
      const updatePayload = {
        ...directUpdates,
        version: 0,
        eventVersion: 0,
        event_version: 0,
        is_recurring: false,
        isRecurring: false
      };
      if (directUpdates.status) {
        const targetDate = directUpdates.date || existing?.date;
        await this._syncStatus(targetDate, targetSeriesId, directUpdates.status, {
          timelineId: directUpdates.timelineId || directUpdates.timeline_id || existing?.timelineId || existing?.timeline_id,
          timeboardId: directUpdates.timeboardId || directUpdates.timeboard_id || existing?.timeboardId || existing?.timeboard_id
        });
      }
      return eventRepository.update(id, updatePayload);
    }

    const isInvestment = (
      directUpdates.eventType === EventType.INVESTMENT ||
      existing?.eventType === EventType.INVESTMENT ||
      directUpdates.category === InvestmentEventCategory.SAVINGS ||
      directUpdates.category === InvestmentEventCategory.ASSETS ||
      directUpdates.category === InvestmentEventCategory.OTHER ||
      existing?.category === InvestmentEventCategory.SAVINGS ||
      existing?.category === InvestmentEventCategory.ASSETS ||
      existing?.category === InvestmentEventCategory.OTHER
    );

    // The name and the target belong to the whole series. The category and the origin of the money belong to the
    // edited months (shared/finance/seriesEdits.js): they are only copied to the other rows of unique events
    const isSeries = seriesSegments(seriesVersions).length > 0;
    const editedDate = String(id).match(/_(\d{4}-\d{2}-\d{2})$/)?.[1] || existingDirect?.date || existing?.date;
    // "One-time" chosen in a month of a series: it becomes the last one (before, the whole series turned into it and
    // the other months disappeared). A month already changed on its own is one-time by nature: nothing ends.
    const isRepeatingMonth = isSeries && Boolean(editedDate) &&
      (!existingDirect || normalizeRecurrence(existingDirect) !== EventRecurrence.ONCE);
    const becomesLastMonth = isRepeatingMonth && !isRecurring;
    // A new period or end of the series: only from the current month on, and never over months already done
    const structure = isRepeatingMonth && isRecurring ? structureChanges(activeSegment(seriesVersions, editedDate), directUpdates) : null;
    if (structure) {
      await this._checkSeriesStructure({
        id, seriesId: targetSeriesId, rows: seriesVersions, date: editedDate, updates: directUpdates, structure,
        version: currentHighestVersion, actor: context.actor
      });
    }
    if (becomesLastMonth) {
      await this._endSeriesAfter({ seriesId: targetSeriesId, rows: seriesVersions, date: editedDate, updates: directUpdates, actor: context.actor });
    }
    if (seriesVersions.length > 0 && (
      directUpdates.category !== undefined ||
      directUpdates.title !== undefined ||
      directUpdates.name !== undefined ||
      directUpdates.targetAmount !== undefined ||
      directUpdates.initialInvestedAmount !== undefined ||
      directUpdates.isExternal !== undefined ||
      directUpdates.is_external !== undefined
    )) {
      for (const sv of seriesVersions) {
        if (sv.id) {
          const syncPatch = {};
          if (!isSeries && directUpdates.category !== undefined) syncPatch.category = directUpdates.category;
          if (directUpdates.title || directUpdates.name) {
            syncPatch.title = directUpdates.title || directUpdates.name;
            syncPatch.name = directUpdates.name || directUpdates.title;
          }
          if (directUpdates.targetAmount !== undefined) syncPatch.targetAmount = directUpdates.targetAmount;
          if (directUpdates.initialInvestedAmount !== undefined) syncPatch.initialInvestedAmount = directUpdates.initialInvestedAmount;
          if (!isSeries && (directUpdates.isExternal !== undefined || directUpdates.is_external !== undefined)) {
            syncPatch.isExternal = Boolean(directUpdates.isExternal !== undefined ? directUpdates.isExternal : directUpdates.is_external);
            syncPatch.is_external = syncPatch.isExternal;
          }
          if (Object.keys(syncPatch).length > 0) await eventRepository.update(sv.id, syncPatch);
        }
      }
    }

    // Changes are compared with the occurrence being edited, not with the first row of the series:
    // a projected occurrence ("seriesId_yyyy-MM-dd") uses the version active on its date.
    const versionOf = (v) => Number(v?.version !== undefined ? v.version : (v?.eventVersion !== undefined ? v.eventVersion : (v?.event_version || 0)));
    const occurrenceDate = String(id).includes('_') ? String(id).split('_')[1] : (existingDirect?.date || existing?.date);
    let referenceEvent = existingDirect || existing;
    if (!existingDirect && String(id).includes('_') && occurrenceDate) {
      const activeSegments = seriesVersions
        .filter((v) => !v.sobrepositionOver && v.date && v.date <= occurrenceDate)
        .sort((a, b) => (a.date === b.date ? versionOf(a) - versionOf(b) : (a.date > b.date ? 1 : -1)));
      if (activeSegments.length > 0) referenceEvent = activeSegments[activeSegments.length - 1];
    }

    // Only a change of amount creates a new version; any other change (title, category, notes,
    // priority, date, ...) never increases the version number
    const isAmountChanged = (
      directUpdates.amount !== undefined &&
      referenceEvent?.amount !== undefined &&
      Number(directUpdates.amount) !== Number(referenceEvent.amount)
    );

    const isDateChanged = (
      directUpdates.date !== undefined &&
      Boolean(occurrenceDate) &&
      directUpdates.date !== occurrenceDate
    );

    const newRowVersion = isAmountChanged ? currentHighestVersion + 1 : currentHighestVersion;

    // Fields that describe the occurrence / row identity: never copied from the edited occurrence onto stored rows
    const {
      date: _date,
      amount: _amount,
      installmentAmount: _installmentAmount,
      installment_amount: _installmentAmountSnake,
      version: _version,
      eventVersion: _eventVersion,
      event_version: _eventVersionSnake,
      id: _id,
      eventId: _eventId,
      event_id: _eventIdSnake,
      sobrepositionOver: _sobrepositionOver,
      ...propertyUpdates
    } = directUpdates;

    if (becomesLastMonth) {
      return this._updateSeriesOccurrence({
        id, seriesId: targetSeriesId, rows: seriesVersions, occurrenceDate: editedDate, updates: directUpdates,
        scope: EventUpdateMode.SINGLE, version: newRowVersion
      });
    }

    const isSeriesOccurrence = isRecurring && isSeries && Boolean(occurrenceDate);
    const changesMonth = isDateChanged || changesOccurrence(referenceEvent, directUpdates);
    if (isSeriesOccurrence && structure && !structure.periodicity && !changesMonth) {
      // Only the end changed: every stored row gets it, and what belongs to the whole series is saved below
      const { status: _status, ...endUpdates } = directUpdates;
      await this._updateSeriesOccurrence({
        id, seriesId: targetSeriesId, rows: seriesVersions, occurrenceDate, updates: endUpdates,
        scope: EventUpdateMode.SUBSEQUENT, version: newRowVersion
      });
    } else if (isSeriesOccurrence && (structure || changesMonth)) {
      return this._updateSeriesOccurrence({
        id, seriesId: targetSeriesId, rows: seriesVersions, occurrenceDate, updates: directUpdates,
        scope: structure ? EventUpdateMode.SUBSEQUENT : seriesUpdateScope({ date: occurrenceDate, today: format(new Date(), 'yyyy-MM-dd'), requested: updateScope, propagateForward }),
        version: newRowVersion
      });
    }

    // Recurring series, only what belongs to the whole series changed (name, automatic, end...): update the stored
    // rows in place (no new version), so the change shows in every month
    if (isRecurring && !isAmountChanged && !isDateChanged) {
      const rootId = seriesRootEvent?.id || existingDirect?.id || (id && !id.includes('_') ? id : null);
      if (rootId) {
        const {
          recurrence: _recurrence,
          isRecurring: _isRecurring,
          is_recurring: _isRecurringSnake,
          ...sharedUpdates
        } = isSeriesOccurrence ? wholeSeriesUpdates(propertyUpdates) : propertyUpdates;
        const rootUpdates = isSeriesOccurrence ? wholeSeriesUpdates(propertyUpdates) : propertyUpdates;
        const seriesRowIds = [...new Set([rootId, ...seriesVersions.map((v) => v.id)].filter(Boolean))];
        let updatedRoot = null;
        for (const rowId of seriesRowIds) {
          const payload = rowId === rootId
            ? { ...rootUpdates, is_recurring: true, isRecurring: true }
            : sharedUpdates;
          const updatedRow = await eventRepository.update(rowId, payload);
          if (rowId === rootId) updatedRoot = updatedRow;
        }
        if (directUpdates.status) {
          const targetDate = directUpdates.date || existingDirect?.date || existing?.date;
          await this._syncStatus(targetDate, targetSeriesId, directUpdates.status, {
            timelineId: directUpdates.timelineId || directUpdates.timeline_id || existingDirect?.timelineId || existing?.timelineId,
            timeboardId: directUpdates.timeboardId || directUpdates.timeboard_id || existingDirect?.timeboardId || existing?.timeboard_id
          });
        }
        return updatedRoot;
      }
    }

    // Unique (non-recurring) events always keep a single version: any change, amount included, is made in place
    const uniqueRow = existingDirect || seriesRootEvent;
    if (!isRecurring && uniqueRow?.id) {
      if (directUpdates.date && uniqueRow.date && directUpdates.date !== uniqueRow.date) {
        await this._moveMonthStatus(
          [targetSeriesId, uniqueRow.id, uniqueRow.eventId],
          uniqueRow.date,
          directUpdates.date,
          directUpdates.status,
          {
            timelineId: uniqueRow.timelineId || uniqueRow.timeline_id,
            timeboardId: uniqueRow.timeboardId || uniqueRow.timeboard_id
          }
        );
      }
      if (directUpdates.status) {
        await this._syncStatus(directUpdates.date || uniqueRow.date, targetSeriesId, directUpdates.status, {
          timelineId: directUpdates.timelineId || directUpdates.timeline_id || uniqueRow.timelineId || uniqueRow.timeline_id,
          timeboardId: directUpdates.timeboardId || directUpdates.timeboard_id || uniqueRow.timeboardId || uniqueRow.timeboard_id
        });
      }
      const { version: _v, eventVersion: _ev, event_version: _evs, ...inPlaceUpdates } = directUpdates;
      return eventRepository.update(uniqueRow.id, { ...inPlaceUpdates, is_recurring: false, isRecurring: false });
    }

    // 2. Eventos não-recorrentes ou edição global de toda a série ou edição direta do registo da mesma data
    const isDirectRecordInPlace = (
      existingDirect &&
      existingDirect.id &&
      !id.includes('_') &&
      (!directUpdates.date || directUpdates.date === existingDirect.date) &&
      (!isSubsequentUpdate || existingDirect.version > 0)
    );

    if (isDirectRecordInPlace || (!isRecurring && existingDirect && existingDirect.id)) {
      const updatePayload = {
        ...directUpdates,
        is_recurring: isRecurring,
        isRecurring: isRecurring
      };
      if (!isRecurring && directUpdates.date && existingDirect?.date && directUpdates.date !== existingDirect.date) {
        await this._moveMonthStatus(
          [targetSeriesId, existingDirect.id, existingDirect.eventId],
          existingDirect.date,
          directUpdates.date,
          directUpdates.status,
          {
            timelineId: existingDirect.timelineId || existingDirect.timeline_id,
            timeboardId: existingDirect.timeboardId || existingDirect.timeboard_id
          }
        );
      }
      if (directUpdates.status) {
        const targetDate = directUpdates.date || existingDirect?.date;
        await this._syncStatus(targetDate, targetSeriesId, directUpdates.status, {
          timelineId: directUpdates.timelineId || directUpdates.timeline_id || existingDirect?.timelineId || existingDirect?.timeline_id,
          timeboardId: directUpdates.timeboardId || directUpdates.timeboard_id || existingDirect?.timeboardId || existingDirect?.timeboard_id
        });
      }
      return eventRepository.update(existingDirect.id || id, updatePayload);
    }

    // 3. Edição com propagação ("A partir deste mês" / subsequentes): novo segmento da série
    // (a versão só aumenta quando o valor muda)
    if (isSubsequentUpdate || (isRecurring && !isSingleUpdate)) {
      const nextVersion = newRowVersion;
      const baseEventData = existing ? { ...existing } : {};
      delete baseEventData.id;

      const targetDate = directUpdates.date || existing?.date;

      // Clean up any stale future versions of the same series at or after targetDate
      const staleFutureVersions = seriesVersions.filter((ev) =>
        ev.id &&
        ev.id !== existingDirect?.id &&
        ev.date >= targetDate &&
        !ev.sobrepositionOver
      );
      for (const stale of staleFutureVersions) {
        await eventRepository.delete(stale.id);
      }

      const newVersionedPayload = {
        ...baseEventData,
        ...directUpdates,
        tenantId: directUpdates.tenantId || existing?.tenantId || seriesRootEvent?.tenantId,
        timeboardId: directUpdates.timeboardId || existing?.timeboardId || seriesRootEvent?.timeboardId,
        timelineId: directUpdates.timelineId || directUpdates.timelineOriginId || existing?.timelineId || existing?.timelineOriginId || seriesRootEvent?.timelineId,
        timelineOriginId: directUpdates.timelineId || directUpdates.timelineOriginId || existing?.timelineId || existing?.timelineOriginId || seriesRootEvent?.timelineId,
        eventId: targetSeriesId,
        date: targetDate,
        is_recurring: true,
        isRecurring: true,
        version: nextVersion,
        eventVersion: nextVersion,
        event_version: nextVersion
      };
      delete newVersionedPayload.id;

      if (directUpdates.status) {
        await this._syncStatus(targetDate, targetSeriesId, directUpdates.status, {
          timelineId: newVersionedPayload.timelineId,
          timeboardId: newVersionedPayload.timeboardId
        });
      }

      return eventRepository.create(newVersionedPayload);
    }

    // 4. Edição pontual ("Apenas este mês"): Cria override pontual (sobrepositionOver)
    // (a versão só aumenta quando o valor muda)
    const nextVersion = newRowVersion;
    const baseEventData = existing ? { ...existing } : {};
    delete baseEventData.id;

    const targetDate = directUpdates.date || existing?.date;

    const singleOverridePayload = {
      ...baseEventData,
      ...directUpdates,
      tenantId: directUpdates.tenantId || existing?.tenantId || seriesRootEvent?.tenantId,
      timeboardId: directUpdates.timeboardId || existing?.timeboardId || seriesRootEvent?.timeboardId,
      timelineId: directUpdates.timelineId || directUpdates.timelineOriginId || existing?.timelineId || existing?.timelineOriginId || seriesRootEvent?.timelineId,
      timelineOriginId: directUpdates.timelineId || directUpdates.timelineOriginId || existing?.timelineId || existing?.timelineOriginId || seriesRootEvent?.timelineId,
      eventId: targetSeriesId,
      sobrepositionOver: targetSeriesId,
      date: targetDate,
      recurrence: EventRecurrence.ONCE,
      is_recurring: false,
      isRecurring: false,
      version: nextVersion,
      eventVersion: nextVersion,
      event_version: nextVersion
    };
    delete singleOverridePayload.id;

    if (directUpdates.status) {
      await this._syncStatus(targetDate, targetSeriesId, directUpdates.status, {
        timelineId: singleOverridePayload.timelineId,
        timeboardId: singleOverridePayload.timeboardId
      });
    }

    return eventRepository.create(singleOverridePayload);
  }

}

// Each part of the service lives in its own file (financial-events/); their methods join this class
for (const part of [EventQueries, EventStatusChanges, SeriesEditing, EventDeletion, LoanAmortization]) {
  for (const name of Object.getOwnPropertyNames(part.prototype)) {
    if (name === 'constructor') continue;
    if (Object.prototype.hasOwnProperty.call(FinancialEventService.prototype, name)) throw new Error(`FinancialEventService.${name} is defined twice`);
    Object.defineProperty(FinancialEventService.prototype, name, Object.getOwnPropertyDescriptor(part.prototype, name));
  }
}

export const financialEventService = new FinancialEventService();
