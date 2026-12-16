import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { eventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { boardLedgerRepository } from '../../infrastructure/database/supabase/SupabaseBoardLedgerRepository.js';
import { financialEventStatusRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { loanContractRepository } from '../../infrastructure/database/supabase/SupabaseLoanContractRepository.js';
import { todoRepository } from '../../infrastructure/database/supabase/SupabaseTodoRepository.js';
import { diaryRepository } from '../../infrastructure/database/supabase/SupabaseDiaryRepository.js';
import { followupRepository } from '../../infrastructure/database/supabase/SupabaseFollowupRepository.js';
import { closedMonthService } from './ClosedMonthService.js';
import { financialEventService } from './FinancialEventService.js';
import { projectEvents } from '../../domain/services/ProjectionEngine.js';
import {
  incomeDomainService,
  expenseDomainService,
  investmentDomainService,
  loanDomainService,
  balanceDomainService
} from '../../domain/services/timelines/financial/index.js';
import { TimelineType, isWalletTimelineType, normalizeTimelineType, TimeboardType, getFixedTimelineColor } from '../../../shared/enums/index.js';
import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');

export class TimelineService {
  // Stored events and reminders of one timeboard
  async _boardRows(timeboardId) {
    const ledger = await boardLedgerRepository.read(timeboardId);
    return ledger ? [...ledger.events, ...ledger.reminders] : eventRepository.getAll({ timeboardId });
  }

  /**
   * Auxiliar privado para enriquecer timelines com métricas calculadas em memória via JS
   */
  async _enrichTimelineMetrics(timeline, referenceDate = null, preloadedEvents = null) {
    if (!timeline) return timeline;
    const normType = normalizeTimelineType(timeline.type);
    
    // Obter todos os eventos em memória projetados
    const allEvents = preloadedEvents || (await financialEventService.getAllEvents({ timeboardId: timeline.timeboardId }));

    if (normType === TimelineType.LOAN) {
      const loanEvents = allEvents.filter((ev) => ev.timelineId === timeline.id || ev.timelineOriginId === timeline.id);
      let loanContract = null;
      try {
        loanContract = await loanContractRepository.getByTimelineId(timeline.id);
      } catch (e) { }

      const metrics = loanDomainService.calculateMetrics(timeline, loanEvents, referenceDate, loanContract);
      return {
        ...timeline,
        loanContract,
        totalInstallments: Number(loanContract?.totalInstallments ?? timeline.totalInstallments ?? 0),
        originalCapital: Number(loanContract?.originalCapital ?? timeline.originalCapital ?? timeline.totalDebt ?? 0),
        tanRate: Number(loanContract?.tanRate ?? timeline.tanRate ?? 0),
        spread: Number(loanContract?.spread ?? timeline.spread ?? 0),
        dueDay: Number(loanContract?.dueDay ?? timeline.dueDay ?? 15),
        startDate: loanContract?.startDate || timeline.startDate || null,
        contractNumber: loanContract?.contractNumber || timeline.contractNumber || '',
        bankName: loanContract?.bankName || timeline.bankName || '',
        interestStampTaxRate: Number(loanContract?.installmentStampTax ?? timeline.interestStampTaxRate ?? 0),
        loanHeaderResult: metrics,
        procedureMetrics: metrics,
        metrics
      };
    } else if (normType === TimelineType.EXPENSE) {
      const expenseEvents = allEvents.filter((ev) => ev.timelineId === timeline.id || ev.timelineOriginId === timeline.id);
      const metrics = expenseDomainService.calculateMetrics(expenseEvents);
      return {
        ...timeline,
        expenseHeaderResult: metrics,
        procedureMetrics: metrics,
        metrics
      };
    } else if (isWalletTimelineType(normType)) {
      const incomeEvents = allEvents.filter((ev) => ev.timelineId === timeline.id || ev.timelineOriginId === timeline.id);
      const metrics = incomeDomainService.calculateMetrics(incomeEvents);
      return {
        ...timeline,
        incomeHeaderResult: metrics,
        procedureMetrics: metrics,
        metrics
      };
    } else if (normType === TimelineType.INVESTMENT) {
      const investmentEvents = allEvents.filter((ev) => ev.timelineId === timeline.id || ev.timelineOriginId === timeline.id);
      const metrics = investmentDomainService.calculateMetrics(investmentEvents);
      return {
        ...timeline,
        investmentHeaderResult: metrics,
        procedureMetrics: metrics,
        metrics
      };
    } else if (normType === TimelineType.BALANCE) {
      const loanTimelines = await timelineRepository.getAll((tl) => (!timeline.timeboardId || tl.timeboardId === timeline.timeboardId) && (normalizeTimelineType(tl.type) === TimelineType.LOAN));
      const balanceMetrics = balanceDomainService.calculateBalance({
        allEvents,
        loanTimelines,
        referenceDate
      });
      return {
        ...timeline,
        balanceHeaderResult: balanceMetrics,
        procedureMetrics: balanceMetrics,
        metrics: balanceMetrics
      };
    }
    return timeline;
  }

  async getAllTimelines(timeboardId, query = {}) {
    const rawTimeboardId = (typeof timeboardId === 'object' && timeboardId !== null)
      ? (timeboardId.timeboardId || timeboardId.timeboard_id || null)
      : timeboardId;
    const timelines = await timelineRepository.getAllByTimeboardId(rawTimeboardId);

    const typePriority = {
      [TimelineType.BALANCE]: 1,
      [TimelineType.INCOME]: 2,
      [TimelineType.WALLET]: 2,
      [TimelineType.EXPENSE]: 3,
      [TimelineType.INVESTMENT]: 4
    };

    const sortedTimelines = [...timelines].sort((a, b) => {
      const pA = typePriority[a.type] ?? 99;
      const pB = typePriority[b.type] ?? 99;
      if (pA !== pB) {
        return pA - pB;
      }
      return (a.name || '').localeCompare(b.name || '');
    });

    const allEvents = await financialEventService.getAllEvents({ timeboardId });

    const enrichedTimelines = await Promise.all(
      sortedTimelines.map(async (tl) => {
        const enriched = await this._enrichTimelineMetrics(tl, query.currentDate, allEvents);
        return {
          ...enriched,
          events: []
        };
      })
    );

    return enrichedTimelines;
  }

  async getTimelineById(id, query = {}) {
    const timeline = await timelineRepository.getById(id);
    if (!timeline) return null;

    const allRawEvents = await this._boardRows(timeline.timeboardId);
    const projectedEvents = projectEvents(allRawEvents, query);

    let events = [];
    let metrics = {};

    const normType = normalizeTimelineType(timeline.type);

    if (isWalletTimelineType(normType)) {
      events = incomeDomainService.filterEvents(projectedEvents, id);
      metrics = incomeDomainService.calculateMetrics(events, query.currentMonth);
    } else if (normType === TimelineType.EXPENSE) {
      events = expenseDomainService.filterEvents(projectedEvents, id);
      metrics = expenseDomainService.calculateMetrics(events, query.currentMonth);
    } else if (normType === TimelineType.INVESTMENT) {
      events = investmentDomainService.filterEvents(projectedEvents, id);
      metrics = investmentDomainService.calculateMetrics(events, query.currentMonth);
    } else if (normType === TimelineType.LOAN) {
      events = loanDomainService.filterEvents(projectedEvents, id);
    } else {
      events = projectedEvents.filter((ev) => ev.timelineId === id || ev.timelineOriginId === id);
    }

    const enriched = await this._enrichTimelineMetrics(timeline, query.currentDate);

    return {
      ...enriched,
      events,
      metrics: enriched.loanHeaderResult || enriched.expenseHeaderResult || metrics
    };
  }

  async getTimeboardBalance(timeboardId, query = {}) {
    const allTimelines = await timelineRepository.getAll((tl) => !timeboardId || tl.timeboardId === timeboardId);
    const allRawEvents = await this._boardRows(timeboardId);
    const projectedEvents = projectEvents(allRawEvents, query);

    return balanceDomainService.calculateBalance({
      allEvents: projectedEvents,
      loanTimelines: allTimelines.filter((tl) => tl.type === TimelineType.LOAN),
      currentMonthKey: query.currentMonth
    });
  }

  async createTimeline(data) {
    const type = normalizeTimelineType(data.type || TimelineType.CUSTOM);
    const timeboardId = data.timeboardId || data.timeboard_id;

    if (timeboardId) {
      const timeboard = await timeboardRepository.getById(timeboardId);
      if (timeboard && timeboard.type === TimeboardType.CONDOFLOW) {
        const allowedTypes = [TimelineType.DIARY, TimelineType.REMINDER, TimelineType.LOAN];
        if (!allowedTypes.includes(type)) {
          throw new Error(
            t('backend.validation.condoflowTimelineNotAllowed') ||
            `Condoflow timeboards only allow Diary, Reminder, and Loan timelines.`
          );
        }

        const existingTimelines = await timelineRepository.getAllByTimeboardId(timeboardId);
        const existingOfType = existingTimelines.filter(
          (tl) => normalizeTimelineType(tl.type) === type
        );

        if (type === TimelineType.DIARY || type === TimelineType.REMINDER) {
          if (existingOfType.length > 0) {
            throw new Error(
              t('backend.validation.condoflowTimelineLimit') ||
              `Condoflow timeboards allow only one ${type} timeline.`
            );
          }
        }

        if (type === TimelineType.LOAN) {
          if (existingOfType.length >= 5) {
            throw new Error(
              t('backend.validation.condoflowLoanLimit') ||
              `Condoflow timeboards allow a maximum of 5 Loan timelines.`
            );
          }
        }
      }
    }

    const singleInstanceTypes = [
      TimelineType.BALANCE,
      TimelineType.INCOME,
      TimelineType.WALLET,
      TimelineType.EXPENSE,
      TimelineType.INVESTMENT
    ];

    if (timeboardId && singleInstanceTypes.includes(type)) {
      const existingTimelines = await timelineRepository.getAllByTimeboardId(timeboardId);
      // A legacy income timeline is the wallet: both types share the same slot
      const duplicate = existingTimelines.some(
        (tl) => normalizeTimelineType(tl.type) === type ||
          (isWalletTimelineType(type) && isWalletTimelineType(tl.type))
      );
      if (duplicate) {
        throw new Error(
          t('backend.validation.timelineAlreadyExists', { type })
        );
      }
    }

    return timelineRepository.create({
      status: 'ativa',
      canDelete: true,
      isSystemDefault: false,
      ...data,
      type,
      color: getFixedTimelineColor(type) || data.color
    });
  }

  async updateTimeline(id, updates) {
    // Balance, wallet and savings keep their fixed palette: a color sent by the client is replaced by it
    const timeline = await timelineRepository.getById(id);
    const initialValue = updates.initialValue ?? updates.initial_value;
    if (initialValue !== undefined && Number(initialValue || 0) !== Number(timeline?.initialValue || 0)) {
      await closedMonthService.assertNoClosedMonths(timeline?.timeboardId);
    }
    const fixedColor = getFixedTimelineColor(updates.type || timeline?.type);
    return timelineRepository.update(id, fixedColor ? { ...updates, color: fixedColor } : updates);
  }

  async deleteTimeline(id) {
    const timeline = await timelineRepository.getById(id);
    if (!timeline) throw new Error(t('backend.validation.timelineNotFound') || 'Linha de tempo não encontrada.');
    if (timeline.isSystemDefault) {
      throw new Error(t('backend.validation.timelineSystemCannotBeDeleted') || 'Linhas de tempo do sistema não podem ser eliminadas.');
    }

    // 1. Obter todos os eventos pertencentes a esta timeline (por timelineId ou timelineOriginId)
    const allEvents = await eventRepository.getAll({ timelineId: id });
    const timelineEvents = allEvents.filter((e) =>
      String(e.timelineId) === String(id) ||
      String(e.timelineOriginId) === String(id) ||
      String(e.timeline_id) === String(id) ||
      String(e.timeline_origin_id) === String(id)
    );

    await closedMonthService.assertClearable(timeline.timeboardId, timelineEvents);

    const eventIds = new Set();
    timelineEvents.forEach((e) => {
      if (e.id) eventIds.add(String(e.id));
      if (e.eventId) eventIds.add(String(e.eventId));
      if (e.event_id) eventIds.add(String(e.event_id));
      if (e.seriesId) eventIds.add(String(e.seriesId));
    });

    const eventIdList = Array.from(eventIds);

    // 2. Excluir todos os status de eventos na tabela financial_event_status por timeline_id e por lista de event_ids
    if (financialEventStatusRepository.deleteByTimelineId) {
      await financialEventStatusRepository.deleteByTimelineId(id);
    }
    if (eventIdList.length > 0 && financialEventStatusRepository.deleteAllStatusForEvent) {
      await financialEventStatusRepository.deleteAllStatusForEvent(eventIdList);
    }

    // 3. Excluir todos os eventos financeiros associados à timeline
    if (eventRepository.deleteByTimelineId) {
      await eventRepository.deleteByTimelineId(id);
    }
    for (const ev of timelineEvents) {
      if (ev.id) {
        await eventRepository.delete(ev.id).catch(() => {});
      }
    }

    // 4. Excluir contrato de empréstimo associado à timeline (se existir)
    if (loanContractRepository.deleteByTimelineId) {
      await loanContractRepository.deleteByTimelineId(id);
    }

    // 5. Excluir tarefas To Do associadas à timeline (se existirem)
    if (todoRepository.deleteByTimelineId) {
      await todoRepository.deleteByTimelineId(id);
    }

    // Excluir registos do Diário associados à timeline (se existirem)
    await diaryRepository.deleteByTimelineId(id);

    // 6. Excluir Follow-ups associados à timeline (se existirem)
    if (followupRepository.deleteByTimelineId) {
      await followupRepository.deleteByTimelineId(id);
    }

    // 7. Excluir a timeline
    return timelineRepository.delete(id);
  }

  async resetTimeline(timelineId) {
    const timeline = await timelineRepository.getById(timelineId);
    if (!timeline) throw new Error(t('backend.validation.timelineNotFound'));

    const events = await eventRepository.getAll({ timelineId });
    await closedMonthService.assertClearable(timeline.timeboardId, events);

    // Statuses belong to the events being cleared: remove them too (by timeline and by event / series ids)
    const statusIds = [...new Set(events.flatMap((ev) => [ev.id, ev.eventId]).filter(Boolean).map(String))];
    if (statusIds.length > 0) {
      await financialEventStatusRepository.deleteAllStatusForEvent(statusIds);
    }
    await financialEventStatusRepository.deleteByTimelineId(timelineId);

    for (const ev of events) {
      await eventRepository.delete(ev.id);
    }

    if (followupRepository.deleteByTimelineId) {
      await followupRepository.deleteByTimelineId(timelineId);
    }
    return true;
  }
}

export const timelineService = new TimelineService();
