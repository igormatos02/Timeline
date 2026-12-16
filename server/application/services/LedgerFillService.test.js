import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventRecurrence, EventStatus, EventType, TimelineType } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call that is not replaced below fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));

const { boardLedgerRepository } = await import('../../infrastructure/database/supabase/SupabaseBoardLedgerRepository.js');
const { ledgerRepository } = await import('../../infrastructure/database/supabase/SupabaseLedgerRepository.js');
const { timelineRepository } = await import('../../infrastructure/database/supabase/SupabaseTimelineRepository.js');
const { ledgerService } = await import('./LedgerService.js');
const { LedgerFillService } = await import('./LedgerFillService.js');

const fill = new LedgerFillService();
const fee = (eventId, extra = {}) => ({
  id: `row-${eventId}`, eventId, timelineId: 't1', timeboardId: 'b1', date: '2026-01-08', amount: 50, category: 'fees',
  eventType: EventType.INCOME, recurrence: EventRecurrence.RECURRING, isRecurring: true, version: 0, ...extra
});
const paid = (event_id, month) => ({ event_id, year: 2026, month, status: EventStatus.RECEIVED });
const short = (list) => list.map((entry) => `${entry.event_id} ${entry.occurrence_date} ${entry.amount}`);
let stored;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  stored = [];
  vi.spyOn(boardLedgerRepository, 'read').mockResolvedValue({
    events: [fee('s1'), fee('s1', { id: 'raise', date: '2026-06-08', amount: 60, version: 1 }), fee('s2', { amount: 10 }), fee('s3')],
    reminders: [],
    statuses: [paid('s1', 3), paid('s1', 7), paid('s2', 2)],
    notes: []
  });
  vi.spyOn(timelineRepository, 'findByTimeboardId').mockResolvedValue([{ id: 't1', type: TimelineType.WALLET }]);
  vi.spyOn(ledgerRepository, 'entriesOfBoard').mockImplementation(async () => stored);
  vi.spyOn(ledgerRepository, 'mark').mockResolvedValue();
  vi.spyOn(ledgerRepository, 'apply').mockResolvedValue(true);
  vi.spyOn(ledgerService, 'catchUp').mockResolvedValue({ written: 2, failed: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the simulation', () => {
  it('lists the movements done of every series, with the value of each month, and writes nothing', async () => {
    const plan = await fill.plan('b1');

    expect(short(plan.missing)).toEqual(['s1 2026-03-08 50', 's1 2026-07-08 60', 's2 2026-02-08 10']);
    expect(plan.entries).toHaveLength(3);
    expect(ledgerRepository.mark).not.toHaveBeenCalled();
    expect(ledgerRepository.apply).not.toHaveBeenCalled();
  });

  it('tells what the ledger already has, what is left over and what has another value', async () => {
    stored = [
      { event_id: 's1', occurrence_date: '2026-03-08', kind: 'income', amount: '50.00' },
      { event_id: 's1', occurrence_date: '2026-07-08', kind: 'income', amount: '99.00' },
      { event_id: 's3', occurrence_date: '2026-01-08', kind: 'income', amount: '50.00' }
    ];
    const plan = await fill.plan('b1');

    expect(short(plan.missing)).toEqual(['s2 2026-02-08 10']);
    expect(plan.extra.map((row) => row.event_id)).toEqual(['s3']);
    expect(plan.different).toEqual([expect.objectContaining({ event_id: 's1', amount: 60, ledgerAmount: 99 })]);
  });

  it('stops when the timeboard cannot be read whole', async () => {
    boardLedgerRepository.read.mockResolvedValue(null);

    await expect(fill.plan('b1')).rejects.toThrow('0021');
  });
});

describe('writing', () => {
  it('goes through the list of series to write, each one once', async () => {
    await fill.apply(await fill.plan('b1'));

    expect(ledgerRepository.mark.mock.calls.flat()).toEqual(['s1', 's2']);
    expect(ledgerService.catchUp).toHaveBeenCalledTimes(1);
  });

  it('the daily job puts the automatic series on the list', async () => {
    vi.spyOn(ledgerRepository, 'automaticSeries').mockResolvedValue(['s2', 's3']);

    expect(await ledgerService.markAutomatic()).toBe(2);
    expect(ledgerRepository.mark.mock.calls.flat()).toEqual(['s2', 's3']);
  });
});
