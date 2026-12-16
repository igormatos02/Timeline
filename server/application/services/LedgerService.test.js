import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventPeriodicity, EventRecurrence, EventStatus, EventType, MovementKind, TimelineType } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));

const { eventRepository } = await import('../../infrastructure/database/supabase/SupabaseEventRepository.js');
const { financialEventStatusRepository } = await import('../../infrastructure/database/supabase/SupabaseFinancialEventStatusRepository.js');
const { ledgerRepository } = await import('../../infrastructure/database/supabase/SupabaseLedgerRepository.js');
const { timelineRepository } = await import('../../infrastructure/database/supabase/SupabaseTimelineRepository.js');
const { LedgerService } = await import('./LedgerService.js');

let rows;
let statuses;
let entries; // the ledger: `${event}_${date}` -> entry
let pending; // event -> version
let version;
let service;

// What the triggers of migration 0022 do
const mark = (id) => { pending.delete(id); pending.set(id, ++version); };
const release = (id, year, month) => [...entries.keys()]
  .filter((key) => key.startsWith(`${id}_${year}-${String(month).padStart(2, '0')}`)).forEach((key) => entries.delete(key));
const pay = (year, month, status = EventStatus.RECEIVED, id = 's1') => { statuses.push({ year, month, event_id: id, status }); release(id, year, month); mark(id); };
const unpay = (year, month, id = 's1') => { statuses = statuses.filter((s) => s.year !== year || s.month !== month); release(id, year, month); mark(id); };
const ledger = () => [...entries.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => `${key.split('_')[1]} ${entry.amount}`);

