import { EventType, isCancelledStatus, isPositiveStatus } from '../enums/index.js';

// How far the recurring series are projected (ProjectionEngine): the most there is to load
export const MAX_FUTURE_YEARS = 10;

/** Last day loaded for a number of years ahead ('yyyy-12-31'); null = everything. */
export const futureUntilOf = (years, now = new Date()) => (
  !years || years >= MAX_FUTURE_YEARS ? null : `${now.getFullYear() + years}-12-31`
);

/** Months ahead of the current one that are loaded (Infinity = everything). */
export const loadedMonthsAhead = (years, now = new Date()) => (
  futureUntilOf(years, now) ? years * 12 + 11 - now.getMonth() : Infinity
);

/**
 * Leaves out the future months of the series that only exist by calculation: after `until`, pending and untouched.
 * Whatever is stored or already done stays (one-time movements, months changed, cancelled, paid in advance or with
 * comments), and loans stay whole: the debt depends on every installment.
 */
export function withinFutureHorizon(events = [], until = null) {
  if (!until) return events;
  return events.filter((ev) => (
    !ev?.date || ev.date <= until || !ev.isProjected || ev.isOverridden || ev.isSystemLoanEvent ||
    ev.eventType === EventType.LOAN_INSTALLMENT || ev.eventType === EventType.AMORTIZATION ||
    isPositiveStatus(ev.status) || isCancelledStatus(ev.status) || ev.isCompleted || (ev.notes || []).length > 0
  ));
}
