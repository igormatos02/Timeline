import React, { useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { compareMonthCheck } from '../../../shared/finance/monthCheck.js';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { parseMoneyInput } from '../../utils/initialValues.js';

const PLACES = ['account', 'wallet'];
const textOf = (amount) => (amount === null || amount === undefined ? '' : String(amount).replace('.', ','));

/**
 * The real money at the end of the month (bank statement, counted cash) next to the calculated balance. An empty field
 * is a place not checked. `onSave({ wallet, account })` resolves to whether it was saved.
 */
export default function MonthCheckForm({ closing, check, names, onSave }) {
  const { t } = useTranslation();
  const [drafts, setDrafts] = useState(() => Object.fromEntries(PLACES.map((place) => [place, textOf(check?.[place])])));
  const [isSaving, setIsSaving] = useState(false);

  const values = Object.fromEntries(PLACES.map((place) => [place, drafts[place].trim() ? parseMoneyInput(drafts[place]) : null]));
  const isInvalid = (place) => Boolean(drafts[place].trim()) && values[place] === null;
  const hasChanges = PLACES.some((place) => values[place] !== (check?.[place] ?? null));
  const compared = compareMonthCheck(closing, values);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    await onSave(values);
    setIsSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'flex-end', gap: '14px', flexWrap: 'wrap' }}>
      {PLACES.map((place) => {
        const result = compared[place];
        const isEqual = result?.difference === 0;
        return (
          <label key={place} style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '0.76rem', fontWeight: '700', color: 'var(--text-muted)' }}>
            {t(`monthCheck.${place}`, { name: names[place] })}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="text"
                inputMode="decimal"
                value={drafts[place]}
                placeholder={t('monthCheck.placeholder')}
                aria-invalid={isInvalid(place)}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [place]: e.target.value }))}
                style={{ width: '120px', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${isInvalid(place) ? TimelineColor.DANGER : 'var(--border-glass)'}`, background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '0.86rem' }}
              />
              {result && (
                <span style={{ fontSize: '0.78rem', color: isEqual ? TimelineColor.SUCCESS : TimelineColor.DANGER }}>
                  {isEqual ? t('monthCheck.equal') : t('monthCheck.difference', { amount: formatCurrency(result.difference) })}
                </span>
              )}
            </span>
          </label>
        );
      })}
      <button type="submit" className="btn btn-primary btn-sm" disabled={isSaving || !hasChanges || PLACES.some(isInvalid)} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '8px' }}>
        {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
        {t('monthCheck.save')}
      </button>
    </form>
  );
}
