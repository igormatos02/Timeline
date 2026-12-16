import { endOfMonth, format, parseISO } from 'date-fns';
import { EventRecurrence, EventUpdateMode, normalizePeriodicity, normalizeRecurrence } from '../../../shared/enums/index.js';
import { changesOccurrence } from '../../../shared/finance/seriesEdits.js';
import { projectEvents } from './ProjectionEngine.js';

const REPEATS = [EventRecurrence.RECURRING, EventRecurrence.LIMITED];
const monthOf = (date) => String(date || '').substring(0, 7);
const versionOf = (row) => Number(row?.version ?? row?.eventVersion ?? row?.event_version ?? 0);

/**
 * Rows that hold the values of a series from their date on, oldest first. The months changed or deleted one by one
 * are rows that do not repeat, and the end of a series is a terminated row: neither is a segment.
 */
export function seriesSegments(rows = []) {
  return rows
    .filter((row) => row?.date && !row.sobrepositionOver && !row.isTerminated && !row.isDeleted && REPEATS.includes(normalizeRecurrence(row)))
    .sort((a, b) => (a.date === b.date ? versionOf(a) - versionOf(b) : (a.date > b.date ? 1 : -1)));
}

/** Segment in force on a date. */
export function activeSegment(rows, date) {
  const segments = seriesSegments(rows);
  return [...segments].reverse().find((row) => row.date <= date) || segments[0] || null;
}

/**
 * Date from which a series ends when it is deleted from `date` on. A month moved to a later day still belongs to its
 * original day, so the end must not come after it.
 */
export function seriesEndDate(rows, date) {
  const root = seriesSegments(rows)[0];
  const moved = rows.some((row) => row.date === date && !row.isTerminated && normalizeRecurrence(row) === EventRecurrence.ONCE);
  if (!root || !moved) return date;
  const lastDay = Number(format(endOfMonth(parseISO(date)), 'd'));
  const day = Math.min(lastDay, Number(root.dayOfMonth) || Number(root.date.substring(8, 10)));
  const original = `${monthOf(date)}-${String(day).padStart(2, '0')}`;
  return original < date ? original : date;
}

const END_FIELDS = ['limitDate', 'limit_date', 'recurrenceEndDate', 'endDate'];
const endOf = (row) => END_FIELDS.map((name) => row?.[name]).find(Boolean) || '';

/** Fields that say how often a series repeats and when it ends: they never belong to one month. */
export const STRUCTURE_FIELDS = new Set(['recurrence', 'isRecurring', 'is_recurring', 'periodicity', 'aggregation', ...END_FIELDS]);

/**
 * How an edit changes the period and the end of a series: { periodicity, end } with only what is different ('' = no
 * end any more), or null. The end is stored as a day and sent by the forms as a month: both are the same end.
 */
export function structureChanges(active, changes) {
  const found = {};
  if (changes.periodicity !== undefined && normalizePeriodicity(changes.periodicity) !== normalizePeriodicity(active?.periodicity)) {
    found.periodicity = normalizePeriodicity(changes.periodicity);
  }
  if (END_FIELDS.some((name) => changes[name] !== undefined)) {
    const current = String(endOf(active)).substring(0, 10);
    const next = String(endOf(changes)).substring(0, 10);
    const length = Math.min(current.length, next.length) || 10;
    if (current.substring(0, length) !== next.substring(0, length)) found.end = next;
  }
  return Object.keys(found).length > 0 ? found : null;
}

/** The rows of a series once a plan is written, without writing it. */
export function applySeriesPlan(rows, plan) {
  return rows
    .filter((row) => !plan.deletes.includes(row.id))
    .map((row) => plan.updates.filter((update) => update.id === row.id).reduce((next, { patch }) => ({ ...next, ...patch }), row))
    .concat(plan.creates.map((row, index) => ({ ...row, id: `new${index}` })));
}

/**
 * Writes needed to change one occurrence of a series (rules in shared/finance/seriesEdits.js), without touching the
 * database: { creates, updates: [{ id, patch }], deletes }. They are meant to run in this order, so that the months
 * already done get their own values before the series changes.
 * The change is worth until the next change already planned (the next segment), which keeps its own values.
 * A new period is worth from the edited month on; a new end belongs to the whole series. Who calls it checks that no
 * month already done disappears (applySeriesPlan).
 * - closedMonths: Set of 'yyyy-MM' already done or cancelled
 */
