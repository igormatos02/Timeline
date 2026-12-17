import { differenceInCalendarDays, parseISO } from 'date-fns';
import { PaymentTiming } from '../enums/index.js';
import { isMoneyEvent } from './accountingStart.js';
import { isEffectiveMovement } from './movements.js';

/**
 * Whether a movement was received or paid in another month than the one it was due: { timing, due, paid, days }
 * (days apart, always positive) or null. By month, like "done outside the plan" in the closing of a month.
 * One not counted (isNotComputed) has its own mark.
 */
export function paymentTimingOf(ev) {
  const paid = String(ev?.receiptDate || ev?.receipt_date || '').substring(0, 10);
  if (!ev?.date || !paid || ev.isNotComputed || !isMoneyEvent(ev) || !isEffectiveMovement(ev)) return null;
  const due = String(ev.date).substring(0, 10);
  if (paid.substring(0, 7) === due.substring(0, 7)) return null;
  const timing = paid > due ? PaymentTiming.LATE : PaymentTiming.EARLY;
  return { timing, due, paid, days: Math.abs(differenceInCalendarDays(parseISO(paid), parseISO(due))) };
}
