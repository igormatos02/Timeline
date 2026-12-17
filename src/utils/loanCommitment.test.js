import { describe, expect, it } from 'vitest';
import { EventStatus, EventType } from '../enums/index.js';
import { commitmentPercent, incomeOfNextTwelveMonths, yearlyLoanCost } from './loanCommitment.js';

describe('yearlyLoanCost', () => {
  it('takes the installment from the metrics, the contract or an installment event, in that order', () => {
    expect(yearlyLoanCost({ loanMetrics: { currentInstallmentAmount: 300 }, timeline: { installmentAmount: 999 } })).toBe(3600);
    expect(yearlyLoanCost({ timeline: { loanContract: { installmentAmount: 250 } } })).toBe(3000);
    const events = [
      { eventType: EventType.AMORTIZATION, amount: 5000 },
      { eventType: EventType.LOAN_INSTALLMENT, installmentAmount: 200 }
    ];
    expect(yearlyLoanCost({ events })).toBe(2400);
    expect(yearlyLoanCost({})).toBe(0);
  });
});

describe('incomeOfNextTwelveMonths', () => {
  const today = new Date(2026, 11, 17);

  it('adds the income from the current month for twelve months', () => {
    const events = [
      { date: '2026-11-30', eventType: EventType.INCOME, amount: 100 },
      { date: '2026-12-01', eventType: EventType.INCOME, amount: 100 },
      { date: '2027-11-30', eventType: EventType.INCOME, amount: 100 },
      { date: '2027-12-01', eventType: EventType.INCOME, amount: 100 },
      { date: '2027-01-10', eventType: EventType.EXPENSE, amount: 500 }
    ];
    expect(incomeOfNextTwelveMonths(events, today)).toBe(200);
  });

  it('leaves out cancelled and deleted movements', () => {
    const events = [
      { date: '2027-01-10', eventType: EventType.INCOME, amount: 100, status: EventStatus.CANCELLED },
      { date: '2027-01-10', eventType: EventType.INCOME, amount: 100, status: EventStatus.DELETED },
      { date: '2027-01-10', eventType: EventType.INCOME, amount: 100, isDeleted: true },
      { date: '2027-01-10', isIncome: true, amount: 40 }
    ];
    expect(incomeOfNextTwelveMonths(events, today)).toBe(40);
  });
});

describe('commitmentPercent', () => {
  it('is the share of the income in whole percent', () => {
    expect(commitmentPercent(3600, 12000)).toBe(30);
    expect(commitmentPercent(1000, 3000)).toBe(33);
    expect(commitmentPercent(1000, 0)).toBe(0);
  });
});