export function planSeriesEdit({ rows, seriesId, occurrenceDate, updates, scope, closedMonths = new Set(), version, today }) {
  const segments = seriesSegments(rows);
  const active = activeSegment(rows, occurrenceDate);
  const plan = { creates: [], updates: [], deletes: [] };
  if (!active) return plan;

  const { id: _id, seriesId: _seriesId, ...changes } = updates;
  const newDate = changes.date || occurrenceDate;
  const rowVersion = { version, eventVersion: version, event_version: version };
  const amount = changes.amount !== undefined ? { amount: changes.amount, installmentAmount: changes.amount } : {};

  const singleRow = (base, values, date) => {
    const { id: _baseId, ...fields } = base;
    return {
      ...fields,
      ...values,
      eventId: seriesId,
      sobrepositionOver: seriesId,
      date,
      recurrence: EventRecurrence.ONCE,
      isRecurring: false,
      is_recurring: false,
      limitDate: null,
      limit_date: null,
      recurrenceEndDate: null,
      endDate: null,
      // Only the first occurrence of a series carries its initial amount
      initialInvestedAmount: date === segments[0].date ? (base.initialInvestedAmount || 0) : 0,
      ...rowVersion
    };
  };

  const structure = scope === EventUpdateMode.SUBSEQUENT ? structureChanges(active, changes) : null;
  const end = structure?.end;
  const newEnd = end === undefined ? {} : {
    ...Object.fromEntries(END_FIELDS.map((name) => [name, end || null])),
    recurrence: end ? EventRecurrence.LIMITED : EventRecurrence.RECURRING
  };
  const followStructure = (row, values) => {
    if (end && row.date.substring(0, end.length) > end) plan.deletes.push(row.id);
    else if (Object.keys(values).length > 0) plan.updates.push({ id: row.id, patch: values });
  };

  // The day of a series is fixed by its first occurrence: a new day only moves the edited month
  if (scope !== EventUpdateMode.SUBSEQUENT || !(changesOccurrence(active, changes) || structure?.periodicity)) {
    if (!structure || newDate !== occurrenceDate) plan.creates.push(singleRow(active, { ...changes, ...amount }, newDate));
    segments.forEach((row) => followStructure(row, newEnd));
    return plan;
  }

  const staysInMonth = monthOf(newDate) === monthOf(occurrenceDate);
  const fromDate = staysInMonth && newDate > occurrenceDate ? occurrenceDate : newDate;

  const reach = newDate > occurrenceDate ? newDate : occurrenceDate;
  const laterSegments = segments.filter((row) => row.date > reach);
  const nextChange = laterSegments[0]?.date || null;

  const lastClosed = [...closedMonths].sort().pop();
  const lastMonth = lastClosed && lastClosed > monthOf(today) ? lastClosed : monthOf(today);
  projectEvents(rows, { endDate: format(endOfMonth(parseISO(`${lastMonth}-01`)), 'yyyy-MM-dd'), today })
    .filter((ev) => ev.date > fromDate && ev.date !== occurrenceDate && !ev.isOverridden && ev.eventId === seriesId)
    .filter((ev) => !nextChange || ev.date < nextChange)
    .filter((ev) => closedMonths.has(monthOf(ev.date)) || (ev.automatic && ev.isCompleted))
    .forEach((ev) => plan.creates.push(singleRow(ev, {}, ev.date)));

  if (staysInMonth && newDate !== occurrenceDate) {
    plan.creates.push(singleRow(active, { ...changes, ...amount }, newDate));
  }

  const repeats = {
    eventId: seriesId,
    recurrence: REPEATS.includes(changes.recurrence) ? changes.recurrence : normalizeRecurrence(active),
    isRecurring: true,
    is_recurring: true,
    ...newEnd,
    ...rowVersion
  };
  const sameStart = segments.filter((row) => row.date === fromDate).pop();
  if (sameStart) {
    const { date: _date, ...patch } = changes;
    plan.updates.push({
      id: sameStart.id,
      patch: {
        targetAmount: sameStart.targetAmount,
        ...patch,
        ...amount,
        initialInvestedAmount: sameStart.initialInvestedAmount,
        ...repeats
      }
    });
  } else {
    const { id: _activeId, ...base } = active;
    plan.creates.push({ ...base, ...changes, ...amount, ...repeats, sobrepositionOver: null, date: fromDate });
  }
  // Segments the edited month moved over are replaced; the later ones only follow a new period or end of the series
  plan.deletes = segments.filter((row) => row.date > fromDate && row.date <= reach).map((row) => row.id);
  segments.filter((row) => row.date < fromDate).forEach((row) => followStructure(row, newEnd));
  laterSegments.forEach((row) => followStructure(row, { ...newEnd, ...(structure?.periodicity && { periodicity: structure.periodicity }) }));
  return plan;
}
