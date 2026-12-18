import { EventType, MovementKind, TimelineType, normalizeTimelineType } from '../enums/index.js';
import { classifyMovement, isActiveMovement, moneyDateOf } from '../../shared/finance/movements.js';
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
    plannedAmortized: planned.amortized,
    // Everything up to the horizon (done and pending), per place: for the balances at the horizon (plannedBalances)
    plannedIncome: planned.income,
    plannedExpenses: planned.expensesFromAvailable,
    plannedInvestmentsDeductions: planned.savingsFromAvailable,
    plannedInvestmentsTotal: planned.savingsNet,
    // Done up to the horizon, per place: for the balances at a past month (settledBalances)
    settledIncome: settled.income,
    settledExpenses: settled.expensesFromAvailable,
    settledLoanPaid: settled.loanPaid,
    settledInvestmentsDeductions: settled.savingsFromAvailable,
    settledInvestmentsTotal: settled.savingsNet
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
 * Money there will be at the horizon with everything entered up to it, done or pending (same parts as
 * accumulatedBalances): in the wallet, in the account and both together.
 */
export function plannedBalances(totals, initials) {
  return accumulatedBalances({
    realizedIncome: totals.plannedIncome,
    realizedExpenses: totals.plannedExpenses,
    realizedLoanPaid: totals.plannedLoanPaidAndDue,
    realizedInvestmentsDeductions: totals.plannedInvestmentsDeductions,
    realizedInvestmentsTotal: totals.plannedInvestmentsTotal
  }, initials);
}

/**
 * Money there was at the end of the horizon month with only what was done up to it (the same as accumulatedBalances
 * when the horizon is the current month): in the wallet, in the account and both together.
 */
export function settledBalances(totals, initials) {
  return accumulatedBalances({
    realizedIncome: totals.settledIncome,
    realizedExpenses: totals.settledExpenses,
    realizedLoanPaid: totals.settledLoanPaid,
    realizedInvestmentsDeductions: totals.settledInvestmentsDeductions,
    realizedInvestmentsTotal: totals.settledInvestmentsTotal
  }, initials);
}

// Side (income / outflows) and place (wallet / account) of what comes from or goes to the outside; money that only
// moves between the wallet and the account, or between pockets, is in neither
const PENDING_SIDE_PLACE = Object.freeze({
  [MovementKind.INCOME]: ['income', TimelineType.WALLET],
  [MovementKind.DEPOSIT_EXTERNAL]: ['income', TimelineType.INVESTMENT],
  [MovementKind.EXPENSE]: ['outflows', TimelineType.WALLET],
  [MovementKind.LOAN_INSTALLMENT]: ['outflows', TimelineType.WALLET],
  [MovementKind.AMORTIZATION]: ['outflows', TimelineType.WALLET],
  [MovementKind.SAVINGS_EXPENSE]: ['outflows', TimelineType.INVESTMENT]
});

/**
 * Movements still to be done, counted per side and place: { income, outflows }, each { [TimelineType.WALLET],
 * [TimelineType.INVESTMENT] } with { count, amount }. `beforeDay` ('yyyy-MM-dd'): only the late ones (due before
 * that day); `toMonth` ('yyyy-MM'): every pending one up to that month, the late ones included.
 */
export function pendingByPlace({ events = [], timelineTypeMap = new Map(), beforeDay = null, toMonth = null }) {
  const emptySide = () => ({ [TimelineType.WALLET]: { count: 0, amount: 0 }, [TimelineType.INVESTMENT]: { count: 0, amount: 0 } });
  const result = { income: emptySide(), outflows: emptySide() };
  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    const day = moneyDateOf(ev);
    if (beforeDay && day >= beforeDay) return;
    if (toMonth && day.substring(0, 7) > toMonth) return;
    const m = classifyMovement(ev, timelineTypeMap);
    if (m.isReference || m.isEffective) return;
    const sidePlace = m.kind === MovementKind.WITHDRAWAL
      ? (m.isExternal ? ['outflows', TimelineType.INVESTMENT] : null)
      : PENDING_SIDE_PLACE[m.kind];
    if (!sidePlace) return;
    const entry = result[sidePlace[0]][sidePlace[1]];
    entry.count += 1;
    entry.amount = cents(entry.amount + m.amount);
  });
  return result;
}

// Side of the account a pending movement is on: deposits come in (from the wallet or from outside); expenses paid by the
// account and withdrawals (to the wallet or outside) go out. Moves between its reserves stay inside it
const ACCOUNT_PENDING_SIDE = {
  [MovementKind.DEPOSIT_EXTERNAL]: 'income',
  [MovementKind.DEPOSIT_INTERNAL]: 'income',
  [MovementKind.SAVINGS_EXPENSE]: 'outflows',
  [MovementKind.WITHDRAWAL]: 'outflows'
};

/**
 * Movements of the bank account still to be done, as { income, outflows }, each { count, amount }: the late ones
 * (beforeDay, 'yyyy-MM-dd': money date before it) or every one up to a month (toMonth, 'yyyy-MM').
 */
export function pendingOfAccount({ events = [], timelineTypeMap = new Map(), beforeDay = null, toMonth = null }) {
  const result = { income: { count: 0, amount: 0 }, outflows: { count: 0, amount: 0 } };
  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    const day = moneyDateOf(ev);
    if (beforeDay && day >= beforeDay) return;
    if (toMonth && day.substring(0, 7) > toMonth) return;
    const m = classifyMovement(ev, timelineTypeMap);
    const side = ACCOUNT_PENDING_SIDE[m.kind];
    if (!side || m.isReference || m.isEffective) return;
    result[side].count += 1;
    result[side].amount = cents(result[side].amount + m.amount);
  });
  return result;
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
