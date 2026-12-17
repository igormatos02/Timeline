import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, IncomeEventCategory, NotComputedReason, TimelineType } from '../enums/index.js';
import { ledgerSinceStart, markNotComputed } from './accountingStart.js';
import { computeMonthlyFlows } from './financialPosition.js';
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
  it('marks the money ones paid before the month of the start, and nothing without a start', () => {
    // feb-owed is still open: it is still owed, so it counts
    expect(idsOf(marked('2026-03-15'))).toEqual(['jan', 'jan-bank', 'feb-save']);
    expect(markNotComputed(stored, boardFrom('1900-01'), types)).toBe(stored);
    expect(markNotComputed(stored, {}, types)).toBe(stored);
  });

  it('count in no balance, neither in the wallet nor in the account and its pockets', () => {
    const { available, savingsTotal, spaces, expectedToReceive } = summary(marked('2026-03-01'), '2026-03-01');

    // feb-owed (15) is still expected
    expect([available, savingsTotal, expectedToReceive]).toEqual([17, 1350, 15]);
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
    expect(open.receivable.rows.map((row) => [row.date, row.amount])).toEqual([['2026-02-10', 15]]);
  });

  it('are still shown in the timelines that mirror them, with the mark', () => {
    const references = buildDepositReferences({ events: marked('2026-03-01'), walletTimelineId: 'wallet', timelineTypeMap: types });
    expect(references.map((ev) => [ev.referenceOriginId, ev.isNotComputed])).toEqual([['feb-save', true]]);
  });
});

// A quota of March paid ahead in February, before a start in March: that money is already in the initial values
describe('movements paid before the accounting start', () => {
  const ahead = event('mar-ahead', '2026-03-20', 20, { receiptDate: '2026-02-25' });
  const onTime = event('mar-on-time', '2026-03-21', 20, { receiptDate: '2026-03-21' });
  const owed = event('mar-owed', '2026-03-22', 20, { status: EventStatus.PENDING, receiptDate: '2026-02-01' });
  const withAhead = [...stored, ahead, onTime, owed];
  const markedAhead = markNotComputed(withAhead, boardFrom('2026-03-01'), types);
  const reasonOf = (id) => markedAhead.find((ev) => ev.id === id).notComputedReason ?? null;

  it('are marked with their own reason, and only when the money really moved', () => {
    expect(reasonOf('mar-ahead')).toBe(NotComputedReason.PAID_BEFORE_START);
    expect(reasonOf('jan')).toBe(NotComputedReason.BEFORE_START);
    expect(reasonOf('mar-on-time')).toBe(null);
    expect(reasonOf('mar-owed')).toBe(null);
  });

  it('count in no balance, the same from the events and from the ledger', () => {
    const rows = groupLedgerEntries(ledgerEntriesFor(withAhead, types));
    const fromEvents = summary(markedAhead, '2026-03-01');
    // Without the quota paid ahead: as with the movements of the start month only
    expect(fromEvents.available).toBe(summary(markNotComputed([...stored, onTime, owed], boardFrom('2026-03-01'), types), '2026-03-01').available);
    expect(summary(markedAhead, '2026-03-01', ledgerSinceStart(rows, boardFrom('2026-03-01')))).toEqual(fromEvents);
  });

  it('leave no month before the start, which opens with the initial values', () => {
    const flows = computeMonthlyFlows({ events: markedAhead, timelineTypeMap: types, fromMonth: '2026-03' });
    // Only what is still owed from before (feb-owed): nothing realized
    const realizedBefore = [...flows].filter(([month]) => month < '2026-03').map(([, entry]) => entry.realized.income);
    expect(realizedBefore).toEqual([0]);
    const closing = computeMonthClosing({ events: markedAhead, timelineTypeMap: types, pockets, fromMonth: '2026-03', month: '2026-03', initialAvailable: 10, initialSavings: 1000 });
    expect(closing.wallet.opening).toBe(10);
    expect(closing.shifted.advanced.rows).toEqual([]);
  });
});

// Entered before the accounting start, open then: it counts on the day it is paid, and is owed until then
describe('movements entered before the accounting start and paid after it', () => {
  const late = event('feb-late', '2026-02-15', 40, { receiptDate: '2026-04-05' });
  const owed = event('feb-still-owed', '2026-02-16', 25, { status: EventStatus.PENDING });
  const events = markNotComputed([...stored, late, owed], boardFrom('2026-03-01'), types);
  const closingOf = (month) => computeMonthClosing({ events, timelineTypeMap: types, pockets, fromMonth: '2026-03', month, initialAvailable: 10, initialSavings: 1000 });

  it('are not marked', () => {
    expect(events.filter((ev) => ev.id.startsWith('feb-') && ev.isNotComputed).map((ev) => ev.id)).toEqual(['feb-save']);
  });

  it('count in the month they were paid, and are open in the closings until then', () => {
    expect(closingOf('2026-03').wallet.balance).toBe(17);
    expect(closingOf('2026-03').open.receivable.rows.map((row) => row.amount)).toEqual([15, 40, 25]);
    const april = closingOf('2026-04');
    expect(april.wallet.balance).toBe(57);
    expect(april.shifted.received.rows.map((row) => [row.date, row.paidOn, row.amount])).toEqual([['2026-02-15', '2026-04-05', 40]]);
    expect(april.open.receivable.rows.map((row) => row.amount)).toEqual([15, 25]);
  });

  it('give the same balances from the ledger', () => {
    const rows = groupLedgerEntries(ledgerEntriesFor([...stored, late, owed], types));
    expect(summary(events, '2026-03-01', ledgerSinceStart(rows, boardFrom('2026-03-01')))).toEqual(summary(events, '2026-03-01'));
  });
});
