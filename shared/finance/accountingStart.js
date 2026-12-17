import { EventType, MovementKind, NotComputedReason, TimeboardType } from '../enums/index.js';
import { classifyMovement, countsFromMonth } from './movements.js';

// Stored compute_from of a timeboard that counts from the beginning (no start date)
const NO_START_PREFIX = '1900';

/** Accounting start date of a timeboard (yyyy-MM-dd), or null when it counts from the beginning. */
export function accountingStartOf(timeboard) {
  const raw = String(timeboard?.computeFrom || timeboard?.compute_from || '');
  return !raw || raw.startsWith(NO_START_PREFIX) ? null : raw.substring(0, 10);
}

/** Month ('yyyy-MM') of the accounting start, or null. The calculation starts on whole months. */
export const accountingStartMonthOf = (timeboard) => accountingStartOf(timeboard)?.substring(0, 7) || null;

const WITHOUT_MONEY = new Set([EventType.TODO, EventType.FOLLOWUP, EventType.REMINDER, EventType.REGISTER]);

/** Whether it is an entry of money: not a post, a task or a reminder. */
export const isMoneyEvent = (ev) => Boolean(ev) && !WITHOUT_MONEY.has(ev.eventType);

/**
 * Marks the movements paid before the accounting start (`isNotComputed`, with its `notComputedReason`): the initial
 * values already have that money, so they are still shown but no total counts them (see isActiveMovement):
 * - BEFORE_START: dated before the start too;
 * - PAID_BEFORE_START: dated after it (e.g. a quota paid ahead).
 * One dated before the start that is still open, or was paid after it, counts like any other (see countsFromMonth).
 * Always worked out from the current start and never stored, so changing the date, either way, is enough.
 * - timelineTypes: Map of timeline id -> type
 */
export function markNotComputed(events, timeboard, timelineTypes = new Map()) {
  const startMonth = accountingStartMonthOf(timeboard);
  let hasChanged = false;
  const reasonOf = (ev) => {
    if (!startMonth || !ev.date || WITHOUT_MONEY.has(ev.eventType)) return null;
    if (classifyMovement(ev, timelineTypes).kind === MovementKind.NON_FINANCIAL) return null;
    if (countsFromMonth(ev, startMonth)) return null;
    return String(ev.date).substring(0, 7) < startMonth ? NotComputedReason.BEFORE_START : NotComputedReason.PAID_BEFORE_START;
  };
  const marked = (events || []).map((ev) => {
    if (!ev) return ev;
    const reason = reasonOf(ev);
    if (Boolean(ev.isNotComputed) === Boolean(reason) && (ev.notComputedReason || null) === reason) return ev;
    hasChanged = true;
    return { ...ev, isNotComputed: Boolean(reason), notComputedReason: reason };
  });
  return hasChanged ? marked : events;
}

/** Ledger entries since the accounting start (the ledger keeps every movement, whatever the date is). */
export function ledgerSinceStart(entries, timeboard) {
  const startMonth = accountingStartMonthOf(timeboard);
  if (!startMonth || !entries) return entries;
  // By the day the money moved (the initial values already have what was paid before the start)
  return entries.filter((entry) => String(entry.paid_on || entry.occurrence_date).substring(0, 7) >= startMonth);
}

/** Condominiums need an accounting start date before any financial entry (balances and overdue fees start there). */
export const needsAccountingStart = (timeboard) => timeboard?.type === TimeboardType.CONDOFLOW && !accountingStartOf(timeboard);
