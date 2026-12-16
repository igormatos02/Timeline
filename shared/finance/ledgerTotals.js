import { MovementKind } from '../enums/index.js';
import { GENERAL_SPACE_KEY } from './savingsSpaces.js';

/**
 * Balances from the ledger entries alone (one per movement already done, with its kind): no series, no statuses.
 * They must give the same as financialPosition.js and savingsSpaces.js do for the movements done.
 * An entry: { occurrence_date, kind, amount, is_external, pocket_id, target_pocket_id }
 */
const monthOf = (entry) => String(entry.occurrence_date).substring(0, 7);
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
    .filter((entry) => (!fromMonth || monthOf(entry) >= fromMonth) && monthOf(entry) <= upToMonth)
    .reduce((sum, entry) => sum + availableEffect(entry), Number(initial) || 0);
}

/** Balance of the General space and of each pocket at the end of a month, with their initial values. */
export function ledgerSpaces(entries = [], { pockets = [], generalInitial = 0, upToMonth }) {
  const balances = new Map([[GENERAL_SPACE_KEY, Number(generalInitial) || 0]]);
  pockets.forEach((pocket) => balances.set(String(pocket.id), Number(pocket.initial_value ?? pocket.initialValue ?? 0)));
  const add = (key, value) => balances.set(key, (balances.get(key) || 0) + value);
  entries.filter((entry) => monthOf(entry) <= upToMonth).forEach((entry) => {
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
