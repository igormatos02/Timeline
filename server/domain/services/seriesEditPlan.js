import { endOfMonth, format, parseISO } from 'date-fns';
import { EventRecurrence, EventUpdateMode, normalizeRecurrence } from '../../../shared/enums/index.js';
import { changesOccurrence } from '../../../shared/finance/seriesEdits.js';
import { projectEvents } from './ProjectionEngine.js';

const REPEATS = [EventRecurrence.RECURRING, EventRecurrence.LIMITED];
// What every segment of a series shares: how often it repeats and when it ends
const STRUCTURE = ['recurrence', 'periodicity', 'limitDate', 'limit_date', 'recurrenceEndDate', 'endDate'];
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

/**
 * Writes needed to change one occurrence of a series (rules in shared/finance/seriesEdits.js), without touching the
 * database: { creates, updates: [{ id, patch }], deletes }. They are meant to run in this order, so that the months
 * already done get their own values before the series changes.
 * The change is worth until the next change already planned (the next segment), which keeps its own values.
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

  // The day of a series is fixed by its first occurrence: a new day only moves the edited month
  if (scope !== EventUpdateMode.SUBSEQUENT || !changesOccurrence(active, changes)) {
    plan.creates.push(singleRow(active, { ...changes, ...amount }, newDate));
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
  const structure = Object.fromEntries(STRUCTURE
    .filter((name) => changes[name] !== undefined && (changes[name] || null) !== (active[name] || null))
    .filter((name) => name !== 'recurrence' || REPEATS.includes(changes.recurrence))
    .map((name) => [name, changes[name]]));
  if (Object.keys(structure).length > 0) {
    const end = String(changes.limitDate || changes.limit_date || changes.recurrenceEndDate || changes.endDate || '');
    laterSegments.forEach((row) => {
      if (end && row.date.substring(0, end.length) > end) plan.deletes.push(row.id);
      else plan.updates.push({ id: row.id, patch: structure });
    });
  }
  return plan;
}
