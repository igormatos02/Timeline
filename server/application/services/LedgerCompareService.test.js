import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventStatus, EventType, MovementKind, TimelineType } from '../../../shared/enums/index.js';

// Nothing may reach the database: any call fails the test
vi.mock('../../infrastructure/database/supabase/supabaseClient.js', () => ({
  supabase: new Proxy({}, { get: () => () => { throw new Error('Supabase is not available in tests'); } })
}));

const { ledgerEntriesFor } = await import('../../../shared/finance/ledgerEntries.js');
const { LedgerCompareService } = await import('./LedgerCompareService.js');

const service = new LedgerCompareService();
const timelines = [
  { id: 'wallet', type: TimelineType.WALLET, initialValue: 100 },
  { id: 'account', type: TimelineType.INVESTMENT, initialValue: 1000 }
];
const pockets = [{ id: 'p1', name: 'Works', initial_value: 50 }];
const types = new Map(timelines.map((tl) => [tl.id, tl.type]));
const event = (id, date, amount, extra = {}) => ({
  id, eventId: id, date, amount, timelineId: 'wallet', timeboardId: 'b1', eventType: EventType.INCOME, status: EventStatus.RECEIVED, ...extra
});
const inAccount = { timelineId: 'account', eventType: EventType.INVESTMENT, status: EventStatus.COMPLETED };

let boardEvents;
const entriesOf = (events) => events.flatMap((ev) => ledgerEntriesFor([ev], types).map((entry) => ({ ...entry, event_id: ev.eventId })));
const compare = (entries, extra = {}) => service.compareWith({ timeboard: { id: 'b1' }, timelines, pockets, entries, boardEvents, ...extra });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z'), toFake: ['Date'] });
  boardEvents = [
    event('fee', '2026-10-08', 200),
    event('late', '2026-12-08', 70, { status: EventStatus.PENDING }),
    event('light', '2026-11-03', 30, { eventType: EventType.EXPENSE, status: EventStatus.PAID }),
    event('in', '2026-11-05', 500, { ...inAccount, isExternal: true }),
    event('out', '2026-11-20', 40, { ...inAccount, eventType: EventType.WITHDRAWAL }),
    event('move', '2026-12-01', 25, { ...inAccount, eventType: EventType.POCKET_TRANSFER, targetPocketId: 'p1' })
  ];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the ledger against the balances of the screens', () => {
  it('covers every kind of movement and finds no difference when the ledger is right', () => {
    const entries = entriesOf(boardEvents);
    const result = compare(entries);

    expect(new Set(entries.map((entry) => entry.kind)).size).toBeGreaterThanOrEqual(4);
    expect(entries.some((entry) => entry.kind === MovementKind.SAVINGS_TRANSFER)).toBe(true);
    expect(result.differences).toEqual([]);
    expect(result.movements.problems).toEqual([]);
    expect(result.current.available.ledger).toBe(310); // 100 + 200 - 30 + 40
    expect(result.current.account.ledger).toBe(1510); // 1000 + 50 + 500 - 40
  });

  it('finds another value, and carries it to the balances of the next months', () => {
    const entries = entriesOf(boardEvents).map((entry) => (entry.event_id === 'fee' ? { ...entry, amount: 190 } : entry));
    const { differences, movements } = compare(entries);

    expect(movements.problems).toEqual([expect.objectContaining({ key: 'fee 2026-10-08', problem: 'different' })]);
    expect(differences.filter((d) => d.what === 'balance: available').map((d) => [d.month, d.app - d.ledger]))
      .toEqual([['2026-10', 10], ['2026-11', 10], ['2026-12', 10]]);
  });

  it('finds what is missing, left over or repeated, and a transfer to the wrong space', () => {
    const right = entriesOf(boardEvents);
    expect(compare(right.filter((e) => e.event_id !== 'light')).movements.problems[0].problem).toBe('not in the ledger');
    expect(compare([...right, { ...right[0], event_id: 'gone' }]).movements.problems[0].problem).toBe('only in the ledger');
    expect(compare(right.map((e) => (e.event_id === 'move' ? { ...e, target_pocket_id: null } : e))).differences.map((d) => d.what))
      .toContain('balance: space Works');

    boardEvents.push({ ...boardEvents[0], id: 'copy' });
    expect(compare(right).movements.problems[0].problem).toBe('repeated in the app');
  });

  it('tasks and follow-ups done are not movements, unless they have a value', () => {
    const entries = entriesOf(boardEvents);
    const task = event('task', '2026-11-10', undefined, { eventType: EventType.TODO, timelineId: 'tasks', status: EventStatus.COMPLETED });
    const withTasks = { timelines: [...timelines, { id: 'tasks', type: TimelineType.TODO }] };
    boardEvents.push(task);
    expect(compare(entries, withTasks)).toMatchObject({ differences: [], movements: { problems: [] } });

    boardEvents[boardEvents.length - 1] = { ...task, amount: 5 };
    expect(compare(entries, withTasks).movements.problems).toHaveLength(1);
  });

  it('the available money counts from the accounting start on both sides', () => {
    const result = compare(entriesOf(boardEvents), { timeboard: { id: 'b1', computeFrom: '2026-11-01' } });

    expect(result.differences).toEqual([]);
    expect(result.current.available).toEqual({ app: 110, ledger: 110 });
  });
});
