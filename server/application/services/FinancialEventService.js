import { addMonths, format, parseISO } from 'date-fns';
import { eventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { boardLedgerRepository } from '../../infrastructure/database/supabase/SupabaseBoardLedgerRepository.js';
import { financialEventNoteRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventNoteRepository.js';
import { loanContractRepository } from '../../infrastructure/database/supabase/SupabaseLoanContractRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { planService } from './PlanService.js';
import { PlanFeature } from '../../../shared/config/plans.js';
import { todoRepository } from '../../infrastructure/database/supabase/SupabaseTodoRepository.js';
import { todoService } from './TodoService.js';
import { diaryRepository } from '../../infrastructure/database/supabase/SupabaseDiaryRepository.js';
import { diaryService } from './DiaryService.js';
import { followupRepository } from '../../infrastructure/database/supabase/SupabaseFollowupRepository.js';
import { followupService } from './FollowupService.js';
import { projectEvents } from '../../domain/services/ProjectionEngine.js';
import { STRUCTURE_FIELDS, activeSegment, applySeriesPlan, planSeriesEdit, seriesEndDate, seriesSegments, structureChanges } from '../../domain/services/seriesEditPlan.js';
import { canChangeFollowing, changesOccurrence, seriesUpdateScope, seriesWideFields } from '../../../shared/finance/seriesEdits.js';
import { calcToggledStatus } from '../../domain/entities/TimelineEvent.js';
import {
  EventType,
  TimelineType,
  EventStatus,
  FollowupStatus,
  EventPriority,
  EventPeriodicity,
  EventRecurrence,
  DiaryPublishStatus,
  EventDeletionMode,
  EventUpdateMode,
  AmortizationStrategy,
  LoanEventCategory,
  AmortizationEventCategory,
  InvestmentEventCategory,
  isPositiveStatus,
  isCancelledStatus,
  normalizePeriodicity, normalizeRecurrence,
  FINANCIAL_ADVANCE_PAYMENT_TYPES,
  isPocketTransferEvent,
  PersonRole,
  AuditAction,
  StatusChangeReason,
  normalizeTimelineType
} from '../../../shared/enums/index.js';
import { createT } from '../../../shared/i18n/index.js';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { needsAccountingStart } from '../../../shared/finance/accountingStart.js';
import { isLockableMovement, changedLockedFields } from '../../../shared/finance/corrections.js';
import { auditService } from './AuditService.js';
import { receiptCodeRepository } from '../../infrastructure/database/supabase/SupabaseReceiptCodeRepository.js';
import { receiptNumberService } from './ReceiptNumberService.js';
import { recordedMovementService } from './RecordedMovementService.js';

const t = createT('en');

// Public shape of an occurrence comment
const toMonthNote = (row) => ({
  id: row.id,
  content: row.content,
  authorId: row.author_id || null,
  authorName: row.author_name || null,
  createdAt: row.created_at
});

const monthOf = (day) => String(day).substring(0, 7);

// What belongs to every month of a series: the name, the automatic switch... but not how it repeats nor its end
const wholeSeriesUpdates = (updates) => Object.fromEntries(Object.entries(seriesWideFields(updates)).filter(([name]) => !STRUCTURE_FIELDS.has(name)));

// Refusal with the translation key, so that the screen shows it in its own language
const refuse = (name, code, params) => {
  const key = `backend.validation.${name}`;
  throw Object.assign(new Error(t(key, params)), { code, key, params });
};

export class FinancialEventService {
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

  // GET /timelines (metrics) and GET /events ask for the same timeboard at the same time after every change:
  // while one computation of a timeboard is running, the other request shares it instead of starting another
  // Occurrences of the stored rows with the status, receipt and comments of each month (no database access).
  // The boards and the ledger both use it, so that they never disagree about what is done.
  projectWithStatuses(rawEvents, fullStatusMap, notesMap, filter = {}) {
    // Mapear também os status dinâmicos que vieram no join dos rawEvents
    const joinedStatusMap = new Map();
    for (const rawEv of rawEvents) {
      if (Array.isArray(rawEv.statusesList)) {
        for (const st of rawEv.statusesList) {
          if (st && st.year && st.month) {
            const keyByEvId = `${st.year}_${st.month}_${st.event_id}`;
            joinedStatusMap.set(keyByEvId, st);
          }
        }
      }
    }

    // Attach status to non-recurring rawEvents/overrides before projection so ProjectionEngine knows tombstone overrides
    for (const rawEv of rawEvents) {
      if (rawEv.isRecurring) continue; // Monthly status in financial_event_status applies to projected occurrences, not recurring root templates
      const dateStr = rawEv.date ? String(rawEv.date) : '';
      if (dateStr.length >= 7) {
        const year = parseInt(dateStr.substring(0, 4), 10);
        const month = parseInt(dateStr.substring(5, 7), 10);
        const targetId = rawEv.eventId || rawEv.id;
        const key = `${year}_${month}_${targetId}`;
        const keyById = `${year}_${month}_${rawEv.id}`;
        const matchedRecord = fullStatusMap.get(key) || fullStatusMap.get(keyById) || joinedStatusMap.get(key) || joinedStatusMap.get(keyById);
        const matchedStatus = matchedRecord?.status || (typeof matchedRecord === 'string' ? matchedRecord : null);
        if (matchedStatus) {
          rawEv.status = matchedStatus;
          rawEv.isCompleted = isPositiveStatus(matchedStatus);
          if (matchedStatus === EventStatus.DELETED) {
            rawEv.isDeleted = true;
          }
        }
        if (matchedRecord && (matchedRecord.cont_year != null || matchedRecord.contYear != null)) {
          const cy = matchedRecord.cont_year != null ? matchedRecord.cont_year : matchedRecord.contYear;
          rawEv.contYear = Number(cy);
          rawEv.cont_year = Number(cy);
        }
        if (matchedRecord && matchedRecord.receipt_date) {
          rawEv.receiptDate = String(matchedRecord.receipt_date).substring(0, 10);
        }
      }
    }

    const projectedEvents = projectEvents(rawEvents, filter);

    for (const ev of projectedEvents) {
      const dateStr = ev.date ? String(ev.date) : '';
      if (dateStr.length >= 7) {
        const year = parseInt(dateStr.substring(0, 4), 10);
        const month = parseInt(dateStr.substring(5, 7), 10);
        const targetId = ev.eventId || ev.id;
        const key = `${year}_${month}_${targetId}`;
        const keyById = `${year}_${month}_${ev.id}`;
        const keyBySob = ev.sobrepositionOver ? `${year}_${month}_${ev.sobrepositionOver}` : null;
        const keyBySeries = ev.seriesId ? `${year}_${month}_${ev.seriesId}` : null;
        const keyByStrippedId = ev.id && String(ev.id).includes('_') ? `${year}_${month}_${String(ev.id).split('_')[0]}` : null;
        const keyByStrippedTargetId = targetId && String(targetId).includes('_') ? `${year}_${month}_${String(targetId).split('_')[0]}` : null;

        const matchedRecord =
          fullStatusMap.get(key) ||
          fullStatusMap.get(keyById) ||
          (keyBySob ? fullStatusMap.get(keyBySob) : null) ||
          (keyBySeries ? fullStatusMap.get(keyBySeries) : null) ||
          (keyByStrippedId ? fullStatusMap.get(keyByStrippedId) : null) ||
          (keyByStrippedTargetId ? fullStatusMap.get(keyByStrippedTargetId) : null) ||
          joinedStatusMap.get(key) ||
          joinedStatusMap.get(keyById) ||
          (keyBySob ? joinedStatusMap.get(keyBySob) : null) ||
          (keyBySeries ? joinedStatusMap.get(keyBySeries) : null) ||
          (keyByStrippedId ? joinedStatusMap.get(keyByStrippedId) : null) ||
          (keyByStrippedTargetId ? joinedStatusMap.get(keyByStrippedTargetId) : null);

        const matchedStatus = matchedRecord?.status || (typeof matchedRecord === 'string' ? matchedRecord : null);

        if (matchedStatus) {
          ev.status = matchedStatus;
          ev.isCompleted = isPositiveStatus(matchedStatus);
        } else {
          ev.status = ev.status || EventStatus.PENDING;
          ev.isCompleted = isPositiveStatus(ev.status);
        }

        if (matchedRecord && (matchedRecord.cont_year != null || matchedRecord.contYear != null)) {
          const cy = matchedRecord.cont_year != null ? matchedRecord.cont_year : matchedRecord.contYear;
          ev.contYear = Number(cy);
          ev.cont_year = Number(cy);
        }
        if (matchedRecord && matchedRecord.receipt_date) {
          ev.receiptDate = String(matchedRecord.receipt_date).substring(0, 10);
        }

        const noteRows = [key, keyById, keyBySob, keyBySeries, keyByStrippedId, keyByStrippedTargetId]
          .filter(Boolean)
          .map((k) => notesMap.get(k))
          .find((rows) => rows && rows.length > 0);
        ev.monthNotes = (noteRows || []).map(toMonthNote);
      } else {
        ev.status = ev.status || EventStatus.PENDING;
        ev.isCompleted = isPositiveStatus(ev.status);
        ev.monthNotes = [];
      }
    }

    return projectedEvents;
  }

  async getAllEvents(filter = {}) {
    const keys = Object.keys(filter || {}).filter((k) => filter[k] !== undefined && filter[k] !== null);
    const sharedKey = keys.length === 1 && keys[0] === 'timeboardId' ? String(filter.timeboardId) : null;
    if (!sharedKey) return this._computeAllEvents(filter);
    if (!this._inFlightEvents) this._inFlightEvents = new Map();
    if (this._inFlightEvents.has(sharedKey)) return this._inFlightEvents.get(sharedKey);
    const pending = this._computeAllEvents(filter).finally(() => this._inFlightEvents.delete(sharedKey));
    this._inFlightEvents.set(sharedKey, pending);
    return pending;
  }

  async _computeAllEvents(filter = {}) {
    let rawEvents = [];
    // Everything of the timeboard in one call; null when the database function is not installed (separate reads)
    const ledger = filter.timeboardId ? await boardLedgerRepository.read(filter.timeboardId) : null;
    if (ledger) {
      rawEvents = [...ledger.events, ...ledger.reminders];
    } else if (filter.timeboardId) {
      let tlIds = [];
      try {
        const timelines = await timelineRepository.getAllByTimeboardId(filter.timeboardId);
        tlIds = (timelines || []).map((tl) => tl.id);
      } catch (err) {
        console.warn('Could not fetch timelines for timeboardId in getAllEvents:', err.message);
      }

      // Only this timeboard's rows are read (the filter below stays as a safety net)
      const allCandidateEvents = await eventRepository.getAllWithStatuses({ timeboardId: filter.timeboardId, timelineIds: tlIds });
      rawEvents = allCandidateEvents.filter((ev) =>
        ev.timeboardId === filter.timeboardId ||
        tlIds.includes(ev.timelineId) ||
        tlIds.includes(ev.timelineOriginId)
      );
    } else if (filter.timelineId) {
      const allCandidateEvents = await eventRepository.getAllWithStatuses({ timelineId: filter.timelineId });
      rawEvents = allCandidateEvents;
    } else {
      rawEvents = await eventRepository.getAllWithStatuses();
    }

    // Diary entries live in the 'diaries' table; ignore any legacy copies left in financial_events
    rawEvents = rawEvents.filter((ev) => ev.eventType !== EventType.REGISTER);

    const fullStatusMap = ledger
      ? financialEventStatusRepository.toFullStatusMap(ledger.statuses)
      : await financialEventStatusRepository.getFullStatusMap();
    // Comments are stored per occurrence (year / month / event), like the statuses
    const notesMap = ledger
      ? financialEventNoteRepository.toNotesMap(ledger.notes)
      : await financialEventNoteRepository.getNotesMap(filter.timeboardId ? { timeboardId: filter.timeboardId } : {});

    const projectedEvents = this.projectWithStatuses(rawEvents, fullStatusMap, notesMap, filter);

    // Calcular/recalcular dinamicamente remainingDebtAfter e balanceAfter para parcelas de empréstimos
    const eventsByTimeline = new Map();
    for (const ev of projectedEvents) {
      const tlId = ev.timelineId || ev.timelineOriginId;
      if (tlId && (ev.eventType === EventType.LOAN_INSTALLMENT || ev.category === LoanEventCategory.LOAN_INSTALLMENT || ev.isSystemLoanEvent)) {
        if (!eventsByTimeline.has(tlId)) {
          eventsByTimeline.set(tlId, []);
        }
        eventsByTimeline.get(tlId).push(ev);
      }
    }

    for (const [tlId, loanEvs] of eventsByTimeline.entries()) {
      const sortedLoanEvs = loanEvs.sort((a, b) => {
        const numA = Number(a.installmentNumber || 0);
        const numB = Number(b.installmentNumber || 0);
        if (numA && numB) return numA - numB;
        return (a.date || '').localeCompare(b.date || '');
      });

      // Tentar obter o contrato de empréstimo associado à timeline para saber o capital inicial
      let initialCapital = 0;
      try {
        const contract = await loanContractRepository.getByTimelineId(tlId);
        if (contract) {
          initialCapital = Number(contract.originalCapital || contract.original_capital || 0);
        }
      } catch (e) { }

      // Se não houver contrato ou originalCapital for 0, somamos o capital de todas as prestações da série
      if (!initialCapital || initialCapital <= 0) {
        initialCapital = sortedLoanEvs.reduce((sum, e) => {
          const cap = Number(e.installmentCapital !== undefined ? e.installmentCapital : (e.principalAmount || 0));
          return sum + cap;
        }, 0);
      }

      // Se ainda for 0, tentar encontrar pelo primeiro evento com balanceAfter
      if (!initialCapital || initialCapital <= 0) {
        const firstWithBalance = sortedLoanEvs.find(e => e.balanceAfter !== undefined && e.balanceAfter !== null && Number(e.balanceAfter) > 0);
        if (firstWithBalance) {
          initialCapital = Number(firstWithBalance.balanceAfter) + Number(firstWithBalance.installmentCapital || firstWithBalance.principalAmount || 0);
        }
      }

      let runningBalance = initialCapital;

      for (let i = 0; i < sortedLoanEvs.length; i++) {
        const ev = sortedLoanEvs[i];
        const capitalPortion = Number(ev.installmentCapital !== undefined ? ev.installmentCapital : (ev.principalAmount || 0));

        if (runningBalance > 0) {
          runningBalance = Math.max(0, runningBalance - capitalPortion);
          ev.remainingDebtAfter = runningBalance;
          ev.balanceAfter = runningBalance;
        } else if (ev.remainingDebtAfter !== undefined && ev.remainingDebtAfter !== null) {
          ev.balanceAfter = Number(ev.remainingDebtAfter);
        } else {
          ev.balanceAfter = 0;
          ev.remainingDebtAfter = 0;
        }
      }
    }

    // Resolve timeline to timeboard mapping for complete multi-timeline support
    let timelineToTimeboard = new Map();
    try {
      const allTimelines = await timelineRepository.getAll();
      for (const tl of allTimelines) {
        if (tl && tl.id) {
          const tbId = tl.timeboardId || tl.timeboard_id;
          if (tbId) timelineToTimeboard.set(tl.id, tbId);
        }
      }
    } catch (err) {
      console.warn('Error loading timeline mapping in getAllEvents:', err.message);
    }

    // Attach missing timeboardId to projectedEvents if timelineId is known
    for (const ev of projectedEvents) {
      if (!ev.timeboardId && ev.timelineId && timelineToTimeboard.has(ev.timelineId)) {
        ev.timeboardId = timelineToTimeboard.get(ev.timelineId);
      }
    }

    // Load To Do items from to_do table and map them to projected timeline events
    try {
      const todos = await todoRepository.getAll();
      const todayStr = new Date().toISOString().substring(0, 10);

      for (const todo of todos) {
        if (!todo || !todo.id) continue;
        const rawStatus = String(todo.status || '').toLowerCase();
        const isCompleted = typeof todo.isCompleted === 'function' ? todo.isCompleted() : (rawStatus === EventStatus.COMPLETED || isPositiveStatus(rawStatus));
        const effectiveDoneDate = todo.doneDate || todo.done_date;
        const fallbackDate = todo.date || (todo.createdAt ? String(todo.createdAt).substring(0, 10) : (todo.updatedAt ? String(todo.updatedAt).substring(0, 10) : todayStr));
        const effectiveDate = effectiveDoneDate ? String(effectiveDoneDate).substring(0, 10) : fallbackDate;
        const effectiveTimeboardId = todo.timeboardId || (todo.timelineId ? timelineToTimeboard.get(todo.timelineId) : null);

        projectedEvents.push({
          id: todo.id,
          eventId: todo.id,
          timelineId: todo.timelineId,
          timelineOriginId: todo.timelineId,
          timeboardId: effectiveTimeboardId,
          title: todo.name,
          name: todo.name,
          description: todo.description || '',
          notes: todo.notes || '',
          labels: todo.labels || [],
          priority: todo.priority || EventPriority.NORMAL,
          status: isCompleted ? EventStatus.COMPLETED : (rawStatus || EventStatus.PENDING),
          isCompleted,
          doneDate: effectiveDoneDate,
          isObligation: todo.isObligation,
          obligationPersonId: todo.obligationPersonId,
          eventType: EventType.TODO,
          timelineType: TimelineType.TODO,
          recurrence: EventRecurrence.ONCE,
          isRecurring: false,
          date: effectiveDate,
          createdAt: todo.createdAt,
          updatedAt: todo.updatedAt
        });
      }
    } catch (err) {
      console.warn('Error including to_do items in getAllEvents:', err.message);
    }

    // Load diary entries from diaries table and map them to projected timeline events
    try {
      const diaries = filter.timeboardId
        ? await diaryRepository.getByTimeboardId(filter.timeboardId)
        : (filter.timelineId ? await diaryRepository.getByTimelineId(filter.timelineId) : await diaryRepository.getAll());
      for (const diary of diaries) {
        if (!diary || !diary.id || !diary.date) continue;
        const mapped = this._diaryToEvent(diary);
        if (!mapped.timeboardId && mapped.timelineId && timelineToTimeboard.has(mapped.timelineId)) {
          mapped.timeboardId = timelineToTimeboard.get(mapped.timelineId);
        }
        projectedEvents.push(mapped);
      }
    } catch (err) {
      console.warn('Error including diaries in getAllEvents:', err.message);
    }

    // Load Follow-up items from followup table and map them to projected timeline events
    try {
      const projectedFollowups = await followupService.getProjectedFollowups();

      for (const item of projectedFollowups) {
        if (!item || !item.id) continue;
        const effectiveTimeboardId = item.timeboardId || (item.timelineId ? timelineToTimeboard.get(item.timelineId) : null);
        const effectiveDate = item.effectiveDate || (item.createdAt ? String(item.createdAt).substring(0, 10) : new Date().toISOString().substring(0, 10));
        const rawStatus = String(item.status || '').toLowerCase();
        const isFinished = rawStatus === FollowupStatus.FINISHED;

        projectedEvents.push({
          id: item.id,
          eventId: item.eventId || item.id,
          timelineId: item.timelineId,
          timelineOriginId: item.timelineId,
          timeboardId: effectiveTimeboardId,
          title: item.name,
          name: item.name,
          description: item.description || '',
          notes: item.notes || '',
          labels: item.labels || [],
          breakdownItems: item.breakdownItems || item.breakdown_items || [],
          position: item.position !== undefined ? Number(item.position) : 0,
          status: rawStatus || FollowupStatus.IN_PROGRESS,
          isCompleted: isFinished,
          isFinished,
          isAnchorVisible: Boolean(item.isAnchorVisible),
          isReadOnly: Boolean(item.isReadOnly),
          isFloating: Boolean(item.isFloating),
          eventType: EventType.FOLLOWUP,
          timelineType: TimelineType.FOLLOWUP,
          recurrence: EventRecurrence.ONCE,
          isRecurring: false,
          date: effectiveDate,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt
        });
      }
    } catch (err) {
      console.warn('Error including followup items in getAllEvents:', err.message);
    }

    const filteredEvents = projectedEvents.filter((ev) => {
      if (filter.timeboardId && ev.timeboardId && ev.timeboardId !== filter.timeboardId) return false;
      if (filter.timelineId && ev.timelineId !== filter.timelineId && ev.timelineOriginId !== filter.timelineId) return false;
      if (filter.timelineOriginId && ev.timelineOriginId !== filter.timelineOriginId) return false;
      if (filter.eventType && ev.eventType !== filter.eventType) return false;
      if (filter.status && ev.status !== filter.status) return false;
      if (filter.startDate && ev.date < filter.startDate) return false;
      if (filter.endDate && ev.date > filter.endDate) return false;
      if (filter.obligationPersonId && String(ev.obligationPersonId || ev.obligation_person_id) !== String(filter.obligationPersonId)) return false;
      if (filter.obligatorIdentification) {
        const evObligatorId = String(ev.obligatorIdentification || ev.obligator_identification || '').trim().toLowerCase();
        if (evObligatorId !== String(filter.obligatorIdentification).trim().toLowerCase()) return false;
      }
      return true;
    });

    // Lazy load: for REGISTER events or DIARY timelines, omit description from list payload to save memory.
    // Published condominium posts keep it: individual users read them directly in the timeline.
    return filteredEvents.map((ev) => {
      if (ev.publishStatus === DiaryPublishStatus.PUBLISHED) return ev;
      if (ev.eventType === EventType.REGISTER || ev.timelineType === TimelineType.DIARY) {
        const { description, ...rest } = ev;
        return { ...rest, hasDescription: Boolean(description) };
      }
      return ev;
    });
  }

  // Maps a diary entry to the generic timeline event shape used by the frontend
  _diaryToEvent(diary) {
    if (!diary) return null;
    return {
      id: diary.id,
      eventId: diary.id,
      timelineId: diary.timelineId,
      timelineOriginId: diary.timelineId,
      timeboardId: diary.timeboardId,
      title: diary.name,
      name: diary.name,
      description: diary.description || '',
      notes: diary.notes || '',
      labels: diary.labels || [],
      category: diary.mood,
      mood: diary.mood,
      publishStatus: diary.publishStatus,
      date: diary.date,
      status: EventStatus.COMPLETED,
      isCompleted: true,
      eventType: EventType.REGISTER,
      timelineType: TimelineType.DIARY,
      recurrence: EventRecurrence.ONCE,
      isRecurring: false,
      tenantId: diary.tenantId,
      createdAt: diary.createdAt,
      updatedAt: diary.updatedAt
    };
  }

  _isDiaryPayload(data) {
    return data?.eventType === EventType.REGISTER || data?.timelineType === TimelineType.DIARY || data?.timeline_type === TimelineType.DIARY;
  }

  async getEventById(id) {
    if (!id) return null;
    const directDiary = await diaryRepository.getById(id);
    if (directDiary) return this._diaryToEvent(directDiary);
    const directFollowup = await followupRepository.getById(id);
    if (directFollowup) return directFollowup;
    const directTodo = await todoRepository.getById(id);
    if (directTodo) return directTodo;
    const directEvent = await eventRepository.getById(id);
    if (directEvent) return directEvent;

    const allEvents = await this._rowsOf(id);
    const found = allEvents.find((e) => e.id === id || e.eventId === id || e.sobrepositionOver === id);
    return found || null;
  }

  // Stored rows of the series (or one-time events) these ids belong to, oldest first. Never the whole table: it
  // grows with every timeboard and the API answers at most 1000 rows.
  async _rowsOf(...ids) {
    const seriesIds = [...new Set(ids.filter(Boolean).map((id) => String(id).replace(/_\d{4}-\d{2}-\d{2}$/, '')))];
    const found = await Promise.all(seriesIds.map((id) => eventRepository.getSeriesRows(id)));
    return [...new Map(found.flat().map((row) => [row.id, row])).values()];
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

  async processLoanAmortization(amortEvent) {
    const amortVal = Number(amortEvent.amount || amortEvent.amortizationAmount || 0);
    if (isNaN(amortVal) || amortVal <= 0) return;

    const loanTimelineId = amortEvent.timelineId || amortEvent.timelineOriginId;
    if (!loanTimelineId) return;

    const amortDate = amortEvent.date;
    const strategy = amortEvent.strategy || amortEvent.amortizationStrategy || AmortizationStrategy.REDUCE_TERM;

    const allEvents = await eventRepository.getAll({ timelineId: loanTimelineId });
    const loanInstallments = allEvents.filter(
      (ev) =>
        (ev.timelineId === loanTimelineId || ev.timelineOriginId === loanTimelineId) &&
        !ev.isAmortizationEvent?.() &&
        ev.eventType !== EventType.AMORTIZATION &&
        !ev.isAmortization
    );
    if (loanInstallments.length === 0) return;

    const now = new Date().toISOString();

    function extractInstallmentPrincipal(inst) {
      // Use canonical field names; fall back to legacy names for backward compat
      const cap = inst.installmentCapital ?? inst.principalAmount;
      if (cap != null && !isNaN(Number(cap))) return Math.max(0, Number(cap));
      const total = Number(inst.installmentAmount || inst.amount || 0);
      const interest = Number(inst.installmentInterest ?? inst.interestPortion ?? inst.interestAmount ?? 0);
      if (interest > 0 && interest < total) return Math.round((total - interest) * 100) / 100;
      return Math.round(total * 0.82 * 100) / 100;
    }

    if (strategy === AmortizationStrategy.REDUCE_TERM) {
      await this._recalculateForReduceTerm(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal);
    } else {
      await this._recalculateForReduceInstallment(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal);
    }
  }

  async _recalculateForReduceTerm(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal) {
    const futureUnpaid = loanInstallments
      .filter((ev) => ev.status !== EventStatus.PAID && ev.status !== EventStatus.COMPLETED && !ev.isCompleted && ev.status !== EventStatus.ABATED && ev.status !== EventStatus.AMORTIZED && ev.date >= amortDate)
      .sort((a, b) => (a.date > b.date ? 1 : -1));

    let remainingToDeduct = amortVal;
    const updates = [];

    for (let i = futureUnpaid.length - 1; i >= 0; i--) {
      if (remainingToDeduct <= 0) break;
      const inst = futureUnpaid[i];
      const instPrincipal = extractInstallmentPrincipal(inst);

      if (remainingToDeduct >= instPrincipal) {
        updates.push({
          id: inst.id,
          data: {
            status: EventStatus.ABATED,
            isCompleted: true,
            installmentAmount: 0,
            installmentCapital: 0,
            installmentInterest: 0,
            installmentFee: 0,
            labels: Array.from(new Set([...(inst.labels || []), t('backend.event.abated')])),
            updatedAt: now
          }
        });
        remainingToDeduct -= instPrincipal;
      } else {
        const newPrincipal = Math.max(0, Math.round((instPrincipal - remainingToDeduct) * 100) / 100);
        const interestPortion = Number(inst.installmentInterest ?? inst.interestPortion ?? inst.interestAmount ?? 0);
        const fee = Number(inst.installmentFee ?? inst.taxAmount ?? 0);
        updates.push({
          id: inst.id,
          data: {
            installmentAmount: Math.round((newPrincipal + interestPortion + fee) * 100) / 100,
            installmentCapital: newPrincipal,
            labels: Array.from(new Set([...(inst.labels || []), t('backend.event.partiallyAbated')])),
            updatedAt: now
          }
        });
        remainingToDeduct = 0;
      }
    }

    for (let i = 0; i < updates.length; i += 15) {
      const chunk = updates.slice(i, i + 15);
      await Promise.all(chunk.map((u) => eventRepository.update(u.id, u.data)));
    }
  }

  async _recalculateForReduceInstallment(loanInstallments, amortVal, amortDate, now, extractInstallmentPrincipal) {
    const amortDateStr = (amortDate || '').substring(0, 10);
    const futureInstallments = loanInstallments.filter(
      (ev) => !isCancelledStatus(ev.status) && (ev.date || '').substring(0, 10) >= amortDateStr
    );
    if (futureInstallments.length > 0) {
      let currentRemainingDebt = futureInstallments.reduce((acc, ev) => acc + extractInstallmentPrincipal(ev), 0);
      if (currentRemainingDebt <= 0) return;

      const firstEv = futureInstallments[0];
      const originalInstallment = Number(firstEv.installmentAmount || firstEv.amount || 0);
      const newFuturePrincipal = Math.max(0, currentRemainingDebt - amortVal);
      const reductionRatio = currentRemainingDebt > 0 ? newFuturePrincipal / currentRemainingDebt : 0;

      const updates = futureInstallments.map((ev) => {
        const origCap = Number(ev.installmentCapital ?? ev.principalAmount ?? Math.round((ev.installmentAmount || ev.amount || originalInstallment) * 0.82 * 100) / 100);
        const origJur = Number(ev.installmentInterest ?? ev.interestPortion ?? ev.interestAmount ?? Math.round((ev.installmentAmount || ev.amount || originalInstallment) * 0.18 * 100) / 100);
        const origFee = Number(ev.installmentFee ?? ev.taxAmount ?? 0);
        const newCap = Math.round(origCap * reductionRatio * 100) / 100;
        const newJur = Math.round(origJur * reductionRatio * 100) / 100;
        const newFee = Math.round(origFee * (reductionRatio === 0 ? 0 : 1) * 100) / 100;
        const newTotal = Math.round((newCap + newJur + newFee) * 100) / 100;
        const isFullyAmortized = reductionRatio === 0 || (newCap === 0 && newJur === 0 && newTotal === 0);

        const labels = Array.from(new Set([
          ...(ev.labels || []),
          isFullyAmortized ? t('backend.event.abated') : t('backend.event.partiallyAbated')
        ]));

        return {
          id: ev.id,
          data: {
            installmentAmount: newTotal,
            installmentCapital: newCap,
            installmentInterest: newJur,
            installmentFee: newFee,
            status: isFullyAmortized ? EventStatus.ABATED : ev.status,
            isCompleted: isFullyAmortized ? true : Boolean(ev.isCompleted),
            labels,
            updatedAt: now
          }
        };
      });

      for (let i = 0; i < updates.length; i += 15) {
        const chunk = updates.slice(i, i + 15);
        await Promise.all(chunk.map((u) => eventRepository.update(u.id, u.data)));
      }
    }
  }

  async rollbackLoanAmortization(amortEvent) {
    const loanTimelineId = amortEvent?.timelineId || amortEvent?.timelineOriginId;
    if (!loanTimelineId) return;

    const allEvents = await eventRepository.getAll({ timelineId: loanTimelineId });
    const now = new Date().toISOString();

    const loanInstallments = allEvents.filter(
      (ev) =>
        (ev.timelineId === loanTimelineId || ev.timelineOriginId === loanTimelineId) &&
        !ev.isAmortizationEvent?.() &&
        ev.eventType !== EventType.AMORTIZATION &&
        !ev.isAmortization &&
        ev.status !== EventStatus.PAID &&
        ev.status !== EventStatus.COMPLETED &&
        !ev.isCompleted
    );

    const updates = loanInstallments.map((ev) => {
      const filteredLabels = (ev.labels || []).filter((l) => l !== t('backend.event.abated') && l !== t('backend.event.partiallyAbated') && l !== 'Abatida' && l !== 'Abatida Parcial');
      return {
        id: ev.id,
        data: {
          status: EventStatus.PENDING,
          isAbatida: false,
          isCompleted: false,
          labels: filteredLabels,
          updatedAt: now
        }
      };
    });

    for (let i = 0; i < updates.length; i += 15) {
      const chunk = updates.slice(i, i + 15);
      await Promise.all(chunk.map((u) => eventRepository.update(u.id, u.data)));
    }

    try {
      if (loanTimelineId) {
        const loan = await loanContractRepository.getById(loanTimelineId);
        const amortVal = Number(amortEvent.amount || amortEvent.amortizationAmount || 0);
        if (loan) {
          const changes = loan.rollbackAmortization ? loan.rollbackAmortization(amortVal) : {
            remainingDebt: Math.round(((Number(loan.remainingDebt || loan.totalDebt)) + amortVal) * 100) / 100,
            amortizedCapital: Math.max(0, Math.round(((Number(loan.amortizedCapital) || 0) - amortVal) * 100) / 100)
          };
          await loanContractRepository.update(loan.id, changes);
        }
        const tl = await timelineRepository.getById(loanTimelineId);
        if (tl) {
          await timelineRepository.update(tl.id, {
            remainingDebt: Math.round(((Number(tl.remainingDebt || tl.totalDebt)) + amortVal) * 100) / 100,
            amortizedCapital: Math.max(0, Math.round(((Number(tl.amortizedCapital) || 0) - amortVal) * 100) / 100)
          });
        }
      }
    } catch (e) {
      console.error('Error rolling back loan remaining debt:', e);
    }
  }

  async payUpTo({ timelineId, date, installmentNumber, status = EventStatus.PAID }) {
    if (!timelineId) {
      throw new Error('timelineId is required');
    }
    return eventRepository.payUpTo({ timelineId, date, installmentNumber, status });
  }
}

export const financialEventService = new FinancialEventService();
