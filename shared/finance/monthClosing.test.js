import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, ExpenseEventCategory, IncomeEventCategory, MovementKind, TimelineType } from '../enums/index.js';
import { ClosingPlace, computeMonthClosing } from './monthClosing.js';

const types = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT], ['loan', TimelineType.LOAN]]);
const event = (id, date, amount, extra = {}) => ({
  id, eventId: id, date, amount, timelineId: 'wallet', eventType: EventType.INCOME, status: EventStatus.RECEIVED, category: IncomeEventCategory.CONDO_PAYMENT, ...extra
});
const expense = { eventType: EventType.EXPENSE, status: EventStatus.PAID, category: ExpenseEventCategory.ELECTRICITY };
const account = { timelineId: 'account', eventType: EventType.INVESTMENT, status: EventStatus.COMPLETED };
const events = [
  event('old', '2025-12-08', 7),
  event('fee', '2026-09-08', 200.1),
  event('bank-fee', '2026-10-05', 500, { ...account, isExternal: true, category: IncomeEventCategory.CONDO_PAYMENT }),
  event('light', '2026-10-03', 30.3, expense),
  event('bank-light', '2026-10-04', 12, { ...account, eventType: EventType.POCKET_EXPENSE, category: ExpenseEventCategory.ELECTRICITY }),
  event('loan', '2026-10-06', 15, { timelineId: 'loan', eventType: EventType.LOAN_INSTALLMENT, status: EventStatus.PAID }),
  event('save', '2026-10-07', 60, account),
  event('back', '2026-10-09', 40, { ...account, eventType: EventType.WITHDRAWAL }),
  event('gone', '2026-10-10', 25, { ...account, eventType: EventType.WITHDRAWAL, isExternal: true }),
  event('move', '2026-10-11', 35, { ...account, eventType: EventType.POCKET_TRANSFER, targetPocketId: 'p1' }),
  event('late', '2026-10-12', 999, { status: EventStatus.PENDING }),
  event('cancelled', '2026-10-12', 999, { status: EventStatus.CANCELLED }),
  event('next', '2026-11-08', 70)
];
const closing = (extra = {}) => computeMonthClosing({
  events, timelineTypeMap: types, pockets: [{ id: 'p1', initial_value: 50 }], month: '2026-10', initialAvailable: 100, initialSavings: 1000, ...extra
});
const cents = (value) => Math.round(value * 100);

