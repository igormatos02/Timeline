import { IncomeEventCategory, InvestmentEventCategory, MovementKind } from '../enums/index.js';
import { computeMonthlyFlows, getMonthRowFlows, MonthFlowView, sumMonthlyFlows } from './financialPosition.js';
import { classifyMovement, countsFromMonth, isActiveMovement, moneyDateOf } from './movements.js';
import { computeMoneySummary } from './moneySummary.js';

// `+ 0` turns the -0 of a rounded float error into 0 (it would print as "-0,00 €")
const round = (value) => Math.round((Number(value) || 0) * 100) / 100 + 0;
const INCOME_CATEGORIES = new Set(Object.values(IncomeEventCategory));

/** What names a row of the category tables: an income or expense category, or a kind of movement without one. */
export const ClosingGroup = Object.freeze({ INCOME: 'income', EXPENSE: 'expense', DEPOSIT: 'deposit', FLOW: 'flow' });

// Where the money of a closing row moved
export const ClosingPlace = Object.freeze({ WALLET: 'wallet', ACCOUNT: 'account' });
const { WALLET, ACCOUNT } = ClosingPlace;

// Side, place and name of the money that comes from / leaves to the outside; null for what only changes place
function outsideMovement(movement, ev) {
  const category = String(ev.category || '').toLowerCase();
  switch (movement.kind) {
    case MovementKind.INCOME:
      return { side: 'income', place: WALLET, group: ClosingGroup.INCOME, key: INCOME_CATEGORIES.has(category) ? category : IncomeEventCategory.OTHER };
    case MovementKind.DEPOSIT_EXTERNAL:
      if (INCOME_CATEGORIES.has(category)) return { side: 'income', place: ACCOUNT, group: ClosingGroup.INCOME, key: category };
      if (category === InvestmentEventCategory.REFUND) return { side: 'income', place: ACCOUNT, group: ClosingGroup.DEPOSIT, key: category };
      return { side: 'income', place: ACCOUNT, group: ClosingGroup.FLOW, key: 'externalDeposits' };
    case MovementKind.EXPENSE:
      return { side: 'outflows', place: WALLET, group: ClosingGroup.EXPENSE, key: category };
    case MovementKind.SAVINGS_EXPENSE:
      return { side: 'outflows', place: ACCOUNT, group: ClosingGroup.EXPENSE, key: category };
    case MovementKind.LOAN_INSTALLMENT:
      return { side: 'outflows', place: WALLET, group: ClosingGroup.FLOW, key: 'installments' };
    case MovementKind.AMORTIZATION:
      return { side: 'outflows', place: WALLET, group: ClosingGroup.FLOW, key: 'amortizations' };
    case MovementKind.WITHDRAWAL:
      return movement.isExternal ? { side: 'outflows', place: ACCOUNT, group: ClosingGroup.FLOW, key: 'outsideWithdrawals' } : null;
    default:
      return null;
  }
}

/**
 * Closing of the whole board at the end of a month ('yyyy-MM'), with everything done up to it (same rules and values as
 * the balance header):
 * - wallet, account, total: { opening, income, outflows, balance } — balance = opening + income - outflows. Money moved
 *   between the wallet and the account counts in each of them, and never in the total
 * - categories: { income, outflows } — [{ group, key, wallet, account, total, percent }], the largest first; they add
 *   up to the income and the outflows of the total
 * - open: { receivable, payable, moves } — { rows: [{ date, name, personId, amount }], total }: what was still pending at
 *   the end of the month, also when it was paid later; `moves` only change place (wallet, account, pockets)
 * - planned, settled: { income, outflows, result } of the whole board in the month (or in the period), as in the header of
 *   the month: what was entered in it, whenever it was paid, and what was received and paid in it, whatever month it is from
 * - shifted: { received, advanced } — { rows: [{ date, paidOn, name, personId, amount }], total }, amounts with their sign
 *   (outflows below zero): done in the month but entered in another one, and entered in the month but done before it.
 *   What is done after the month is in `open`, so that the closing stays the same when it is paid.
 *   settled.result - planned.result = received - advanced - what was entered in the month and is in `open`
 * - done: { income, outflows, moves } — { rows: [{ date, paidOn, name, personId, amount, place, kind, receiptNumber }], total }: every
 *   movement received or paid in the month (or in the period), day by day, to audit it; `moves` only change place
 * `periodFrom` ('yyyy-MM'): income, outflows and categories only since that month, and the opening is the balance before it.
 * `fromMonth`: start of the calculation. The events come marked with the ones before it (markNotComputed), which count
 * nowhere, so the opening is always the initial value: of the wallet, and of the account with its pockets.
 */
