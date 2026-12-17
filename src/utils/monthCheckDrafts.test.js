import { describe, expect, it } from 'vitest';
import { monthCheckDrafts, readMonthCheck } from './monthCheckDrafts.js';

describe('real balances typed when closing a month', () => {
  it('an empty field is not checked, and a zero is', () => {
    expect(readMonthCheck({ account: '', wallet: '0' }, null)).toEqual({ values: { account: null, wallet: 0 }, isValid: true, hasChanges: true });
    expect(readMonthCheck({ account: ' ', wallet: '' }, null)).toMatchObject({ isValid: true, hasChanges: false });
  });

  it('what was saved comes back the same, and can be changed or taken away', () => {
    const check = { account: 1234.5, wallet: -10 };
    expect(monthCheckDrafts(check)).toEqual({ account: '1234,5', wallet: '-10' });
    expect(readMonthCheck(monthCheckDrafts(check), check)).toEqual({ values: check, isValid: true, hasChanges: false });
    expect(readMonthCheck({ account: '', wallet: '-10' }, check)).toMatchObject({ values: { account: null }, hasChanges: true });
  });

  it('a text that is not an amount is refused', () => {
    expect(readMonthCheck({ account: '12x', wallet: '' }, null).isValid).toBe(false);
  });
});
