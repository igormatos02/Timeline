import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../enums/index.js';
import { computeMonthClosing } from '../../shared/finance/monthClosing.js';
import { GENERAL_SPACE_KEY, accountInitialValue, computeSpaceBalances } from '../../shared/finance/savingsSpaces.js';
import { ledgerEntriesFor } from '../../shared/finance/ledgerEntries.js';
import { groupLedgerEntries } from '../../shared/finance/ledgerTotals.js';
import { accumulatedBalances, balanceByMonth, computeBalanceTotals, computePocketsInitialTotal, pendingByPlace, pendingOfAccount, plannedBalances, settledBalances } from './balanceMetrics.js';

const account = { id: 'account', type: TimelineType.INVESTMENT, initialValue: 1000 };
const wallet = { id: 'wallet', type: TimelineType.WALLET, initialValue: 70 };
const pockets = [{ id: 'p1', initialValue: 200 }, { id: 'p2', initialValue: 50 }];

describe('initial value of the account', () => {
  it('adds the account and its pockets, without the wallet', () => {
    expect(computePocketsInitialTotal({ pockets, timelines: [wallet, account] })).toBe(1250);
  });

  it('counts the account without pockets and the pockets without an account value', () => {
    expect(computePocketsInitialTotal({ timelines: [account] })).toBe(1000);
    expect(computePocketsInitialTotal({ pockets, timelines: [{ ...account, initialValue: 0 }] })).toBe(250);
  });

  it('does not count twice the pockets that also come inside the timeline', () => {
    expect(computePocketsInitialTotal({ pockets, timelines: [{ ...account, pockets }] })).toBe(1250);
  });

  it('matches the balance of the spaces when there are no movements', () => {
    const balances = computeSpaceBalances({ pockets, generalInitial: accountInitialValue(account) });

    expect(balances.get(GENERAL_SPACE_KEY)).toBe(1000);
    expect([...balances.values()].reduce((sum, value) => sum + value, 0)).toBe(1250);
  });
});

