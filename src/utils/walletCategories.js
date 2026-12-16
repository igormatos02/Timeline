import { IncomeEventCategory } from '../enums/index.js';

// Category names still found in old data
const LEGACY_NAMES = Object.freeze({
  [IncomeEventCategory.SALARY]: ['salario'],
  [IncomeEventCategory.MEAL_ALLOWANCE]: ['subsidio_alimentacao'],
  [IncomeEventCategory.FREELANCE]: ['freelancer'],
  [IncomeEventCategory.INVESTMENT_RETURN]: ['rendimentos', 'dividendos'],
  [IncomeEventCategory.RECURRING_INCOME]: ['renda_recorrente', 'recurring']
});
const KNOWN_CATEGORIES = Object.values(IncomeEventCategory);

/** Whether a wallet movement is in any of the selected categories (none selected = all). */
export function matchesWalletCategories(category, selected = []) {
  if (selected.length === 0) return true;
  const value = String(category || '').toLowerCase();
  return selected.some((option) => (
    value === option
    || Boolean(LEGACY_NAMES[option]?.includes(value))
    // "Other" also holds whatever is not in the list
    || (option === IncomeEventCategory.OTHER && !KNOWN_CATEGORIES.includes(value))
  ));
}
