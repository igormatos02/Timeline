import { MovementKind } from '../enums/index.js';
import { classifyMovement, countsFromMonth, isActiveMovement, moneyDateOf } from './movements.js';
import { getPrincipal } from './loanAmounts.js';

const emptyTotals = () => ({
  income: 0, // entries received / expected
  expensesFromAvailable: 0, // normal expenses
  savingsExpenses: 0, // expenses and costs paid by the savings (pockets)
  depositsInternal: 0, // money put into the savings from the available money
  depositsExternal: 0, // new money credited directly into the savings
  withdrawals: 0, // money taken out of the savings into the available money
  withdrawalsExternal: 0, // withdrawals flagged as external (not counted as back in the available money)
  loanPaid: 0, // installments and amortizations paid (or due, in the planned totals)
  amortized: 0, // capital that reduces the debt
  transfers: 0 // money moved between spaces of the account (never changes any total)
});

const add = (totals, key, value) => { totals[key] += value; };

/**
 * Financial position of a set of events — the single calculation behind every balance total.
 *
 * - `realized`: effective movements from `fromMonth` up to `asOfMonth` (what already happened).
 * - `planned`: every active movement (effective or pending) from `fromMonth` up to `horizonMonth`;
 *   for installments not paid yet, the planned amortization is their capital share.
 * References (movements shown in a timeline that does not own them) and cancelled movements never count.
 *
 * Derived values (both for realized and planned):
 * - savingsNet: deposits (internal + external) - withdrawals - savings expenses
 * - savingsFromAvailable: internal deposits - withdrawals back to the available money (the net money moved
 *   out of the available money into the savings)
 * - availableNet: income - expenses - loan payments - savingsFromAvailable
 *
 * Months are 'yyyy-MM'; `fromMonth` null or '1900-01' = no lower bound.
 */
function computeFinancialPositionUncached({ events = [], timelineTypeMap = new Map(), fromMonth = null, asOfMonth, horizonMonth }) {
  const realized = emptyTotals();
  const planned = emptyTotals();
  const hasLowerBound = Boolean(fromMonth) && fromMonth !== '1900-01';

  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    if (hasLowerBound && !countsFromMonth(ev, fromMonth)) return;
    const month = moneyDateOf(ev).substring(0, 7);

    const m = classifyMovement(ev, timelineTypeMap);
    if (m.isReference || m.kind === MovementKind.NON_FINANCIAL) return;

    const inRealized = month <= asOfMonth && m.isEffective;
    const inPlanned = month <= horizonMonth;

    if (m.kind === MovementKind.LOAN_INSTALLMENT || m.kind === MovementKind.AMORTIZATION) {
      const isAmortization = m.kind === MovementKind.AMORTIZATION;
      if (inRealized) {
        add(realized, 'loanPaid', m.amount);
        if (isAmortization) add(realized, 'amortized', m.amount);
      }
      if (inPlanned) {
        add(planned, 'loanPaid', m.amount);
        if (isAmortization) add(planned, 'amortized', m.amount);
        else if (!m.isEffective && m.isLoanInst) add(planned, 'amortized', getPrincipal(ev));
      }
      return;
    }

    if (m.amount <= 0) return;
    if (m.kind === MovementKind.SAVINGS_TRANSFER) {
      if (inRealized) add(realized, 'transfers', m.amount);
      if (inPlanned) add(planned, 'transfers', m.amount);
      return;
    }
    const bucket = {
      [MovementKind.INCOME]: 'income',
      [MovementKind.EXPENSE]: 'expensesFromAvailable',
      [MovementKind.SAVINGS_EXPENSE]: 'savingsExpenses',
      [MovementKind.DEPOSIT_INTERNAL]: 'depositsInternal',
      [MovementKind.DEPOSIT_EXTERNAL]: 'depositsExternal',
      [MovementKind.WITHDRAWAL]: m.isExternal ? 'withdrawalsExternal' : 'withdrawals'
    }[m.kind];
    if (!bucket) return;
    if (inRealized) add(realized, bucket, m.amount);
    if (inPlanned) add(planned, bucket, m.amount);
  });

  const derive = (t) => {
    const allWithdrawals = t.withdrawals + t.withdrawalsExternal;
    const savingsFromAvailable = t.depositsInternal - t.withdrawals;
    return {
      ...t,
      allWithdrawals,
      savingsNet: t.depositsInternal + t.depositsExternal - allWithdrawals - t.savingsExpenses,
      savingsFromAvailable,
      availableNet: t.income - t.expensesFromAvailable - t.loanPaid - savingsFromAvailable
    };
  };

  return { realized: derive(realized), planned: derive(planned) };
}

