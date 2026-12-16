import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, ExpenseEventCategory, TimelineType } from '../enums/index.js';
import { canCloseMonth, canReopenMonth, closedMonthLocks, closedUntilAfterReopen, isInClosedMonth, movesClosedMoney, paymentDayFor } from './closedMonths.js';
import { ledgerSinceStart } from './accountingStart.js';
import { ledgerEntriesFor } from './ledgerEntries.js';
import { groupLedgerEntries } from './ledgerTotals.js';
import { computeMonthlyFlows } from './financialPosition.js';
import { computeMonthClosing } from './monthClosing.js';
import { computeMoneySummary } from './moneySummary.js';

const types = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT]]);
const event = (id, date, amount, extra = {}) => ({ id, eventId: id, date, amount, timelineId: 'wallet', eventType: EventType.INCOME, status: EventStatus.RECEIVED, ...extra });
const bill = { eventType: EventType.EXPENSE, status: EventStatus.PAID, category: ExpenseEventCategory.ELECTRICITY };
const pending = [event('fee', '2026-11-08', 100), event('light', '2026-11-20', 30, { ...bill, status: EventStatus.PENDING }), event('water', '2026-12-02', 5, bill)];
const paidLater = pending.map((ev) => (ev.id === 'light' ? { ...ev, status: EventStatus.PAID, receiptDate: '2026-12-16' } : ev));
const closing = (events, month) => computeMonthClosing({ events, timelineTypeMap: types, month, initialAvailable: 10 });

describe('a bill of a closed month paid later', () => {
  it('counts on the day it was paid: the closing of its month stays exactly the same', () => {
    expect(closing(paidLater, '2026-11')).toEqual(closing(pending, '2026-11'));
    expect(closing(paidLater, '2026-11').wallet.balance).toBe(110);
    expect(closing(paidLater, '2026-11').open.payable).toMatchObject({ total: 30 });
    expect(closing(paidLater, '2026-12').wallet).toEqual({ opening: 10, income: 100, outflows: 35, balance: 75 });
    expect(closing(paidLater, '2026-12').open.payable.rows).toEqual([]);
  });

  it('stays planned in its month, and is settled in the month it was paid', () => {
    const months = computeMonthlyFlows({ events: paidLater, timelineTypeMap: types });
    const of = (month, side) => [months.get(month)[side].income, months.get(month)[side].expensesFromAvailable];
    expect([of('2026-11', 'scheduled'), of('2026-12', 'scheduled')]).toEqual([[100, 30], [0, 5]]);
    expect([of('2026-11', 'realized'), of('2026-12', 'realized')]).toEqual([[100, 0], [0, 35]]);
    // Paid in the same month they were planned for
    expect([of('2026-11', 'settled'), of('2026-12', 'settled')]).toEqual([[100, 0], [0, 5]]);
    // The forecast moves with the money
    expect([of('2026-11', 'projected'), of('2026-12', 'projected')]).toEqual([[100, 0], [0, 35]]);
  });

  it('counts the same from the ledger, also with a start date', () => {
    const rows = groupLedgerEntries(ledgerEntriesFor(paidLater, types));
    for (const asOfMonth of ['2026-11', '2026-12']) {
      const options = { events: paidLater, timelineTypeMap: types, fromMonth: '2026-11', asOfMonth, horizonMonth: asOfMonth, initialAvailable: 10 };
      const ledgerRows = ledgerSinceStart(rows, { computeFrom: '2026-11-01' });
      expect(computeMoneySummary({ ...options, ledgerRows })).toEqual(computeMoneySummary(options));
    }
  });
});

describe('closed months', () => {
  it('propose today for what is paid after its month is closed, and the due date otherwise', () => {
    expect(paymentDayFor('2026-11-20', '2026-11', '2026-12-16')).toBe('2026-12-16');
    expect(paymentDayFor('2026-12-20', '2026-11', '2026-12-16')).toBe('2026-12-20');
    expect(paymentDayFor('2026-11-20', null, '2026-12-16')).toBe('2026-11-20');
    expect([isInClosedMonth('2026-10-01', '2026-11'), isInClosedMonth('2026-12-01', '2026-11')]).toEqual([true, false]);
  });

  it('lock what is in them, except paying what is overdue', () => {
    const locks = (ev) => closedMonthLocks(ev, '2026-11');
    expect(locks(event('paid', '2026-11-08', 1))).toEqual({ entry: true, money: true });
    expect(locks(event('overdue', '2026-11-08', 1, { status: EventStatus.PENDING }))).toEqual({ entry: true, money: false });
    expect(locks(event('paid late', '2026-11-08', 1, { receiptDate: '2026-12-16' }))).toEqual({ entry: true, money: false });
    expect(locks(event('paid in advance', '2026-12-08', 1, { receiptDate: '2026-11-30' }))).toEqual({ entry: true, money: true });
    expect(locks(event('open', '2026-12-08', 1))).toEqual({ entry: false, money: false });
    expect(locks({ eventType: EventType.TODO, date: '2026-11-08' })).toEqual({ entry: false, money: false });
    expect(closedMonthLocks(event('paid', '2026-11-08', 1), null)).toEqual({ entry: false, money: false });
  });

  it('know when another payment day moves their money', () => {
    const moves = (from, to, closedUntil = '2026-11') => movesClosedMoney(from, to, closedUntil);
    expect([moves('2026-11-16', '2026-12-15'), moves('2026-12-01', '2026-11-30'), moves('2026-11-16', '2026-11-18')]).toEqual([true, true, true]);
    expect([moves('2026-12-16', '2026-12-15'), moves('2026-11-16', '2026-11-16'), moves('2026-11-16', '2026-12-15', null)]).toEqual([false, false, false]);
  });

  it('are closed one at a time, in order and only after they end', () => {
    const can = (closedUntil, startMonth = '2026-03') => (month) => canCloseMonth(month, { closedUntil, startMonth, currentMonth: '2026-12' });
    expect(['2026-09', '2026-10', '2026-11', '2026-12'].map(can('2026-09'))).toEqual([false, true, false, false]);
    expect([can('2025-12', null)('2026-01'), can('2026-11')('2026-12')]).toEqual([true, false]);
    // The first time any month since the start can be chosen
    expect(['2026-02', '2026-03', '2026-11', '2026-12'].map(can(null))).toEqual([false, true, true, false]);
    // The start of the calculation moved to after the last closed month
    expect(['2026-02', '2026-03', '2026-04'].map(can('2026-01'))).toEqual([false, true, false]);
  });

  it('are reopened one at a time, from the last closed one', () => {
    expect(['2026-08', '2026-09', '2026-10'].map((month) => canReopenMonth(month, '2026-09'))).toEqual([false, true, false]);
    expect(canReopenMonth('2026-09', null)).toBe(false);
    expect(closedUntilAfterReopen('2026-01')).toBe('2025-12');
    expect(closedUntilAfterReopen('2026-03', { startMonth: '2026-03' })).toBeNull();
  });
});
