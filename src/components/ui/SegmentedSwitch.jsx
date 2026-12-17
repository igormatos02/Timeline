import React from 'react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

/**
 * Segmented switch: one button per option ({ id, labelKey, icon, color }), the active one in its color.
 * `iconOnly`: small buttons with just the icon, the name in the tooltip. An option's `hintKey` says what it does.
 */
export default function SegmentedSwitch({ options, value, onChange, ariaLabel, iconOnly = false }) {
  const { t } = useTranslation();

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '2px',
        padding: '2px',
        borderRadius: '9px',
        background: 'var(--bg-glass)',
        border: '1px solid var(--border-glass)'
      }}
    >
      {options.map((option) => {
        const isActive = option.id === value;
        const Icon = option.icon;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={iconOnly ? t(option.labelKey) : undefined}
            title={option.hintKey ? t(option.hintKey) : (iconOnly ? t(option.labelKey) : undefined)}
            onClick={(e) => {
              e.stopPropagation();
              if (!isActive) onChange?.(option.id);
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              padding: iconOnly ? '3px 7px' : '5px 10px',
              borderRadius: '7px',
              border: isActive ? `1px solid ${option.color}59` : '1px solid transparent',
              background: isActive ? `${option.color}1f` : 'transparent',
              color: isActive ? option.color : 'var(--text-muted)',
              fontSize: '0.76rem',
              fontWeight: isActive ? '700' : '600',
              cursor: isActive ? 'default' : 'pointer',
              transition: 'background-color 0.15s ease, color 0.15s ease'
            }}
          >
            <Icon size={iconOnly ? 12 : 13} />
            {!iconOnly && <span>{t(option.labelKey)}</span>}
          </button>
        );
      })}
    </div>
  );
}
