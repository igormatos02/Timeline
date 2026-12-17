import { addDays, endOfMonth, endOfYear, format, isValid, parseISO, startOfMonth, startOfYear, subMonths } from 'date-fns';

const DAY = 'yyyy-MM-dd';

/** Ready-made periods of the history, in days of the user ({ from, to }, both included; '' = no limit). */
export const AuditPeriod = Object.freeze({ ALL: 'all', THIS_MONTH: 'thisMonth', LAST_MONTH: 'lastMonth', THIS_YEAR: 'thisYear' });

export function auditPeriodDays(period, today = new Date()) {
  const range = (start, end) => ({ from: format(start, DAY), to: format(end, DAY) });
  switch (period) {
    case AuditPeriod.THIS_MONTH: return range(startOfMonth(today), endOfMonth(today));
    case AuditPeriod.LAST_MONTH: return range(startOfMonth(subMonths(today, 1)), endOfMonth(subMonths(today, 1)));
    case AuditPeriod.THIS_YEAR: return range(startOfYear(today), endOfYear(today));
    default: return { from: '', to: '' };
  }
}

/** Days of the user as instants for the server: the last day counts whole, so its limit is the start of the next one. */
export function auditInstants({ from, to }) {
  const start = from ? parseISO(from) : null;
  const end = to ? parseISO(to) : null;
  return {
    from: start && isValid(start) ? start.toISOString() : '',
    to: end && isValid(end) ? addDays(end, 1).toISOString() : ''
  };
}
