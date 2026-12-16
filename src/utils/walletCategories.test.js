import { describe, expect, it } from 'vitest';
import { IncomeEventCategory } from '../enums/index.js';
import { matchesWalletCategories } from './walletCategories.js';

describe('matchesWalletCategories', () => {
  it('shows everything when nothing is selected', () => {
    expect(matchesWalletCategories(IncomeEventCategory.BONUS, [])).toBe(true);
    expect(matchesWalletCategories(undefined, [])).toBe(true);
  });

  it('accepts any of the selected categories', () => {
    const selected = [IncomeEventCategory.SALARY, IncomeEventCategory.RESERVE_FUND];
    expect(matchesWalletCategories(IncomeEventCategory.SALARY, selected)).toBe(true);
    expect(matchesWalletCategories(IncomeEventCategory.RESERVE_FUND, selected)).toBe(true);
    expect(matchesWalletCategories(IncomeEventCategory.BONUS, selected)).toBe(false);
  });

  it('recognizes old names and puts unknown ones in "other"', () => {
    expect(matchesWalletCategories('salario', [IncomeEventCategory.SALARY])).toBe(true);
    expect(matchesWalletCategories('something', [IncomeEventCategory.OTHER])).toBe(true);
    expect(matchesWalletCategories(IncomeEventCategory.BONUS, [IncomeEventCategory.OTHER])).toBe(false);
  });
});
