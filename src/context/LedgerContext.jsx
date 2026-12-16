import React, { createContext, useContext } from 'react';

// Sums of the ledger for the active board (shared/finance/ledgerTotals.js); null = calculate from the movements
const LedgerContext = createContext(null);

export function LedgerProvider({ rows = null, children }) {
  return <LedgerContext.Provider value={rows}>{children}</LedgerContext.Provider>;
}

/** The ledger covers the whole board: pass `isWholeBoard` false when the screen only shows part of it. */
export function useLedgerRows(isWholeBoard = true) {
  const rows = useContext(LedgerContext);
  return isWholeBoard ? rows : null;
}
