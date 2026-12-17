import React from 'react';
import { TimelineColor } from '../../enums/index.js';

/** Small switch between a few options ([{ id, label }]) of a header section. */
export default function SegmentSwitch({ options, value, onChange, label, color }) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        background: 'var(--bg-glass)',
        borderRadius: '6px',
        padding: '2px',
        border: '1px solid var(--border-glass)',
        flexShrink: 0,
        userSelect: 'none'
      }}
    >
      {options.map((option) => {
        const isActive = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => { if (!isActive) onChange(option.id); }}
            style={{
              padding: '3px 10px',
              minWidth: '74px',
              borderRadius: '4px',
              fontSize: '0.68rem',
              fontWeight: '600',
              border: 'none',
              cursor: 'pointer',
              background: isActive ? color : 'transparent',
              color: isActive ? TimelineColor.WHITE : 'var(--text-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              whiteSpace: 'nowrap',
              transition: 'background-color 0.15s ease, color 0.15s ease'
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