const fee = {
  id: 'r0', eventId: 's1', timelineId: 't1', timeboardId: 'b1', date: '2026-01-08', title: 'Fee', amount: 50, category: 'fees',
  eventType: EventType.INCOME, recurrence: EventRecurrence.RECURRING, isRecurring: true, periodicity: EventPeriodicity.MONTHLY, version: 0
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  rows = [{ ...fee }];
  statuses = [];
  entries = new Map();
  pending = new Map();
  version = 0;
  service = new LedgerService();
  vi.spyOn(eventRepository, 'getSeriesRows').mockImplementation(async (id) => rows.filter((row) => row.eventId === id || row.id === id).map((row) => ({ ...row })));
  vi.spyOn(financialEventStatusRepository, 'getForEvents').mockImplementation(async (ids) => statuses.filter((s) => ids.includes(s.event_id)));
  vi.spyOn(timelineRepository, 'findByTimeboardId').mockResolvedValue([{ id: 't1', type: TimelineType.WALLET }, { id: 't2', type: TimelineType.EXPENSE }]);
  vi.spyOn(ledgerRepository, 'pending').mockImplementation(async (limit) => [...pending].slice(0, limit).map(([event_id, v]) => ({ event_id, version: v })));
  vi.spyOn(ledgerRepository, 'mark').mockImplementation(async (id) => mark(id));
  // Same rules as the function ledger_apply of migration 0022
  vi.spyOn(ledgerRepository, 'apply').mockImplementation(async (id, v, next) => {
    if (pending.get(id) !== v) return false;
    const dates = new Set(next.map((entry) => entry.occurrence_date));
    [...entries.keys()].filter((key) => key.startsWith(`${id}_`) && !dates.has(key.split('_')[1])).forEach((key) => entries.delete(key));
    next.forEach((entry) => {
      const key = `${id}_${entry.occurrence_date}`;
      const { kind, amount } = entries.get(key) || entry;
      entries.set(key, { ...entry, kind, amount });
    });
    pending.delete(id);
    return true;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the ledger', () => {
  it('has one entry per month done, with the value of that month', async () => {
    rows.push({ ...fee, id: 'r1', date: '2026-06-08', amount: 60, version: 1 });
    pay(2026, 3);
    pay(2026, 7);
    pay(2027, 2); // paid in advance
    pay(2026, 8, EventStatus.CANCELLED);
    await service.catchUp();

    expect(ledger()).toEqual(['2026-03-08 50', '2026-07-08 60', '2027-02-08 60']);
    expect(entries.get('s1_2026-03-08')).toMatchObject({ kind: MovementKind.INCOME, timeboard_id: 'b1', timeline_id: 't1', category: 'fees' });
    expect(pending.size).toBe(0);
  });

  it('an entry leaves when the month is pending again, or the series is deleted', async () => {
    pay(2026, 3);
    pay(2026, 4);
    await service.catchUp();
    unpay(2026, 3);
    await service.catchUp();
    expect(ledger()).toEqual(['2026-04-08 50']);

    rows = [];
    mark('s1');
    await service.catchUp();
    expect(ledger()).toEqual([]);
  });

  it('keeps the value of a month done even if the series changes, until the month itself is corrected', async () => {
    pay(2026, 3);
    await service.catchUp();
    rows[0].amount = 99;
    mark('s1');
    await service.catchUp();
    expect(ledger()).toEqual(['2026-03-08 50']);

    // A correction removes the status and writes it again
    unpay(2026, 3);
    pay(2026, 3);
    await service.catchUp();
    expect(ledger()).toEqual(['2026-03-08 99']);
  });

  it('has the two movements of the month when the series repeats every two weeks', async () => {
    rows[0].periodicity = EventPeriodicity.BIWEEKLY;
    pay(2026, 1);
    await service.catchUp();

    expect(ledger()).toEqual(['2026-01-08 50', '2026-01-22 50']);
  });

  it('has the automatic movements up to today, and an expense as an expense', async () => {
    rows = [{ ...fee, id: 'r9', eventId: 's9', timelineId: 't2', date: '2026-11-08', eventType: EventType.EXPENSE, automatic: true, amount: 20 }];
    mark('s9');
    await service.catchUp();

    expect(ledger()).toEqual(['2026-11-08 20', '2026-12-08 20']);
    expect(entries.get('s9_2026-12-08').kind).toBe(MovementKind.EXPENSE);
  });
});

describe('writing it', () => {
  it('a status kept under the id of the row belongs to its movement', async () => {
    rows = [{ ...fee, id: 'm1', eventId: 's5', recurrence: EventRecurrence.ONCE, isRecurring: false }];
    pay(2026, 1, EventStatus.RECEIVED, 'm1');
    await service.catchUp();

    expect([...entries.keys()]).toEqual(['s5_2026-01-08']);
    expect(pending.size).toBe(0);
  });

  it('a series that fails stays on the list and does not stop the others', async () => {
    rows.push({ ...fee, id: 'bad', eventId: 'bad' });
    pay(2026, 1, EventStatus.RECEIVED, 'bad');
    pay(2026, 1);
    const read = eventRepository.getSeriesRows.getMockImplementation();
    eventRepository.getSeriesRows.mockImplementation(async (id) => { if (id === 'bad') throw new Error('down'); return read(id); });

    expect(await service.catchUp()).toEqual({ written: 1, failed: 1 });
    expect(ledger()).toEqual(['2026-01-08 50']);
    expect([...pending.keys()]).toEqual(['bad']);
  });

  it('a change made while the series is being written is written again', async () => {
    pay(2026, 1);
    const read = financialEventStatusRepository.getForEvents.getMockImplementation();
    financialEventStatusRepository.getForEvents.mockImplementationOnce(async (ids) => {
      const before = await read(ids);
      pay(2026, 2);
      return before;
    });
    await service.catchUp();

    expect(ledger()).toEqual(['2026-01-08 50', '2026-02-08 50']);
  });

  it('a failure of the ledger never reaches who made the change', async () => {
    ledgerRepository.pending.mockRejectedValue(new Error('down'));

    await expect(service.settle()).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalledWith('Ledger not updated:', 'down');
  });

  it('who makes a change waits for it, even when another one is being written', async () => {
    rows.push({ ...fee, id: 'r2', eventId: 's2' });
    pay(2026, 1);
    const first = service.settle();
    // The first run already read the list when the second payment arrives
    ledgerRepository.pending.mockImplementationOnce(async () => []);
    pay(2026, 2, EventStatus.RECEIVED, 's2');
    await service.settle();

    expect(entries.has('s2_2026-02-08')).toBe(true);
    await first;
  });
});
