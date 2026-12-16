import { addMonths, format, parseISO } from 'date-fns';
import { EventPeriodicity, EventRecurrence, EventType, TimelineType, isAccountOutflowEvent, isCancelledStatus, isWalletTimelineType, normalizeRecurrence, normalizeTimelineType } from '../enums/index.js';

// What the copy keeps. Anything else (status, payment date, receipt number, notes, ids) belongs to the original
const COPIED_FIELDS = Object.freeze([
  'title', 'name', 'description', 'amount', 'category', 'eventType', 'time', 'timelineId',
  'isExpense', 'isObligation', 'obligationPersonId', 'breakdownItems'
]);

/** One-time income / expenses of the cash wallet and of the expenses can be duplicated into another month. */
export function canDuplicateMovement(ev, timelineType) {
  if (!ev?.date || ev.isReference || ev.isWithdrawal || ev.seriesId || isAccountOutflowEvent(ev)) return false;
  const isCashTimeline = isWalletTimelineType(timelineType) || normalizeTimelineType(timelineType) === TimelineType.EXPENSE;
  return isCashTimeline
    && [EventType.INCOME, EventType.EXPENSE].includes(ev.eventType)
    && normalizeRecurrence(ev) === EventRecurrence.ONCE
    && !isCancelledStatus(ev.status);
}

/** Pre-filled draft of a copy, one month after the original (last day of the month when the day does not exist). */
export function buildDuplicateDraft(ev) {
  const draft = { isDuplicate: true };
  COPIED_FIELDS.forEach((field) => { if (ev[field] !== undefined) draft[field] = ev[field]; });
  const date = addMonths(parseISO(String(ev.date).substring(0, 10)), 1);
  return {
    ...draft,
    date: format(date, 'yyyy-MM-dd'),
    dayOfMonth: date.getDate(),
    recurrence: EventRecurrence.ONCE,
    periodicity: EventPeriodicity.MONTHLY,
    isRecurring: false
  };
}
