import { EventType, TimelineType, normalizeTimelineType } from '../enums/index.js';
import { classifyMovement } from '../../shared/finance/movements.js';
import { accountInitialTotal } from '../../shared/finance/savingsSpaces.js';
import { ledgerPosition } from '../../shared/finance/ledgerTotals.js';
import { computeFinancialPosition } from '../../shared/finance/financialPosition.js';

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
  return {
    realizedIncome: realized.income,
    realizedExpenses: realized.expensesFromAvailable,
    realizedInvestmentsDeductions: realized.savingsFromAvailable,
    realizedInvestmentsTotal: realized.savingsNet,
    realizedWithdrawals: realized.allWithdrawals,
    realizedLoanPaid: realized.loanPaid,
    realizedAmortized: realized.amortized,
    plannedIncome: planned.income,
    plannedExpenses: planned.expensesFromAvailable,
    plannedInvestmentsDeductions: planned.savingsFromAvailable,
    plannedInvestmentsTotal: planned.savingsNet,
    plannedWithdrawals: planned.allWithdrawals,
    plannedLoanPaidAndDue: planned.loanPaid,
    plannedAmortized: planned.amortized
  };
}
