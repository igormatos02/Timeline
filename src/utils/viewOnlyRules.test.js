import { describe, expect, it } from 'vitest';
import { TimelineType } from '../enums/index.js';
import { isStatusLockedInTimeline, isViewOnlyInTimeline } from './viewOnlyRules.js';

describe('isViewOnlyInTimeline', () => {
  it('blocks the months after the current one in the balance', () => {
    expect(isViewOnlyInTimeline('2027-01-01', TimelineType.BALANCE, '2026-12')).toBe(true);
    expect(isViewOnlyInTimeline('2027-01', TimelineType.BALANCE, '2026-12')).toBe(true);
  });

  it('keeps the whole current month and the past editable', () => {
    expect(isViewOnlyInTimeline('2026-12-31', TimelineType.BALANCE, '2026-12')).toBe(false);
    expect(isViewOnlyInTimeline('2026-11-30', TimelineType.BALANCE, '2026-12')).toBe(false);
  });

  it('does not affect the other timelines', () => {
    const others = Object.values(TimelineType).filter((type) => type !== TimelineType.BALANCE);
    expect(others.some((type) => isViewOnlyInTimeline('2027-01-01', type, '2026-12'))).toBe(false);
  });
});

describe('isStatusLockedInTimeline', () => {
  it.each([TimelineType.WALLET, TimelineType.INCOME, TimelineType.INVESTMENT])('locks only the future months (%s)', (type) => {
    expect(isStatusLockedInTimeline('2027-01-01', type, '2026-12')).toBe(true);
    expect(isStatusLockedInTimeline('2026-12-31', type, '2026-12')).toBe(false);
    expect(isStatusLockedInTimeline('2026-11-30', type, '2026-12')).toBe(false);
  });

  it('still allows paying in advance in the expenses', () => {
    expect(isStatusLockedInTimeline('2027-01-01', TimelineType.EXPENSE, '2026-12')).toBe(false);
  });
});
