import { boardLedgerRepository } from '../../infrastructure/database/supabase/SupabaseBoardLedgerRepository.js';
import { ledgerRepository } from '../../infrastructure/database/supabase/SupabaseLedgerRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { ledgerService } from './LedgerService.js';

const groupBy = (rows, keyOf) => rows.reduce((map, row) => {
  const key = String(keyOf(row));
  return map.set(key, [...(map.get(key) || []), row]);
}, new Map());
const keyOf = (seriesId, date) => `${seriesId}_${String(date).substring(0, 10)}`;

/**
 * First fill of the ledger with the movements already done, one timeboard at a time (server/scripts/fillLedger.js).
 * The values are the ones the app shows today.
 */
export class LedgerFillService {
  /**
   * Compares the movements done of a timeboard with its ledger. Reads only:
   * { entries, missing, extra, different } — different: the ledger has another value or kind.
   */
  async plan(timeboardId) {
    const board = await boardLedgerRepository.read(timeboardId);
    if (!board) throw new Error('board_ledger_rows is not installed (migration 0021)');
    const timelines = await timelineRepository.findByTimeboardId(timeboardId);
    const timelineTypes = new Map((timelines || []).map((tl) => [String(tl.id), tl.type]));
    const statusesById = groupBy(board.statuses, (row) => row.event_id);

    const entries = [];
    for (const [seriesId, rows] of groupBy(board.events, (row) => row.eventId || row.id)) {
      const ids = [...new Set([seriesId, ...rows.map((row) => String(row.id))])];
      const statuses = ids.flatMap((id) => statusesById.get(id) || []);
      ledgerService.entriesOf(rows, statuses, timelineTypes).forEach((entry) => entries.push({ ...entry, event_id: seriesId }));
    }

    const existing = new Map((await ledgerRepository.entriesOfBoard(timeboardId)).map((row) => [keyOf(row.event_id, row.occurrence_date), row]));
    const expected = new Set(entries.map((entry) => keyOf(entry.event_id, entry.occurrence_date)));
    const found = (entry) => existing.get(keyOf(entry.event_id, entry.occurrence_date));
    return {
      entries,
      missing: entries.filter((entry) => !found(entry)),
      extra: [...existing].filter(([key]) => !expected.has(key)).map(([, row]) => row),
      different: entries
        .filter((entry) => found(entry) && (Number(found(entry).amount) !== entry.amount || found(entry).kind !== entry.kind))
        .map((entry) => ({ ...entry, ledgerAmount: Number(found(entry).amount), ledgerKind: found(entry).kind }))
    };
  }

  /** Writes what the plan says is missing or left over, through the same path as every other change. */
  async apply({ missing, extra }, { budgetMs = 10 * 60 * 1000 } = {}) {
    const seriesIds = [...new Set([...missing, ...extra].map((entry) => String(entry.event_id)))];
    for (const id of seriesIds) await ledgerRepository.mark(id);
    return ledgerService.catchUp({ budgetMs });
  }
}

export const ledgerFillService = new LedgerFillService();
