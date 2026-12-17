import { describe, expect, it } from 'vitest';
import { TimelineColor, TimelineType, getDefaultTimelineColor } from './index.js';

// The colors agreed for a new CondoFlow (those of the Egaz Moniz board)
describe('default colors of the CondoFlow timelines', () => {
  it('gives each type its agreed color', () => {
    expect(getDefaultTimelineColor(TimelineType.BALANCE)).toBe(TimelineColor.INDIGO);
    expect(getDefaultTimelineColor(TimelineType.WALLET)).toBe(TimelineColor.BROWN);
    expect(getDefaultTimelineColor(TimelineType.INVESTMENT)).toBe(TimelineColor.PINK);
    expect(getDefaultTimelineColor(TimelineType.REMINDER)).toBe(TimelineColor.REMINDER);
    expect(getDefaultTimelineColor(TimelineType.DIARY)).toBe(TimelineColor.PINK_SOFT);
  });
});
