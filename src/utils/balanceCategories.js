import { BalanceViewMode, ExpenseEventCategory, IncomeEventCategory, MovementKind } from '../enums/index.js';
import { classifyMovement } from '../../shared/finance/movements.js';

const INCOME_CATEGORIES = Object.values(IncomeEventCategory);
const EXPENSE_CATEGORIES = Object.values(ExpenseEventCategory);
const knownOr = (category, known, other) => {
  const value = String(category || '').toLowerCase();
  return known.includes(value) ? value : other;
};

/**
 * Category a movement is filtered by in the balance, wallet and account, for their mode: in "income" what comes in
 * from outside by income category, in "outflow" what goes out (expenses, loan payments, withdrawals to the outside)
 * by expense category, the loan payments together under MovementKind.LOAN_INSTALLMENT.
 * Categories outside `known` ({ income, expense } lists: the board's own, e.g. a condominium's) fall under "other".
 * null when the movement is not of that mode (or the mode is "all").
 */
export function balanceCategoryOf(ev, timelineTypeMap, mode, known = {}) {
  const { kind, isExternal } = classifyMovement(ev, timelineTypeMap);
  if (mode === BalanceViewMode.INCOME && (kind === MovementKind.INCOME || kind === MovementKind.DEPOSIT_EXTERNAL)) {
    return knownOr(ev.category, known.income || INCOME_CATEGORIES, IncomeEventCategory.OTHER);
  }
  if (mode === BalanceViewMode.OUTFLOW) {
    if (kind === MovementKind.LOAN_INSTALLMENT || kind === MovementKind.AMORTIZATION) return MovementKind.LOAN_INSTALLMENT;
    if (kind === MovementKind.EXPENSE || kind === MovementKind.SAVINGS_EXPENSE || (kind === MovementKind.WITHDRAWAL && isExternal)) {
      return knownOr(ev.category, known.expense || EXPENSE_CATEGORIES, ExpenseEventCategory.OTHER);
    }
  }
  return null;
}

/**
 * Whether a movement is listed in the wallet or account mode: "all" lists everything; "income" and "outflow" only
 * what comes in or goes out (moves between the wallet, the bank and the reserves only change where the money is).
 */
export function isInFlowMode(ev, { timelineTypeMap, mode }) {
  return mode === BalanceViewMode.ALL || balanceCategoryOf(ev, timelineTypeMap, mode) !== null;
}

/** Whether a movement passes the balance category filter: everything passes in "all" or with nothing selected. */
export function matchesBalanceCategories(ev, { timelineTypeMap, mode, selected = [], known }) {
  if (mode === BalanceViewMode.ALL || selected.length === 0) return true;
  return selected.includes(balanceCategoryOf(ev, timelineTypeMap, mode, known));
}

/** Categories that the movements have in a mode (the filter only offers these). */
export function presentBalanceCategories(events = [], { timelineTypeMap, mode, known }) {
  const present = new Set();
  if (mode === BalanceViewMode.ALL) return present;
  (events || []).forEach((ev) => {
    if (!ev || ev.isDeleted || ev.isReference) return;
    const category = balanceCategoryOf(ev, timelineTypeMap, mode, known);
    if (category) present.add(category);
  });
  return present;
}
