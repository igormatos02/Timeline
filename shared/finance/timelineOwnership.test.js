import { describe, expect, it } from 'vitest';
import { TimelineType } from '../enums/index.js';
import { outflowTimelineId } from './timelineOwnership.js';

const balance = { id: 'tl-balance', type: TimelineType.BALANCE };
const account = { id: 'tl-account', type: TimelineType.INVESTMENT };
const timelines = [balance, account];

describe('outflowTimelineId', () => {
  it('keeps an account movement in its timeline when it is edited or corrected from the balance', () => {
    const save = (movement) => outflowTimelineId({ movement, activeTimeline: balance, timelines });

    expect(save({ id: 'w1', timelineId: 'tl-account' })).toBe('tl-account');
    expect(save({ correctionOf: { id: 'w1' }, timeline_id: 'tl-account' })).toBe('tl-account');
  });

  it('saves new outflows in the account, wherever the form was opened', () => {
    expect(outflowTimelineId({ activeTimeline: balance, timelines })).toBe('tl-account');
    expect(outflowTimelineId({ activeTimeline: account, timelines })).toBe('tl-account');
  });

  it('brings back to the account a movement that was wrongly saved in the balance', () => {
    expect(outflowTimelineId({ movement: { id: 'w1', timelineId: 'tl-balance' }, activeTimeline: balance, timelines })).toBe('tl-account');
  });

  it('never answers the balance, even without an account', () => {
    expect(outflowTimelineId({ activeTimeline: balance, timelines: [balance] })).toBe(null);
  });
});
