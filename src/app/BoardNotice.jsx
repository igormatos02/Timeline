import React from 'react';
import { X } from 'lucide-react';
import { TimelineColor } from '../enums/index.js';

/** Notice of the open board, with an optional action and a button to hide it. */
export default function BoardNotice({ icon: Icon, text, actionLabel, onAction, onClose, closeLabel }) {
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '10px',
        // Stays visible under the sticky header (the timeline opens scrolled to the current month)
        position: 'sticky',
        top: '76px',
        zIndex: 40,
        margin: '12px auto 0',
        maxWidth: '1100px',
        boxShadow: 'var(--shadow-sm)',
        padding: '12px 16px',
        borderRadius: '12px',
        border: `1px solid ${TimelineColor.WARNING}66`,
        background: 'var(--bg-card-hover)',
        color: 'var(--text-main)',
        fontSize: '0.86rem'
      }}
    >
      <span style={{ flex: '1 1 240px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
        <Icon size={18} style={{ color: TimelineColor.WARNING, flexShrink: 0 }} />
        {text}
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            style={{ background: TimelineColor.WARNING, border: 'none', color: 'var(--text-white)', borderRadius: '8px', padding: '7px 12px', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer' }}
          >
            {actionLabel}
          </button>
        )}
        {onClose && (
          <button type="button" onClick={onClose} title={closeLabel} aria-label={closeLabel} style={{ display: 'inline-flex', padding: '6px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
            <X size={16} />
          </button>
        )}
      </span>
    </div>
  );
}
