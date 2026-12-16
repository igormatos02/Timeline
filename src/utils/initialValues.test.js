import { describe, expect, it } from 'vitest';
import { TimelineType } from '../enums/index.js';
import { initialValueChanges, initialValueRows, parseMoneyInput } from './initialValues.js';

const timelines = [
  { id: 'b', type: TimelineType.BALANCE, name: 'Balance' },
  { id: 'a', type: TimelineType.INVESTMENT, name: 'Bank', initialValue: 1000, startDate: '2026-01-01' },
  { id: 'w', type: TimelineType.WALLET, name: 'Cash', initialValue: 20, startDate: '2026-01-01', endDate: '2027-01-01' }
];
const pockets = [{ id: 'p', name: 'Reserve', initial_value: 50 }];

describe('initial values of the timeboard settings', () => {
  it('reads the amounts as they are typed', () => {
    expect(['1.234,56', '1234.56', '1 234,5 €', '1.234', '-20', '', '0,1'].map(parseMoneyInput)).toEqual([1234.56, 1234.56, 1234.5, 1234, -20, 0, 0.1]);
    expect(['abc', '1,2,3', '--1', '12-3'].map(parseMoneyInput)).toEqual([null, null, null, null]);
  });

  it('lists the wallet, the account and its pockets', () => {
    expect(initialValueRows({ timelines, pockets }).map((row) => [row.kind, row.id, row.value])).toEqual([['wallet', 'w', 20], ['account', 'a', 1000], ['pocket', 'p', 50]]);
  });

  it('saves only what changed, and keeps the dates of the timelines', () => {
    const rows = initialValueRows({ timelines, pockets });
    const changes = initialValueChanges(rows, { w: '35,5', a: '1.000,00', p: 'abc' });

    expect(changes.map(({ row, updates }) => [row.id, updates])).toEqual([['w', { initialValue: 35.5, startDate: '2026-01-01', endDate: '2027-01-01' }]]);
    expect(initialValueChanges(rows, { p: '0' })[0].updates).toEqual({ initialValue: 0 });
  });
});