const emptyMonth = () => ({
  income: 0,
  withdrawals: 0, // back into the available money (non-external)
  expensesFromAvailable: 0,
  savingsExpenses: 0,
  depositsInternal: 0,
  depositsExternal: 0,
  installments: 0,
  amortizations: 0,
  allWithdrawals: 0,
  // Inside the account: from the current account into a pocket, and back (they change no total)
  reserveContributions: 0,
  reserveWithdrawals: 0
});

/**
 * Month-by-month flows (for the month badges and charts): per 'yyyy-MM', the `projected` totals of every
 * active movement and the `realized` totals of the effective ones, both in the month the money counts in (see
 * moneyDateOf). `scheduled` has every active movement in the month it was entered in, whenever it was paid, and
 * `settled` the part of it that was paid in that same month. References and cancelled movements never
 * count; `include(ev)` narrows the scope (entity, selected timelines, inactive timelines…).
 * Derived per month: savingsNet (deposits - withdrawals - savings expenses), savingsFromAvailable
 * (internal deposits - withdrawals) and availableNet (income - expenses - loan payments - savingsFromAvailable).
 */
function computeMonthlyFlowsUncached({ events = [], timelineTypeMap = new Map(), fromMonth = null, include = null }) {
  const months = new Map();
  const hasLowerBound = Boolean(fromMonth) && fromMonth !== '1900-01';
  const monthOf = (key) => {
    if (!months.has(key)) months.set(key, { projected: emptyMonth(), realized: emptyMonth(), scheduled: emptyMonth(), settled: emptyMonth() });
    return months.get(key);
  };

  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    if (hasLowerBound && !countsFromMonth(ev, fromMonth)) return;
    const key = moneyDateOf(ev).substring(0, 7);
    const scheduledKey = ev.date.substring(0, 7);
    if (include && !include(ev)) return;
    const m = classifyMovement(ev, timelineTypeMap);
    if (m.isReference || m.kind === MovementKind.NON_FINANCIAL) return;

    const field = {
      [MovementKind.INCOME]: 'income',
      [MovementKind.EXPENSE]: 'expensesFromAvailable',
      [MovementKind.SAVINGS_EXPENSE]: 'savingsExpenses',
      [MovementKind.DEPOSIT_INTERNAL]: 'depositsInternal',
      [MovementKind.DEPOSIT_EXTERNAL]: 'depositsExternal',
      [MovementKind.LOAN_INSTALLMENT]: 'installments',
      [MovementKind.AMORTIZATION]: 'amortizations'
    }[m.kind];
    const entry = monthOf(key);
    const apply = (totals) => {
      if (m.kind === MovementKind.WITHDRAWAL) {
        totals.allWithdrawals += m.amount;
        if (!m.isExternal) totals.withdrawals += m.amount;
      } else if (m.kind === MovementKind.SAVINGS_TRANSFER) {
        // Between two pockets the current account does not move
        if (!m.pocketId && m.targetPocketId) totals.reserveContributions += m.amount;
        else if (m.pocketId && !m.targetPocketId) totals.reserveWithdrawals += m.amount;
      } else if (field) {
        totals[field] += m.amount;
      }
    };
    apply(entry.projected);
    if (m.isEffective) apply(entry.realized);
    apply(monthOf(scheduledKey).scheduled);
    if (m.isEffective && key === scheduledKey) apply(entry.settled);
  });

  const derive = (t) => {
    const savingsFromAvailable = t.depositsInternal - t.withdrawals;
    return {
      ...t,
      savingsNet: t.depositsInternal + t.depositsExternal - t.allWithdrawals - t.savingsExpenses,
      savingsFromAvailable,
      availableNet: t.income - t.expensesFromAvailable - t.installments - t.amortizations - savingsFromAvailable
    };
  };
  months.forEach((entry, key) => months.set(key, Object.fromEntries(Object.entries(entry).map(([side, totals]) => [side, derive(totals)]))));
  return months;
}