describe('closing of a month', () => {
  it('has the balances at its end: only what is done, up to that month', () => {
    const { wallet, account: bank, total } = closing();

    // 100 + 7 + 200.10 + 40 back from the bank - 30.30 - 15 - 60 to the bank
    expect(wallet).toEqual({ opening: 100, income: 247.1, outflows: 105.3, balance: 241.8 });
    // 1000 + 50 of the pocket + 500 + 60 - 12 - 40 - 25
    expect(bank).toEqual({ opening: 1050, income: 560, outflows: 77, balance: 1533 });
    expect(total.balance).toBe(1774.8);
  });

  it('compares what was planned for the month with what was received and paid in it', () => {
    const paidLate = { ...events[1], date: '2026-10-08', id: 'late-fee', amount: 50, receiptDate: '2026-11-03' };
    const fromBefore = event('september-light', '2026-09-20', 20, { ...expense, receiptDate: '2026-10-02' });
    const early = event('early-fee', '2026-10-15', 5, { receiptDate: '2026-09-28' });
    const result = closing({ events: [...events, paidLate, fromBefore, early] });

    // Planned: 500 + 999 pending + 50 paid in November + 5 paid in September; the bill of September is not of this month
    expect(result.planned).toEqual({ income: 1554, outflows: 82.3, result: 1471.7 });
    expect(result.settled).toEqual({ income: 500, outflows: 102.3, result: 397.7 });
    // What explains the difference, with what was still open at the end of the month (999 and the 50 paid later)
    expect(result.shifted.received).toMatchObject({ rows: [{ name: '', date: '2026-09-20', paidOn: '2026-10-02', amount: -20 }], total: -20 });
    expect(result.shifted.advanced).toMatchObject({ rows: [{ date: '2026-10-15', paidOn: '2026-09-28', amount: 5 }], total: 5 });
    expect(cents(result.settled.result - result.planned.result)).toBe(cents(result.shifted.received.total - result.shifted.advanced.total - result.open.receivable.total));
    // Of a period: the settled side is the same money as the closing
    const period = closing({ events: [...events, paidLate, fromBefore], periodFrom: '2026-09' });
    expect(period.settled).toMatchObject({ income: period.total.income, outflows: period.total.outflows });
    expect(period.planned).toEqual({ income: 1749.1, outflows: 102.3, result: 1646.8 });
    expect([period.shifted.received.rows.length, period.shifted.advanced.rows.length]).toEqual([0, 0]);
  });

  it('an initial value of zero is never a negative zero', () => {
    const { wallet, total } = computeMonthClosing({ events: [event('a', '2026-10-01', 0.1), event('b', '2026-10-02', 0.2)], timelineTypeMap: types, month: '2026-10' });

    expect([wallet.opening, total.opening].map((value) => Object.is(value, 0))).toEqual([true, true]);
  });

  it('the total leaves out the money that only changed place', () => {
    expect(closing().total).toEqual({ opening: 1150, income: 707.1, outflows: 82.3, balance: 1774.8 });
  });

  it('joins a category of the wallet and of the account, and the tables add up to the total', () => {
    const { categories, total } = closing();

    expect(categories.income).toEqual([{ group: 'income', key: 'condo_payment', wallet: 207.1, account: 500, total: 707.1, percent: 100 }]);
    expect(categories.outflows.map((row) => [row.key, row.wallet, row.account, row.total]))
      .toEqual([['electricity', 30.3, 12, 42.3], ['outsideWithdrawals', 0, 25, 25], ['installments', 15, 0, 15]]);
    expect(cents(categories.outflows.reduce((sum, row) => sum + row.percent, 0))).toBe(10000);
    expect(cents(categories.outflows.reduce((sum, row) => sum + row.total, 0))).toBe(cents(total.outflows));
  });

  it('of a period: opens with the balance before it, and ends with the same balance', () => {
    const all = closing();
    const october = closing({ periodFrom: '2026-10' });

    // Before October: 100 + 7 + 200.10
    expect(october.wallet).toEqual({ opening: 307.1, income: 40, outflows: 105.3, balance: 241.8 });
    expect(october.account).toEqual(all.account);
    expect(october.total).toEqual({ opening: 1357.1, income: 500, outflows: 82.3, balance: all.total.balance });
    expect(october.categories.income).toEqual([{ group: 'income', key: 'condo_payment', wallet: 0, account: 500, total: 500, percent: 100 }]);
    expect(october.open).toEqual(all.open);
  });

  it('lists what is still open up to the end of the month, apart from what only changes place', () => {
    const pending = { status: EventStatus.PENDING };
    const more = [
      ...events,
      event('older', '2026-08-31', 10, { ...pending, title: 'Older', obligationPersonId: 'ana' }),
      event('water', '2026-10-31', 20, { ...expense, ...pending }),
      event('to-bank', '2026-10-20', 30, { ...account, ...pending }),
      event('after', '2026-11-01', 40, pending)
    ];
    const { open, wallet } = closing({ events: more });

    expect(open.receivable.rows.map((row) => [row.date, row.amount])).toEqual([['2026-08-31', 10], ['2026-10-12', 999]]);
    expect(open.receivable.rows[0]).toEqual({ date: '2026-08-31', name: 'Older', personId: 'ana', amount: 10 });
    expect(open.receivable.total).toBe(1009);
    expect(open.payable).toMatchObject({ total: 20, rows: [{ date: '2026-10-31' }] });
    expect(open.moves).toMatchObject({ total: 30, rows: [{ date: '2026-10-20' }] });
    expect(wallet).toEqual(closing().wallet);
    // Still owed: open from before the start too
    expect(closing({ events: more, fromMonth: '2026-09' }).open.receivable.total).toBe(1009);
  });

  it('always adds up, for any month and any start of the calculation', () => {
    for (const month of ['2025-11', '2025-12', '2026-09', '2026-10', '2026-11']) {
      for (const fromMonth of [null, '1900-01', '2026-01', '2026-10']) {
        const result = closing({ month, fromMonth });
        for (const row of [result.wallet, result.account, result.total]) {
          expect(cents(row.opening) + cents(row.income) - cents(row.outflows)).toBe(cents(row.balance));
        }
        expect(cents(result.wallet.balance) + cents(result.account.balance)).toBe(cents(result.total.balance));
        expect(cents(result.wallet.opening) + cents(result.account.opening)).toBe(cents(result.total.opening));
      }
    }
  });
});

// Every movement received or paid in the month, day by day, to audit it
describe('movements done in the month', () => {
  const types = new Map([['w', TimelineType.WALLET], ['a', TimelineType.INVESTMENT]]);
  const ev = (id, date, amount, extra = {}) => ({ id, title: id, date, amount, timelineId: 'w', eventType: EventType.INCOME, status: EventStatus.RECEIVED, ...extra });
  const events = [
    ev('late', '2026-03-31', 20, { receiptDate: '2026-05-20' }),
    ev('on-time', '2026-05-10', 30, { receiptDate: '2026-05-02', contYear: 202603 }),
    ev('ahead', '2026-06-30', 20, { receiptDate: '2026-05-15' }),
    ev('april', '2026-04-10', 50),
    ev('owed', '2026-05-12', 40, { status: EventStatus.PENDING }),
    ev('light', '2026-05-08', 12, { eventType: EventType.EXPENSE, status: EventStatus.PAID }),
    ev('withdrawal', '2026-05-16', 400, { timelineId: 'a', eventType: EventType.WITHDRAWAL, status: EventStatus.COMPLETED })
  ];
  const { done, total } = computeMonthClosing({ events, timelineTypeMap: types, month: '2026-05', periodFrom: '2026-05' });

  it('lists by the day it was done, whatever month it was entered on, and adds up to the totals', () => {
    expect(done.income.rows.map((row) => [row.paidOn, row.name])).toEqual([['2026-05-02', 'on-time'], ['2026-05-15', 'ahead'], ['2026-05-20', 'late']]);
    expect(done.income.rows.map((row) => row.receiptNumber)).toEqual([202603, null, null]);
    expect(done.income.total).toBe(total.income);
    expect(done.outflows.rows.map((row) => [row.name, row.amount, row.place])).toEqual([['light', 12, ClosingPlace.WALLET]]);
    expect(done.outflows.total).toBe(total.outflows);
  });

  it('lists the money moved between the wallet and the account apart', () => {
    expect(done.moves.rows.map((row) => [row.name, row.kind])).toEqual([['withdrawal', MovementKind.WITHDRAWAL]]);
  });
});
