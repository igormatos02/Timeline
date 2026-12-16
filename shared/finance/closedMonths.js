import { isPositiveStatus } from '../enums/index.js';
import { isMoneyEvent } from './accountingStart.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const monthOf = (date) => String(date || '').substring(0, 7);

/** Last closed month ('yyyy-MM') of a timeboard, or null. That month and all the ones before it are locked. */
export const closedUntilOf = (timeboard) => {
  const month = monthOf(timeboard?.closedUntil || timeboard?.closed_until);
  return MONTH.test(month) ? month : null;
};

/** Whether a date ('yyyy-MM-dd' or 'yyyy-MM') is in a closed month. */
export const isInClosedMonth = (date, closedUntil) => Boolean(date && closedUntil && monthOf(date) <= closedUntil);

/**
 * What a closed month locks in a movement, the same as the server refuses:
 * - entry: its month or the month it was paid in is closed, so it cannot be changed, cancelled nor deleted;
 * - money: it was paid in a closed month, so it cannot be undone nor corrected either.
 * What is still to be paid in a closed month can be paid, and the day of a payment can change (see movesClosedMoney).
 */
export function closedMonthLocks(ev, closedUntil) {
  if (!closedUntil || !isMoneyEvent(ev)) return { entry: false, money: false };
  const money = isPositiveStatus(ev.status) && isInClosedMonth(ev.receiptDate || ev.date, closedUntil);
  return { entry: money || isInClosedMonth(ev.date, closedUntil), money };
}

/** Whether another payment day takes money out of a closed month or into one: only an admin, and with the reason. */
export const movesClosedMoney = (fromDay, toDay, closedUntil) => (
  Boolean(fromDay && toDay) && fromDay !== toDay && (isInClosedMonth(fromDay, closedUntil) || isInClosedMonth(toDay, closedUntil))
);

/**
 * Day proposed for a payment: the due date, as always. When that month is already closed the money can only enter or
 * leave now, so it is today.
 */
export const paymentDayFor = (dueDate, closedUntil, today) => (
  isInClosedMonth(dueDate, closedUntil) ? today : String(dueDate).substring(0, 10)
);

const shiftMonth = (month, by) => {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
};

/**
 * Only months that ended can be closed, one at a time and in order: after the last closed one comes the next. The
 * first time any of them can be chosen, and the ones before it are closed too. `startMonth`: start of the calculation.
 */
export const canCloseMonth = (month, { closedUntil = null, startMonth = null, currentMonth }) => (
  MONTH.test(month) && month < currentMonth && (!startMonth || month >= startMonth)
  && (!closedUntil || month === shiftMonth(closedUntil, 1) || (month === startMonth && month > closedUntil))
);

/** Months are opened again one at a time too, from the last closed one back. */
export const canReopenMonth = (month, closedUntil) => Boolean(closedUntil) && month === closedUntil;

/** Last closed month after opening `month` again; null = none. `startMonth`: the first month that can be closed. */
export const closedUntilAfterReopen = (month, { startMonth = null } = {}) => {
  const previous = shiftMonth(month, -1);
  return startMonth && previous < startMonth ? null : previous;
};
