import React, { useCallback } from 'react';
import { format } from 'date-fns';
import { buildCorrectionDraft, isLockableMovement, isLockedMovement } from '../../../shared/finance/corrections.js';
import { occurrenceFields, reachesOccurrence, seriesUpdateScope } from '../../../shared/finance/seriesEdits.js';
import { buildDuplicateDraft } from '../../../shared/finance/duplicates.js';
import { AmortizationEventCategory, EventDeletionMode, EventRecurrence, EventStatus, EventType, EventUpdateMode, FINANCIAL_ADVANCE_PAYMENT_TYPES, FollowupStatus, TimelineType, isAccountOutflowEvent, isCancelledStatus, isPocketTransferEvent, isPositiveStatus, normalizePeriodicity, normalizeRecurrence, StatusChangeReason } from '../../enums/index.js';
import * as api from '../../services/api';
import { generateUUID } from '../../utils/uuid.js';
import { effectiveStatusFor } from '../../../shared/finance/statusRules.js';
import { isLoanInstallment } from '../../utils/loanCalculations';

// Extracted from App.jsx (App).
export function useEventCrudActions({
  focusedMonthRef,
  activeTimeboardId,
  activeTimeboardTimelines,
  activeTimeline,
  deletingEvent,
  editingEvent,
  fetchEventsForVisiblePeriod,
  handleOpenAmortizationModal,
  handleOpenWithdrawalModal,
  refreshTimelines,
  scrollYBeforeModalRef,
  setDeletingEvent,
  setEditingEvent,
  setEventModalDefaultNature,
  setIsEventModalOpen,
  setRawEvents,
  setSelectedDateForNewEvent,
  setTimelines,
  showToast,
  t,
  timelines
}) {

  const handleOpenCreateEvent = useCallback((dateStr = format(new Date(), 'yyyy-MM-dd'), nature = 'income', presetData = null) => {
    focusedMonthRef.current = dateStr ? dateStr.substring(0, 7) : null;
    scrollYBeforeModalRef.current = window.scrollY;
    setEditingEvent(presetData);
    setSelectedDateForNewEvent(dateStr);
    setEventModalDefaultNature(nature);
    setIsEventModalOpen(true);
  }, []);

  const handleOpenEditEvent = useCallback((eventObj) => {
    focusedMonthRef.current = eventObj?.date ? eventObj.date.substring(0, 7) : null;
    scrollYBeforeModalRef.current = window.scrollY;

    // Effective movements are locked (only cancelled or corrected) and cancelled ones cannot be edited
    const isFinancialLocked = Boolean(eventObj) && (
      isLockedMovement(eventObj) ||
      (isLockableMovement(eventObj) && isCancelledStatus(eventObj.status))
    );
    if (isFinancialLocked) {
      showToast(t('timeline.cannotEditLockedEvent'), 'warning');
      return;
    }

    if (
      eventObj?.eventType === EventType.AMORTIZATION ||
      eventObj?.category === AmortizationEventCategory.REDUCE_TERM ||
      eventObj?.category === AmortizationEventCategory.REDUCE_INSTALLMENT ||
      eventObj?.isAmortization
    ) {
      handleOpenAmortizationModal(eventObj.date, eventObj);
      return;
    }
    if (eventObj?.eventType === EventType.WITHDRAWAL || eventObj?.isWithdrawal || isAccountOutflowEvent(eventObj) || isPocketTransferEvent(eventObj)) {
      handleOpenWithdrawalModal(eventObj.date, eventObj.pocketId || eventObj.pocket_id, eventObj);
      return;
    }
    setEditingEvent(eventObj);
    const nature = eventObj?.isExpense ? 'expense' : eventObj?.isInvestment ? 'investment' : 'income';
    setEventModalDefaultNature(nature);
    setIsEventModalOpen(true);
  }, [handleOpenAmortizationModal, handleOpenWithdrawalModal]);

  // "Duplicate" a one-time movement: the form opens as a new movement, pre-filled, in the next month
  const handleDuplicateEvent = useCallback((eventObj) => {
    if (!eventObj?.date) return;
    focusedMonthRef.current = eventObj.date.substring(0, 7);
    scrollYBeforeModalRef.current = window.scrollY;
    const draft = buildDuplicateDraft(eventObj);
    if (eventObj.eventType === EventType.WITHDRAWAL || isAccountOutflowEvent(eventObj) || isPocketTransferEvent(eventObj)) {
      handleOpenWithdrawalModal(draft.date, draft.pocketId || null, draft);
      // The page stays on the month of the original
      focusedMonthRef.current = eventObj.date.substring(0, 7);
      return;
    }
    setEditingEvent(draft);
    setSelectedDateForNewEvent(draft.date);
    setEventModalDefaultNature(eventObj.eventType);
    setIsEventModalOpen(true);
  }, [handleOpenWithdrawalModal]);

  // "Correct" an effective movement: opens the matching form pre-filled with its data ; the
  // movement itself is changed when the form is saved (see handleSaveEvent)
  const handleCorrectEvent = useCallback((eventObj) => {
    if (!eventObj) return;
    focusedMonthRef.current = eventObj.date ? eventObj.date.substring(0, 7) : null;
    scrollYBeforeModalRef.current = window.scrollY;
    const draft = buildCorrectionDraft(eventObj);
    if (eventObj.eventType === EventType.WITHDRAWAL || eventObj.isWithdrawal || isAccountOutflowEvent(eventObj) || isPocketTransferEvent(eventObj)) {
      handleOpenWithdrawalModal(eventObj.date, eventObj.pocketId || eventObj.pocket_id || null, draft);
      return;
    }
    setEditingEvent(draft);
    setEventModalDefaultNature(eventObj.isExpense ? 'expense' : eventObj.isInvestment ? 'investment' : 'income');
    setIsEventModalOpen(true);
  }, [handleOpenWithdrawalModal]);

  const sanitizeFutureEventStatus = (event) => {
    if (!event || !event.date) return event;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const isFutureEvent = event.date > todayStr;
    if (!isFutureEvent) return event;
    // Income, expense and investment events can be paid / received in advance
    if (FINANCIAL_ADVANCE_PAYMENT_TYPES.includes(event.eventType) || Boolean(event.isWithdrawal)) return event;

    const isPositive = isPositiveStatus(event.status) || event.status === FollowupStatus.FINISHED || Boolean(event.isCompleted);
    if (isPositive) {
      let pendingStatus = EventStatus.PENDING;
      const evType = event.eventType;
      const tlType = event.timelineType || event.timeline_type;
      if (evType === EventType.INVESTMENT) pendingStatus = EventStatus.PLANNED;
      else if (evType === EventType.REMINDER || tlType === TimelineType.REMINDER || evType === EventType.REGISTER || tlType === TimelineType.DIARY) pendingStatus = EventStatus.OPEN;
      else if (evType === EventType.FOLLOWUP || tlType === TimelineType.FOLLOWUP) pendingStatus = FollowupStatus.IN_PROGRESS;

      return {
        ...event,
        status: pendingStatus,
        isCompleted: false,
        completedAtTime: null
      };
    }
    return event;
  };

  // editTarget: the event being edited (the event modal's one by default; the account outflow modal passes its own)
  const handleSaveEvent = (rawEventData, editTarget = editingEvent) => {
    // "Correct": the movement already done is changed in place, with the reason (recorded in the audit log)
    const { correctionOf, correctionReason, ...formData } = rawEventData || {};
    const eventData = sanitizeFutureEventStatus(formData);
    const savedScrollPos = scrollYBeforeModalRef.current || window.scrollY;

    // 1. Determinar se o evento pertence a um contrato específico (empréstimo) ou é dinâmico do Timeboard
    let targetTimelineId = eventData.timelineId || eventData.timelineOriginId || null;
    // Se não for um ID de timeline real de empréstimo, fica null (movimento geral do Timeboard)
    const isRealTimeline = activeTimeboardTimelines.some((tl) => tl.id === targetTimelineId);
    if (!isRealTimeline) {
      targetTimelineId = null;
    }

    const saveAsync = async () => {
      try {
        if (correctionOf?.id) {
          await api.correctEvent(correctionOf.id, { date: correctionOf.date, reason: correctionReason, updates: formData });
          showToast(t('toast.eventCorrectedSuccess'), 'success');
          await refreshTimelines();
        } else if (editTarget && editTarget.id) {
          const updated = {
            ...editTarget,
            ...eventData,
            timeboardId: activeTimeboardId,
            timelineId: targetTimelineId,
            timelineOriginId: targetTimelineId,
            eventId: editTarget.eventId || editTarget.seriesId
          };
          // Optimistic: the card changes at once; the refresh brings the server's version (and the series)
          let previousEvents = null;
          setRawEvents((prev) => {
            previousEvents = prev;
            return prev.map((ev) => (String(ev.id) === String(editTarget.id) ? { ...ev, ...updated } : ev));
          });
          try {
            await api.updateEvent(editTarget.id, updated);
          } catch (err) {
            if (previousEvents) setRawEvents(previousEvents);
            throw err;
          }
          showToast(t('toast.eventUpdatedSuccess'), 'success');
          await refreshTimelines();
        } else {
          const normRec = normalizeRecurrence(eventData);
          const isRecurring = normRec === EventRecurrence.RECURRING || normRec === EventRecurrence.LIMITED;
          const newEvent = {
            ...eventData,
            id: generateUUID(),
            timeboardId: activeTimeboardId,
            timelineId: targetTimelineId,
            timelineOriginId: targetTimelineId,
            eventId: isRecurring ? generateUUID() : null,
            version: 0,
            recurrence: normRec,
            periodicity: normalizePeriodicity(eventData.periodicity || eventData.aggregation),
            isRecurring
          };
          // Optimistic: the card shows at once (a recurring series gets its other occurrences with the refresh)
          setRawEvents((prev) => [...prev, newEvent]);
          try {
            await api.createEvent(newEvent);
          } catch (err) {
            setRawEvents((prev) => prev.filter((ev) => String(ev.id) !== String(newEvent.id)));
            throw err;
          }
          showToast(t('toast.eventCreatedSuccess'), 'success');
          await refreshTimelines();
        }

        const monthKey = eventData.date ? eventData.date.substring(0, 7) : focusedMonthRef.current;
        const currentMonthKey = format(new Date(), 'yyyy-MM');
        const scrollToMonthNode = () => {
          if (monthKey) {
            const targetNode = document.querySelector(`[data-month-key="${monthKey}"]`) || (monthKey === currentMonthKey ? document.getElementById('timeline-node-today') : null);
            if (targetNode) {
              const navbar = document.querySelector('.app-header') || document.querySelector('header');
              const stickyDock = document.querySelector('.sticky-header-dock');
              const navHeight = navbar ? navbar.offsetHeight : 68;
              const dockHeight = stickyDock ? stickyDock.offsetHeight : 80;
              const totalStickyOffset = navHeight + 24 + dockHeight + 14;
              const elementDocTop = targetNode.getBoundingClientRect().top + window.pageYOffset;
              const targetY = elementDocTop - totalStickyOffset;
              window.scrollTo({ top: Math.max(0, targetY), behavior: 'instant' });
              return;
            }
          }
          if (typeof savedScrollPos === 'number' && savedScrollPos >= 0) {
            window.scrollTo({ top: savedScrollPos, left: 0, behavior: 'instant' });
          }
        };

        requestAnimationFrame(() => {
          scrollToMonthNode();
          setTimeout(scrollToMonthNode, 40);
        });
      } catch (err) {
        console.error('Error saving event:', err);
        showToast((err.key && t(err.key, err.params)) || err.message || t('toast.eventSaveError'), 'error');
      }
    };

    saveAsync();
  };

  // `successMessage`: shown once the server has saved the change (the screen already shows it before)
  const handleUpdateEventDirect = useCallback(async (rawUpdatedEvent, { successMessage = '' } = {}) => {
    if (!rawUpdatedEvent || !rawUpdatedEvent.id) return;

    // Shared notices are shown inside another timeline: restore their own timeline before saving
    let updatedEvent = rawUpdatedEvent;
    if (rawUpdatedEvent.isSharedNotice) {
      const { isSharedNotice: _isSharedNotice, noticeTimelineId, timelineOriginColor: _originColor, timelineColor: _color, ...rest } = rawUpdatedEvent;
      updatedEvent = { ...rest, timelineId: noticeTimelineId, timelineOriginId: noticeTimelineId, timeline_id: noticeTimelineId };
    }

    const targetSeriesId = updatedEvent.seriesId || updatedEvent.eventId;
    const isAutoChange = updatedEvent.updateScope === EventUpdateMode.ALL_SERIES;
    const scope = seriesUpdateScope({
      date: updatedEvent.date, today: format(new Date(), 'yyyy-MM-dd'), requested: updatedEvent.updateScope
    });

    const resolveMatchingEvent = (ev) => {
      if (ev.id === updatedEvent.id) {
        return { ...ev, ...updatedEvent };
      }

      // Exigir estritamente que pertencem à mesma timeline e partilham seriesId/eventId
      const isSameSeries = targetSeriesId && ev.timelineId === updatedEvent.timelineId && (
        ev.seriesId === targetSeriesId ||
        ev.eventId === targetSeriesId
      );

      if (isSameSeries) {
        if (isAutoChange) {
          const nextAuto = Boolean(updatedEvent.automatic);
          let newStatus = ev.status;
          let newIsCompleted = Boolean(ev.isCompleted);

          const isNotCancelledOrDeleted = ev.status !== EventStatus.CANCELLED && ev.status !== EventStatus.DELETED;
          const todayStr = format(new Date(), 'yyyy-MM-dd');
          if (nextAuto && ev.date && ev.date <= todayStr && isNotCancelledOrDeleted) {
            // Shared status words (shared/finance/statusRules.js)
            newStatus = effectiveStatusFor(ev);
            newIsCompleted = true;
          }

          return {
            ...ev,
            automatic: nextAuto,
            isAutomatic: nextAuto,
            status: newStatus,
            isCompleted: newIsCompleted
          };
        }

        // Per-occurrence data (comments, payment date, receipt number) belongs to the edited month only
        const {
          date: _d,
          id: _i,
          monthNotes: _monthNotes,
          receiptDate: _receiptDate,
          contYear: _contYear,
          cont_year: _contYearSnake,
          ...restProps
        } = updatedEvent;
        // Same rule as the server (shared/finance/seriesEdits.js): only the name reaches every month
        const named = { ...ev, name: updatedEvent.name ?? ev.name, title: updatedEvent.title ?? ev.title };
        return reachesOccurrence({ edited: updatedEvent, other: ev, scope }) ? { ...named, ...occurrenceFields(restProps) } : named;
      }

      return ev;
    };

    // 1. Optimistic update local state preserving specific dates of other monthly instances
    setRawEvents((prev) => prev.map(resolveMatchingEvent));

    setTimelines((prev) =>
      prev.map((tl) => ({
        ...tl,
        events: (tl.events || []).map(resolveMatchingEvent)
      }))
    );

    try {
      await api.updateEvent(updatedEvent.id, {
        ...updatedEvent,
        updateScope: updatedEvent.updateScope || scope
      });
      await refreshTimelines();
      if (successMessage) showToast(successMessage, 'success');
    } catch (err) {
      // The optimistic change was not saved: reload the real state from the server and tell the user
      console.error('Error updating event directly:', err);
      showToast(t('common.updateFailed', { message: err?.message || '' }), 'error');
      await fetchEventsForVisiblePeriod();
    }
  }, [refreshTimelines, showToast, t, fetchEventsForVisiblePeriod]);

  // Updates an event in the local state only (the change was already saved elsewhere), so cards re-render at once
  const handlePatchEventLocal = useCallback((eventId, patch) => {
    if (!eventId || !patch) return;
    const applyPatch = (ev) => (ev && ev.id === eventId ? { ...ev, ...patch } : ev);
    setRawEvents((prev) => prev.map(applyPatch));
    setTimelines((prev) => prev.map((tl) => (tl.events ? { ...tl, events: tl.events.map(applyPatch) } : tl)));
  }, []);

  // A cancelled movement is pending again (recorded in the audit log)
  const handleReactivateEvent = useCallback(async (eventObj) => {
    if (!eventObj?.id) return;
    try {
      await api.setEventStatus(eventObj.id, {
        date: eventObj.date, status: EventStatus.PENDING, timeboardId: activeTimeboardId, reason: StatusChangeReason.REACTIVATE
      });
      showToast(t('toast.eventReactivated'), 'success');
      await refreshTimelines();
    } catch (err) {
      showToast(err?.message || t('toast.eventSaveError'), 'error');
    }
  }, [activeTimeboardId, refreshTimelines, showToast, t]);

  const handleRequestDeleteEvent = useCallback((eventOrId) => {
    scrollYBeforeModalRef.current = window.scrollY;
    if (!eventOrId) return;
    let targetObj = eventOrId;
    if (typeof eventOrId !== 'object' || !eventOrId.id) {
      targetObj = (activeTimeline?.events || []).find((ev) => ev.id === eventOrId);
    }
    if (targetObj && isLoanInstallment(targetObj)) {
      showToast(t('toast.loanInstallmentDeleteBlocked'), 'warning');
      return;
    }
    if (targetObj && targetObj.id) {
      setDeletingEvent(targetObj);
    }
  }, [activeTimeline]);

  const handleConfirmDeleteEvent = (eventId, deleteScope = EventDeletionMode.EVERYTHING, { reason = '' } = {}) => {
    let targetEvent = deletingEvent && (deletingEvent.id === eventId || String(deletingEvent.id) === String(eventId)) ? deletingEvent : null;
    if (!targetEvent) {
      timelines.forEach((tl) => {
        const found = (tl.events || []).find((ev) => String(ev.id) === String(eventId));
        if (found) targetEvent = found;
      });
    }

    if (!targetEvent && activeTimeline) {
      targetEvent = (activeTimeline.events || []).find((ev) => String(ev.id) === String(eventId));
    }
    if (!targetEvent) {
      targetEvent = { id: eventId };
    }

    const deleteAsync = async () => {
      try {
        const mode = typeof deleteScope === 'string' ? deleteScope : (deleteScope ? EventDeletionMode.EVERYTHING : EventDeletionMode.ONLY_THIS);
        // Optimistic: the card (and the occurrences of the series the mode covers) leave at once
        const seriesId = targetEvent.eventId || targetEvent.seriesId || null;
        const isRemoved = (ev) => {
          if (String(ev.id) === String(eventId)) return true;
          if (!seriesId || mode === EventDeletionMode.ONLY_THIS) return false;
          const inSeries = String(ev.eventId || ev.seriesId || '') === String(seriesId);
          if (!inSeries) return false;
          return mode === EventDeletionMode.EVERYTHING || (Boolean(ev.date) && Boolean(targetEvent.date) && ev.date >= targetEvent.date);
        };
        let previousEvents = null;
        setRawEvents((prev) => {
          previousEvents = prev;
          return prev.filter((ev) => !isRemoved(ev));
        });
        try {
          await api.deleteEvent(eventId, {
            deletionMode: mode,
            deleteScope: mode,
            eventId: seriesId,
            date: targetEvent.date,
            reason
          });
        } catch (err) {
          if (previousEvents) setRawEvents(previousEvents);
          throw err;
        }
        const monthKey = targetEvent?.date ? targetEvent.date.substring(0, 7) : focusedMonthRef.current;
        const currentMonthKey = format(new Date(), 'yyyy-MM');
        const savedScrollPos = scrollYBeforeModalRef.current || window.scrollY;
        showToast(t('toast.eventDeletedSuccess'), 'success');
        await refreshTimelines();

        const scrollToMonthNode = () => {
          if (monthKey) {
            const targetNode = document.querySelector(`[data-month-key="${monthKey}"]`) || (monthKey === currentMonthKey ? document.getElementById('timeline-node-today') : null);
            if (targetNode) {
              const navbar = document.querySelector('.app-header') || document.querySelector('header');
              const stickyDock = document.querySelector('.sticky-header-dock');
              const navHeight = navbar ? navbar.offsetHeight : 68;
              const dockHeight = stickyDock ? stickyDock.offsetHeight : 80;
              const totalStickyOffset = navHeight + 24 + dockHeight + 14;
              const elementDocTop = targetNode.getBoundingClientRect().top + window.pageYOffset;
              const targetY = elementDocTop - totalStickyOffset;
              window.scrollTo({ top: Math.max(0, targetY), behavior: 'instant' });
              return;
            }
          }
          if (typeof savedScrollPos === 'number' && savedScrollPos >= 0) {
            window.scrollTo({ top: savedScrollPos, left: 0, behavior: 'instant' });
          }
        };

        requestAnimationFrame(() => {
          scrollToMonthNode();
          setTimeout(scrollToMonthNode, 40);
        });
      } catch (err) {
        console.error('Error deleting event:', err);
        showToast(err?.message || t('toast.eventDeleteError'), 'error');
      }
    };

    deleteAsync();
    setDeletingEvent(null);
  };

  return {
    handleConfirmDeleteEvent,
    handleCorrectEvent,
    handleDuplicateEvent,
    handleReactivateEvent,
    handleOpenCreateEvent,
    handleOpenEditEvent,
    handlePatchEventLocal,
    handleRequestDeleteEvent,
    handleSaveEvent,
    handleUpdateEventDirect
  };
}
