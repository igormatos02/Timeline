import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/** Round arrow that opens / closes what is under a header (timeline headers and months). */
export default function CollapseButton({ collapsed, onToggle, label, color = 'var(--text-main)', size = 30 }) {
  const Icon = collapsed ? ChevronDown : ChevronUp;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      aria-label={label}
      title={label}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        padding: 0,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-glass)',
        border: '1px solid var(--border-glass)',
        color,
        cursor: 'pointer',
        transition: 'background-color 0.15s ease, transform 0.2s ease',
        flexShrink: 0
      }}
    >
      <Icon size={17} />
    </button>
  );
}
