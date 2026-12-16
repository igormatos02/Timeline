import { useMemo } from 'react';
import { currentLedgerRows } from '../../../shared/finance/ledgerTotals.js';

/**
 * Ledger sums of the active board with the changes made on screen since they were read.
 * - ledger: { timeboardId, rows, events } — rows from the server and the events read together with them
 */
export function useBoardLedger({ ledger, rawEvents, timelines, timeboardId }) {
  return useMemo(() => {
    if (!ledger?.rows || ledger.timeboardId !== timeboardId) return null;
    const timelineTypes = new Map((timelines || []).map((tl) => [String(tl.id), tl.type]));
    return currentLedgerRows(ledger, rawEvents, timelineTypes);
  }, [ledger, rawEvents, timelines, timeboardId]);
}