// Which money a month row counts: the whole board (only money from / to the outside), the cash wallet or the
// bank account. Each part is [labelKey, amount]; parts with no money are left out.
// BOARD_WALLET / BOARD_ACCOUNT: the board narrowed to some lines with only one of the two places, so the money moved
// between the wallet and the bank counts for that place (a withdrawal enters the wallet and leaves the account).
export const MonthFlowView = Object.freeze({
  BOARD: 'board',
  BOARD_WALLET: 'board_wallet',
  BOARD_ACCOUNT: 'board_account',
  WALLET: 'wallet',
  ACCOUNT: 'account'
});

/**
 * Income, outflows and result of one month total (`entry.projected` or `entry.realized` of computeMonthlyFlows)
 * as seen by a timeline: the board counts what comes from / leaves to the outside (money moved between the
 * wallet and the bank does not count); the wallet and the account count what enters / leaves them.
 */
export function getMonthRowFlows(totals, view = MonthFlowView.WALLET) {
  const m = { ...emptyMonth(), ...(totals || {}) };
  const withdrawalsOut = m.allWithdrawals - m.withdrawals;
  const board = {
    income: [['received', m.income], ['externalDeposits', m.depositsExternal]],
    outflows: [['expenses', m.expensesFromAvailable], ['accountExpenses', m.savingsExpenses], ['installments', m.installments],
      ['amortizations', m.amortizations], ['outsideWithdrawals', withdrawalsOut]]
  };
  const partsByView = {
    [MonthFlowView.BOARD]: board,
    [MonthFlowView.BOARD_WALLET]: {
      income: [...board.income, ['bankWithdrawals', m.withdrawals]],
      outflows: [...board.outflows, ['bankDeposits', m.depositsInternal]]
    },
    [MonthFlowView.BOARD_ACCOUNT]: {
      income: [...board.income, ['walletDeposits', m.depositsInternal]],
      outflows: [...board.outflows, ['walletWithdrawals', m.withdrawals]]
    },
    [MonthFlowView.WALLET]: {
      income: [['received', m.income], ['bankWithdrawals', m.withdrawals]],
      outflows: [['expenses', m.expensesFromAvailable], ['installments', m.installments], ['amortizations', m.amortizations],
        ['bankDeposits', m.depositsInternal]]
    },
    [MonthFlowView.ACCOUNT]: {
      income: [['externalDeposits', m.depositsExternal], ['walletDeposits', m.depositsInternal]],
      outflows: [['accountExpenses', m.savingsExpenses], ['walletWithdrawals', m.withdrawals], ['outsideWithdrawals', withdrawalsOut]]
    }
  };
  const { income, outflows } = partsByView[view] || partsByView[MonthFlowView.WALLET];
  const sum = (parts) => parts.reduce((acc, [, value]) => acc + Math.abs(Number(value) || 0), 0);
  const nonZero = (parts) => parts.filter(([, value]) => Math.abs(Number(value) || 0) > 0.004);
  const totalIncome = sum(income);
  const totalOutflows = sum(outflows);
  // The account's current account also gives money to its pockets and takes it back: shown apart, in no total
  const reserveParts = view === MonthFlowView.ACCOUNT
    ? nonZero([['reserveContributions', -m.reserveContributions], ['reserveWithdrawals', m.reserveWithdrawals]])
    : [];
  return {
    income: totalIncome,
    outflows: totalOutflows,
    result: totalIncome - totalOutflows,
    incomeParts: nonZero(income),
    outflowParts: nonZero(outflows),
    reserves: reserveParts.reduce((acc, [, value]) => acc + value, 0),
    reserveParts
  };
}

/**
 * Sums the monthly flows between two months (inclusive; null = open) — `side` is 'projected' or 'realized'.
 * Returns the same fields as a month (income, withdrawals, installments, savingsNet, availableNet…).
 */
