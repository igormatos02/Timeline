import React, { createContext, useContext, useMemo } from 'react';
import { MAX_FUTURE_YEARS, loadedMonthsAhead } from '../../shared/finance/futureHorizon.js';

const BoardHorizonContext = createContext({ monthsAhead: Infinity, isAllFutureLoaded: true, loadAllFuture: () => {} });

/** How much of the future of the board is loaded, for the screens that look further than the months shown. */
export function BoardHorizonProvider({ loadedFutureYears, loadAllFuture, children }) {
  const value = useMemo(() => ({
    monthsAhead: loadedMonthsAhead(loadedFutureYears || 1),
    isAllFutureLoaded: loadedFutureYears >= MAX_FUTURE_YEARS,
    loadAllFuture
  }), [loadedFutureYears, loadAllFuture]);
  return <BoardHorizonContext.Provider value={value}>{children}</BoardHorizonContext.Provider>;
}

/** { monthsAhead, isAllFutureLoaded, loadAllFuture } */
export const useBoardHorizon = () => useContext(BoardHorizonContext);
