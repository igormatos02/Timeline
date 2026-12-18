import { describe, expect, it } from 'vitest';
import { BalanceViewMode, EventStatus, EventType, TimelineType } from '../enums/index.js';
import { isOpenObligation, openObligationsTotal } from './personObligations.js';

const typeMap = new Map([['cash', TimelineType.WALLET], ['out', TimelineType.EXPENSE]]);
const move = (id, eventType, timelineId, status, amount) => ({ id, eventId: id, date: '2026-11-05', eventType, timelineId, status, amount });
const events = [
  move('fee-late', EventType.INCOME, 'cash', EventStatus.OVERDUE, 45),
  move('fee-pending', EventType.INCOME, 'cash', EventStatus.PENDING, 30),
  move('fee-paid', EventType.INCOME, 'cash', EventStatus.RECEIVED, 45),
  move('fee-cancelled', EventType.INCOME, 'cash', EventStatus.CANCELLED, 99),
  move('repair', EventType.EXPENSE, 'out', EventStatus.PENDING, 120)
];

describe('open obligations of a person', () => {
  it('counts only what is not paid, cancelled or deleted', () => {
    expect(events.filter(isOpenObligation).map((ev) => ev.id)).toEqual(['fee-late', 'fee-pending', 'repair']);
  });

  it('sums what the person owes apart from what is owed to them', () => {
    expect(openObligationsTotal(events, typeMap, BalanceViewMode.INCOME)).toBe(75);
    expect(openObligationsTotal(events, typeMap, BalanceViewMode.OUTFLOW)).toBe(120);
  });
});
