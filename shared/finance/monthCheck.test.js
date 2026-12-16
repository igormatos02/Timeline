import { expect, it } from 'vitest';
import { compareMonthCheck } from './monthCheck.js';

const closing = { wallet: { balance: 0.3 }, account: { balance: -1000.5 } };

it('compares the real money with the closing, and leaves out what was not checked', () => {
  expect(compareMonthCheck(closing, { wallet: 0.1 + 0.2, account: 200 })).toEqual({ wallet: { real: 0.1 + 0.2, difference: 0 }, account: { real: 200, difference: 1200.5 } });
  expect(compareMonthCheck(closing, { wallet: 0, account: null })).toEqual({ wallet: { real: 0, difference: -0.3 }, account: null });
  expect(compareMonthCheck(closing, null)).toEqual({ wallet: null, account: null });
});
