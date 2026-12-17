import React from 'react';
import { TimelineType, getFixedTimelineColor } from '../../enums/index.js';
import { getPaletteTheme } from '../../../shared/config/colorPalettes.js';

/** Colors of the vertical line and of its dots: the ones of the account, whatever timeline is open. */
export const SPINE_THEME = getPaletteTheme(getFixedTimelineColor(TimelineType.INVESTMENT));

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
