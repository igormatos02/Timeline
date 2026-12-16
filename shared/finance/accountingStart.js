import { EventType, MovementKind, TimeboardType } from '../enums/index.js';
import { classifyMovement } from './movements.js';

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
 * Marks the movements dated before the accounting start (`isNotComputed`): they are still shown, but no total counts
 * them (see isActiveMovement), as if they did not exist — the initial values stand for that time.
 * Always worked out from the current start and never stored, so changing the date, either way, is enough.
 * - timelineTypes: Map of timeline id -> type
 */
export function markNotComputed(events, timeboard, timelineTypes = new Map()) {
  const startMonth = accountingStartMonthOf(timeboard);
  let hasChanged = false;
  const marked = (events || []).map((ev) => {
    if (!ev) return ev;
    const isNotComputed = Boolean(startMonth && ev.date && String(ev.date).substring(0, 7) < startMonth)
      && !WITHOUT_MONEY.has(ev.eventType) && classifyMovement(ev, timelineTypes).kind !== MovementKind.NON_FINANCIAL;
    if (Boolean(ev.isNotComputed) === isNotComputed) return ev;
    hasChanged = true;
    return { ...ev, isNotComputed };
  });
  return hasChanged ? marked : events;
}

/** Ledger entries or sums since the accounting start (the ledger keeps every movement, whatever the date is). */
export function ledgerSinceStart(entries, timeboard) {
  const startMonth = accountingStartMonthOf(timeboard);
  if (!startMonth || !entries) return entries;
  return entries.filter((entry) => String(entry.occurrence_date).substring(0, 7) >= startMonth);
}

/** Condominiums need an accounting start date before any financial entry (balances and overdue fees start there). */
export const needsAccountingStart = (timeboard) => timeboard?.type === TimeboardType.CONDOFLOW && !accountingStartOf(timeboard);
