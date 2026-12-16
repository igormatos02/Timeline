import { financialEventStatusRepository } from '../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js';
import { timelineRepository } from '../../infrastructure/database/supabase/SupabaseTimelineRepository.js';
import { recordedMovementService } from './RecordedMovementService.js';
import { receiptCounterOf, receiptSeriesOf } from '../../../shared/finance/receiptSeries.js';
import { computeNextReceiptNumber, computeReceiptNumber } from '../../../shared/utils/receiptGenerator.js';

// Numbers tried after the counter when they are already used (typed by hand, for example)
const MAX_SKIPPED = 200;

/**
 * Receipt numbers: the wallet and the account have one series for what comes in and another for what goes out, each with
 * its own counter. The number is always worked out here, from what is stored, so two receipts never get the same one.
 */
export class ReceiptNumberService {
  constructor({ statuses = financialEventStatusRepository, timelines = timelineRepository, movements = recordedMovementService } = {}) {
    Object.assign(this, { statuses, timelines, movements });
  }

  async _seriesOf(event) {
    const timeline = await this.timelines.getById(event.timelineId || event.timeline_id);
    return { timeline, series: receiptSeriesOf(event, timeline?.type) };
  }

  // Occurrences ("<event id> <year>-<month>") of the series that already have this number
  // The timeline is the one of the event: receipts made from the balance were stored with the balance as timeline
  async _owners({ timeline, series }, number) {
    const rows = await this.statuses.getAll({ contYear: number });
    const isOfBoard = (row) => !row.timeboard_id || !timeline?.timeboardId || String(row.timeboard_id) === String(timeline.timeboardId);
    const owners = [];
    for (const row of rows.filter(isOfBoard)) {
      const event = await this.movements.rowOf(row.event_id);
      const isOfTimeline = event && String(event.timelineId || event.timeline_id) === String(timeline?.id);
      if (isOfTimeline && receiptSeriesOf(event, timeline?.type) === series) owners.push(row);
    }
    return owners;
  }

  /** Whether another receipt of the same series has the number. `ids`, `date`: the occurrence it is for. */
  async isTaken(event, number, { ids, date }) {
    const own = new Set(ids.filter(Boolean).map(String));
    const [year, month] = String(date || '').substring(0, 7).split('-').map(Number);
    const owners = await this._owners(await this._seriesOf(event), number);
    return owners.some((row) => !(own.has(String(row.event_id)) && Number(row.year) === year && Number(row.month) === month));
  }

  /** Next free number for the receipt of an event (not reserved: it is checked again when it is stored). */
  async next(id) {
    const event = await this.movements.rowOf(id);
    if (!event) return null;
    const found = await this._seriesOf(event);
    let number = computeReceiptNumber({ contYear: receiptCounterOf(found.timeline, found.series) });
    for (let skipped = 0; skipped < MAX_SKIPPED && (await this._owners(found, number)).length > 0; skipped += 1) number = computeNextReceiptNumber(number);
    return number;
  }

  /** After a number was stored: the counter moves past it, unless it was one typed out of the sequence. */
  async used(id, number, expected) {
    if (Number(number) !== Number(expected)) return;
    const event = await this.movements.rowOf(id);
    const { timeline, series } = await this._seriesOf(event);
    if (timeline) await this.timelines.setReceiptCounter(timeline.id, series, computeNextReceiptNumber(number));
  }
}

export const receiptNumberService = new ReceiptNumberService();
