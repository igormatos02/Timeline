import { describe, expect, it } from 'vitest';
import { TimelineType } from '../enums/index.js';
import { GENERAL_SPACE_KEY, accountInitialValue, computeSpaceBalances } from '../../shared/finance/savingsSpaces.js';
import { computePocketsInitialTotal } from './balanceMetrics.js';

const account = { id: 'account', type: TimelineType.INVESTMENT, initialValue: 1000 };
const wallet = { id: 'wallet', type: TimelineType.WALLET, initialValue: 70 };
const pockets = [{ id: 'p1', initialValue: 200 }, { id: 'p2', initialValue: 50 }];

describe('initial value of the account', () => {
  it('adds the account and its pockets, without the wallet', () => {
    expect(computePocketsInitialTotal({ pockets, timelines: [wallet, account] })).toBe(1250);
  });

  it('counts the account without pockets and the pockets without an account value', () => {
    expect(computePocketsInitialTotal({ timelines: [account] })).toBe(1000);
    expect(computePocketsInitialTotal({ pockets, timelines: [{ ...account, initialValue: 0 }] })).toBe(250);
  });

  it('does not count twice the pockets that also come inside the timeline', () => {
    expect(computePocketsInitialTotal({ pockets, timelines: [{ ...account, pockets }] })).toBe(1250);
  });

  it('matches the balance of the spaces when there are no movements', () => {
    const balances = computeSpaceBalances({ pockets, generalInitial: accountInitialValue(account) });

    expect(balances.get(GENERAL_SPACE_KEY)).toBe(1000);
    expect([...balances.values()].reduce((sum, value) => sum + value, 0)).toBe(1250);
  });
});
