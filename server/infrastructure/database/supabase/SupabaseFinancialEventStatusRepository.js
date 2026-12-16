import { supabase } from './supabaseClient.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Statuses are stored by the uuid of the event. One id of another kind, such as the id of a month ("<uuid>_<date>"),
// would make the database refuse the whole call.
const storedIds = (ids) => [...new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean).map(String))].filter((id) => UUID_PATTERN.test(id));

/**
 * Infrastructure Adapter: SupabaseFinancialEventStatusRepository
 * Manages dynamic monthly event statuses in table 'financial_event_status'.
 */
export class SupabaseFinancialEventStatusRepository {
  constructor() {
    this.tableName = 'financial_event_status';
  }

  async getAll(filter = null) {
    let query = supabase
      .from(this.tableName)
      .select('*');

    if (filter && typeof filter === 'object') {
      if (filter.year) query = query.eq('year', Number(filter.year));
      if (filter.month) query = query.eq('month', Number(filter.month));
      if (filter.eventId || filter.event_id) query = query.eq('event_id', String(filter.eventId || filter.event_id));
      if (filter.status) query = query.eq('status', String(filter.status));
      if (filter.timelineId || filter.timeline_id) query = query.eq('timeline_id', String(filter.timelineId || filter.timeline_id));
      if (filter.timeboardId || filter.timeboard_id) query = query.eq('timeboard_id', String(filter.timeboardId || filter.timeboard_id));
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching financial_event_status from Supabase:', error.message);
      return [];
    }

    const list = data || [];
    return typeof filter === 'function' ? list.filter(filter) : list;
  }

  /** Every row of these events. Unlike getAll, a failure is thrown: an empty answer would hide months already done. */
  async getForEvents(eventIds) {
    const ids = storedIds(eventIds);
    if (ids.length === 0) return [];
    const { data, error } = await supabase.from(this.tableName).select('*').in('event_id', ids);
    if (error) throw new Error(`Supabase getForEvents [${this.tableName}]: ${error.message}`);
    return data || [];
  }

  async getStatusMap(filter = null) {
    const records = await this.getAll(filter);
    const map = new Map();
    for (const r of records) {
      const key = `${r.year}_${r.month}_${r.event_id}`;
      map.set(key, r.status);
    }
    return map;
  }

  async getFullStatusMap(filter = null) {
    const records = await this.getAll(filter);
    const map = new Map();
    for (const r of records) {
      const key = `${r.year}_${r.month}_${r.event_id}`;
      map.set(key, r);
    }
    return map;
  }

  async upsertStatus(year, month, eventId, status, options = {}) {
    if (!year || !month || !eventId || !status) return null;

    const row = {
      year: Number(year),
      month: Number(month),
      event_id: String(eventId),
      status: String(status),
      updated_at: new Date().toISOString()
    };

    if (options.timelineId || options.timeline_id) {
      row.timeline_id = String(options.timelineId || options.timeline_id);
    }
    if (options.timeboardId || options.timeboard_id) {
      row.timeboard_id = String(options.timeboardId || options.timeboard_id);
    }
    const contYearVal = options.contYear !== undefined ? options.contYear : options.cont_year;
    if (contYearVal !== undefined && contYearVal !== null && contYearVal !== '') {
      row.cont_year = Number(contYearVal);
    }
    // Payment date written on the receipt (defaults to the event date, can be changed in the receipt modal)
    const receiptDateVal = options.receiptDate !== undefined ? options.receiptDate : options.receipt_date;
    if (receiptDateVal) {
      row.receipt_date = String(receiptDateVal).substring(0, 10);
    }

    const { data, error } = await supabase
      .from(this.tableName)
      .upsert(row, { onConflict: 'year,month,event_id' })
      .select();

    if (error) {
      console.error('Error upserting financial_event_status:', error.message);
      throw new Error(`Failed to upsert financial_event_status: ${error.message}`);
    }
    return data && data[0] ? data[0] : row;
  }

  async deleteStatus(year, month, eventId) {
    if (!year || !month || !eventId) return false;

    let query = supabase
      .from(this.tableName)
      .delete()
      .eq('year', Number(year))
      .eq('month', Number(month));

    const cleanIds = storedIds(eventId);
    if (cleanIds.length === 0) return true;
    query = query.in('event_id', cleanIds);

    const { error } = await query;
    if (error) {
      console.error('Error deleting financial_event_status:', error.message);
      return false;
    }
    return true;
  }

  async deleteAllStatusForEvent(eventId) {
    if (!eventId) return false;

    let query = supabase
      .from(this.tableName)
      .delete();

    const cleanIds = storedIds(eventId);
    if (cleanIds.length === 0) return true;
    query = query.in('event_id', cleanIds);

    const { error } = await query;
    if (error) {
      console.error('Error deleting all financial_event_status rows for event:', error.message);
      return false;
    }
    return true;
  }

  async deleteStatusFromMonthOnward(targetYear, targetMonth, eventId) {
    if (!targetYear || !targetMonth || !eventId) return false;
    const cleanIds = storedIds(eventId);
    if (cleanIds.length === 0) return true;

    // 1. Apaga anos futuros (year > targetYear)
    await supabase
      .from(this.tableName)
      .delete()
      .in('event_id', cleanIds)
      .gt('year', Number(targetYear));

    // 2. Apaga mesmo ano, mês igual ou superior (year == targetYear E month >= targetMonth)
    const { error } = await supabase
      .from(this.tableName)
      .delete()
      .in('event_id', cleanIds)
      .eq('year', Number(targetYear))
      .gte('month', Number(targetMonth));

    if (error) {
      console.error('Error deleting statuses from month onward:', error.message);
      return false;
    }
    return true;
  }

  async deleteByTimelineId(timelineId) {
    if (!timelineId) return false;
    const { error } = await supabase
      .from(this.tableName)
      .delete()
      .eq('timeline_id', String(timelineId));

    if (error) {
      console.error(`Error deleting financial_event_status for timeline ${timelineId}:`, error.message);
      return false;
    }
    return true;
  }
}

export const financialEventStatusRepository = new SupabaseFinancialEventStatusRepository();
