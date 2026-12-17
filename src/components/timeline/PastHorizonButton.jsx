import React from 'react';
import { ChevronsDown } from 'lucide-react';

// Round button on the line of the timeline (below the last month): loads 12 more months; what it does is in the tooltip
export default function PastHorizonButton({
  onLoadMorePast,
  t
}) {
  if (!onLoadMorePast) return null;
  const label = t('timeline.loadMorePast');
  return (
    <div className="past-horizon-row horizon-row">
      <button type="button" className="horizon-btn" onClick={onLoadMorePast} title={label} aria-label={label}>
        <ChevronsDown size={16} />
      </button>
    </div>
  );
}
