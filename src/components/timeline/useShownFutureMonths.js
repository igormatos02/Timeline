import { useState } from 'react';

/**
 * Number of future months shown. Every timeline opens on the current month: the months loaded in one timeline
 * are not carried over to the next one (the same component instance renders them all).
 */
export function useShownFutureMonths(timelineId) {
  const [shownFutureMonths, setShownFutureMonths] = useState(0);
  const [shownTimelineId, setShownTimelineId] = useState(timelineId);

  // Reset while rendering, so the months of the previous timeline are never painted in the new one
  if (shownTimelineId !== timelineId) {
    setShownTimelineId(timelineId);
    setShownFutureMonths(0);
  }

  return [shownTimelineId === timelineId ? shownFutureMonths : 0, setShownFutureMonths];
}
