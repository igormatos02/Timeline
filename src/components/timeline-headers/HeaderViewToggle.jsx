import React from 'react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

/**
 * Buttons that switch the body of a header between its views ({ id, labelKey, icon }), the active one in `color`.
 * `plain`: only the names, separated by a bar, with no box around them and no icons.
 */
export default function HeaderViewToggle({ value, onChange, color, options, plain = false }) {
  const { t } = useTranslation();
  if (plain) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '10px', height: '32px' }}>
        {options.map(({ id, labelKey }, index) => {
          const isActive = value === id;
          return (
            <React.Fragment key={id}>
              {index > 0 && <span aria-hidden="true" style={{ color: 'var(--text-dim)', opacity: 0.5 }}>|</span>}
              <button
                type="button"
                onClick={() => onChange(id)}
                aria-pressed={isActive}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: '2px 0',
                  fontSize: '0.8rem',
                  fontWeight: isActive ? '800' : '600',
                  cursor: 'pointer',
                  color: isActive ? color : 'var(--text-muted)'
                }}
              >
                {t(labelKey)}
              </button>
            </React.Fragment>
          );
        })}
      </div>
    );
  }
  return (
    <div
      style={{
        display: 'inline-flex',
        background: 'var(--bg-app)',
        border: '1px solid var(--border-glass)',
        borderRadius: '8px',
        padding: '3px',
        gap: '3px',
        height: '32px',
        alignItems: 'center'
      }}
    >
      {options.map(({ id, labelKey, icon: Icon }) => {
        const isActive = value === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`btn-view-toggle ${isActive ? 'active' : ''}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              padding: '3px 10px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '0.74rem',
              fontWeight: isActive ? '800' : '600',
              cursor: 'pointer',
              background: isActive ? `${color}2e` : 'transparent',
              color: isActive ? color : 'var(--text-muted)'
            }}
          >
            <Icon size={13} />
            <span>{t(labelKey)}</span>
          </button>
        );
      })}
    </div>
  );
}
