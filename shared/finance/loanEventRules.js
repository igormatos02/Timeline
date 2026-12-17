import { addDays, addWeeks, addMonths, addYears } from 'date-fns';
import { EventType, EventStatus, LoanEventCategory, EventPeriodicity, AmortizationEventCategory, LoanAmortizationSystem } from '../enums/index.js';

// Small rules shared by the loan calculations: which events are installments or amortizations, the periodicity and due dates.

/** ISO date string for today (runtime, not hardcoded). */
export function todayISO() {
  return new Date().toISOString().substring(0, 10);
}

/** Robust helper to detect SAC amortization system from string or object safely. */
export function isSacSystem(val) {
  if (!val) return false;
  if (typeof val === 'string') {
    return val.trim().toLowerCase() === LoanAmortizationSystem.SAC;
  }
  if (typeof val === 'object') {
    const raw = val.system || val.amortizationSystem;
    return typeof raw === 'string' && raw.trim().toLowerCase() === LoanAmortizationSystem.SAC;
  }
  return false;
}

/** Returns the number of periods per year for a given periodicity. */
export function periodsPerYear(periodicity) {
  switch ((periodicity || EventPeriodicity.MONTHLY).toLowerCase()) {
    case 'daily':
      return 365;

    case EventPeriodicity.BIWEEKLY:
    case 'biweekly':
      return 26;

    case EventPeriodicity.BIMONTHLY:
    case 'bimonthly':
    case 'bimounthly':
      return 6;

    case EventPeriodicity.SEMIANNUAL:
    case 'biannual':
    case 'semiannual':
      return 2;

    case EventPeriodicity.ANNUAL:
    case 'annual':
      return 1;

    default:
      return 12;
  }
}

/** Returns the timeline grouping key. */
export function getGroupingForPeriodicity(periodicity) {
  switch ((periodicity || EventPeriodicity.MONTHLY).toLowerCase()) {
    case 'daily':
      return 'dia';

    case EventPeriodicity.BIWEEKLY:
    case 'biweekly':
      return 'semana';

    case EventPeriodicity.ANNUAL:
    case 'annual':
      return 'ano';

    default:
      return 'mes';
  }
}

/** Returns a human-readable label for a periodicity. */
export function getPeriodicityLabel(periodicity) {
  switch ((periodicity || EventPeriodicity.MONTHLY).toLowerCase()) {
    case 'daily':
      return 'Daily';

    case EventPeriodicity.BIWEEKLY:
    case 'biweekly':
      return 'Biweekly';

    case EventPeriodicity.MONTHLY:
    case 'monthly':
      return 'Monthly';

    case EventPeriodicity.BIMONTHLY:
    case 'bimonthly':
    case 'bimounthly':
      return 'Bimonthly';

    case EventPeriodicity.SEMIANNUAL:
    case 'biannual':
    case 'semiannual':
      return 'Semiannual';

    case EventPeriodicity.ANNUAL:
    case 'annual':
      return 'Yearly';

    default:
      return 'Monthly';
  }
}

/** Returns true if the event belongs to this loan timeline. */
export function isEventForTimeline(ev, timeline) {
  if (!timeline?.id || !ev) return false;

  return (
    ev.timelineId === timeline.id ||
    ev.timelineOriginId === timeline.id ||
    ev.timeline_id === timeline.id ||
    ev.timeline_origin_id === timeline.id
  );
}

/** Returns true if the event is a loan installment. */
export function isLoanInstallment(ev) {
  if (!ev) return false;
  return (
    ev.eventType === EventType.LOAN_INSTALLMENT ||
    ev.category === LoanEventCategory.LOAN_INSTALLMENT ||
    ev.category === LoanEventCategory.INSTALLMENTS ||
    Boolean(ev.isSystemLoanEvent)
  );
}

/** Returns true if the event is an extraordinary amortization. */
export function isAmortizationEvent(ev) {
  if (!ev) return false;
  return (
    ev.eventType === EventType.AMORTIZATION ||
    ev.category === AmortizationEventCategory.REDUCE_TERM ||
    ev.category === AmortizationEventCategory.REDUCE_INSTALLMENT ||
    Boolean(ev.isAmortization)
  );
}

/** Returns true if the event is abated/amortized. */
export function isAbated(ev) {
  if (!ev) return false;
  return (
    ev.status === EventStatus.ABATED ||
    ev.status === EventStatus.AMORTIZED ||
    Boolean(ev.isAbated)
  );
}

/** Computes the due date for installment k (1-indexed). */
export function computeDueDate(
  baseDate,
  k,
  periodicity,
  preferredDueDay
) {
  const p = (periodicity || EventPeriodicity.MONTHLY).toLowerCase();
  switch (p) {
    case 'daily':
      return addDays(baseDate, k - 1);

    case EventPeriodicity.BIWEEKLY:
    case 'biweekly':
      return addWeeks(baseDate, (k - 1) * 2);

    case EventPeriodicity.ANNUAL:
    case 'annual':
      return addYears(baseDate, k - 1);

    default: {
      const d = addMonths(baseDate, k - 1);

      const daysInMonth = new Date(
        d.getFullYear(),
        d.getMonth() + 1,
        0
      ).getDate();

      return new Date(
        d.getFullYear(),
        d.getMonth(),
        Math.min(preferredDueDay, daysInMonth)
      );
    }
  }
}
