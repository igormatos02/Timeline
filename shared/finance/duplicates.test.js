import { describe, expect, it } from 'vitest';
import { EventRecurrence, EventStatus, EventType, TimelineType } from '../enums/index.js';
import { buildDuplicateDraft, canDuplicateMovement } from './duplicates.js';

const bill = {
  id: 'e1', eventId: 'root', date: '2026-01-31', title: 'Water', amount: 42.5, category: 'utilities',
  eventType: EventType.EXPENSE, recurrence: EventRecurrence.ONCE, status: EventStatus.PAID, isCompleted: true,
  paidDate: '2026-01-30', receiptNumber: 7, notes: ['paid by card'], obligationPersonId: 'p1', isObligation: true,
  breakdownItems: [{ name: 'a', amount: 40 }, { name: 'b', amount: 2.5 }]
};

describe('buildDuplicateDraft', () => {
  it('copies the movement to the next month, on its last day when the day does not exist', () => {
    const draft = buildDuplicateDraft(bill);

    expect(draft).toMatchObject({
      title: 'Water', amount: 42.5, category: 'utilities', obligationPersonId: 'p1', breakdownItems: bill.breakdownItems,
      date: '2026-02-28', dayOfMonth: 28
    });
    expect(buildDuplicateDraft({ ...bill, date: '2026-12-10' }).date).toBe('2027-01-10');
  });

  it('never copies the identity, the status, the payment or the notes', () => {
    const draft = buildDuplicateDraft(bill);

    ['id', 'eventId', 'status', 'isCompleted', 'paidDate', 'receiptNumber', 'notes']
      .forEach((field) => expect(draft).not.toHaveProperty(field));
  });
});

describe('canDuplicateMovement', () => {
  it('accepts one-time movements of the wallet and the expenses, paid or not', () => {
    expect(canDuplicateMovement(bill, TimelineType.EXPENSE)).toBe(true);
    expect(canDuplicateMovement({ ...bill, eventType: EventType.INCOME, status: EventStatus.PENDING }, TimelineType.WALLET)).toBe(true);
  });

  it('refuses recurring, cancelled and reference movements, and the other timelines', () => {
    expect(canDuplicateMovement({ ...bill, recurrence: EventRecurrence.RECURRING }, TimelineType.EXPENSE)).toBe(false);
    expect(canDuplicateMovement({ ...bill, status: EventStatus.CANCELLED }, TimelineType.EXPENSE)).toBe(false);
    expect(canDuplicateMovement({ ...bill, isReference: true }, TimelineType.WALLET)).toBe(false);
    expect(canDuplicateMovement(bill, TimelineType.BALANCE)).toBe(false);
    expect(canDuplicateMovement(bill, TimelineType.INVESTMENT)).toBe(false);
  });
});