export function computeMonthClosing({ events = [], timelineTypeMap = new Map(), pockets = [], fromMonth = null, periodFrom = null, month, initialAvailable = 0, initialSavings = 0 }) {
  const { available, savingsTotal } = computeMoneySummary({
    events, timelineTypeMap, pockets, fromMonth, asOfMonth: month, horizonMonth: month, initialAvailable, initialSavings
  });

  const flows = computeMonthlyFlows({ events, timelineTypeMap });
  const since = (start) => sumMonthlyFlows(flows, { fromMonth: start, toMonth: month, side: 'realized' });
  const boardFlows = (side) => {
    const { income, outflows } = getMonthRowFlows(sumMonthlyFlows(flows, { fromMonth: periodFrom || month, toMonth: month, side }), MonthFlowView.BOARD);
    return { income: round(income), outflows: round(outflows), result: round(income - outflows) };
  };
  const place = (balance, { income, outflows }) => ({
    opening: round(balance - income + outflows), income: round(income), outflows: round(outflows), balance: round(balance)
  });
  const wallet = place(available, getMonthRowFlows(since(periodFrom || fromMonth), MonthFlowView.WALLET));
  const account = place(savingsTotal, getMonthRowFlows(since(periodFrom), MonthFlowView.ACCOUNT));

  const rows = { income: new Map(), outflows: new Map() };
  const open = { receivable: [], payable: [], moves: [] };
  const shifted = { received: [], advanced: [] };
  const done = { income: [], outflows: [], moves: [] };
  const isInPeriod = (day) => day.substring(0, 7) >= (periodFrom || month) && day.substring(0, 7) <= month;
  events.forEach((ev) => {
    if (!ev?.date || !isActiveMovement(ev)) return;
    const movement = classifyMovement(ev, timelineTypeMap);
    if (movement.isReference || movement.kind === MovementKind.NON_FINANCIAL || movement.amount <= 0) return;
    const outside = outsideMovement(movement, ev);
    const paidOn = moneyDateOf(ev);
    const rowOf = (amount) => ({ date: ev.date.substring(0, 10), name: ev.title || ev.name || '', personId: ev.obligationPersonId || ev.obligation_person_id || null, amount: round(amount) });
    const isEarly = isInPeriod(ev.date) && paidOn.substring(0, 7) < (periodFrom || month);
    if (outside && movement.isEffective && (isEarly || (isInPeriod(paidOn) && !isInPeriod(ev.date)))) {
      shifted[isEarly ? 'advanced' : 'received'].push({ ...rowOf(outside.side === 'income' ? movement.amount : -movement.amount), paidOn });
    }
    if (movement.isEffective && isInPeriod(paidOn)) {
      const receiptNumber = Number(ev.contYear ?? ev.cont_year) > 0 ? Number(ev.contYear ?? ev.cont_year) : null;
      done[outside?.side || 'moves'].push({ ...rowOf(movement.amount), paidOn, place: outside?.place || null, kind: movement.kind, receiptNumber });
    }
    if (!movement.isEffective || paidOn.substring(0, 7) > month) {
      if (ev.date.substring(0, 7) > month) return;
      const list = { income: open.receivable, outflows: open.payable }[outside?.side] || open.moves;
      list.push(rowOf(movement.amount));
      return;
    }
    if (!outside || (outside.place === WALLET && !countsFromMonth(ev, fromMonth))) return;
    if (periodFrom && paidOn.substring(0, 7) < periodFrom) return;
    const { side, group, key } = outside;
    const id = `${group}|${key}`;
    if (!rows[side].has(id)) rows[side].set(id, { group, key, wallet: 0, account: 0 });
    rows[side].get(id)[outside.place] += movement.amount;
  });
  const tableOf = (side) => {
    const list = [...rows[side].values()].map((row) => ({ ...row, wallet: round(row.wallet), account: round(row.account), total: round(row.wallet + row.account) }));
    const total = list.reduce((sum, row) => sum + row.total, 0);
    return list.map((row) => ({ ...row, percent: total > 0 ? (row.total / total) * 100 : 0 })).sort((a, b) => b.total - a.total);
  };
  const categories = { income: tableOf('income'), outflows: tableOf('outflows') };
  const openOf = (list) => ({
    rows: list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name)),
    total: round(list.reduce((sum, row) => sum + row.amount, 0))
  });
  const totalOf = (list) => list.reduce((sum, row) => sum + row.total, 0);
  const doneOf = (list) => ({
    rows: list.sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.name.localeCompare(b.name)),
    total: round(list.reduce((sum, row) => sum + row.amount, 0))
  });

  return {
    wallet,
    account,
    total: place(available + savingsTotal, { income: totalOf(categories.income), outflows: totalOf(categories.outflows) }),
    planned: boardFlows('scheduled'),
    settled: boardFlows('realized'),
    shifted: { received: openOf(shifted.received), advanced: openOf(shifted.advanced) },
    categories,
    open: { receivable: openOf(open.receivable), payable: openOf(open.payable), moves: openOf(open.moves) },
    done: { income: doneOf(done.income), outflows: doneOf(done.outflows), moves: doneOf(done.moves) }
  };
}
