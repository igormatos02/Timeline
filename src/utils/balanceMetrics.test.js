import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../enums/index.js';
import { computeMonthClosing } from '../../shared/finance/monthClosing.js';
import { GENERAL_SPACE_KEY, accountInitialValue, computeSpaceBalances } from '../../shared/finance/savingsSpaces.js';
import { ledgerEntriesFor } from '../../shared/finance/ledgerEntries.js';
import { groupLedgerEntries } from '../../shared/finance/ledgerTotals.js';
import { accumulatedBalances, balanceByMonth, computeBalanceTotals, computePocketsInitialTotal, periodBreakdown } from './balanceMetrics.js';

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
  const board = { events, timelineTypeMap, excludedTimelineIds: new Set(['old-loan']) };

  it('break down the income of the wallet and of the account', () => {
    expect(periodBreakdown({ ...board, fromMonth: '2026-10', toMonth: '2026-12' })).toEqual({ income: 550, spent: 100, loans: 25, left: 425 });
    expect(periodBreakdown({ ...board, fromMonth: '2026-11', toMonth: '2026-11' })).toEqual({ income: 200, spent: 100, loans: 0, left: 100 });
    expect(periodBreakdown({ ...board, fromMonth: '2026-10', toMonth: '2026-12', loanEstimate: 300 })).toEqual({ income: 550, spent: 100, loans: 300, left: 150 });
  });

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
