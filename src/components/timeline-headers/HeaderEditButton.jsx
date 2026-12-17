import React from 'react';
import { Settings } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

// Background of the button, following the header it sits in
export const EditButtonTone = Object.freeze({
  GLOW: 'glow', // financial headers
  APP: 'app', // income / wallet header
  SOFT: 'soft' // task, diary and reminder headers
});

const TONE_STYLES = {
  [EditButtonTone.GLOW]: { background: 'var(--primary-glow)', border: '1px solid var(--border-glass-glow)' },
  [EditButtonTone.APP]: { background: 'var(--bg-app)', border: '1px solid var(--border-glass-glow)' },
  [EditButtonTone.SOFT]: {
    background: 'color-mix(in srgb, var(--primary) 10%, transparent)',
    border: '1px solid color-mix(in srgb, var(--primary) 20%, transparent)'
  }
};

/** "Edit" button of a timeline header (opens the timeline settings). */
export default function HeaderEditButton({ onClick, tone = EditButtonTone.GLOW }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('common.edit')}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        ...TONE_STYLES[tone],
        color: 'var(--primary-light)',
        cursor: 'pointer',
        padding: '6px 12px',
        borderRadius: '8px',
        fontSize: '0.78rem',
        fontWeight: '600',
        transition: 'background-color 0.15s ease, border-color 0.15s ease'
      }}
    >
      <Settings size={14} />
      <span>{t('common.edit')}</span>
    </button>
  );
}
