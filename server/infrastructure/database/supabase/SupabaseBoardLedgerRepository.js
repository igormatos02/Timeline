import { supabase } from './supabaseClient.js';
import { financialEventRepository } from './SupabaseFinancialEventRepository.js';
import { reminderRepository } from './SupabaseReminderRepository.js';

// Postgres / PostgREST codes of a function that does not exist (migration 0021 not applied, or rolled back)
const MISSING_FUNCTION = new Set(['PGRST202', '42883']);
const RETRY_MS = 5 * 60 * 1000;

/**
 * Infrastructure Adapter: SupabaseBoardLedgerRepository
 * Everything stored about one timeboard in a single call (function board_ledger_rows, migration 0021).
 */
export class SupabaseBoardLedgerRepository {
  constructor() {
    this._missingUntil = 0;
  }

  /**
   * { events, reminders, statuses, notes } of the timeboard, or null when the function is not in the database (the
   * caller then uses the separate reads). Any other failure is thrown: an empty answer would show paid months as open.
   */
  async read(timeboardId) {
    if (!timeboardId || Date.now() < this._missingUntil) return null;
    const { data, error } = await supabase.rpc('board_ledger_rows', { p_timeboard_id: String(timeboardId) });
    if (error) {
      if (!MISSING_FUNCTION.has(error.code)) throw new Error(`Supabase board_ledger_rows: ${error.message}`);
      console.warn('board_ledger_rows is not installed (migration 0021): using the separate reads');
      this._missingUntil = Date.now() + RETRY_MS;
      return null;
    }
    return {
      events: (data?.events || []).map((row) => financialEventRepository._toEntity(row)),
      reminders: (data?.reminders || []).map((row) => reminderRepository._toEntity(row)),
      statuses: data?.statuses || [],
      notes: data?.notes || []
    };
  }
}

export const boardLedgerRepository = new SupabaseBoardLedgerRepository();
