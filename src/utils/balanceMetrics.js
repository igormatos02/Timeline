import { EventType, TimelineType, normalizeTimelineType } from '../enums/index.js';
import { classifyMovement } from '../../shared/finance/movements.js';
import { accountInitialTotal } from '../../shared/finance/savingsSpaces.js';
import { ledgerPosition } from '../../shared/finance/ledgerTotals.js';
import { computeFinancialPosition, computeMonthlyFlows, getMonthRowFlows, MonthFlowView, sumMonthlyFlows } from '../../shared/finance/financialPosition.js';

/**
 * Initial value of the account: its own opening balance and the one of its pockets (used in "Poupado" of the balance header).
 */
export function computePocketsInitialTotal({ pockets = [], timelines = [], events = [] }) {
    // `pockets` has the pockets of the whole board; without it, the ones that come inside the timelines are used
    const hasPockets = Array.isArray(pockets) && pockets.length > 0;
    const accounts = (timelines || []).filter((tl) => normalizeTimelineType(tl?.type) === TimelineType.INVESTMENT);
    let sum = accounts.reduce(
      (total, account) => total + accountInitialTotal({ account, pockets: hasPockets ? [] : account.pockets }),
      hasPockets ? accountInitialTotal({ pockets }) : 0
    );
    if (hasPockets) return sum;

    if (sum === 0) {
      const seenInitial = new Set();
      (events || []).forEach((ev) => {
        const isInvestmentEv = ev.eventType === EventType.INVESTMENT || ev.isInvestment === true || Boolean(ev.pocketId || ev.pocket_id);
        if (isInvestmentEv && Number(ev.initialInvestedAmount || 0) > 0 && (ev.isFirstOccurrence || !ev.isProjected)) {
          const key = ev.pocketId || ev.pocket_id || ev.seriesId || ev.eventId || ev.id;
          if (!seenInitial.has(key)) {
            sum += Number(ev.initialInvestedAmount);
            seenInitial.add(key);
          }
        }
      });
    }
    return sum;
}

/**
 * Classifies an event the way the balance timeline does — delegates to the shared financial engine
 * (shared/finance/movements.js), the single source of the movement rules.
 */
export function classifyBalanceEvent(ev, timelineTypeMap = new Map()) {
  return classifyMovement(ev, timelineTypeMap);
}

const cents = (value) => Math.round(value * 100) / 100;

// Of the whole board: from / to the outside. Money moved between the wallet and the account is in neither
const receivedOf = (position) => position.income + position.depositsExternal;
const spentOf = (position) => position.expensesFromAvailable + position.loanPaid + position.savingsExpenses + position.withdrawalsExternal;

/**
 * Realized (up to the current month) and planned (up to the horizon) totals of the balance timeline.
 * `ledgerRows`: sums of the ledger for the realized ones (null = calculated from the events).
 * Shared by the balance header and the individual header (timeboard summary for individual users).
 */
