import { useMemo } from 'react';
import { ledgerSinceStart } from '../../../shared/finance/accountingStart.js';
import { currentLedgerRows } from '../../../shared/finance/ledgerTotals.js';

/**
 * Ledger sums of the active board, since its accounting start, with the changes made on screen since they were read.
 * - ledger: { timeboardId, rows, events } — rows from the server and the events read together with them
 */
export function useBoardLedger({ ledger, rawEvents, timelines, timeboardId, timeboard }) {
  return useMemo(() => {
    if (!ledger?.rows || ledger.timeboardId !== timeboardId) return null;
    const timelineTypes = new Map((timelines || []).map((tl) => [String(tl.id), tl.type]));
    return ledgerSinceStart(currentLedgerRows(ledger, rawEvents, timelineTypes), timeboard);
  }, [ledger, rawEvents, timelines, timeboardId, timeboard]);
}
