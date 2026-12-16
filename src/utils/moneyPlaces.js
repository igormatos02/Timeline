import { GENERAL_SPACE_KEY } from '../../shared/finance/savingsSpaces.js';

const cents = (value) => Math.round((Number(value) || 0) * 100) / 100;

/** Places below zero: the wallet and each space of the account (current account and pockets), as { name, value }. */
export function negativePlaces(summary, { walletName, generalName }) {
  return [
    { name: walletName, value: cents(summary.available) },
    ...summary.spaces.map((space) => ({ name: space.id === GENERAL_SPACE_KEY ? generalName : space.name, value: cents(space.balance) }))
  ].filter(({ value }) => value < 0);
}

/**
 * "Where is the money", from computeMoneySummary: the total, the wallet and the account, and the spaces of the account.
 * - percent: part of the total, null when a place is negative (the parts would not add up to 100)
 * - spaces: the current account and the pockets; the closed ones with nothing in them are left out
 * - debt: { owed, netWorth } with loans to pay, or null
 */
export function moneyPlaces(summary, { hasAccount = true } = {}) {
  const total = cents(summary.available + summary.savingsTotal);
  const values = [['wallet', summary.available], ...(hasAccount || summary.savingsTotal !== 0 ? [['account', summary.savingsTotal]] : [])];
  const hasNegative = values.some(([, value]) => value < 0);
  const places = values.map(([key, value]) => ({
    key,
    value: cents(value),
    // The second one is what is missing to 100, so that the rounded parts always add up
    percent: hasNegative || total <= 0 ? null : key === 'account' ? 100 - Math.round((summary.available / total) * 100) : Math.round((value / total) * 100)
  }));
  const pockets = summary.spaces.filter((space) => space.id !== GENERAL_SPACE_KEY && (!space.isClosed || cents(space.balance) !== 0));
  const general = summary.spaces.filter((space) => space.id === GENERAL_SPACE_KEY);
  return {
    total,
    places,
    spaces: [...general, ...pockets],
    debt: summary.owed > 0 ? { owed: cents(summary.owed), netWorth: cents(total - summary.owed) } : null
  };
}
