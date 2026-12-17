import { format, addMonths } from 'date-fns';
import { EventStatus, EventType } from '../enums/index.js';

/**
 * Yearly cost of a loan (installment × 12): from its metrics, else from the contract stored on the timeline,
 * else from any installment among the events.
 */
export function yearlyLoanCost({ loanMetrics = {}, timeline = {}, events = [] }) {
  const fromMetrics = Number(
    loanMetrics.currentInstallmentAmount ??
    loanMetrics.nextInstallment?.installmentAmount ??
    loanMetrics.installmentAmount ?? 0
  );
  if (fromMetrics > 0) return fromMetrics * 12;

  const fromContract = Number(timeline.loanContract?.installmentAmount ?? timeline.installmentAmount ?? 0);
  if (fromContract > 0) return fromContract * 12;

  const sample = (events || []).find(
    (ev) => ev && (ev.eventType === EventType.LOAN_INSTALLMENT || ev.isSystemLoanEvent) && ev.eventType !== EventType.AMORTIZATION
  );
  const fromEvent = Number(sample?.installmentAmount || sample?.amount || 0);
  return fromEvent > 0 ? fromEvent * 12 : 0;
}

/** Income expected from the current month on, for twelve months (cancelled and deleted movements left out). */
export function incomeOfNextTwelveMonths(events = [], today = new Date()) {
  const startMonth = format(today, 'yyyy-MM');
  const endMonth = format(addMonths(today, 12), 'yyyy-MM');
  return (events || []).reduce((total, ev) => {
    if (!ev || !ev.date || ev.isDeleted || ev.status === EventStatus.CANCELLED || ev.status === EventStatus.DELETED) return total;
    const month = ev.date.substring(0, 7);
    if (month < startMonth || month >= endMonth) return total;
    return ev.eventType === EventType.INCOME || ev.isIncome ? total + Number(ev.amount || 0) : total;
  }, 0);
}

/** Share of the yearly income that goes to the loan, in whole percent (0 without income). */
export const commitmentPercent = (yearlyCost, yearlyIncome) => (yearlyIncome > 0 ? Math.round((yearlyCost / yearlyIncome) * 100) : 0);
