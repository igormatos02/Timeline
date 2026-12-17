import { describe, expect, it } from 'vitest';
import { Timeline } from './Timeline.js';
import { TimelineColor, TimelineType, getFixedTimelineColor, getNewTimelineColor } from '../../../shared/enums/index.js';

// A color none of these types has by default
const CHOSEN = TimelineColor.EXPENSE;
const FIXED_TYPES = [TimelineType.BALANCE, TimelineType.WALLET, TimelineType.INVESTMENT];

describe('Timeline color', () => {
  it('puts the color chosen for a balance, wallet or savings on its bar, and keeps its cards fixed', () => {
    for (const type of FIXED_TYPES) {
      const timeline = new Timeline({ id: 't1', name: 'x', type, color: CHOSEN });
      expect(timeline.barColor).toBe(CHOSEN);
      expect(timeline.color).toBe(getFixedTimelineColor(type));
    }
  });

  it('gives the bar the color of a new timeline when none was chosen', () => {
    for (const type of FIXED_TYPES) {
      expect(new Timeline({ id: 't1', name: 'x', type }).barColor).toBe(getNewTimelineColor(type));
    }
  });

  it('uses the chosen color for both on the other timelines', () => {
    const timeline = new Timeline({ id: 't1', name: 'x', type: TimelineType.DIARY, color: CHOSEN });
    expect(timeline.color).toBe(CHOSEN);
    expect(timeline.barColor).toBe(CHOSEN);
  });
});
