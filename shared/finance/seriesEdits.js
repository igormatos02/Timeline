import { EventDeletionMode, EventPriority, EventRecurrence, EventUpdateMode, isCancelledStatus, isPositiveStatus, normalizeRecurrence } from '../enums/index.js';
import { isLockableMovement } from './corrections.js';

/**
 * Editing one occurrence of a recurring series. The past is a record and the future is a forecast:
 * - a month before the current one only changes itself;
 * - the current month or a later one changes itself and the following ones, or only itself when asked;
 * - that change is worth until the next one already planned in the series (`nextChange` of the occurrence);
 * - a month already done (or cancelled) never changes because of another one.
 * The name and the automatic switch belong to the whole series.
 */
const monthOf = (date) => String(date || '').substring(0, 7);
const list = (value) => (Array.isArray(value) ? value : []);

/** The change of an occurrence may reach the following months (both as yyyy-MM-dd or yyyy-MM). */
export const canChangeFollowing = (date, today) => Boolean(date) && monthOf(date) >= monthOf(today);

/** Scope actually applied: `requested` is an EventUpdateMode, `propagateForward` the switch of the card. */
export function seriesUpdateScope({ date, today, requested, propagateForward }) {
  if (!canChangeFollowing(date, today)) return EventUpdateMode.SINGLE;
  if (requested === EventUpdateMode.SINGLE) return EventUpdateMode.SINGLE;
  if (!requested && propagateForward === false) return EventUpdateMode.SINGLE;
  return EventUpdateMode.SUBSEQUENT;
}

const either = (ev, camel, snake) => (ev[camel] !== undefined ? ev[camel] : ev[snake]);
const bool = (value) => value === true || value === 'true';

// Fields that belong to the edited months: [names it is sent with, comparable value]
const SCOPED_FIELDS = [
  [['amount', 'installmentAmount', 'installment_amount'], (ev) => (ev.amount === undefined ? undefined : Math.round(Number(ev.amount || 0) * 100))],
  [['category'], (ev) => ev.category && String(ev.category).toLowerCase()],
  [['eventType', 'event_type'], (ev) => either(ev, 'eventType', 'event_type')],
  [['isExternal', 'is_external'], (ev) => { const v = either(ev, 'isExternal', 'is_external'); return v === undefined ? undefined : bool(v); }],
  [['description', 'notes'], (ev) => (ev.description === undefined ? undefined : ev.description || '')],
  [['priority'], (ev) => (ev.priority === undefined ? undefined : ev.priority || EventPriority.NORMAL)],
  [['isObligation', 'is_obligation', 'obligationPersonId', 'obligation_person_id'], (ev) => {
    const v = either(ev, 'obligationPersonId', 'obligation_person_id');
    return v === undefined ? undefined : String(v || '');
  }],
  [['pocketId', 'pocket_id'], (ev) => { const v = either(ev, 'pocketId', 'pocket_id'); return v === undefined ? undefined : String(v || ''); }],
  [['targetPocketId', 'target_pocket_id'], (ev) => { const v = either(ev, 'targetPocketId', 'target_pocket_id'); return v === undefined ? undefined : String(v || ''); }],
  [['labels'], (ev) => (ev.labels === undefined ? undefined : JSON.stringify(list(ev.labels)))],
  [['breakdownItems', 'breakdown_items'], (ev) => {
    const items = either(ev, 'breakdownItems', 'breakdown_items');
    return items === undefined ? undefined : JSON.stringify(list(items).map((it) => [it.name || '', Number(it.amount || 0)]));
  }]
];

const SCOPED_FIELD_NAMES = new Set(SCOPED_FIELDS.flatMap(([names]) => names));

/** Whether the update changes anything that belongs to the edited months (not only the name or the automatic switch). */
export function changesOccurrence(reference, updates) {
  return SCOPED_FIELDS.some(([, read]) => {
    const next = read(updates);
    if (next === undefined) return false;
    const current = read(reference);
    return current === undefined ? Boolean(next) && next !== '[]' : next !== current;
  });
}

/** The part of an update that belongs to the whole series. */
export function seriesWideFields(updates) {
  return Object.fromEntries(Object.entries(updates || {}).filter(([name]) => !SCOPED_FIELD_NAMES.has(name)));
}

/** The part of an update that belongs to the edited months. */
export function occurrenceFields(updates) {
  return Object.fromEntries(Object.entries(updates || {}).filter(([name]) => SCOPED_FIELD_NAMES.has(name)));
}

/** Whether the edit of `edited` also changes the values of `other`, an occurrence of the same series. */
export function reachesOccurrence({ edited, other, scope }) {
  return scope === EventUpdateMode.SUBSEQUENT
    && String(other.date) > String(edited.date)
    && (!edited.nextChange || String(other.date) < String(edited.nextChange.date))
    && !other.sobrepositionOver
    && !isPositiveStatus(other.status)
    && !isCancelledStatus(other.status);
}

/** Whether the event is one month of a series, including a month that was changed on its own. */
export const isSeriesMonth = (ev) => Boolean(ev)
  && (Boolean(ev.isOverridden || ev.sobrepositionOver) || normalizeRecurrence(ev) !== EventRecurrence.ONCE);

/**
 * Ways an event can be deleted, the safest first. One month of recorded money is cancelled, never deleted: its
 * series can only end from a month on, or be deleted whole.
 */
export const deletionModesFor = (ev) => {
  if (!isSeriesMonth(ev)) return [EventDeletionMode.EVERYTHING];
  const wholeOrEnd = [EventDeletionMode.FROM_NOW_ON, EventDeletionMode.EVERYTHING];
  return isLockableMovement(ev) ? wholeOrEnd : [EventDeletionMode.ONLY_THIS, ...wholeOrEnd];
};
