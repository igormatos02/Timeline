import { TimelineType, normalizeTimelineType } from '../enums/index.js';

/** Timeline a movement belongs to (saved events keep it in several shapes). */
export const ownTimelineIdOf = (ev) => ev?.timelineId || ev?.timeline_id || ev?.timelineOriginId || null;

/**
 * Timeline where an account outflow is saved. The form also opens from the balance, which only shows movements and
 * never owns them: an existing movement (edit, correct, duplicate) stays in its own timeline, and a new one, or one
 * wrongly saved in the balance, goes to the account.
 */
export function outflowTimelineId({ movement = null, activeTimeline = null, timelines = [] }) {
  const all = [activeTimeline, ...(timelines || [])].filter(Boolean);
  const isType = (tl, type) => normalizeTimelineType(tl?.type) === type;
  const ownId = ownTimelineIdOf(movement);
  const isOwnedByBalance = all.some((tl) => String(tl.id) === String(ownId) && isType(tl, TimelineType.BALANCE));
  if (ownId && !isOwnedByBalance) return ownId;
  const account = all.find((tl) => isType(tl, TimelineType.INVESTMENT));
  if (account) return account.id;
  return isType(activeTimeline, TimelineType.BALANCE) ? null : (activeTimeline?.id || null);
}