describe('total of the balance header', () => {
  it('is the wallet and the account together, as in the closing of the month', () => {
    const event = (id, amount, eventType, status, extra = {}) => ({ id, eventId: id, date: '2026-12-05', amount, eventType, status, timelineId: 'wallet', ...extra });
    const inAccount = { timelineId: 'account' };
    const events = [
      event('fee', 900, EventType.INCOME, EventStatus.RECEIVED),
      event('light', 40.5, EventType.EXPENSE, EventStatus.PAID),
      event('save', 100, EventType.INVESTMENT, EventStatus.COMPLETED, inAccount),
      event('bank-fee', 200, EventType.INVESTMENT, EventStatus.COMPLETED, { ...inAccount, isExternal: true }),
      event('back', 30, EventType.WITHDRAWAL, EventStatus.COMPLETED, inAccount),
      event('works', 2500, EventType.POCKET_EXPENSE, EventStatus.PAID, inAccount),
      event('late', 999, EventType.INCOME, EventStatus.PENDING)
    ];
    const timelines = [wallet, account];
    const timelineTypeMap = new Map(timelines.map((tl) => [tl.id, tl.type]));
    const month = '2026-12';
    const totals = computeBalanceTotals({ events, timelineTypeMap, computeFromMonth: '2026-01', currentMonthStr: month, targetHorizonMonthStr: month });
    const balances = accumulatedBalances(totals, { walletInitial: 70, accountInitial: computePocketsInitialTotal({ pockets, timelines }) });
    const closing = computeMonthClosing({ events, timelineTypeMap, pockets, fromMonth: '2026-01', month, initialAvailable: 70, initialSavings: 1000 });

    expect(balances).toEqual({ wallet: 859.5, account: -980, total: -120.5 });
    expect(balances).toEqual({ wallet: closing.wallet.balance, account: closing.account.balance, total: closing.total.balance });
    // The lines under it: what came in and went out, without the 100 and the 30 that only changed place
    expect([totals.realizedReceived, totals.realizedSpent]).toEqual([1100, 2540.5]);
    expect([totals.realizedReceived, totals.realizedSpent]).toEqual([closing.total.income, closing.total.outflows]);
    expect(closing.total.opening + totals.realizedReceived - totals.realizedSpent).toBe(balances.total);
  });

  it('projects the wallet and the account with everything up to the horizon settled', () => {
    const event = (id, date, amount, eventType, status, extra = {}) => ({ id, eventId: id, date, amount, eventType, status, timelineId: 'wallet', ...extra });
    const inAccount = { timelineId: 'account' };
    const events = [
      event('paid', '2026-11-05', 300, EventType.INCOME, EventStatus.RECEIVED),
      event('late', '2026-10-05', 50, EventType.INCOME, EventStatus.PENDING),
      event('bank-fee', '2026-12-05', 20, EventType.INVESTMENT, EventStatus.PENDING, { ...inAccount, isExternal: true }),
      event('to-bank', '2026-12-06', 500, EventType.INVESTMENT, EventStatus.PENDING, inAccount),
      event('works', '2026-12-07', 80, EventType.POCKET_EXPENSE, EventStatus.PENDING, inAccount),
      event('tenth', '2026-09-01', 0.1, EventType.EXPENSE, EventStatus.PAID),
      event('fifth', '2026-09-02', 0.2, EventType.EXPENSE, EventStatus.PAID),
      event('next', '2027-01-05', 40, EventType.EXPENSE, EventStatus.PENDING),
      event('early', '2027-01-06', 10, EventType.INCOME, EventStatus.RECEIVED),
      event('cancelled', '2026-12-08', 999, EventType.EXPENSE, EventStatus.CANCELLED)
    ];
    const timelineTypeMap = new Map([wallet, account].map((tl) => [tl.id, tl.type]));
    const at = (targetHorizonMonthStr) => {
      const totals = computeBalanceTotals({ events, timelineTypeMap, computeFromMonth: null, currentMonthStr: '2026-12', targetHorizonMonthStr });
      return [totals.pendingReceived, totals.pendingSpent, Math.round((totals.plannedReceived - totals.plannedSpent) * 100) / 100];
    };

    expect(at('2026-12')).toEqual([70, 80, 289.7]);
    expect(at('2027-01')).toEqual([70, 120, 259.7]);
    expect(at('2026-10')).toEqual([50, 0, 49.7]);
  });

  it('shows up to a past month what was planned in it and what was really done', () => {
    const event = (id, date, amount, status, receiptDate = null) => ({ id, eventId: id, date, amount, receiptDate, eventType: EventType.EXPENSE, status, timelineId: 'wallet' });
    const events = [
      event('on-time', '2026-11-05', 30, EventStatus.PAID, '2026-11-06'),
      event('paid-later', '2026-11-16', 50, EventStatus.PAID, '2026-12-15'),
      event('late', '2026-11-20', 7, EventStatus.PENDING)
    ];
    const timelineTypeMap = new Map([[wallet.id, wallet.type]]);
    const ledgerRows = groupLedgerEntries(ledgerEntriesFor(events, timelineTypeMap));
    const at = (targetHorizonMonthStr, rows) => {
      const totals = computeBalanceTotals({ events, timelineTypeMap, computeFromMonth: null, currentMonthStr: '2026-12', targetHorizonMonthStr, ledgerRows: rows });
      return [totals.plannedSpent, totals.settledSpent, totals.pendingSpent];
    };

    [null, ledgerRows].forEach((rows) => {
      expect(at('2026-11', rows)).toEqual([87, 30, 7]);
      expect(at('2026-12', rows)).toEqual([87, 80, 7]);
    });
  });
});

