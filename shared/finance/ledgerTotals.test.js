import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../enums/index.js';
import { computeFinancialPosition } from './financialPosition.js';
import { ledgerEntriesFor } from './ledgerEntries.js';
import { currentLedgerRows, groupLedgerEntries, ledgerPosition, ledgerSpaces } from './ledgerTotals.js';
import { computeMoneySummary } from './moneySummary.js';
import { computeSpaceBalances } from './savingsSpaces.js';

const types = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT], ['loan', TimelineType.LOAN]]);
const pockets = [{ id: 'p1', name: 'Works', initial_value: 50 }];
const event = (id, date, amount, extra = {}) => ({
  id, eventId: id, date, amount, timelineId: 'wallet', eventType: EventType.INCOME, status: EventStatus.RECEIVED, ...extra
});
const account = { timelineId: 'account', eventType: EventType.INVESTMENT, status: EventStatus.COMPLETED };
const events = [
  event('fee', '2026-09-08', 200.1),
  event('fee2', '2026-10-08', 200.2),
  event('late', '2026-11-08', 70, { status: EventStatus.PENDING }),
  event('light', '2026-10-03', 30, { eventType: EventType.EXPENSE, status: EventStatus.PAID }),
  event('loan', '2026-10-04', 15, { timelineId: 'loan', eventType: EventType.LOAN_INSTALLMENT, status: EventStatus.PAID }),
  event('in', '2026-10-05', 500, { ...account, isExternal: true }),
  event('save', '2026-10-06', 60, account),
  event('out', '2026-11-20', 40, { ...account, eventType: EventType.WITHDRAWAL }),
  event('gone', '2026-11-21', 25, { ...account, eventType: EventType.WITHDRAWAL, isExternal: true }),
  event('works', '2026-11-22', 12, { ...account, eventType: EventType.POCKET_EXPENSE, pocketId: 'p1' }),
  event('move', '2026-11-25', 35, { ...account, eventType: EventType.POCKET_TRANSFER, targetPocketId: 'p1' })
];
const rowsOf = (list) => groupLedgerEntries(ledgerEntriesFor(list, types));
const rounded = (totals) => Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, Math.round(value * 100) / 100 + 0]));

describe('balances from the ledger sums', () => {
  it('have the same totals as the calculation from the movements, for any period', () => {
    for (const fromMonth of [null, '1900-01', '2026-10']) {
      for (const asOfMonth of ['2026-08', '2026-10', '2026-11']) {
        const { realized } = computeFinancialPosition({ events, timelineTypeMap: types, fromMonth, asOfMonth, horizonMonth: asOfMonth });
        expect(rounded(ledgerPosition(rowsOf(events), { fromMonth, asOfMonth }))).toEqual(rounded(realized));
      }
    }
  });

  it('have the same balance of each space, up to a month or of everything', () => {
    for (const upToMonth of [null, '2026-10', '2026-11']) {
      const calculated = computeSpaceBalances({ events, pockets, timelineTypeMap: types, upToMonth, generalInitial: 1000 });
      expect(rounded(Object.fromEntries(ledgerSpaces(rowsOf(events), { pockets, generalInitial: 1000, upToMonth }))))
        .toEqual(rounded(Object.fromEntries(calculated)));
    }
  });

  it('give the same "where is my money"', () => {
    const options = { events, timelineTypeMap: types, pockets, asOfMonth: '2026-11', horizonMonth: '2027-11', initialAvailable: 100, initialSavings: 1000 };

    expect(computeMoneySummary({ ...options, ledgerRows: rowsOf(events) })).toEqual(computeMoneySummary(options));
  });
});

describe('a change on screen', () => {
  const ledger = { rows: rowsOf(events), events };
  const available = (rows) => Math.round(ledgerPosition(rows, { asOfMonth: '2026-11' }).availableNet * 100) / 100;

  it('keeps the sums of the server while nothing changes', () => {
    expect(currentLedgerRows(ledger, events, types)).toBe(ledger.rows);
  });

  it('shows at once, in any month: paid, corrected, back to pending or deleted', () => {
    const start = available(ledger.rows);
    const after = (change) => available(currentLedgerRows(ledger, events.map(change).filter(Boolean), types));
    const when = (id, result) => (ev) => (ev.id === id ? result(ev) : ev);

    expect(after(when('late', (ev) => ({ ...ev, status: EventStatus.RECEIVED })))).toBeCloseTo(start + 70);
    expect(after(when('fee', (ev) => ({ ...ev, amount: 210.1 })))).toBeCloseTo(start + 10);
    expect(after(when('fee2', (ev) => ({ ...ev, status: EventStatus.PENDING })))).toBeCloseTo(start - 200.2);
    expect(after(when('light', () => null))).toBeCloseTo(start + 30);
  });

  it('keeps the value of the ledger in what was not touched', () => {
    // The ledger has another value for this month (it stays as it was when it was done)
    const own = { rows: rowsOf(events.map((ev) => (ev.id === 'fee' ? { ...ev, amount: 150.1 } : ev))), events };
    const paid = events.map((ev) => (ev.id === 'late' ? { ...ev, status: EventStatus.RECEIVED } : ev));

    expect(available(currentLedgerRows(own, paid, types))).toBeCloseTo(available(own.rows) + 70);
  });
});
