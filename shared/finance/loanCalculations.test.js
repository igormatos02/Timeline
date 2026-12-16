import { describe, expect, it } from 'vitest';
import { LoanAmortizationSystem } from '../enums/index.js';
import { generateLoanInstallments } from './loanCalculations.js';

const loan = {
  totalAmountFinanced: 10000,
  numberOfInstallments: 12,
  tanRate: 12,
  startDate: '2026-01-31'
};

const sumCents = (events, field) =>
  events.reduce((total, ev) => total + Math.round(ev[field] * 100), 0);

describe('generateLoanInstallments', () => {
  it.each(Object.values(LoanAmortizationSystem))(
    'repays exactly the financed amount (%s)',
    (amortizationSystem) => {
      const events = generateLoanInstallments({ ...loan, amortizationSystem });

      expect(events).toHaveLength(12);
      expect(sumCents(events, 'installmentCapital')).toBe(1000000);
      expect(events.at(-1).balanceAfter).toBe(0);
    }
  );

  it('uses the constant installment of the French system', () => {
    const [first, second] = generateLoanInstallments(loan);

    expect(first.installmentInterest).toBe(100);
    expect(first.installmentAmount).toBe(888.49);
    expect(second.installmentAmount).toBe(888.49);
  });

  it('splits the capital evenly when there is no interest', () => {
    const events = generateLoanInstallments({ ...loan, totalAmountFinanced: 1200, tanRate: 0 });

    expect(events.every((ev) => ev.installmentAmount === 100)).toBe(true);
  });

  it('starts on the start date and keeps the due day, limited to the length of the month', () => {
    const dates = generateLoanInstallments(loan).slice(0, 3).map((ev) => ev.dueDate);

    expect(dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('rejects an installment that does not cover the interest', () => {
    expect(() => generateLoanInstallments({ ...loan, monthlyInstallment: 100 })).toThrow();
  });
});