export function computeBalanceTotals({ events = [], timelineTypeMap = new Map(), computeFromMonth, currentMonthStr, targetHorizonMonthStr, ledgerRows = null }) {
  const { realized: calculated, planned } = computeFinancialPosition({
    events,
    timelineTypeMap,
    fromMonth: computeFromMonth,
    asOfMonth: currentMonthStr,
    horizonMonth: targetHorizonMonthStr
  });
  const realized = ledgerRows ? ledgerPosition(ledgerRows, { fromMonth: computeFromMonth, asOfMonth: currentMonthStr }) : calculated;
  const settledByHorizon = targetHorizonMonthStr === currentMonthStr ? calculated : computeFinancialPosition({
    events,
    timelineTypeMap,
    fromMonth: computeFromMonth,
    asOfMonth: targetHorizonMonthStr,
    horizonMonth: targetHorizonMonthStr
  }).realized;
  // Done up to the horizon, from the same source as the realized ones (so they match at the current month)
  const settled = ledgerRows ? ledgerPosition(ledgerRows, { fromMonth: computeFromMonth, asOfMonth: targetHorizonMonthStr }) : settledByHorizon;
  // Planned: in the month each movement was entered in, whenever it was paid (as in the header of the months)
  const scheduled = getMonthRowFlows(
    sumMonthlyFlows(computeMonthlyFlows({ events, timelineTypeMap, fromMonth: computeFromMonth }), { toMonth: targetHorizonMonthStr, side: 'scheduled' }),
    MonthFlowView.BOARD
  );
  return {
    realizedIncome: realized.income,
    realizedExpenses: realized.expensesFromAvailable,
    realizedInvestmentsDeductions: realized.savingsFromAvailable,
    realizedInvestmentsTotal: realized.savingsNet,
    realizedReceived: receivedOf(realized),
    realizedSpent: spentOf(realized),
    realizedLoanPaid: realized.loanPaid,
    realizedAmortized: realized.amortized,
    // Up to the horizon: everything entered, what was done, and the pending ones alone (late ones included)
    plannedReceived: cents(scheduled.income),
    plannedSpent: cents(scheduled.outflows),
    settledReceived: cents(receivedOf(settled)),
    settledSpent: cents(spentOf(settled)),
    pendingReceived: cents(receivedOf(planned) - receivedOf(settledByHorizon)),
    pendingSpent: cents(spentOf(planned) - spentOf(settledByHorizon)),
    plannedLoanPaidAndDue: planned.loanPaid,
    plannedAmortized: planned.amortized
  };
}

/**
 * Money there is today, from the totals above and the initial values: in the wallet, in the account (its pockets
 * included) and both together — the same as the closing of the current month. The total is also the initial values
 * + realizedReceived - realizedSpent.
 */
export function accumulatedBalances(totals, { walletInitial = 0, accountInitial = 0 }) {
  const wallet = walletInitial + totals.realizedIncome - totals.realizedExpenses - totals.realizedLoanPaid - totals.realizedInvestmentsDeductions;
  const account = accountInitial + totals.realizedInvestmentsTotal;
  return { wallet, account, total: wallet + account };
}

/**
 * What came in between two months (inclusive) and where it went, for the whole board (wallet and account): spent, paid
 * on loans and what is left. Every movement of the period counts, settled or pending.
 * - excludedTimelineIds: timelines left out (inactive loans); loanEstimate: yearly cost of the loans, used when there is one
 */
export function periodBreakdown({ events = [], timelineTypeMap = new Map(), fromMonth = null, toMonth = null, excludedTimelineIds = new Set(), loanEstimate = 0 }) {
  const flows = computeMonthlyFlows({
    events,
    timelineTypeMap,
    include: excludedTimelineIds.size > 0 ? (ev) => !excludedTimelineIds.has(String(ev.timelineId || ev.timeline_id || '')) : null
  });
  const totals = sumMonthlyFlows(flows, { fromMonth, toMonth, side: 'projected' });
  const { income, outflows } = getMonthRowFlows(totals, MonthFlowView.BOARD);
  const loanPayments = totals.installments + totals.amortizations;
  const spent = outflows - loanPayments;
  const loans = loanEstimate > 0 ? loanEstimate : loanPayments;
  return { income, spent, loans, left: income - spent - loans };
}

/** Running balance of the board at the end of each given month ('yyyy-MM', in order): { income, outflows, result, balance }. */
export function balanceByMonth({ events = [], timelineTypeMap = new Map(), months = [], initial = 0, side = 'projected' }) {
  const flows = computeMonthlyFlows({ events, timelineTypeMap });
  let balance = initial;
  flows.forEach((entry, month) => {
    if (months.length > 0 && month < months[0]) balance += getMonthRowFlows(entry[side], MonthFlowView.BOARD).result;
  });
  return new Map(months.map((month) => {
    const { income, outflows, result } = getMonthRowFlows(flows.get(month)?.[side], MonthFlowView.BOARD);
    balance += result;
    return [month, { income, outflows, result, balance }];
  }));
}
