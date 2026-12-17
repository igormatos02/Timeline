import { eventRepository } from '../../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { boardLedgerRepository } from '../../../infrastructure/database/supabase/SupabaseBoardLedgerRepository.js';
import { financialEventNoteRepository } from '../../../infrastructure/database/supabase/SupabaseFinancialEventNoteRepository.js';
import { loanContractRepository } from '../../../infrastructure/database/supabase/SupabaseLoanContractRepository.js';
import { timelineRepository } from '../../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { todoRepository } from '../../../infrastructure/database/supabase/SupabaseTodoRepository.js';
import { diaryRepository } from '../../../infrastructure/database/supabase/SupabaseDiaryRepository.js';
import { followupRepository } from '../../../infrastructure/database/supabase/SupabaseFollowupRepository.js';
import { followupService } from '../FollowupService.js';
import { projectEvents } from '../../../domain/services/ProjectionEngine.js';
import { EventType, TimelineType, EventStatus, FollowupStatus, EventPriority, EventRecurrence, DiaryPublishStatus, LoanEventCategory, isPositiveStatus } from '../../../../shared/enums/index.js';
import { toMonthNote } from './eventServiceHelpers.js';

/**
 * Part of FinancialEventService. Reading the events of a timeboard: the projected occurrences with their status,
 * receipt and comments, and single events. Its methods join that class.
 */
export class EventQueries {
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

  // GET /timelines (metrics) and GET /events ask for the same timeboard at the same time after every change:
  // while one computation of a timeboard is running, the other request shares it instead of starting another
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
}
