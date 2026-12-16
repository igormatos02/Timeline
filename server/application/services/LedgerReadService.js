import { groupLedgerEntries } from '../../../shared/finance/ledgerTotals.js';
import { ledgerRepository } from '../../infrastructure/database/supabase/SupabaseLedgerRepository.js';
import { ledgerService } from './LedgerService.js';

const isEnabled = () => process.env.LEDGER_BALANCES === 'true';

/** Sums of the ledger for the balances up to today. Null = use the calculation from the movements. */
export class LedgerReadService {
  /** Per month, kind and space (see groupLedgerEntries); null when switched off, not up to date or not available. */
  async rowsOf(timeboardId) {
    if (!isEnabled() || !timeboardId) return null;
    try {
      await ledgerService.catchUp({ budgetMs: 1500 });
      const entries = await ledgerRepository.entriesOfBoard(timeboardId);
      // Asked after reading them: a change made meanwhile is on the list
      if ((await ledgerRepository.pending(1)).length > 0) return null;
      return groupLedgerEntries(entries);
    } catch (err) {
      console.warn('Ledger not read:', err.message);
      return null;
    }
  }
}

export const ledgerReadService = new LedgerReadService();
