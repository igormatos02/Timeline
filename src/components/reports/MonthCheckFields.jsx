import React from 'react';
import { TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { compareMonthCheck } from '../../../shared/finance/monthCheck.js';
import { formatCurrency } from '../../utils/formatCurrency.js';

/**
 * The real money at the end of the month (bank statement, counted cash) next to the balance of the app. An empty field
 * is a place not checked. `places`: [{ key: 'account' | 'wallet', name }]; `drafts`: typed texts by key; `values`: the
 * amounts of readMonthCheck.
 */
export default function MonthCheckFields({ closing, places, drafts, values, onChange }) {
  const { t } = useTranslation();
  const compared = compareMonthCheck(closing, values);
  const hasDifference = places.some(({ key }) => compared[key] && compared[key].difference !== 0);

  return (
    <fieldset style={{ border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '10px 14px 12px', margin: '0 0 16px', minWidth: 0 }}>
      <legend style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-main)', padding: '0 6px' }}>{t('monthCheck.title')}</legend>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {places.map(({ key, name }) => {
          const result = compared[key];
          const isInvalid = Boolean(drafts[key].trim()) && values[key] === null;
          return (
            <label key={key} style={{ display: 'grid', gridTemplateColumns: '1fr 120px', alignItems: 'center', gap: '2px 12px', fontSize: '0.82rem', color: 'var(--text-main)' }}>
              <span>
                <strong>{t(`monthCheck.${key}`, { name })}</strong>
                <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t('monthCheck.inApp', { amount: formatCurrency(closing[key].balance) })}</span>
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={drafts[key]}
                placeholder={t('monthCheck.placeholder')}
                aria-invalid={isInvalid}
                onChange={(e) => onChange(key, e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${isInvalid ? TimelineColor.DANGER : 'var(--border-glass)'}`, background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '0.86rem', textAlign: 'right' }}
              />
              {result && (
                <span role="status" style={{ gridColumn: '1 / -1', textAlign: 'right', fontSize: '0.78rem', fontWeight: '700', color: result.difference === 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {result.difference === 0 ? t('monthCheck.equal') : t('monthCheck.difference', { amount: formatCurrency(result.difference) })}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {hasDifference && <p style={{ margin: '10px 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{t('monthCheck.differenceHint')}</p>}
    </fieldset>
  );
}
