import { BalanceViewMode, MovementKind, ReportPlace } from '../enums/index.js';
import { classifyMovement, countsFromMonth, isActiveMovement, moneyDateOf } from '../../shared/finance/movements.js';
import { balanceCategoryOf } from './balanceCategories.js';
import { placeOf } from './spendingReport.js';

const cents = (value) => Math.round(value * 100) / 100;
const LOAN_KINDS = [MovementKind.LOAN_INSTALLMENT, MovementKind.AMORTIZATION];

/**
 * How much a movement moves the wallet and the account, by the rules of the balances (shared/finance/financialPosition):
 * loan payments leave the wallet; moves between the wallet and the bank take from one and add to the other; moves
 * between spaces of the account (reserves) change neither total.
 */
export function placeEffects({ kind, amount, isExternal }) {
  if (!(amount > 0)) return { wallet: 0, account: 0 };
  switch (kind) {
    case MovementKind.INCOME: return { wallet: amount, account: 0 };
    case MovementKind.EXPENSE:
    case MovementKind.LOAN_INSTALLMENT:
    case MovementKind.AMORTIZATION: return { wallet: -amount, account: 0 };
    case MovementKind.SAVINGS_EXPENSE: return { wallet: 0, account: -amount };
    case MovementKind.DEPOSIT_INTERNAL: return { wallet: -amount, account: amount };
    case MovementKind.DEPOSIT_EXTERNAL: return { wallet: 0, account: amount };
    case MovementKind.WITHDRAWAL: return isExternal ? { wallet: 0, account: -amount } : { wallet: amount, account: -amount };
    default: return { wallet: 0, account: 0 };
  }
}

// Moves that stay inside the place shown: wallet <-> bank for the whole board, reserve moves for the account
const isInternal = ({ kind, isExternal }, place) => {
  if (place === ReportPlace.WALLET) return false;
  if (kind === MovementKind.SAVINGS_TRANSFER) return true;
  return place === ReportPlace.ALL && (kind === MovementKind.DEPOSIT_INTERNAL || (kind === MovementKind.WITHDRAWAL && !isExternal));
};

const valueIn = (effects, place) => {
  if (place === ReportPlace.WALLET) return effects.wallet;
  if (place === ReportPlace.ACCOUNT) return effects.account;
  return effects.wallet + effects.account;
};

/**
 * Statement of a period for the whole board, the wallet or the account: the movements done, by month and date, with
 * the balance at the start and at the end of each month. Balances start from the initial values and count what was
 * done from the accounting start (`fromMonth`), as the headers do. Moves that stay inside the place are listed as
 * internal and never counted. `known`: the board's own category lists ({ income, expense }).
 */
export function movementsReport(events = [], {
  timelineTypeMap, from, to, place = ReportPlace.ALL, fromMonth = null, initials = { wallet: 0, account: 0 }, known
}) {
  let opening = valueIn(initials, place);
  const rows = [];
  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev) || !countsFromMonth(ev, fromMonth)) return;
    const movement = classifyMovement(ev, timelineTypeMap);
    if (!movement.isEffective || movement.isReference || movement.kind === MovementKind.NON_FINANCIAL) return;
    const day = moneyDateOf(ev);
    if (day > to) return;
    const internal = isInternal(movement, place);
    const effects = placeEffects(movement);
    const value = internal ? 0 : valueIn(effects, place);
    if (day < from) {
      opening += value;
      return;
    }
    const touchesPlace = place === ReportPlace.ALL || valueIn(effects, place) !== 0 || (internal && placeOf(ev, timelineTypeMap) === place);
    if (!touchesPlace || (!internal && Math.abs(value) < 0.005)) return;
    const incomeCategory = balanceCategoryOf(ev, timelineTypeMap, BalanceViewMode.INCOME, known);
    const outflowCategory = incomeCategory ? null : balanceCategoryOf(ev, timelineTypeMap, BalanceViewMode.OUTFLOW, known);
    rows.push({
      day,
      month: day.substring(0, 7),
      title: ev.title || ev.name || '',
      kind: movement.kind,
      isExternal: movement.isExternal,
      incomeCategory,
      outflowCategory: LOAN_KINDS.includes(movement.kind) ? MovementKind.LOAN_INSTALLMENT : outflowCategory,
      entityId: String(ev.obligationPersonId || ev.obligation_person_id || ''),
      place: placeOf(ev, timelineTypeMap),
      amount: cents(movement.amount),
      in: value > 0 ? cents(value) : 0,
      out: value < 0 ? cents(-value) : 0,
      internal
    });
  });

  let balance = cents(opening);
  const months = [...new Set(rows.map((row) => row.month))].sort().map((month) => {
    const monthRows = rows.filter((row) => row.month === month).sort((a, b) => a.day.localeCompare(b.day));
    const totalIn = cents(monthRows.reduce((total, row) => total + row.in, 0));
    const totalOut = cents(monthRows.reduce((total, row) => total + row.out, 0));
    const start = balance;
    balance = cents(start + totalIn - totalOut);
    return { month, opening: start, totalIn, totalOut, closing: balance, rows: monthRows };
  });
  return {
    opening: cents(opening),
    totalIn: cents(months.reduce((total, month) => total + month.totalIn, 0)),
    totalOut: cents(months.reduce((total, month) => total + month.totalOut, 0)),
    closing: balance,
    count: rows.length,
    months
  };
}