describe('charts of the balance header', () => {
  const event = (id, date, amount, eventType, status, extra = {}) => ({ id, eventId: id, date, amount, eventType, status, timelineId: 'wallet', ...extra });
  const inAccount = { timelineId: 'account' };
  const timelineTypeMap = new Map([[wallet.id, wallet.type], [account.id, account.type], ['loan', TimelineType.LOAN], ['old-loan', TimelineType.LOAN]]);
  const events = [
    event('fee', '2026-10-05', 300, EventType.INCOME, EventStatus.RECEIVED),
    event('bank-fee', '2026-11-05', 200, EventType.INVESTMENT, EventStatus.COMPLETED, { ...inAccount, isExternal: true }),
    event('light', '2026-11-06', 40, EventType.EXPENSE, EventStatus.PAID),
    event('works', '2026-11-07', 60, EventType.POCKET_EXPENSE, EventStatus.PAID, inAccount),
    event('to-bank', '2026-11-08', 100, EventType.INVESTMENT, EventStatus.COMPLETED, inAccount),
    event('to-cash', '2026-12-08', 70, EventType.WITHDRAWAL, EventStatus.COMPLETED, inAccount),
    event('late', '2026-12-09', 50, EventType.INCOME, EventStatus.PENDING),
    event('loan', '2026-12-10', 25, EventType.LOAN_INSTALLMENT, EventStatus.PAID, { timelineId: 'loan' }),
    event('old-loan', '2026-12-10', 999, EventType.LOAN_INSTALLMENT, EventStatus.PAID, { timelineId: 'old-loan' })
  ];

  it('start the accumulated line at the initial values and end it at the total of the header', () => {
    const known = events.filter((ev) => ev.id !== 'old-loan');
    const months = balanceByMonth({ events: known, timelineTypeMap, months: ['2026-11', '2026-12'], initial: 1070, side: 'realized' });
    const totals = computeBalanceTotals({ events: known, timelineTypeMap, currentMonthStr: '2026-12', targetHorizonMonthStr: '2026-12' });

    expect([...months.values()]).toEqual([
      { income: 200, outflows: 100, result: 100, balance: 1470 },
      { income: 0, outflows: 25, result: -25, balance: 1445 }
    ]);
    expect(months.get('2026-12').balance).toBe(accumulatedBalances(totals, { walletInitial: 70, accountInitial: 1000 }).total);
    expect(balanceByMonth({ events: known, timelineTypeMap, months: ['2026-12'], initial: 1070 }).get('2026-12').balance).toBe(1495);
  });
});

