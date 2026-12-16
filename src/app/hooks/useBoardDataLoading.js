import React, { useEffect, useState } from 'react';
import { MAX_FUTURE_YEARS } from '../../../shared/finance/futureHorizon.js';
import { loadWantedBoard } from '../loadBoard.js';
import { TimelineType } from '../../enums/index.js';

// Extracted from App.jsx (App).
export function useBoardDataLoading({
  activeFinancialTab,
  activeTimeboardId,
  activeTimelineId,
  futureHorizonYears,
  setActiveFinancialTab,
  setActiveTimelineId,
  setFutureHorizonYears,
  setRawEvents,
  setTimelines,
  timelines
}) {
  const [isLoadingSystem, setIsLoadingSystem] = useState(true);
  // The last answer of the board failed or came without the events: what is on screen may be incomplete
  const [hasLoadFailed, setHasLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // Ledger sums and the events read together with them (useBoardLedger)
  const [ledger, setLedger] = useState(null);
  // Years ahead that are in memory (null = nothing loaded yet)
  const [loadedFutureYears, setLoadedFutureYears] = useState(null);
  // Month focused by the last opened modal (the timeline scrolls back to it after saving)
  const focusedMonthRef = React.useRef(null);
  const scrollYBeforeModalRef = React.useRef(0);

  const timelinesRef = React.useRef(timelines);
  React.useEffect(() => {
    timelinesRef.current = timelines;
  }, [timelines]);

  // What is asked for now: an answer for another board, or with less future than asked meanwhile, is not used
  const wantedRef = React.useRef({});
  wantedRef.current = { timeboardId: activeTimeboardId, futureYears: futureHorizonYears };
  const loadWanted = React.useCallback((timeboardId) => loadWantedBoard(timeboardId, () => wantedRef.current), []);

  // Events and ledger always together, in the same tick
  const applyEvents = React.useCallback((timeboardId, { events, ledgerRows, futureYears }) => {
    setHasLoadFailed(!events);
    if (!events) return;
    setRawEvents(events);
    setLedger({ timeboardId, rows: ledgerRows, events });
    setLoadedFutureYears(futureYears);
  }, [setRawEvents]);

  const fetchEventsForVisiblePeriod = React.useCallback(async () => {
    if (!activeTimeboardId) return false;
    try {
      const board = await loadWanted(activeTimeboardId);
      if (board) applyEvents(activeTimeboardId, board);
      return !board || Boolean(board.events);
    } catch (e) {
      console.error('Error fetching events for period:', e);
      setHasLoadFailed(true);
      return false;
    }
  }, [activeTimeboardId, applyEvents, loadWanted]);

  // Fetch todas as timelines e os eventos de todo o horizonte ao carregar o Timeboard
  useEffect(() => {
    if (!activeTimeboardId) return;
    let isMounted = true;
    setIsLoadingSystem(true);
    setHasLoadFailed(false);

    (async () => {
      try {
        const board = await loadWanted(activeTimeboardId);
        if (!isMounted || !board) return;

        applyEvents(activeTimeboardId, board);
        const data = board.timelines;
        if (data) {
          setTimelines(data);
          if (data.length > 0) {
            const balanceTl = data.find((tl) => tl.type === TimelineType.BALANCE);
            const defaultTl = balanceTl || data[0];

            // Check if current active timeline or financial tab belongs to the loaded dataset
            const targetTl = data.find((tl) => tl.id === activeFinancialTab || tl.id === activeTimelineId) || defaultTl;

            setActiveTimelineId(targetTl.id);
            setActiveFinancialTab(targetTl.id);
          }
        }
      } catch (err) {
        console.error('Error fetching timelines for timeboard:', err.message);
        if (isMounted) setHasLoadFailed(true);
      } finally {
        if (isMounted) {
          setIsLoadingSystem(false);
        }
      }
    })();

    return () => { isMounted = false; };
  }, [activeTimeboardId, loadAttempt]);

  const retryLoad = React.useCallback(() => setLoadAttempt((attempt) => attempt + 1), []);

  const refreshTimelines = React.useCallback(async () => {
    try {
      // Applied in the same tick, so the board is recomputed once instead of once per answer
      const board = await loadWanted(activeTimeboardId);
      if (!board) return undefined;
      if (board.timelines) setTimelines(board.timelines);
      applyEvents(activeTimeboardId, board);
      return board.timelines;
    } catch (e) {
      console.error('Error refreshing timelines:', e);
      setHasLoadFailed(true);
    }
  }, [activeTimeboardId, applyEvents, loadWanted, setTimelines]);

  // More future asked for: loaded once (the past always comes whole). When it fails, it can be asked for again
  useEffect(() => {
    if (!activeTimeboardId || loadedFutureYears === null || futureHorizonYears <= loadedFutureYears) return;
    fetchEventsForVisiblePeriod().then((isLoaded) => {
      if (!isLoaded) setFutureHorizonYears(loadedFutureYears);
    });
  }, [futureHorizonYears]);

  const handleLoadMoreFuture = React.useCallback(
    () => setFutureHorizonYears((years) => Math.min(years + 1, MAX_FUTURE_YEARS)),
    [setFutureHorizonYears]
  );
  const loadAllFuture = React.useCallback(() => setFutureHorizonYears(MAX_FUTURE_YEARS), [setFutureHorizonYears]);

  return {
    fetchEventsForVisiblePeriod,
    focusedMonthRef,
    handleLoadMoreFuture,
    hasLoadFailed,
    isLoadingSystem,
    ledger,
    loadAllFuture,
    loadedFutureYears,
    refreshTimelines,
    retryLoad,
    scrollYBeforeModalRef
  };
}
