import { describe, expect, it } from 'vitest';
import { EventRecurrence, EventStatus, EventType, EventUpdateMode } from '../../../shared/enums/index.js';
import { planSeriesEdit } from './seriesEditPlan.js';
import { projectEvents } from './ProjectionEngine.js';

const TODAY = '2026-12-16';
const { SINGLE, SUBSEQUENT } = EventUpdateMode;
const fee = {
  id: 'r0', eventId: 's1', date: '2026-01-08', title: 'Fee', amount: 50, category: 'fees', eventType: EventType.INCOME,
  recurrence: EventRecurrence.RECURRING, isRecurring: true, status: EventStatus.PENDING, version: 0
};
const raise = { ...fee, id: 'r1', date: '2026-06-08', amount: 60, version: 1 };

// Runs the plan on an in-memory copy of the rows and answers the value of each month
function edit(rows, occurrenceDate, updates, scope, closed = []) {
  const plan = planSeriesEdit({
    rows, seriesId: 's1', occurrenceDate, updates, scope, closedMonths: new Set(closed), version: 2, today: TODAY
  });
  const next = rows
    .filter((row) => !plan.deletes.includes(row.id))
    .map((row) => ({ ...row, ...plan.updates.find((u) => u.id === row.id)?.patch }))
    // sobrepositionOver has no column in the database: a single month is told apart by not repeating
    .concat(plan.creates.map(({ sobrepositionOver: _sob, ...row }, i) => ({ ...row, id: `new${i}` })));
  const months = {};
  projectEvents(next, { endDate: '2027-12-31', today: TODAY }).forEach((ev) => { months[ev.date.substring(0, 7)] = ev; });
  return { months, value: (month) => months[month]?.amount };
}

describe('changing only one month', () => {
  it('corrects a past month without touching the following ones', () => {
    const { value } = edit([fee], '2026-03-08', { amount: 45 }, SINGLE);

    expect([value('2026-02'), value('2026-03'), value('2026-04'), value('2027-05')]).toEqual([50, 45, 50, 50]);
  });

  it('works on the first month of the series and on the month of a raise, which the others are based on', () => {
    const first = edit([fee], '2026-01-08', { amount: 45 }, SINGLE);
    const atRaise = edit([fee, raise], '2026-06-08', { amount: 55 }, SINGLE);

    expect([first.value('2026-01'), first.value('2026-02')]).toEqual([45, 50]);
    expect([atRaise.value('2026-05'), atRaise.value('2026-06'), atRaise.value('2026-07')]).toEqual([50, 55, 60]);
  });
});

describe('changing a month and the following ones', () => {
  it('raises the fee from that month on, and the months before keep their value', () => {
    const { value } = edit([fee], '2026-12-08', { amount: 60 }, SUBSEQUENT);

    expect([value('2026-01'), value('2026-11'), value('2026-12'), value('2027-06')]).toEqual([50, 50, 60, 60]);
  });

  it('keeps the value and the category of later months already paid', () => {
    const { value, months } = edit([fee], '2026-12-08', { amount: 60, category: 'other' }, SUBSEQUENT, ['2026-11', '2027-02']);

    expect([value('2027-01'), value('2027-02'), value('2027-03')]).toEqual([60, 50, 60]);
    expect(months['2027-02'].category).toBe('fees');
    expect(months['2026-11'].category).toBe('fees');
  });

  it('is worth until the next change already planned', () => {
    const planned = { ...raise, date: '2027-06-08' };
    const later = { ...raise, id: 'r2', date: '2027-09-08', amount: 70, version: 2 };
    const { value, months } = edit([fee, planned, later], '2027-01-08', { amount: 55 }, SUBSEQUENT);

    expect(['2026-12', '2027-01', '2027-05', '2027-06', '2027-08', '2027-09'].map(value)).toEqual([50, 55, 55, 60, 60, 70]);
    expect(months['2027-02'].nextChange).toEqual({ date: '2027-06-08', amount: 60 });
    expect(months['2027-10'].nextChange).toBeUndefined();
  });

  it('changing the planned month itself replaces it, and leaves the months before and the next change alone', () => {
    const planned = { ...raise, date: '2027-06-08' };
    const later = { ...raise, id: 'r2', date: '2027-09-08', amount: 70, version: 2 };
    const { value } = edit([fee, planned, later], '2027-06-08', { amount: 65 }, SUBSEQUENT);

    expect(['2027-05', '2027-06', '2027-08', '2027-09'].map(value)).toEqual([50, 65, 65, 70]);
  });

  it('a new end of the series also ends the changes planned for later', () => {
    const planned = { ...raise, date: '2027-03-08' };
    const beyond = { ...raise, id: 'r2', date: '2027-09-08', amount: 70, version: 2 };
    const { value } = edit([fee, planned, beyond], '2026-12-08', { amount: 55, recurrence: EventRecurrence.LIMITED, limitDate: '2027-05-31' }, SUBSEQUENT);

    expect(['2026-12', '2027-03', '2027-05', '2027-06', '2027-09'].map(value)).toEqual([55, 60, 60, undefined, undefined]);
  });

  it('keeps the months changed or deleted one by one, and the end of the series', () => {
    const single = { eventId: 's1', eventType: EventType.INCOME, recurrence: EventRecurrence.ONCE, isRecurring: false, version: 1 };
    const changed = { ...single, id: 'o1', date: '2027-01-08', amount: 10 };
    const deleted = { ...single, id: 'o2', date: '2027-02-08', amount: 50, isTerminated: true, isDeleted: true, status: EventStatus.DELETED };
    const end = { ...fee, id: 'end', date: '2027-05-08', isTerminated: true, isDeleted: true, status: EventStatus.DELETED, version: 1 };
    const { value } = edit([fee, changed, deleted, end], '2026-12-08', { amount: 60 }, SUBSEQUENT);

    expect(['2027-01', '2027-02', '2027-03', '2027-05'].map(value)).toEqual([10, undefined, 60, undefined]);
  });

  it('moves the day of the edited month only', () => {
    const { months } = edit([fee], '2026-12-08', { amount: 60, date: '2026-12-20' }, SUBSEQUENT);

    expect(months['2026-12']).toMatchObject({ date: '2026-12-20', amount: 60 });
    expect(months['2027-01']).toMatchObject({ date: '2027-01-08', amount: 60 });
  });
});
