import { describe, expect, it } from 'vitest';
import { EventDeletionMode, EventRecurrence, EventStatus, EventType, EventUpdateMode } from '../enums/index.js';
import { changesOccurrence, deletionModesFor, occurrenceFields, reachesOccurrence, seriesUpdateScope, seriesWideFields } from './seriesEdits.js';

const today = '2026-12-16';
const { SINGLE, SUBSEQUENT, ALL_SERIES } = EventUpdateMode;

describe('seriesUpdateScope', () => {
  it('a past month only changes itself, whatever was asked', () => {
    [undefined, SINGLE, SUBSEQUENT, ALL_SERIES].forEach((requested) => {
      expect(seriesUpdateScope({ date: '2026-11-30', today, requested, propagateForward: true })).toBe(SINGLE);
    });
  });

  it('the current month and later reach the following ones, unless only that month was asked', () => {
    expect(seriesUpdateScope({ date: '2026-12-01', today })).toBe(SUBSEQUENT);
    expect(seriesUpdateScope({ date: '2027-03-01', today, requested: SUBSEQUENT })).toBe(SUBSEQUENT);
    expect(seriesUpdateScope({ date: '2026-12-01', today, requested: SINGLE })).toBe(SINGLE);
    expect(seriesUpdateScope({ date: '2026-12-01', today, propagateForward: false })).toBe(SINGLE);
  });
});

describe('fields of an edit', () => {
  const saved = { title: 'Fee', amount: 50, category: 'fees', isExternal: false, description: '', breakdownItems: [] };

  it('tells a change of the month from a change of the whole series', () => {
    expect(changesOccurrence(saved, { ...saved, title: 'New name', automatic: true, description: null })).toBe(false);
    expect(changesOccurrence(saved, { ...saved, amount: 60 })).toBe(true);
    expect(changesOccurrence(saved, { ...saved, isExternal: true })).toBe(true);
    expect(changesOccurrence(saved, { ...saved, breakdownItems: [{ name: 'a', amount: 50 }] })).toBe(true);
  });

  it('never sends the values of a month to the whole series', () => {
    expect(seriesWideFields({ title: 'x', amount: 60, category: 'c', isExternal: true })).toEqual({ title: 'x' });
    expect(occurrenceFields({ title: 'x', amount: 60 })).toEqual({ amount: 60 });
  });
});

describe('reachesOccurrence', () => {
  const edited = { date: '2026-12-08' };
  const reaches = (other, scope = SUBSEQUENT) => reachesOccurrence({ edited, scope, other: { status: EventStatus.PENDING, ...other } });

  it('only reaches later months that are still open', () => {
    expect(reaches({ date: '2027-01-08' })).toBe(true);
    expect(reaches({ date: '2027-01-08' }, SINGLE)).toBe(false);
    expect(reaches({ date: '2026-11-08' })).toBe(false);
    expect(reaches({ date: '2027-01-08', status: EventStatus.RECEIVED })).toBe(false);
    expect(reaches({ date: '2027-01-08', status: EventStatus.CANCELLED })).toBe(false);
  });
});

describe('a change already planned for later', () => {
  it('is where the edit of an earlier month stops', () => {
    const edited = { date: '2027-01-08', nextChange: { date: '2027-06-08', amount: 60 } };
    const reaches = (date) => reachesOccurrence({ edited, scope: SUBSEQUENT, other: { date, status: EventStatus.PENDING } });

    expect([reaches('2027-05-08'), reaches('2027-06-08'), reaches('2027-09-08')]).toEqual([true, false, false]);
  });
});

describe('deletionModesFor', () => {
  const { ONLY_THIS, FROM_NOW_ON, EVERYTHING } = EventDeletionMode;

  it('a month of recorded money is never deleted alone, nor as if it were a one-time movement', () => {
    const fee = { eventType: EventType.INCOME, recurrence: EventRecurrence.RECURRING };
    const changedAlone = { ...fee, recurrence: EventRecurrence.ONCE, isOverridden: true };

    expect(deletionModesFor(fee)).toEqual([FROM_NOW_ON, EVERYTHING]);
    expect(deletionModesFor(changedAlone)).toEqual([FROM_NOW_ON, EVERYTHING]);
    expect(deletionModesFor({ ...fee, recurrence: EventRecurrence.ONCE })).toEqual([EVERYTHING]);
  });

  it('a reminder can still lose only one month', () => {
    expect(deletionModesFor({ eventType: EventType.REMINDER, category: null, recurrence: EventRecurrence.RECURRING })[0]).toBe(ONLY_THIS);
  });
});
