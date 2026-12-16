import { supabase } from './supabaseClient.js';

// Table or function that does not exist (migration 0022 not applied, or rolled back)
const MISSING = new Set(['PGRST202', 'PGRST205', '42P01', '42883']);
const RETRY_MS = 5 * 60 * 1000;

/**
 * Infrastructure Adapter: SupabaseLedgerRepository
 * The ledger of movements already done and the list of series still to be written in it (migration 0022).
 */
export class SupabaseLedgerRepository {
  constructor() {
    this._missingUntil = 0;
  }

  /** Series waiting to be written, the oldest first: [{ event_id, version }]. Empty while the ledger is not installed. */
  async pending(limit) {
    if (Date.now() < this._missingUntil) return [];
    const { data, error } = await supabase.from('ledger_pending').select('event_id, version').order('marked_at', { ascending: true }).limit(limit);
    if (error) {
      if (!MISSING.has(error.code)) throw new Error(`Supabase ledger_pending: ${error.message}`);
      this._missingUntil = Date.now() + RETRY_MS;
      return [];
    }
    return data || [];
  }

  /** Writes the entries of a series and takes it off the list. False when it changed meanwhile (it stays there). */
  async apply(eventId, version, entries) {
    const { data, error } = await supabase.rpc('ledger_apply', { p_event_id: String(eventId), p_version: version, p_entries: entries });
    if (error) throw new Error(`Supabase ledger_apply: ${error.message}`);
    return Boolean(data);
  }

  /** Puts a series on the list, at the end. */
  async mark(eventId) {
    const { error } = await supabase.rpc('ledger_mark', { p_event_id: String(eventId) });
    if (error) throw new Error(`Supabase ledger_mark: ${error.message}`);
  }
}

export const ledgerRepository = new SupabaseLedgerRepository();
