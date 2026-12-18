import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../../enums/index.js';
import { computeMonthlyFlows, getMonthRowFlows, MonthFlowView } from '../../../shared/finance/financialPosition.js';
import { balanceRowView, isInBalanceSelection, isWalletBankTransfer } from './balanceTransfers.js';

// Invented board: the cash wallet, the bank account and the expenses
const timelines = [
  { id: 'cash', type: TimelineType.WALLET },
  { id: 'bank', type: TimelineType.INVESTMENT },
  { id: 'costs', type: TimelineType.EXPENSE }
];
const typeMap = new Map(timelines.map((tl) => [tl.id, tl.type]));
const paid = (id, timelineId, eventType, amount, extra = {}) => ({ id, timelineId, eventType, amount, date: '2025-05-16', status: EventStatus.PAID, ...extra });
const withdrawal = paid('w1', 'bank', EventType.WITHDRAWAL, 400);
const deposit = paid('d1', 'bank', EventType.INVESTMENT, 150);
const events = [
  paid('i1', 'cash', EventType.INCOME, 40),
  paid('e1', 'costs', EventType.EXPENSE, 100),
  withdrawal,
  deposit
];

// Result of May in the Balance narrowed to some lines, as the month rows compute it
const mayResult = (selectedTimelineIds) => {
  const rowView = balanceRowView({ timelines, selectedTimelineIds });
  const flows = computeMonthlyFlows({
    events,
    timelineTypeMap: typeMap,
    include: (ev) => isInBalanceSelection(ev, { selectedTimelineIds, rowView, timelineTypeMap: typeMap })
  });
  return getMonthRowFlows(flows.get('2025-05').realized, rowView).result;
};

describe('balanceRowView', () => {
  it('counts the transfers only when one of the two places is chosen', () => {
    expect(balanceRowView({ timelines, selectedTimelineIds: [] })).toBe(MonthFlowView.BOARD);
    expect(balanceRowView({ timelines, selectedTimelineIds: ['cash'] })).toBe(MonthFlowView.BOARD_WALLET);
    expect(balanceRowView({ timelines, selectedTimelineIds: ['cash', 'costs'] })).toBe(MonthFlowView.BOARD_WALLET);
    expect(balanceRowView({ timelines, selectedTimelineIds: ['bank'] })).toBe(MonthFlowView.BOARD_ACCOUNT);
    expect(balanceRowView({ timelines, selectedTimelineIds: ['cash', 'bank'] })).toBe(MonthFlowView.BOARD);
    expect(balanceRowView({ timelines, selectedTimelineIds: ['costs'] })).toBe(MonthFlowView.BOARD);
  });
});

describe('isWalletBankTransfer', () => {
  it('is a withdrawal to the wallet or a deposit from it, never money from or to the outside', () => {
    expect(isWalletBankTransfer(withdrawal, typeMap)).toBe(true);
    expect(isWalletBankTransfer(deposit, typeMap)).toBe(true);
    expect(isWalletBankTransfer({ ...withdrawal, isExternal: true }, typeMap)).toBe(false);
    expect(isWalletBankTransfer({ ...deposit, isExternal: true }, typeMap)).toBe(false);
    expect(isWalletBankTransfer(events[0], typeMap)).toBe(false);
    expect(isWalletBankTransfer(events[1], typeMap)).toBe(false);
  });
});

describe('Balance narrowed to some lines', () => {
  it('shows the transfers stored in the account when only the wallet is chosen', () => {
    expect(isInBalanceSelection(withdrawal, { selectedTimelineIds: ['cash'], rowView: MonthFlowView.BOARD_WALLET, timelineTypeMap: typeMap })).toBe(true);
    expect(isInBalanceSelection(withdrawal, { selectedTimelineIds: ['costs'], rowView: MonthFlowView.BOARD, timelineTypeMap: typeMap })).toBe(false);
  });

  it('counts a withdrawal as income of the wallet and outflow of the account, and nothing for both', () => {
    // Wallet: + 40 income + 400 withdrawal - 150 deposit
    expect(mayResult(['cash'])).toBe(290);
    // Account: + 150 deposit - 400 withdrawal
    expect(mayResult(['bank'])).toBe(-250);
    // Both, or the whole board: only the money from / to the outside (40 - 100)
    expect(mayResult(['cash', 'bank', 'costs'])).toBe(-60);
    expect(mayResult([])).toBe(-60);
  });
});

describe('reserves of the account month', () => {
  // Into the Roof pocket and back from it, plus one between two pockets that leaves the current account alone
  const moves = [
    paid('in', 'bank', EventType.POCKET_TRANSFER, 300, { targetPocketId: 'roof' }),
    paid('out', 'bank', EventType.POCKET_TRANSFER, 100, { pocketId: 'roof' }),
    paid('swap', 'bank', EventType.POCKET_TRANSFER, 50, { pocketId: 'roof', targetPocketId: 'lift' })
  ];
  const may = computeMonthlyFlows({ events: [...events, ...moves], timelineTypeMap: typeMap }).get('2025-05').realized;

  it('shows the contributions and withdrawals apart in the account, in neither income nor outflows', () => {
    const account = getMonthRowFlows(may, MonthFlowView.ACCOUNT);
    expect(account.reserveParts).toEqual([['reserveContributions', -300], ['reserveWithdrawals', 100]]);
    expect(account.reserves).toBe(-200);
    expect([account.income, account.outflows]).toEqual([150, 400]);
  });

  it('leaves them out of the board and the wallet', () => {
    expect(getMonthRowFlows(may, MonthFlowView.BOARD).reserveParts).toEqual([]);
    expect(getMonthRowFlows(may, MonthFlowView.WALLET).reserves).toBe(0);
  });
});
