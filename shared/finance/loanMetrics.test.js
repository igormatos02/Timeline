import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AmortizationEventCategory, EventStatus, EventType } from '../enums/index.js';
import { generateLoanInstallments } from './loanSchedule.js';
import { getLoanMetrics } from './loanMetrics.js';

// Invented loan of 12000 in 12 installments without interest: three paid, then 3000 amortized
const timeline = { id: 'tl1', totalAmountFinanced: 12000, numberOfInstallments: 12, tanRate: 0, startDate: '2026-01-15' };
const installments = generateLoanInstallments(timeline).map((ev, i) => ({
  ...ev,
  id: `i${i}`,
  timelineId: timeline.id,
  eventType: EventType.LOAN_INSTALLMENT,
  date: ev.dueDate,
  status: i < 3 ? EventStatus.PAID : EventStatus.PENDING
}));
const amortization = {
  id: 'a1', timelineId: 'tl1', eventType: EventType.AMORTIZATION, category: AmortizationEventCategory.REDUCE_TERM,
  amount: 3000, date: '2026-04-01', status: EventStatus.PAID
};

describe('getLoanMetrics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 3, 10));
  });
  afterEach(() => vi.useRealTimers());

  it('owes the capital less what was paid and amortized', () => {
    const metrics = getLoanMetrics(timeline, [...installments, amortization]);

    expect(metrics.originalCapital).toBe(12000);
    expect(metrics.amortizedCapital).toBe(6000);
    expect(metrics.remainingDebt).toBe(6000);
    expect(metrics.statusBreakdown.capitalFromInstallments).toBe(3000);
    expect(metrics.statusBreakdown.capitalFromAmortizations).toBe(3000);
  });

  it('points to the first open installment as the next one', () => {
    const metrics = getLoanMetrics(timeline, [...installments, amortization]);

    expect(metrics.nextInstallment.id).toBe('i3');
    expect(metrics.nextDueDate).toBe('2026-04-15');
    expect(metrics.statusBreakdown.installments.overdue.count).toBe(0);
  });

  it('ignores events of other timelines', () => {
    const other = installments.map((ev) => ({ ...ev, id: `x${ev.id}`, timelineId: 'tl2', status: EventStatus.PAID }));
    const metrics = getLoanMetrics(timeline, [...installments, ...other]);

    expect(metrics.remainingDebt).toBe(9000);
  });
});
