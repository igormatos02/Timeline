import React from 'react';
import { Check } from 'lucide-react';
import { TimelineColor } from '../../enums/index.js';

/** Settled: a white check on a full circle in the button's color, so that it reads as done. */
export default function FilledCheck({ size = 12 }) {
  return (
    <span style={{ width: size, height: size, borderRadius: '50%', background: 'currentColor', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Check size={Math.round(size * 0.72)} strokeWidth={3.5} color={TimelineColor.WHITE} />
    </span>
  );
}
