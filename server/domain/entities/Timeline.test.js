import { describe, expect, it } from 'vitest';
import { Timeline } from './Timeline.js';
import { TimelineColor, TimelineType, getFixedTimelineColor } from '../../../shared/enums/index.js';

// A color none of these types has by default
const CHOSEN = TimelineColor.EXPENSE;

describe('Timeline color', () => {
  it('keeps the color chosen for a balance, wallet or savings timeline', () => {
    for (const type of [TimelineType.BALANCE, TimelineType.WALLET, TimelineType.INVESTMENT]) {
      expect(new Timeline({ id: 't1', name: 'x', type, color: CHOSEN }).color).toBe(CHOSEN);
    }
  });

  it('falls back to the palette of its type when none was chosen', () => {
    for (const type of [TimelineType.BALANCE, TimelineType.WALLET, TimelineType.INVESTMENT]) {
      expect(new Timeline({ id: 't1', name: 'x', type }).color).toBe(getFixedTimelineColor(type));
    }
  });
});
