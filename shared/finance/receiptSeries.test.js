import { describe, expect, it } from 'vitest';
import { EventType, ReceiptSeries, TimelineType } from '../enums/index.js';
import { receiptCounterOf, receiptSeriesOf } from './receiptSeries.js';

const event = (eventType, extra = {}) => ({ id: 'e1', timelineId: 'w1', amount: 10, eventType, ...extra });

describe('receiptSeriesOf', () => {
  it('puts money that comes in in the income series', () => {
    expect(receiptSeriesOf(event(EventType.INCOME), TimelineType.WALLET)).toBe(ReceiptSeries.INCOME);
  });

  it('puts money that goes out in the outflow series', () => {
    expect(receiptSeriesOf(event(EventType.EXPENSE), TimelineType.WALLET)).toBe(ReceiptSeries.OUTFLOW);
    expect(receiptSeriesOf(event(EventType.WITHDRAWAL))).toBe(ReceiptSeries.OUTFLOW);
    expect(receiptSeriesOf(event(EventType.LOAN_INSTALLMENT))).toBe(ReceiptSeries.OUTFLOW);
  });
});

describe('receiptCounterOf', () => {
  it('reads the counter of each series', () => {
    const timeline = { contYear: 202605, contYearOut: 202611 };
    expect(receiptCounterOf(timeline, ReceiptSeries.INCOME)).toBe(202605);
    expect(receiptCounterOf(timeline, ReceiptSeries.OUTFLOW)).toBe(202611);
    expect(receiptCounterOf({ cont_year: 202603 }, ReceiptSeries.INCOME)).toBe(202603);
  });

  it('is null when there is no counter yet', () => {
    expect(receiptCounterOf({}, ReceiptSeries.OUTFLOW)).toBeNull();
    expect(receiptCounterOf(null, ReceiptSeries.INCOME)).toBeNull();
  });
});
