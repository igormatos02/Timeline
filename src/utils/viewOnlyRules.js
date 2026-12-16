import { TimelineType, isWalletTimelineType, normalizeTimelineType } from '../enums/index.js';

/**
 * In the balance, the months after the current one are a forecast: they are shown, but nothing can be changed
 * there (the movement is still changed in its own timeline).
 * Accepts a date (yyyy-MM-dd) or a month (yyyy-MM).
 */
export function isViewOnlyInTimeline(date, timelineType, currentMonth) {
  if (!date || normalizeTimelineType(timelineType) !== TimelineType.BALANCE) return false;
  return String(date).substring(0, 7) > currentMonth;
}

/**
 * In the cash wallet, the expenses and the account, a movement of a month after the current one cannot be marked as done
 * yet (its values can still be edited). Accepts a date (yyyy-MM-dd) or a month (yyyy-MM).
 */
export function isStatusLockedInTimeline(date, timelineType, currentMonth) {
  if (!date) return false;
  const locksFutureStatus = isWalletTimelineType(timelineType)
    || [TimelineType.EXPENSE, TimelineType.INVESTMENT].includes(normalizeTimelineType(timelineType));
  return locksFutureStatus && String(date).substring(0, 7) > currentMonth;
}
