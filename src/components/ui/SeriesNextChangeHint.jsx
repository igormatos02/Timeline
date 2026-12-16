import React from 'react';
import { format, parseISO } from 'date-fns';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { formatCurrency } from '../../utils/formatCurrency.js';

/** A change made "from this month on" is worth until the next one already planned in the series: says which one. */
export default function SeriesNextChangeHint({ nextChange, style }) {
  const { t, dateLocale } = useTranslation();
  if (!nextChange?.date) return null;
  return (
    <span role="note" style={{ fontSize: '0.74rem', lineHeight: 1.4, color: 'var(--text-muted)', ...style }}>
      {t('modal.nextChangeHint', {
        month: format(parseISO(nextChange.date), 'MMMM yyyy', { locale: dateLocale }),
        amount: formatCurrency(Math.abs(Number(nextChange.amount || 0)))
      })}
    </span>
  );
}
