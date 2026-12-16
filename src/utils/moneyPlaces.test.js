import { describe, expect, it } from 'vitest';
import { moneyPlaces, negativePlaces } from './moneyPlaces.js';

const space = (id, balance) => ({ id, name: id, balance, isGeneral: id === 'general' });
const summary = { available: 30, savingsTotal: 90, spaces: [space('general', 65), space('reserve', 20), space('empty', 0), { ...space('closed', 0), isClosed: true }, { ...space('closed-with-money', 5), isClosed: true }], owed: 0 };

describe('where the money is', () => {
  it('adds up: the places to the total and the spaces to the account', () => {
    const { total, places, spaces, debt } = moneyPlaces(summary);

    expect(total).toBe(120);
    expect(places).toEqual([{ key: 'wallet', value: 30, percent: 25 }, { key: 'account', value: 90, percent: 75 }]);
    expect(spaces.map((item) => item.id)).toEqual(['general', 'reserve', 'empty', 'closed-with-money']);
    expect(spaces.reduce((sum, item) => sum + item.balance, 0)).toBe(90);
    expect(debt).toBeNull();
  });

  it('the rounded percentages add up to 100', () => {
    const { places } = moneyPlaces({ available: 260, savingsTotal: 540, owed: 0, spaces: [] });
    expect(places.map(({ percent }) => percent)).toEqual([33, 67]);
  });

  it('has no percentages when a place is negative', () => {
    const { total, places } = moneyPlaces({ ...summary, available: 100, savingsTotal: -40, spaces: [space('general', -40)] });

    expect(total).toBe(60);
    expect(places.map(({ value, percent }) => [value, percent])).toEqual([[100, null], [-40, null]]);
  });

  it('always has the current account under the account, and no account when the board has none', () => {
    expect(moneyPlaces({ ...summary, spaces: [space('general', 90)] }).spaces.map(({ id }) => id)).toEqual(['general']);
    expect(moneyPlaces({ available: 10, savingsTotal: 0, spaces: [space('general', 0)], owed: 0 }, { hasAccount: false }).places.map(({ key }) => key)).toEqual(['wallet']);
  });

  it('shows the debt and the net worth only with loans to pay', () => {
    expect(moneyPlaces({ ...summary, owed: 200.5 }).debt).toEqual({ owed: 200.5, netWorth: -80.5 });
  });
});

it('finds every place below zero, also a space hidden by the total of the account', () => {
  const names = { walletName: 'Cash', generalName: 'Current account' };
  const spaces = [space('general', -30), space('reserve', 50)];

  expect(negativePlaces({ available: -0.001, spaces }, names)).toEqual([{ name: 'Current account', value: -30 }]);
  expect(negativePlaces({ available: -5, spaces: [space('general', 0), space('reserve', -1)] }, names).map(({ name }) => name)).toEqual(['Cash', 'reserve']);
});
