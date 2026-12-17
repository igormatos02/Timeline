import { ProjectionView } from '../enums/index.js';

/**
 * Figures of the balance header: the net balance done up to now, the balance at the horizon (planned: everything
 * entered; realized: only what was done), the wallet and the account together, and the loans' remaining debt.
 * `totals` comes from computeBalanceTotals; `rawMetrics` are the stored metrics of the balance timeline.
 */
export function balanceHeaderFigures({
  totals,
  rawMetrics = {},
  incomeInitialValue = 0,
  totalPocketsInitial = 0,
  activeLoanTimelines = [],
  isFutureProjection = false,
  projectionView = ProjectionView.PLANNED
}) {
  const {
    realizedIncome = 0,
    realizedExpenses = 0,
    realizedInvestmentsDeductions = 0,
    realizedInvestmentsTotal = 0,
    realizedReceived = 0,
    realizedSpent = 0,
    realizedLoanPaid = 0,
    realizedAmortized = 0,
    plannedReceived = 0,
    plannedSpent = 0,
    settledReceived = 0,
    settledSpent = 0,
    plannedLoanPaidAndDue = 0,
    plannedAmortized = 0
  } = totals;

  const activeLoanTimelinesSum = activeLoanTimelines.reduce((sum, t) => {
    const m = t.loanHeaderResult || t.procedureMetrics || t.metrics || {};
    return sum + Number(m.remainingDebt ?? m.remaining_debt ?? m.remainingBalance ?? m.remaining_balance ?? m.totalDebt ?? m.total_debt ?? t.totalDebt ?? 0);
  }, 0);

  const rawRemainingDebt = rawMetrics.total_remaining_debt ?? rawMetrics.totalRemainingDebt ?? rawMetrics.totalActiveDebt ?? 0;
  const initialBaseRemainingDebt = activeLoanTimelinesSum > 0 ? activeLoanTimelinesSum : rawRemainingDebt;
  const computedRemainingDebt = Math.max(0, initialBaseRemainingDebt - (isFutureProjection ? plannedAmortized : realizedAmortized));

  const realizedPaidExpenses = realizedExpenses + realizedLoanPaid;
  // Saldo Líquido do período (Realizado até o mês atual + Saldo Inicial da timeline de Entrada)
  const netRealizedAccumulated = incomeInitialValue + realizedIncome - realizedPaidExpenses - realizedInvestmentsDeductions;

  // Balance at the horizon, the wallet and the account together: with everything entered up to it, or only with what was done
  const isPlannedView = projectionView === ProjectionView.PLANNED;
  const horizonReceived = isPlannedView ? plannedReceived : settledReceived;
  const horizonSpent = isPlannedView ? plannedSpent : settledSpent;
  const netProjected = incomeInitialValue + totalPocketsInitial + horizonReceived - horizonSpent;

  const finMetrics = {
    ...rawMetrics,
    netRealized: netRealizedAccumulated,
    netProjected,
    incomeInitialValue,
    totalReceived: realizedReceived,
    totalSpent: realizedSpent,
    totalInvested: realizedInvestmentsTotal,
    totalPeriodDueDebt: Math.max(0, plannedLoanPaidAndDue - realizedLoanPaid),
    totalLoanPaid: realizedLoanPaid,
    totalRemainingDebt: computedRemainingDebt,
    totalAmortized: isFutureProjection ? plannedAmortized : (realizedAmortized > 0 ? realizedAmortized : (rawMetrics.total_amortized ?? rawMetrics.totalAmortized ?? 0)),
    totalLoanDebt: rawMetrics.total_loan_debt ?? rawMetrics.totalLoanDebt ?? 0,
    investmentsTotalAccumulated: rawMetrics.investments_total_accumulated ?? rawMetrics.investmentsTotalAccumulated ?? 0
  };

  return { finMetrics, netRealizedAccumulated, isPlannedView, horizonReceived, horizonSpent, netProjected };
}

/** First month the past projection can reach: the calculation start, or the first event when all history counts. */
export function pastStartMonthOf(computeFromMonth, events, currentMonth) {
  if (computeFromMonth && computeFromMonth !== '1900-01') return computeFromMonth;
  let earliest = currentMonth;
  (events || []).forEach((ev) => {
    const mk = ev?.date ? ev.date.substring(0, 7) : null;
    if (mk && mk < earliest) earliest = mk;
  });
  return earliest;
}
