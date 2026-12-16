import { addMonths, format, parseISO } from 'date-fns';
import { ACCOUNT_OUTFLOW_TYPES, EventPeriodicity, EventRecurrence, EventType, InvestmentEventCategory, PocketTransferKind, TimelineType, isCancelledStatus, isWalletTimelineType, normalizeRecurrence, normalizeTimelineType } from '../enums/index.js';

// What the copy keeps. Anything else (status, payment date, receipt number, notes, ids) belongs to the original
const COPIED_FIELDS = Object.freeze([
  'title', 'name', 'description', 'amount', 'category', 'eventType', 'time',
  'isExpense', 'isObligation', 'obligationPersonId', 'breakdownItems',
  'isInvestment', 'isWithdrawal', 'isExternal', 'pocketId', 'targetPocketId'
]);

const CASH_TYPES = Object.freeze([EventType.INCOME, EventType.EXPENSE]);
const ACCOUNT_TYPES = Object.freeze([EventType.INVESTMENT, EventType.WITHDRAWAL, EventType.POCKET_TRANSFER, ...ACCOUNT_OUTFLOW_TYPES]);

const isAccountMovement = (ev) => {
  // Money left by a closed pocket is moved only once; old deposits made straight into a pocket no longer exist
  if (String(ev.category || '').toLowerCase() === InvestmentEventCategory.POCKET_CLOSING) return false;
  if (ev.eventType === EventType.INVESTMENT && (ev.pocketId || ev.pocket_id)) return false;
  return ACCOUNT_TYPES.includes(ev.eventType);
};

const isCashMovement = (ev) => !ev.isWithdrawal && CASH_TYPES.includes(ev.eventType);
const ownTimelineIdOf = (ev) => ev.timelineId || ev.timeline_id || ev.timelineOriginId || null;

/**
 * One-time movements of the cash wallet, the expenses and the account can be duplicated into another month.
 * The balance shows the movements of all of them: the copy goes to the timeline of the original, so it must be known.
 */
export function canDuplicateMovement(ev, timelineType) {
  if (!ev?.date || ev.isReference || ev.isVirtual || ev.seriesId || isCancelledStatus(ev.status)) return false;
  if (normalizeRecurrence(ev) !== EventRecurrence.ONCE) return false;
  const type = normalizeTimelineType(timelineType);
  if (type === TimelineType.INVESTMENT) return isAccountMovement(ev);
  if (type === TimelineType.BALANCE) return Boolean(ownTimelineIdOf(ev)) && (isCashMovement(ev) || isAccountMovement(ev));
  return (isWalletTimelineType(type) || type === TimelineType.EXPENSE) && isCashMovement(ev);
}

// Transfer between the current account and a pocket: which way the money goes
const transferKindOf = (origin, target) => {
  if (!origin && target) return PocketTransferKind.CONTRIBUTION;
  return origin && !target ? PocketTransferKind.WITHDRAWAL : undefined;
};

/** Pre-filled draft of a copy, one month after the original (last day of the month when the day does not exist). */
export function buildDuplicateDraft(ev) {
  const draft = { isDuplicate: true, timelineId: ownTimelineIdOf(ev) };
  COPIED_FIELDS.forEach((field) => { if (ev[field] !== undefined) draft[field] = ev[field]; });
  if (ev.eventType === EventType.POCKET_TRANSFER) draft.transferKind = transferKindOf(ev.pocketId, ev.targetPocketId);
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
