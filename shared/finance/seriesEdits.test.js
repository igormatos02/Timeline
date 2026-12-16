import { describe, expect, it } from 'vitest';
import { EventDeletionMode, EventRecurrence, EventStatus, EventUpdateMode } from '../enums/index.js';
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

describe('deletionModesFor', () => {
  it('a month changed on its own is deleted alone by default, never with the whole series', () => {
    const changed = { recurrence: EventRecurrence.ONCE, isOverridden: true, eventId: 's1' };

    expect(deletionModesFor(changed)[0]).toBe(EventDeletionMode.ONLY_THIS);
    expect(deletionModesFor({ recurrence: EventRecurrence.RECURRING })[0]).toBe(EventDeletionMode.ONLY_THIS);
    expect(deletionModesFor({ recurrence: EventRecurrence.ONCE })).toEqual([EventDeletionMode.EVERYTHING]);
  });
});
