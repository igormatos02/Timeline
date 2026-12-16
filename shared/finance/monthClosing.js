import { IncomeEventCategory, InvestmentEventCategory, MovementKind } from '../enums/index.js';
import { computeMonthlyFlows, getMonthRowFlows, MonthFlowView, sumMonthlyFlows } from './financialPosition.js';
import { classifyMovement, isActiveMovement } from './movements.js';
import { computeMoneySummary } from './moneySummary.js';

// `+ 0` turns the -0 of a rounded float error into 0 (it would print as "-0,00 €")
const round = (value) => Math.round((Number(value) || 0) * 100) / 100 + 0;
const INCOME_CATEGORIES = new Set(Object.values(IncomeEventCategory));

/** What names a row of the category tables: an income or expense category, or a kind of movement without one. */
export const ClosingGroup = Object.freeze({ INCOME: 'income', EXPENSE: 'expense', DEPOSIT: 'deposit', FLOW: 'flow' });

const WALLET = 'wallet';
const ACCOUNT = 'account';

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
 * - open: { receivable, payable, moves } — { rows: [{ date, name, personId, amount }], total }: what is still pending today
 *   with a date up to the end of the month; `moves` only change place (wallet, account, pockets)
 * `fromMonth`: start of the calculation. The events come marked with the ones before it (markNotComputed), which count
 * nowhere, so the opening is always the initial value: of the wallet, and of the account with its pockets.
 */
export function computeMonthClosing({ events = [], timelineTypeMap = new Map(), pockets = [], fromMonth = null, month, initialAvailable = 0, initialSavings = 0 }) {
  const { available, savingsTotal } = computeMoneySummary({
    events, timelineTypeMap, pockets, fromMonth, asOfMonth: month, horizonMonth: month, initialAvailable, initialSavings
  });

  const flows = computeMonthlyFlows({ events, timelineTypeMap });
  const since = (start) => sumMonthlyFlows(flows, { fromMonth: start, toMonth: month, side: 'realized' });
  const place = (balance, { income, outflows }) => ({
    opening: round(balance - income + outflows), income: round(income), outflows: round(outflows), balance: round(balance)
  });
  const wallet = place(available, getMonthRowFlows(since(fromMonth), MonthFlowView.WALLET));
  const account = place(savingsTotal, getMonthRowFlows(since(null), MonthFlowView.ACCOUNT));

  const rows = { income: new Map(), outflows: new Map() };
  const open = { receivable: [], payable: [], moves: [] };
  events.forEach((ev) => {
    if (!ev?.date || !isActiveMovement(ev) || ev.date.substring(0, 7) > month) return;
    const movement = classifyMovement(ev, timelineTypeMap);
    if (movement.isReference || movement.kind === MovementKind.NON_FINANCIAL || movement.amount <= 0) return;
    const outside = outsideMovement(movement, ev);
    if (!movement.isEffective) {
      if (fromMonth && ev.date.substring(0, 7) < fromMonth) return;
      const list = { income: open.receivable, outflows: open.payable }[outside?.side] || open.moves;
      list.push({ date: ev.date.substring(0, 10), name: ev.title || ev.name || '', personId: ev.obligationPersonId || ev.obligation_person_id || null, amount: round(movement.amount) });
      return;
    }
    if (!outside || (outside.place === WALLET && fromMonth && ev.date.substring(0, 7) < fromMonth)) return;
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

  return {
    wallet,
    account,
    total: place(available + savingsTotal, { income: totalOf(categories.income), outflows: totalOf(categories.outflows) }),
    categories,
    open: { receivable: openOf(open.receivable), payable: openOf(open.payable), moves: openOf(open.moves) }
  };
}
