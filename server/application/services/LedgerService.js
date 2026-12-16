import { addMonths, format } from 'date-fns';
import { ledgerEntriesFor } from '../../../shared/finance/ledgerEntries.js';
import { eventRepository } from '../../infrastructure/database/supabase/SupabaseEventRepository.js';
import { financialEventStatusRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { ledgerRepository } from '../../infrastructure/database/supabase/SupabaseLedgerRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { financialEventService } from './FinancialEventService.js';

const BATCH = 20;

/**
 * Keeps the ledger (one row per movement already done) up to date. The database lists every series that changed, in the
 * same transaction as the change; this writes their entries. What is not written now stays on the list for the next time.
 */
export class LedgerService {
  constructor() {
    this._running = null;
    this._next = null;
  }

  /** After a change: waits for the ledger to have it. A failure never reaches the person: it stays on the list. */
  async settle() {
    try {
      await this.catchUp({ budgetMs: 3000 });
    } catch (err) {
      console.warn('Ledger not updated:', err.message);
    }
  }

  /** Writes the series on the list. One run at a time; stops after `budgetMs`. */
  async catchUp({ budgetMs = 5000 } = {}) {
    if (this._running) {
      // The run in progress may have read the list before this change: one more after it, shared by all who wait
      if (!this._next) {
        this._next = this._running.catch(() => {}).then(() => {
          this._next = null;
          return this.catchUp({ budgetMs });
        });
      }
      return this._next;
    }
    this._running = this._run(budgetMs).finally(() => { this._running = null; });
    return this._running;
  }

  async _run(budgetMs) {
    const stopAt = Date.now() + budgetMs;
    const timelineTypes = new Map(); // timeboard id -> Map of timeline id -> type
    const failed = new Set();
    let written = 0;
    while (Date.now() < stopAt) {
      const batch = (await ledgerRepository.pending(BATCH)).filter((item) => !failed.has(item.event_id));
      if (batch.length === 0) break;
      for (const item of batch) {
        if (Date.now() >= stopAt) break;
        try {
          if (await this._write(item, timelineTypes)) written += 1;
        } catch (err) {
          // Goes to the end of the list, so that it never holds the others back
          failed.add(item.event_id);
          console.warn(`Ledger of ${item.event_id} not updated:`, err.message);
          await ledgerRepository.mark(item.event_id);
        }
      }
    }
    return { written, failed: failed.size };
  }

  async _write({ event_id: eventId, version }, timelineTypes) {
    const rows = await eventRepository.getSeriesRows(eventId);
    const isSeries = rows.length === 0 || rows.some((row) => String(row.eventId) === String(eventId));
    const seriesId = isSeries ? String(eventId) : String(rows[0].eventId || eventId);
    if (seriesId !== String(eventId)) {
      // A status kept under the id of one row: the entries belong to its series
      await ledgerRepository.mark(seriesId);
      return ledgerRepository.apply(eventId, version, []);
    }
    const own = rows.filter((row) => String(row.eventId || row.id) === seriesId);
    const entries = own.length > 0 ? await this._entries(seriesId, own, timelineTypes) : [];
    return ledgerRepository.apply(seriesId, version, entries);
  }

  async _entries(seriesId, rows, timelineTypes) {
    const statuses = await financialEventStatusRepository.getForEvents([seriesId, ...rows.map((row) => row.id)]);
    const timeboardId = rows[0].timeboardId;
    if (!timelineTypes.has(timeboardId)) {
      const timelines = await timelineRepository.findByTimeboardId(timeboardId);
      timelineTypes.set(timeboardId, new Map((timelines || []).map((tl) => [String(tl.id), tl.type])));
    }
    return this.entriesOf(rows, statuses, timelineTypes.get(timeboardId));
  }

  /** Entries of one series (or one-time movement) from its stored rows and statuses, without reading anything. */
  entriesOf(rows, statuses, timelineTypes) {
    // Up to the last month with a status: some are paid in advance
    const lastMonth = statuses.map((row) => `${row.year}-${String(row.month).padStart(2, '0')}-28`).sort().pop() || '';
    const today = format(new Date(), 'yyyy-MM-dd');
    const until = format(addMonths(new Date(lastMonth > today ? lastMonth : today), 1), 'yyyy-MM-dd');
    const occurrences = financialEventService.projectWithStatuses(
      rows, financialEventStatusRepository.toFullStatusMap(statuses), new Map(), { endDate: until, recurringEndDate: until }
    );
    return ledgerEntriesFor(occurrences, timelineTypes);
  }

  /** Daily: an automatic movement is done when its day comes, without any change that would put it on the list. */
  async markAutomatic() {
    const seriesIds = await ledgerRepository.automaticSeries();
    for (const id of seriesIds) await ledgerRepository.mark(id);
    return seriesIds.length;
  }
}

export const ledgerService = new LedgerService();
