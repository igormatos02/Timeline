import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../enums/index.js';
import { computeMonthlyFlows, MonthFlowView } from '../../shared/finance/financialPosition.js';
import { computeMonthClosing } from '../../shared/finance/monthClosing.js';
import { accumulateMonths, accumulationInitial } from './monthAccumulation.js';

const timelines = [{ id: 'w', type: TimelineType.WALLET, initialValue: 100 }, { id: 'a', type: TimelineType.INVESTMENT, initialValue: 1000 }];
const pockets = [{ id: 'p1', initialValue: 200 }];
const timelineTypeMap = new Map(timelines.map((tl) => [tl.id, tl.type]));
const event = (id, date, amount, eventType, status, extra = {}) => ({ id, eventId: id, date, amount, eventType, status, timelineId: 'w', ...extra });
const events = [
  event('in', '2026-10-05', 300.1, EventType.INCOME, EventStatus.RECEIVED),
  event('to-bank', '2026-10-20', 50, EventType.INVESTMENT, EventStatus.PAID, { timelineId: 'a' }),
  event('late', '2026-11-16', 40, EventType.EXPENSE, EventStatus.PAID, { receiptDate: '2026-12-15' }),
  event('works', '2026-12-02', 80.2, EventType.POCKET_EXPENSE, EventStatus.PAID, { timelineId: 'a' }),
  event('pending', '2026-12-10', 999, EventType.EXPENSE, EventStatus.PENDING)
];
const months = ['2026-10', '2026-11', '2026-12'];
const accumulate = (view) => accumulateMonths(computeMonthlyFlows({ events, timelineTypeMap }), {
  view, months, initial: accumulationInitial({ view, timelines, pockets })
});

describe('accumulated balance of the months', () => {
  it('ends each month at the balances of its closing', () => {
    months.forEach((month) => {
      const closing = computeMonthClosing({ events, timelineTypeMap, pockets, month, initialAvailable: 100, initialSavings: 1000 });
      expect(accumulate(MonthFlowView.BOARD).get(month).balance).toBe(closing.total.balance);
      expect(accumulate(MonthFlowView.WALLET).get(month).balance).toBe(closing.wallet.balance);
      expect(accumulate(MonthFlowView.ACCOUNT).get(month).balance).toBe(closing.account.balance);
    });
  });

  it('starts each month where the one before ended, also in a month without movements', () => {
    const board = accumulate(MonthFlowView.BOARD);
    expect(months.map((month) => board.get(month))).toEqual([
      { opening: 1300, balance: 1600.1 },
      { opening: 1600.1, balance: 1600.1 },
      { opening: 1600.1, balance: 1479.9 }
    ]);
  });

  it('counts only the initial value of what is shown', () => {
    const board = { view: MonthFlowView.BOARD, timelines, pockets };
    expect(accumulationInitial({ ...board, selectedTimelineIds: ['w'] })).toBe(100);
    expect(accumulationInitial({ ...board, selectedTimelineIds: ['a'] })).toBe(1200);
    expect(accumulationInitial({ ...board, selectedEntityId: 'person' })).toBe(0);
  });
});
