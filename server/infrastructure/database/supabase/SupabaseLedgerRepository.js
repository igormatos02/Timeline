import { supabase } from './supabaseClient.js';

// Table or function that does not exist (migration 0022 not applied, or rolled back)
const MISSING = new Set(['PGRST202', 'PGRST205', '42P01', '42883']);
const RETRY_MS = 5 * 60 * 1000;
const PAGE = 1000; // the API answers at most this many rows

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

  async _all(query) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await query().range(from, from + PAGE - 1);
      if (error) throw Object.assign(new Error(`Supabase ledger: ${error.message}`), { code: error.code });
      rows.push(...data);
      if (data.length < PAGE) return rows;
    }
  }

  /** Every entry of a timeboard: [{ event_id, occurrence_date, paid_on, kind, amount, is_external, pocket_id, target_pocket_id }]. */
  async entriesOfBoard(timeboardId) {
    return this._all(() => supabase.from('ledger_entries').select('event_id, occurrence_date, paid_on, kind, amount, is_external, pocket_id, target_pocket_id')
      .eq('timeboard_id', String(timeboardId)).order('event_id').order('occurrence_date'));
  }

  /** Ids of the series with automatic movements; none while the ledger is not installed. */
  async automaticSeries() {
    await this.pending(1);
    if (Date.now() < this._missingUntil) return [];
    const rows = await this._all(() => supabase.from('financial_events').select('id, event_id').eq('automatic', true).order('id'));
    return [...new Set(rows.map((row) => String(row.event_id)))];
  }

  /** Puts a series on the list, at the end. */
  async mark(eventId) {
    const { error } = await supabase.rpc('ledger_mark', { p_event_id: String(eventId) });
    if (error) throw new Error(`Supabase ledger_mark: ${error.message}`);
  }
}

export const ledgerRepository = new SupabaseLedgerRepository();
