import { describe, expect, it } from 'vitest';
import { ProjectionView } from '../enums/index.js';
import { balanceHeaderFigures, pastStartMonthOf } from './balanceHeaderFigures.js';

const totals = {
  realizedIncome: 1000,
  realizedExpenses: 300,
  realizedInvestmentsDeductions: 100,
  realizedInvestmentsTotal: 100,
  realizedReceived: 1000,
  realizedSpent: 300,
  realizedLoanPaid: 50,
  realizedAmortized: 20,
  plannedReceived: 1500,
  plannedSpent: 700,
  settledReceived: 1100,
  settledSpent: 400,
  plannedLoanPaidAndDue: 80,
  plannedAmortized: 60
};
const base = { totals, incomeInitialValue: 200, totalPocketsInitial: 50 };

describe('balanceHeaderFigures', () => {
  it('nets what was done up to now from the wallet start', () => {
    // 200 + 1000 - (300 + 50) - 100
    expect(balanceHeaderFigures(base).finMetrics.netRealized).toBe(750);
  });

  it('projects the horizon with everything entered (planned) or only what was done (realized)', () => {
    const planned = balanceHeaderFigures({ ...base, projectionView: ProjectionView.PLANNED });
    expect(planned.netProjected).toBe(200 + 50 + 1500 - 700);
    const realized = balanceHeaderFigures({ ...base, projectionView: ProjectionView.REALIZED });
    expect(realized.isPlannedView).toBe(false);
    expect(realized.netProjected).toBe(200 + 50 + 1100 - 400);
  });

  it('takes the debt from the active loans, less what was amortized up to the horizon', () => {
    const loans = [{ metrics: { remainingDebt: 1000 } }, { loanHeaderResult: { remaining_debt: 500 } }];
    expect(balanceHeaderFigures({ ...base, activeLoanTimelines: loans }).finMetrics.totalRemainingDebt).toBe(1480);
    expect(balanceHeaderFigures({ ...base, activeLoanTimelines: loans, isFutureProjection: true }).finMetrics.totalRemainingDebt).toBe(1440);
  });

  it('falls back to the stored debt and never goes below zero', () => {
    expect(balanceHeaderFigures({ ...base, rawMetrics: { totalRemainingDebt: 10 } }).finMetrics.totalRemainingDebt).toBe(0);
    expect(balanceHeaderFigures({ ...base, rawMetrics: { total_remaining_debt: 100 } }).finMetrics.totalRemainingDebt).toBe(80);
  });

  it('shows the loan amounts still due in the period', () => {
    expect(balanceHeaderFigures(base).finMetrics.totalPeriodDueDebt).toBe(30);
    expect(balanceHeaderFigures({ ...base, totals: { ...totals, realizedLoanPaid: 90 } }).finMetrics.totalPeriodDueDebt).toBe(0);
  });
});

describe('pastStartMonthOf', () => {
  it('starts at the calculation start, or at the first event when all history counts', () => {
    expect(pastStartMonthOf('2026-03', [{ date: '2025-01-10' }], '2026-12')).toBe('2026-03');
    expect(pastStartMonthOf('1900-01', [{ date: '2025-07-10' }, { date: '2026-02-01' }, {}], '2026-12')).toBe('2025-07');
    expect(pastStartMonthOf(null, [], '2026-12')).toBe('2026-12');
  });
});