export function sumMonthlyFlows(flows, { fromMonth = null, toMonth = null, side = 'projected' } = {}) {
  const total = {};
  flows.forEach((entry, key) => {
    if ((fromMonth && key < fromMonth) || (toMonth && key > toMonth)) return;
    Object.entries(entry[side]).forEach(([field, value]) => { total[field] = (total[field] || 0) + value; });
  });
  return new Proxy(total, { get: (target, field) => target[field] || 0 });
}

// ---------------------------------------------------------------------------------------------------------
// Memoization: headers, badges and panels ask for the same board figures many times per render. The results
// are cached per events array (WeakMap: dropped with the array) and per timeline types / months asked, so the
// same events with the same timelines are computed once. Callers must treat the results as read-only.
// ---------------------------------------------------------------------------------------------------------
const typeMapSignatures = new WeakMap();
const timelineTypesSignature = (timelineTypeMap) => {
  if (!timelineTypeMap || typeof timelineTypeMap !== 'object') return '';
  let signature = typeMapSignatures.get(timelineTypeMap);
  if (signature === undefined) {
    signature = Array.from(timelineTypeMap.entries()).map(([id, type]) => `${id}:${type}`).sort().join(',');
    typeMapSignatures.set(timelineTypeMap, signature);
  }
  return signature;
};

const resultsByEvents = new WeakMap();
const cachedResult = (events, key, compute) => {
  if (!Array.isArray(events)) return compute();
  let byKey = resultsByEvents.get(events);
  if (!byKey) {
    byKey = new Map();
    resultsByEvents.set(events, byKey);
  }
  if (!byKey.has(key)) byKey.set(key, compute());
  return byKey.get(key);
};

/** Realized and planned totals of the board (see computeFinancialPositionUncached), memoized. */
export function computeFinancialPosition(options = {}) {
  const { events = [], timelineTypeMap, fromMonth = null, asOfMonth, horizonMonth } = options;
  const key = `position|${fromMonth}|${asOfMonth}|${horizonMonth}|${timelineTypesSignature(timelineTypeMap)}`;
  return cachedResult(events, key, () => computeFinancialPositionUncached(options));
}

/** Month-by-month flows of the board (see computeMonthlyFlowsUncached), memoized when no `include` filter is given. */
export function computeMonthlyFlows(options = {}) {
  const { events = [], timelineTypeMap, fromMonth = null, include = null } = options;
  if (include) return computeMonthlyFlowsUncached(options);
  const key = `flows|${fromMonth}|${timelineTypesSignature(timelineTypeMap)}`;
  return cachedResult(events, key, () => computeMonthlyFlowsUncached(options));
}

// Board events gathered by the headers (timelines' own events + all events + the listed ones, without
// duplicates), cached per input arrays so the same inputs give the same array (and hit the caches above)
const boardEventsCache = new WeakMap();
const EMPTY = [];
export function collectBoardEvents(allTimelines = EMPTY, allEvents = EMPTY, listedEvents = EMPTY) {
  const timelinesKey = Array.isArray(allTimelines) ? allTimelines : EMPTY;
  const eventsKey = Array.isArray(allEvents) ? allEvents : EMPTY;
  const listedKey = Array.isArray(listedEvents) ? listedEvents : EMPTY;
  let byEvents = boardEventsCache.get(timelinesKey);
  if (!byEvents) { byEvents = new WeakMap(); boardEventsCache.set(timelinesKey, byEvents); }
  let byListed = byEvents.get(eventsKey);
  if (!byListed) { byListed = new WeakMap(); byEvents.set(eventsKey, byListed); }
  if (byListed.has(listedKey)) return byListed.get(listedKey);

  const seen = new Map();
  const add = (ev) => {
    if (!ev) return;
    seen.set(ev.id || `${ev.date}-${ev.title}-${ev.amount}`, ev);
  };
  timelinesKey.forEach((tl) => (tl?.events || EMPTY).forEach(add));
  eventsKey.forEach(add);
  listedKey.forEach(add);
  const result = Array.from(seen.values());
  byListed.set(listedKey, result);
  return result;
}