describe('summary of the balance header', () => {
  const event = (id, date, amount, eventType, status, extra = {}) => ({ id, eventId: id, date, amount, eventType, status, timelineId: 'wallet', ...extra });
  const inAccount = { timelineId: 'account' };
  const timelineTypeMap = new Map([wallet, account].map((tl) => [tl.id, tl.type]));
  const events = [
    event('fee-paid', '2026-11-05', 900, EventType.INCOME, EventStatus.RECEIVED),
    event('fee-late', '2026-11-20', 300, EventType.INCOME, EventStatus.PENDING),
    event('bank-late', '2026-12-01', 50, EventType.INVESTMENT, EventStatus.PENDING, { ...inAccount, isExternal: true }),
    event('light-late', '2026-12-02', 40, EventType.EXPENSE, EventStatus.PENDING),
    event('works-late', '2026-12-03', 200, EventType.POCKET_EXPENSE, EventStatus.PENDING, inAccount),
    event('save-late', '2026-12-04', 100, EventType.INVESTMENT, EventStatus.PENDING, inAccount),
    event('fee-next', '2027-01-10', 300, EventType.INCOME, EventStatus.PENDING),
    event('light-next', '2027-02-02', 45, EventType.EXPENSE, EventStatus.PENDING)
  ];

  it('counts the late ones per place, without the money that only changes place', () => {
    const late = pendingByPlace({ events, timelineTypeMap, beforeDay: '2026-12-18' });
    expect(late.income).toEqual({ [TimelineType.WALLET]: { count: 1, amount: 300 }, [TimelineType.INVESTMENT]: { count: 1, amount: 50 } });
    expect(late.outflows).toEqual({ [TimelineType.WALLET]: { count: 1, amount: 40 }, [TimelineType.INVESTMENT]: { count: 1, amount: 200 } });
  });

  it('counts every pending one up to the horizon, the late ones included', () => {
    const planned = pendingByPlace({ events, timelineTypeMap, toMonth: '2027-01' });
    expect(planned.income[TimelineType.WALLET]).toEqual({ count: 2, amount: 600 });
    expect(planned.outflows[TimelineType.WALLET]).toEqual({ count: 1, amount: 40 });
  });

  it('gives the balances at the horizon with the pending ones, and today with only what was done', () => {
    const totals = computeBalanceTotals({ events, timelineTypeMap, computeFromMonth: '2026-01', currentMonthStr: '2026-12', targetHorizonMonthStr: '2027-01' });
    const initials = { walletInitial: 70, accountInitial: 1000 };
    expect(accumulatedBalances(totals, initials)).toEqual({ wallet: 970, account: 1000, total: 1970 });
    // Wallet: 70 + 900 + 300 + 300 - 40 - 100 (to the account); account: 1000 + 50 + 100 - 200
    expect(plannedBalances(totals, initials)).toEqual({ wallet: 1430, account: 950, total: 2380 });
  });

  it('gives the settled balances at a past month, and the ones of today at the current month', () => {
    const initials = { walletInitial: 70, accountInitial: 1000 };
    const withLater = [...events, event('fee-dec', '2026-12-01', 400, EventType.INCOME, EventStatus.RECEIVED)];
    const at = (month) => computeBalanceTotals({ events: withLater, timelineTypeMap, computeFromMonth: '2026-01', currentMonthStr: '2026-12', targetHorizonMonthStr: month });
    expect(settledBalances(at('2026-11'), initials)).toEqual({ wallet: 970, account: 1000, total: 1970 });
    expect(settledBalances(at('2026-12'), initials)).toEqual(accumulatedBalances(at('2026-12'), initials));
    expect(settledBalances(at('2026-12'), initials).total).toBe(2370);
  });
});

describe('pending of the account header', () => {
  const typeMap = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT]]);
  const move = (id, date, amount, eventType, extra = {}) => ({ id, eventId: id, date, amount, eventType, status: EventStatus.PENDING, timelineId: 'account', ...extra });
  const events = [
    move('from-outside', '2026-12-01', 50, EventType.INVESTMENT, { isExternal: true }),
    move('from-wallet', '2026-12-04', 100, EventType.INVESTMENT),
    move('works', '2026-12-03', 200, EventType.POCKET_EXPENSE),
    move('to-wallet', '2026-12-05', 30, EventType.WITHDRAWAL),
    move('into-reserve', '2026-12-06', 70, EventType.POCKET_TRANSFER, { targetPocketId: 'roof' }),
    move('light', '2026-12-02', 40, EventType.EXPENSE, { timelineId: 'wallet' }),
    move('next-works', '2027-02-03', 90, EventType.POCKET_EXPENSE),
    move('done', '2026-12-01', 500, EventType.INVESTMENT, { status: EventStatus.COMPLETED, isExternal: true })
  ];

  it('counts the late deposits as income and the account expenses and withdrawals as outflows', () => {
    const late = pendingOfAccount({ events, timelineTypeMap: typeMap, beforeDay: '2026-12-18' });
    expect(late).toEqual({ income: { count: 2, amount: 150 }, outflows: { count: 2, amount: 230 } });
  });

  it('counts every pending one up to the horizon month', () => {
    expect(pendingOfAccount({ events, timelineTypeMap: typeMap, toMonth: '2027-02' }).outflows).toEqual({ count: 3, amount: 320 });
    expect(pendingOfAccount({ events, timelineTypeMap: typeMap, toMonth: '2026-11' }).income.count).toBe(0);
  });
});
