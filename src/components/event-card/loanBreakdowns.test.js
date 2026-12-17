import { describe, expect, it } from 'vitest';
import { amortizedInstallmentBreakdown, reducedInstallmentBreakdown } from './loanBreakdowns.js';

describe('amortizedInstallmentBreakdown', () => {
  it('uses the original values stored on the installment', () => {
    expect(amortizedInstallmentBreakdown({ originalInstallmentCapital: 300, originalInstallmentInterest: 50, originalInstallmentFee: 2, originalInstallmentAmount: 352 }))
      .toEqual({ origTotal: 352, origCapital: 300, origInterest: 50, origFee: 2 });
  });

  it('adds the parts when the total was not stored', () => {
    expect(amortizedInstallmentBreakdown({ originalCapital: 300, originalInterest: 50, installmentFee: 2 }).origTotal).toBe(352);
  });

  it('reads older installments from their description', () => {
    expect(amortizedInstallmentBreakdown({ description: 'Amortizada: 1 250,50 € capital + 80,25 € juros' }))
      .toEqual({ origTotal: 1330.75, origCapital: 1250.5, origInterest: 80.25, origFee: 0 });
  });
});

describe('reducedInstallmentBreakdown', () => {
  it('shows how much an amortization took off the installment', () => {
    expect(reducedInstallmentBreakdown({ amount: 300, originalInstallmentAmount: 352, originalInstallmentCapital: 300, installmentCapital: 250 }))
      .toEqual({ isReduced: true, origTotal: 352, currentTotal: 300, amortizedAmount: 52, amortizedCapital: 50 });
  });

  it('uses the amount taken off when the capital is not known', () => {
    expect(reducedInstallmentBreakdown({ installmentAmount: 300, originalAmount: 352 }).amortizedCapital).toBe(52);
  });

  it('is null when the installment did not get smaller', () => {
    expect(reducedInstallmentBreakdown({ amount: 352, originalInstallmentAmount: 352 })).toBeNull();
    expect(reducedInstallmentBreakdown({ amount: 352.005, originalInstallmentAmount: 352.01 })).toBeNull();
    expect(reducedInstallmentBreakdown({ amount: 300 })).toBeNull();
  });
});
