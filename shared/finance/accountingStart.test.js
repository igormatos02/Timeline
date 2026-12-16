import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, IncomeEventCategory, TimelineType } from '../enums/index.js';
import { ledgerSinceStart, markNotComputed } from './accountingStart.js';
import { ledgerEntriesFor } from './ledgerEntries.js';
import { groupLedgerEntries, ledgerSpaces } from './ledgerTotals.js';
import { computeMoneySummary } from './moneySummary.js';
import { computeMonthClosing } from './monthClosing.js';
import { buildDepositReferences } from './references.js';

const types = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT], ['todo', TimelineType.TODO]]);
const pockets = [{ id: 'p1', initial_value: 50 }];
const event = (id, date, amount, extra = {}) => ({
  id, eventId: id, date, amount, timelineId: 'wallet', eventType: EventType.INCOME, status: EventStatus.RECEIVED, category: IncomeEventCategory.CONDO_PAYMENT, ...extra
});
const account = { timelineId: 'account', eventType: EventType.INVESTMENT, status: EventStatus.COMPLETED };
const stored = [
  event('jan', '2026-01-10', 100),
  event('jan-bank', '2026-01-11', 200, { ...account, isExternal: true }),
  event('feb-save', '2026-02-28', 30, { ...account, pocketId: 'p1' }),
  event('feb-owed', '2026-02-10', 15, { status: EventStatus.PENDING }),
  event('feb-task', '2026-02-12', 0, { timelineId: 'todo', eventType: EventType.TODO, status: EventStatus.PENDING }),
  event('mar', '2026-03-01', 7),
  event('mar-bank', '2026-03-02', 300, { ...account, isExternal: true })
];
const boardFrom = (date) => ({ computeFrom: date });
const marked = (date) => markNotComputed(stored, boardFrom(date), types);
const idsOf = (events) => events.filter((ev) => ev.isNotComputed).map((ev) => ev.id);
const summary = (events, date, ledgerRows = null) => computeMoneySummary({
  events, timelineTypeMap: types, pockets, fromMonth: date?.substring(0, 7) || null, asOfMonth: '2026-04', horizonMonth: '2026-12',
  initialAvailable: 10, initialSavings: 1000, ledgerRows
});

describe('movements before the accounting start', () => {
  it('marks the money ones before the month of the start, and nothing without a start', () => {
    expect(idsOf(marked('2026-03-15'))).toEqual(['jan', 'jan-bank', 'feb-save', 'feb-owed']);
    expect(markNotComputed(stored, boardFrom('1900-01'), types)).toBe(stored);
    expect(markNotComputed(stored, {}, types)).toBe(stored);
  });

  it('count in no balance, neither in the wallet nor in the account and its pockets', () => {
    const { available, savingsTotal, spaces, expectedToReceive } = summary(marked('2026-03-01'), '2026-03-01');

    expect([available, savingsTotal, expectedToReceive]).toEqual([17, 1350, 0]);
    expect(spaces.map((space) => space.balance)).toEqual([1300, 50]);
  });

  it('count again when the start goes back, and stop when it goes forward', () => {
    const later = marked('2026-03-01');
    const back = markNotComputed(later, boardFrom('2026-01-01'), types);

    expect(idsOf(back)).toEqual([]);
    expect(summary(back, '2026-01-01')).toEqual(summary(stored, null));
    expect(idsOf(markNotComputed(back, boardFrom('2026-02-01'), types))).toEqual(['jan', 'jan-bank']);
  });

  it('gives the same balances from the ledger, which keeps every movement', () => {
    const rows = groupLedgerEntries(ledgerEntriesFor(stored, types));
    for (const date of ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']) {
      expect(summary(marked(date), date, ledgerSinceStart(rows, boardFrom(date)))).toEqual(summary(marked(date), date));
    }
    expect(ledgerSpaces(ledgerSinceStart(rows, boardFrom('2026-03-01')), { pockets, generalInitial: 1000 }).get('p1')).toBe(50);
  });

  it('are out of the closing of a month, which always opens with the initial values', () => {
    for (const date of ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']) {
      const closing = computeMonthClosing({
        events: marked(date), timelineTypeMap: types, pockets, fromMonth: date.substring(0, 7), month: '2026-04', initialAvailable: 10, initialSavings: 1000
      });
      expect([closing.wallet.opening, closing.account.opening, closing.total.opening]).toEqual([10, 1050, 1060]);
    }
    const { total, open } = computeMonthClosing({ events: marked('2026-03-01'), timelineTypeMap: types, pockets, fromMonth: '2026-03', month: '2026-04', initialAvailable: 10, initialSavings: 1000 });
    expect(total).toEqual({ opening: 1060, income: 307, outflows: 0, balance: 1367 });
    expect(open.receivable.rows).toEqual([]);
  });

  it('are still shown in the timelines that mirror them, with the mark', () => {
    const references = buildDepositReferences({ events: marked('2026-03-01'), walletTimelineId: 'wallet', timelineTypeMap: types });
    expect(references.map((ev) => [ev.referenceOriginId, ev.isNotComputed])).toEqual([['feb-save', true]]);
  });
});
