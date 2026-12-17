import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, PaymentTiming } from '../enums/index.js';
import { paymentTimingOf } from './paymentTiming.js';

const quota = (date, receiptDate, extra = {}) => ({ date, receiptDate, amount: 20, eventType: EventType.INCOME, status: EventStatus.RECEIVED, ...extra });

describe('paymentTimingOf', () => {
  it('is late when paid in a later month, with the days apart', () => {
    expect(paymentTimingOf(quota('2025-04-30', '2025-06-25'))).toEqual({ timing: PaymentTiming.LATE, due: '2025-04-30', paid: '2025-06-25', days: 56 });
  });

  it('is early when paid in an earlier month', () => {
    expect(paymentTimingOf(quota('2025-06-30', '2025-04-23'))).toMatchObject({ timing: PaymentTiming.EARLY, days: 68 });
  });

  it('counts by month: a day late in the same month is on time', () => {
    expect(paymentTimingOf(quota('2025-05-10', '2025-05-31'))).toBe(null);
    expect(paymentTimingOf(quota('2025-05-31', '2025-05-01'))).toBe(null);
  });

  it('is nothing while open, without a payment day, or when it does not count', () => {
    expect(paymentTimingOf(quota('2025-04-30', '2025-06-25', { status: EventStatus.PENDING }))).toBe(null);
    expect(paymentTimingOf(quota('2025-04-30', null))).toBe(null);
    expect(paymentTimingOf(quota('2025-06-30', '2025-04-23', { isNotComputed: true }))).toBe(null);
    expect(paymentTimingOf(quota('2025-04-30', '2025-06-25', { eventType: EventType.TODO }))).toBe(null);
  });
});
