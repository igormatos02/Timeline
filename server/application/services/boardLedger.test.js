import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventRecurrence, EventStatus, EventType } from '../../../shared/enums/index.js';

// An in-memory database that answers at most 1000 rows per read, like the Supabase API
const API_ROW_LIMIT = 1000;
const db = { tables: {}, rpc: null, rowsRead: 0 };
const query = (table) => {
  const filters = [];
  const builder = {
    select: () => builder,
    order: () => builder,
    or: () => builder,
    eq: (column, value) => { filters.push((row) => String(row[column]) === String(value)); return builder; },
    then: (resolve) => {
      const data = (db.tables[table] || []).filter((row) => filters.every((f) => f(row))).slice(0, API_ROW_LIMIT);
      db.rowsRead += data.length;
      return Promise.resolve({ data, error: null }).then(resolve);
    }
  };
  return builder;
};
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: { from: (table) => query(table), rpc: async (...args) => db.rpc(...args) }
}));

const { timelineRepository } = await import('../../infrastructure/database/supabase/SupabaseTimelineRepository.js');
const { boardLedgerRepository } = await import('../../infrastructure/database/supabase/SupabaseBoardLedgerRepository.js');
const { FinancialEventService } = await import('./FinancialEventService.js');

const service = new FinancialEventService();
const BOARDS = 4;
const UNITS = 30;
const YEARS = [2021, 2022, 2023, 2024, 2025];
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const board = (b) => uuid(900 + b);
const lastBoard = board(BOARDS - 1);
const readPaid = async () => (await service.getAllEvents({ timeboardId: lastBoard, endDate: '2025-12-31' }))
  .filter((ev) => ev.status === EventStatus.RECEIVED).length;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(timelineRepository, 'getAllByTimeboardId').mockResolvedValue([]);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  boardLedgerRepository._missingUntil = 0;
  const events = [];
  const statuses = [];
  for (let b = 0; b < BOARDS; b++) {
    for (let u = 0; u < UNITS; u++) {
      const id = uuid(b * 100 + u);
      events.push({
        id, event_id: id, event_version: 0, timeboard_id: board(b), timeline_id: null, name: 'Fee', event_type: EventType.INCOME,
        installment_amount: 50, date: '2021-01-08', recurrence: EventRecurrence.RECURRING, category: 'fees'
      });
      YEARS.forEach((year) => {
        for (let month = 1; month <= 12; month++) statuses.push({ year, month, event_id: id, status: EventStatus.RECEIVED, timeboard_id: board(b) });
      });
    }
  }
  db.tables = { financial_events: events, financial_event_status: statuses, reminders: [], financial_event_notes: [] };
  db.rowsRead = 0;
  db.rpc = async (name, { p_timeboard_id: id }) => {
    const own = (table) => db.tables[table].filter((row) => row.timeboard_id === id);
    const data = { events: own('financial_events'), reminders: own('reminders'), statuses: own('financial_event_status'), notes: own('financial_event_notes') };
    db.rowsRead += Object.values(data).flat().length;
    return { data, error: null };
  };
});

describe('opening a timeboard', () => {
  const ALL_PAID = UNITS * YEARS.length * 12;

  it('shows every paid month, however many the timeboards have together', async () => {
    expect(await readPaid()).toBe(ALL_PAID);
    expect(db.rowsRead).toBe(UNITS + ALL_PAID); // only its own rows
  });

  it('still works, as before, while the database function is not installed', async () => {
    db.rpc = vi.fn(async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } }));

    // The separate reads stop at 1000 rows: the paid months of the last timeboard are missing (why 0021 exists)
    expect(await readPaid()).toBeLessThan(ALL_PAID);
    await readPaid();
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });

  it('fails instead of showing everything as unpaid when the database does not answer', async () => {
    db.rpc = async () => ({ data: null, error: { code: '57014', message: 'timeout' } });

    await expect(readPaid()).rejects.toThrow('timeout');
  });
});
