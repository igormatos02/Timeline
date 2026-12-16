import { expect, it } from 'vitest';
import { axisMoney } from './axisMoney.js';

it('shows small amounts whole, and thousands with one decimal', () => {
  expect([0, 250, -100.4, 1500, -20000].map(axisMoney)).toEqual(['0 €', '250 €', '-100 €', '1,5k €', '-20k €']);
});
