import { describe, expect, it } from 'vitest';
import { AmortizationEventCategory, EventStatus, EventType, LoanAmortizationSystem } from '../enums/index.js';
import { generateLoanInstallments } from './loanSchedule.js';
import { applyAmortizationReduceInstallment, applyAmortizationReduceTerm } from './loanAmortizations.js';

const cents = (value) => Math.round(value * 100);
const capitalOf = (events) => events.reduce((total, ev) => total + cents(ev.installmentCapital), 0);

// Invented loan: the first three installments are paid, then 3000 is amortized
const loanOf = (overrides = {}) => {
  const timeline = { id: 'tl1', totalAmountFinanced: 12000, numberOfInstallments: 12, tanRate: 0, startDate: '2026-01-15', ...overrides };
  const installments = generateLoanInstallments(timeline).map((ev, i) => ({
    ...ev,
    id: `i${i}`,
    timelineId: timeline.id,
    eventType: EventType.LOAN_INSTALLMENT,
    date: ev.dueDate,
    status: i < 3 ? EventStatus.PAID : EventStatus.PENDING
  }));
  return { timeline, installments };
};
const amortizationOf = (category, amount = 3000) => ({
  id: 'a1', timelineId: 'tl1', eventType: EventType.AMORTIZATION, category, amount, date: '2026-04-01', status: EventStatus.PAID
});

describe('applyAmortizationReduceTerm', () => {
  it('abates the last installments and keeps the others', () => {
    const { timeline, installments } = loanOf();
    const result = applyAmortizationReduceTerm(installments, amortizationOf(AmortizationEventCategory.REDUCE_TERM), timeline);

    expect(result.slice(0, 9).map((ev) => ev.installmentAmount)).toEqual(Array(9).fill(1000));
    expect(result.slice(9).every((ev) => ev.status === EventStatus.ABATED && ev.installmentAmount === 0)).toBe(true);
    expect(capitalOf(result)).toBe(cents(12000 - 3000));
  });

  it('never touches paid installments', () => {
    const { timeline, installments } = loanOf({ tanRate: 6, amortizationSystem: LoanAmortizationSystem.PRICE });
    const result = applyAmortizationReduceTerm(installments, amortizationOf(AmortizationEventCategory.REDUCE_TERM), timeline);

    expect(result.slice(0, 3)).toEqual(installments.slice(0, 3));
  });
});

describe('applyAmortizationReduceInstallment', () => {
  it('keeps the number of installments and lowers the open ones', () => {
    const { timeline, installments } = loanOf();
    const result = applyAmortizationReduceInstallment(installments, amortizationOf(AmortizationEventCategory.REDUCE_INSTALLMENT), timeline);

    expect(result).toHaveLength(12);
    expect(result.slice(0, 3)).toEqual(installments.slice(0, 3));
    expect(result.slice(3).every((ev) => ev.installmentAmount < 1000 && ev.status === EventStatus.PENDING)).toBe(true);
    // What is still owed drops by exactly the amortized amount
    expect(capitalOf(result.slice(3))).toBe(cents(9000 - 3000));
  });
});
