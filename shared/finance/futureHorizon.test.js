import { expect, it } from 'vitest';
import { EventRecurrence, EventStatus, EventType } from '../enums/index.js';
import { projectEvents } from '../../server/domain/services/ProjectionEngine.js';
import { futureUntilOf, loadedMonthsAhead, MAX_FUTURE_YEARS, withinFutureHorizon } from './futureHorizon.js';

const until = '2027-12-31';
const month = (date, extra = {}) => ({ id: date, date, isProjected: true, eventType: EventType.INCOME, status: EventStatus.PENDING, ...extra });

it('leaves out only the calculated months after the horizon', () => {
  const kept = withinFutureHorizon([month('2019-01-08'), month('2027-12-31'), month('2028-01-08')], until);
  expect(kept.map((ev) => ev.date)).toEqual(['2019-01-08', '2027-12-31']);
  expect(withinFutureHorizon([month('2030-01-01')], null)).toHaveLength(1);
});

it('keeps what is stored, done or commented, and every loan installment, however far', () => {
  const far = [
    { isProjected: false }, { isOverridden: true }, { status: EventStatus.RECEIVED }, { status: EventStatus.CANCELLED },
    { isCompleted: true }, { notes: [{ id: 'n' }] }, { eventType: EventType.LOAN_INSTALLMENT }, { isSystemLoanEvent: true }
  ].map((extra) => month('2035-05-08', extra));
  expect(withinFutureHorizon(far, until)).toEqual(far);
});

it('works on what the projection gives, down to a fraction of it', () => {
  const year = new Date().getFullYear();
  const series = { id: 'r', eventId: 's', date: `${year}-01-08`, amount: 50, eventType: EventType.INCOME, recurrence: EventRecurrence.RECURRING, isRecurring: true, version: 0 };
  const all = projectEvents([series]);
  const near = withinFutureHorizon(all, futureUntilOf(1));

  expect(all).toHaveLength((MAX_FUTURE_YEARS + 1) * 12);
  expect(near).toHaveLength(24);
  expect(near).toEqual(all.slice(0, 24));
});

it('knows how many months are loaded', () => {
  const december = new Date(2026, 11, 16);
  expect(futureUntilOf(1, december)).toBe(until);
  expect(loadedMonthsAhead(1, december)).toBe(12);
  expect(loadedMonthsAhead(1, new Date(2026, 0, 5))).toBe(23);
  expect(futureUntilOf(MAX_FUTURE_YEARS, december)).toBeNull();
  expect(loadedMonthsAhead(MAX_FUTURE_YEARS, december)).toBe(Infinity);
});
