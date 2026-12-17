import React from 'react';

/** Colors of the vertical line and of its dots: the purple of the sidebar header, whatever timeline is open. */
export const SPINE_THEME = Object.freeze({ primary: 'var(--primary)', secondary: 'var(--primary-light)' });

/** Vertical line of the timeline. */
export default function TimelineSpine() {
  return (
    <>
      <div className="timeline-spine" />
      <div
        className="timeline-spine-gradient"
        style={{ background: `linear-gradient(180deg, ${SPINE_THEME.primary} 0%, ${SPINE_THEME.secondary} 100%)` }}
      />
    </>
  );
}
