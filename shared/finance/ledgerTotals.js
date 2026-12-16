import { MovementKind } from '../enums/index.js';
import { ledgerEntriesFor } from './ledgerEntries.js';
import { GENERAL_SPACE_KEY } from './savingsSpaces.js';

/**
 * Balances from the ledger entries alone (one per movement already done, with its kind): no series, no statuses.
 * They must give the same as financialPosition.js and savingsSpaces.js do for the movements done.
 * An entry: { occurrence_date, paid_on (the day the money counts on; none = the occurrence date), kind, amount, is_external, pocket_id, target_pocket_id }
 */
const dueMonthOf = (entry) => String(entry.occurrence_date).substring(0, 7);
const monthOf = (entry) => String(entry.paid_on || entry.occurrence_date).substring(0, 7);
const spaceOf = (id) => (id ? String(id) : GENERAL_SPACE_KEY);

// Effect of each kind on the available money and on the account
const EFFECTS = {
  [MovementKind.INCOME]: { available: 1, account: 0 },
  [MovementKind.EXPENSE]: { available: -1, account: 0 },
  [MovementKind.LOAN_INSTALLMENT]: { available: -1, account: 0 },
  [MovementKind.AMORTIZATION]: { available: -1, account: 0 },
  [MovementKind.DEPOSIT_INTERNAL]: { available: -1, account: 1 },
  [MovementKind.DEPOSIT_EXTERNAL]: { available: 0, account: 1 },
  [MovementKind.WITHDRAWAL]: { available: 1, account: -1 },
  [MovementKind.SAVINGS_EXPENSE]: { available: 0, account: -1 }
};
const availableEffect = (entry) => (
  // Money taken out of the account to the outside never reaches the available money
  entry.kind === MovementKind.WITHDRAWAL && entry.is_external ? 0 : (EFFECTS[entry.kind]?.available || 0) * Number(entry.amount)
);

/**
 * Entries added up per month (the due one and the paid one), kind and space: the same shape as an entry (dated on the 1st), so every function here
 * takes either of them. Sums that end at zero are left out.
 */
export function groupLedgerEntries(entries = []) {
  const rows = new Map();
  entries.forEach((entry) => {
    const { kind } = entry;
    const row = {
      occurrence_date: `${dueMonthOf(entry)}-01`, paid_on: `${monthOf(entry)}-01`, kind, is_external: Boolean(entry.is_external),
      pocket_id: entry.pocket_id || null, target_pocket_id: entry.target_pocket_id || null
    };
    const key = Object.values(row).join('|');
    if (!rows.has(key)) rows.set(key, { ...row, amount: 0 });
    rows.get(key).amount += Number(entry.amount) || 0;
  });
  return [...rows.values()]
    .map((row) => ({ ...row, amount: Math.round(row.amount * 100) / 100 }))
    .filter((row) => row.amount !== 0);
}

/**
 * Sums of the server plus what changed on screen since they were read: a payment shows in the balances at once, and the
 * next reading replaces both. `ledger`: { rows, events } — the events are the ones read together with the rows.
 */
export function currentLedgerRows({ rows, events }, currentEvents, timelineTypes) {
  if (currentEvents === events) return rows;
  const before = ledgerEntriesFor(events, timelineTypes).map((entry) => ({ ...entry, amount: -entry.amount }));
  return groupLedgerEntries([...rows, ...ledgerEntriesFor(currentEvents || [], timelineTypes), ...before]);
}

/** Totals of the movements done between two months: same fields as `realized` of computeFinancialPosition. */
export function ledgerPosition(entries = [], { fromMonth = null, asOfMonth }) {
  const sumOf = (kind, isExternal = null) => entries
    .filter((entry) => entry.kind === kind && (isExternal === null || Boolean(entry.is_external) === isExternal))
    .filter((entry) => (!fromMonth || dueMonthOf(entry) >= fromMonth) && monthOf(entry) <= asOfMonth)
    .reduce((sum, entry) => sum + Number(entry.amount), 0);
  const income = sumOf(MovementKind.INCOME);
  const expensesFromAvailable = sumOf(MovementKind.EXPENSE);
  const savingsExpenses = sumOf(MovementKind.SAVINGS_EXPENSE);
  const depositsInternal = sumOf(MovementKind.DEPOSIT_INTERNAL);
  const depositsExternal = sumOf(MovementKind.DEPOSIT_EXTERNAL);
  const withdrawals = sumOf(MovementKind.WITHDRAWAL, false);
  const withdrawalsExternal = sumOf(MovementKind.WITHDRAWAL, true);
  const amortized = sumOf(MovementKind.AMORTIZATION);
  const loanPaid = sumOf(MovementKind.LOAN_INSTALLMENT) + amortized;
  const allWithdrawals = withdrawals + withdrawalsExternal;
  const savingsFromAvailable = depositsInternal - withdrawals;
  return {
    income, expensesFromAvailable, savingsExpenses, depositsInternal, depositsExternal, withdrawals, withdrawalsExternal,
    loanPaid, amortized, transfers: sumOf(MovementKind.SAVINGS_TRANSFER), allWithdrawals,
    savingsNet: depositsInternal + depositsExternal - allWithdrawals - savingsExpenses,
    savingsFromAvailable,
    availableNet: income - expensesFromAvailable - loanPaid - savingsFromAvailable
  };
}

/** Per month 'yyyy-MM': the total of each kind, and the result of the available money and of the account. */
export function ledgerMonths(entries = []) {
  const months = new Map();
  entries.forEach((entry) => {
    const key = monthOf(entry);
    if (!months.has(key)) months.set(key, { kinds: {}, available: 0, account: 0 });
    const month = months.get(key);
    const amount = Number(entry.amount);
    month.kinds[entry.kind] = (month.kinds[entry.kind] || 0) + amount;
    month.available += availableEffect(entry);
    month.account += (EFFECTS[entry.kind]?.account || 0) * amount;
  });
  return months;
}

/** Available money at the end of a month: initial value + movements done since `fromMonth` (null = from the beginning). */
export function ledgerAvailable(entries = [], { initial = 0, fromMonth = null, upToMonth }) {
  return entries
    .filter((entry) => (!fromMonth || dueMonthOf(entry) >= fromMonth) && monthOf(entry) <= upToMonth)
    .reduce((sum, entry) => sum + availableEffect(entry), Number(initial) || 0);
}

/** Balance of the General space and of each pocket at the end of a month (null = all), with their initial values. */
export function ledgerSpaces(entries = [], { pockets = [], generalInitial = 0, upToMonth = null }) {
  const balances = new Map([[GENERAL_SPACE_KEY, Number(generalInitial) || 0]]);
  pockets.forEach((pocket) => balances.set(String(pocket.id), Number(pocket.initial_value ?? pocket.initialValue ?? 0)));
  const add = (key, value) => balances.set(key, (balances.get(key) || 0) + value);
  entries.filter((entry) => !upToMonth || monthOf(entry) <= upToMonth).forEach((entry) => {
    const amount = Number(entry.amount);
    if (entry.kind === MovementKind.SAVINGS_TRANSFER) {
      add(spaceOf(entry.pocket_id), -amount);
      add(spaceOf(entry.target_pocket_id), amount);
      return;
    }
    const effect = EFFECTS[entry.kind]?.account || 0;
    if (effect) add(spaceOf(entry.pocket_id), effect * amount);
  });
  return balances;
}
