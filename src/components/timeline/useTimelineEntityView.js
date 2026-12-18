import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, subMonths } from 'date-fns';
import {
  BalanceViewMode,
  ClearanceDocumentType,
  EntityDirection,
  EventStatus,
  HISTORY_PERIOD_MONTHS,
  HistoryPeriod,
  PersonType,
  TimelineType,
  entityDirectionToBalanceMode,
  isCancelledStatus,
  isKindInBalanceViewMode,
  isPositiveStatus,
  isWalletTimelineType
} from '../../enums/index.js';
import { classifyMovement, countsFromMonth } from '../../../shared/finance/movements.js';
import { buildClearanceHtml, buildCondoClearanceHtml, buildHistoryHtml } from '../../utils/receiptGenerator.js';

/**
 * The view of one entity (person / unit / company) filtered on the timeline: its events in this timeline and in
 * the whole board, the side shown (what it owes / has to receive), its printable history and clearance declaration.
 */
export function useTimelineEntityView({
  selectedEntityId,
  setSelectedEntityId,
  lockedEntityId,
  persons,
  timelineEntities,
  todayDate,
  todayStr,
  timeline,
  timelineEvents,
  isEventBelongingToCurrentTimeline,
  isEventMatchingEntity,
  activeTimeboard,
  currentUser,
  language,
  t,
  // Balance only: the mode chosen at the top in the person view (all / income / outflow) sets the side
  entityBalanceMode = BalanceViewMode.ALL,
  computeFromMonth,
  isEntityView,
  setGeneratingLabelKey,
  setIsGeneratingReceipt,
  setReceiptModalData
}) {
  const selectedEntity = useMemo(() => {
    if (!selectedEntityId) return null;
    const found = timelineEntities.find((ent) => String(ent.id) === String(selectedEntityId));
    if (found || !lockedEntityId) return found || null;
    // Locked (individual-role) entity without events in this timeline: resolve it from the timeboard persons
    const person = (persons || []).find((p) => String(p.id) === String(selectedEntityId));
    return person
      ? {
        id: person.id,
        name: person.personName || person.person_name || person.name || '',
        type: person.type || PersonType.PERSON,
        identification: person.obligatorIdentification || person.obligator_identification || ''
      }
      : null;
  }, [timelineEntities, selectedEntityId, lockedEntityId, persons]);

  // Movement history of the selected entity (printable from the individual header)
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const handleBuildHistoryHtml = useCallback((period) => {
    const months = HISTORY_PERIOD_MONTHS[period] || HISTORY_PERIOD_MONTHS[HistoryPeriod.LAST_6_MONTHS];
    const fromDate = format(subMonths(todayDate, months), 'yyyy-MM-dd');
    const settledStatus = timeline?.type === TimelineType.EXPENSE ? EventStatus.PAID : EventStatus.RECEIVED;

    const rows = timelineEvents
      .filter((ev) => (
        !ev.isSharedNotice &&
        isEventBelongingToCurrentTimeline(ev) &&
        ev.date && ev.date >= fromDate && ev.date <= todayStr &&
        ev.status !== EventStatus.DELETED &&
        isEventMatchingEntity(ev, selectedEntityId)
      ))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((ev) => {
        let statusKey = EventStatus.PENDING;
        if (isCancelledStatus(ev.status)) statusKey = EventStatus.CANCELLED;
        else if (isPositiveStatus(ev.status)) statusKey = ev.status;
        else if (ev.isCompleted) statusKey = settledStatus;
        else if (ev.date < todayStr) statusKey = EventStatus.OVERDUE;
        return {
          date: ev.date,
          name: ev.title || ev.name || '',
          status: statusKey,
          statusLabel: t(`status.${statusKey}`),
          amount: ev.amount
        };
      });

    return buildHistoryHtml({
      timeboard: activeTimeboard,
      currentUser,
      entityName: selectedEntity?.name || '',
      fromDate,
      toDate: todayStr,
      rows,
      language,
      t
    });
  }, [timelineEvents, isEventBelongingToCurrentTimeline, isEventMatchingEntity, selectedEntityId, selectedEntity, timeline?.type, todayStr, activeTimeboard, currentUser, language, t]);

  // On timeline switch, keep the entity filter only if the entity exists in the new timeline.
  useEffect(() => {
    if (lockedEntityId) return;
    if (selectedEntityId && !selectedEntity) {
      setSelectedEntityId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline?.id]);

  // Events of this timeline belonging to the selected entity, independent of
  // search/status/category/label filters (used by the individual header).
  // Capped at the end of the current month, like the entity list view.
  const currentMonthKey = format(todayDate, 'yyyy-MM');
  const entityEvents = useMemo(() => {
    if (!selectedEntityId) return [];
    return timelineEvents.filter((ev) => {
      if (ev.isSharedNotice) return false;
      if (!isEventBelongingToCurrentTimeline(ev)) return false;
      const evMonth = ev.date ? ev.date.substring(0, 7) : null;
      if (!countsFromMonth(ev, computeFromMonth)) return false;
      if (evMonth && evMonth > currentMonthKey) return false;
      return isEventMatchingEntity(ev, selectedEntityId);
    });
  }, [timelineEvents, selectedEntityId, computeFromMonth, currentMonthKey, isEventBelongingToCurrentTimeline, isEventMatchingEntity]);

  // Events of the selected entity in every financial timeline of the board (up to the current month): the
  // individual header shows the board total next to the timeline figure, and the clearance always uses it
  const entityBoardEvents = useMemo(() => {
    if (!selectedEntityId) return [];
    return timelineEvents.filter((ev) => {
      if (!ev || ev.isDeleted || ev.isSharedNotice || ev.isReference) return false;
      const evMonth = ev.date ? ev.date.substring(0, 7) : null;
      if (!countsFromMonth(ev, computeFromMonth)) return false;
      if (evMonth && evMonth > currentMonthKey) return false;
      return isEventMatchingEntity(ev, selectedEntityId);
    });
  }, [timelineEvents, selectedEntityId, computeFromMonth, currentMonthKey, isEventMatchingEntity]);

  const boardTimelineTypeMap = useMemo(
    () => new Map((timeline.boardTimelines || timeline.timelines || []).map((tl) => [String(tl.id), tl.type])),
    [timeline.boardTimelines, timeline.timelines]
  );

  // Sides of the filtered entity in this timeline: what it owes (income side) and what it has to receive
  // (outflow side). The side opened by default is the one with money still open, else the one with movements.
  const [chosenEntityDirection, setChosenEntityDirection] = useState(null);
  useEffect(() => {
    setChosenEntityDirection(null);
  }, [selectedEntityId]);
  const entitySides = useMemo(() => {
    const sides = {
      [EntityDirection.OWES]: { count: 0, open: 0 },
      [EntityDirection.RECEIVES]: { count: 0, open: 0 }
    };
    if (!isEntityView) return sides;
    entityEvents.forEach((ev) => {
      const kind = classifyMovement(ev, boardTimelineTypeMap).kind;
      const side = isKindInBalanceViewMode(kind, BalanceViewMode.INCOME)
        ? EntityDirection.OWES
        : isKindInBalanceViewMode(kind, BalanceViewMode.OUTFLOW) ? EntityDirection.RECEIVES : null;
      if (!side || isCancelledStatus(ev.status) || ev.status === EventStatus.DELETED) return;
      sides[side].count += 1;
      if (!isPositiveStatus(ev.status) && !ev.isCompleted) sides[side].open += Math.abs(Number(ev.amount || 0));
    });
    return sides;
  }, [isEntityView, entityEvents, boardTimelineTypeMap]);
  const autoEntityDirection = (() => {
    const owes = entitySides[EntityDirection.OWES];
    const receives = entitySides[EntityDirection.RECEIVES];
    if (owes.open > 0) return EntityDirection.OWES;
    if (receives.open > 0) return EntityDirection.RECEIVES;
    if (owes.count === 0 && receives.count > 0) return EntityDirection.RECEIVES;
    return EntityDirection.OWES;
  })();
  // In the balance the side follows the mode chosen at the top ("all": the person's main side for the header,
  // with every movement listed); the other timelines keep their own side switch
  const isBalance = timeline?.type === TimelineType.BALANCE && !lockedEntityId;
  const balanceSide = entityBalanceMode === BalanceViewMode.INCOME
    ? EntityDirection.OWES
    : entityBalanceMode === BalanceViewMode.OUTFLOW ? EntityDirection.RECEIVES : null;
  const entityDirection = isBalance
    ? (balanceSide || autoEntityDirection)
    : (chosenEntityDirection && entitySides[chosenEntityDirection]?.count > 0 ? chosenEntityDirection : autoEntityDirection);
  const hasBothEntityDirections = !isBalance && entitySides[EntityDirection.OWES].count > 0 && entitySides[EntityDirection.RECEIVES].count > 0;
  const entityDirectionMode = !isEntityView
    ? BalanceViewMode.ALL
    : (isBalance ? entityBalanceMode : entityDirectionToBalanceMode(entityDirection));

  // Events of the selected entity for the whole current calendar year (Jan - Dec),
  // used by the individual header's year progress indicator.
  const currentYearKey = format(todayDate, 'yyyy');
  const entityYearEvents = useMemo(() => {
    if (!selectedEntityId) return [];
    return timelineEvents.filter((ev) => {
      if (ev.isSharedNotice) return false;
      if (!isEventBelongingToCurrentTimeline(ev)) return false;
      if (!ev.date || !ev.date.startsWith(currentYearKey)) return false;
      if (!countsFromMonth(ev, computeFromMonth)) return false;
      return isEventMatchingEntity(ev, selectedEntityId);
    });
  }, [timelineEvents, selectedEntityId, computeFromMonth, currentYearKey, isEventBelongingToCurrentTimeline, isEventMatchingEntity]);

  // Clearance certificate: income-side timelines declare the entity owes nothing to the timeboard;
  // expense timelines declare the timeboard owes nothing to the entity.
  const handleOpenClearance = useCallback(() => {
    if (!selectedEntity) return;
    setGeneratingLabelKey('clearance.generating');
    setIsGeneratingReceipt(true);
    setTimeout(() => {
      try {
        const matchedPerson = (persons || []).find((p) => String(p.id) === String(selectedEntity.id));
        const obligationPerson = matchedPerson || {
          id: selectedEntity.id,
          name: selectedEntity.name,
          identification: selectedEntity.identification
        };
        // Declarations always cover the whole board: what the entity owes (owner) or, in the outflows mode of
        // the balance and in the expense timeline, what is owed to the entity (service provider)
        const isExpenseTimeline = timeline?.type === TimelineType.EXPENSE || entityDirectionMode === BalanceViewMode.OUTFLOW;
        const isCondoDeclaration = isExpenseTimeline || isWalletTimelineType(timeline?.type) || timeline?.type === TimelineType.INVESTMENT || timeline?.type === TimelineType.BALANCE;
        const declarationEvents = entityBoardEvents.filter((ev) => isKindInBalanceViewMode(
          classifyMovement(ev, boardTimelineTypeMap).kind,
          isExpenseTimeline ? BalanceViewMode.OUTFLOW : BalanceViewMode.INCOME
        ));
        const documentType = isExpenseTimeline ? ClearanceDocumentType.SERVICE_PROVIDER : ClearanceDocumentType.OWNER;
        let html;
        let title = t('clearance.title');
        if (isCondoDeclaration) {
          const currentYear = format(todayDate, 'yyyy');
          const settledStatus = isExpenseTimeline ? EventStatus.PAID : EventStatus.RECEIVED;
          const charges = declarationEvents
            .filter((ev) => ev.date && ev.date.startsWith(currentYear) && !isCancelledStatus(ev.status) && ev.status !== EventStatus.DELETED)
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((ev) => {
              let statusKey = EventStatus.PENDING;
              if (isPositiveStatus(ev.status)) statusKey = ev.status;
              else if (ev.isCompleted) statusKey = settledStatus;
              else if (ev.date < todayStr) statusKey = EventStatus.OVERDUE;
              return { date: ev.date, amount: ev.amount, statusLabel: t(`status.${statusKey}`) };
            });
          const serviceDescription = Array.from(new Set(
            declarationEvents.map((ev) => (ev.title || '').trim()).filter(Boolean)
          )).join(', ');
          html = buildCondoClearanceHtml({
            timeboard: activeTimeboard,
            currentUser,
            obligationPerson,
            persons,
            charges,
            documentType,
            serviceDescription,
            language,
            t
          });
          title = isExpenseTimeline ? t('clearance.providerTitle') : t('clearance.condoTitle');
        } else {
          html = buildClearanceHtml({
            timeboard: activeTimeboard,
            currentUser,
            obligationPerson,
            persons,
            timeboardIsCreditor: true,
            language,
            t
          });
        }
        setReceiptModalData({
          isOpen: true,
          htmlContent: html,
          title
        });
      } catch (err) {
        console.error('Error generating clearance HTML:', err);
      } finally {
        setIsGeneratingReceipt(false);
      }
    }, 450);
  }, [selectedEntity, entityBoardEvents, boardTimelineTypeMap, entityDirectionMode, todayStr, persons, activeTimeboard, currentUser, timeline?.type, language, t]);

  return {
    entityBoardEvents,
    entityDirection,
    entityDirectionMode,
    entityEvents,
    entityYearEvents,
    handleBuildHistoryHtml,
    handleOpenClearance,
    hasBothEntityDirections,
    isHistoryOpen,
    selectedEntity,
    setChosenEntityDirection,
    setIsHistoryOpen
  };
}
