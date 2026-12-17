import { describe, expect, it } from 'vitest';
import { TimelineColor, TimelineType, getFixedTimelineColor, getNewTimelineColor } from './index.js';

// The colors agreed for a new CondoFlow (those of the Egaz Moniz board): its header bars
describe('colors of a new CondoFlow timeline', () => {
  it('gives each type its agreed color', () => {
    expect(getNewTimelineColor(TimelineType.BALANCE)).toBe(TimelineColor.INDIGO);
    expect(getNewTimelineColor(TimelineType.WALLET)).toBe(TimelineColor.BROWN);
    expect(getNewTimelineColor(TimelineType.INVESTMENT)).toBe(TimelineColor.PINK);
    expect(getNewTimelineColor(TimelineType.REMINDER)).toBe(TimelineColor.REMINDER);
    expect(getNewTimelineColor(TimelineType.DIARY)).toBe(TimelineColor.PINK_SOFT);
  });
});

// The cards keep the colors they always had, whatever color the header bar has
describe('card colors of the balance, wallet and savings', () => {
  it('stay fixed', () => {
    expect(getFixedTimelineColor(TimelineType.BALANCE)).toBe(TimelineColor.LIGHT_BLUE);
    expect(getFixedTimelineColor(TimelineType.WALLET)).toBe(TimelineColor.BROWN);
    expect(getFixedTimelineColor(TimelineType.INVESTMENT)).toBe(TimelineColor.INDIGO);
  });
});
