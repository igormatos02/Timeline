import React from 'react';
import { ChevronsUp } from 'lucide-react';

// Round button on the line of the timeline (above the first month): loads 12 more months; what it does is in the tooltip
export default function FutureHorizonButton({
  onLoadMoreFuture,
  t
}) {
  if (!onLoadMoreFuture) return null;
  const label = t('timeline.projectMoreFuture');
  return (
    <div className="future-horizon-row horizon-row">
      <button type="button" className="horizon-btn" onClick={onLoadMoreFuture} title={label} aria-label={label}>
        <ChevronsUp size={16} />
      </button>
    </div>
  );
}
