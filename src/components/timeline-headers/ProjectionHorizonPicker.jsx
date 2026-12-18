import React from 'react';
import { format, parseISO } from 'date-fns';
import { Clock } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';

/**
 * Horizon of a header's figures (Balance, Account): presets and a slider. Past view: from the calculation start up to
 * today; planned view: from today up to 10 years ahead. `monthsAhead` counts months away from the current one.
 */
export default function ProjectionHorizonPicker({ palette, isPast, monthsAhead, onChange, maxPastMonths, pastStartMonth, horizonLabel }) {
  const { t, dateLocale } = useTranslation();
  const paletteTheme = palette;
  const isPastProjection = isPast;
  const projectionMonthsAhead = monthsAhead;
  const setProjectionMonthsAhead = onChange;
  const projectedHorizonLabel = horizonLabel;
  const todayDate = new Date();
  return (
    <div
      style={{
        background: 'var(--bg-glass)',
        color: 'var(--text-main)',
        border: '1px solid var(--border-glass)',
        borderRadius: '12px',
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ background: `${paletteTheme.primary}1f`, color: paletteTheme.primary, padding: '5px', borderRadius: '7px', display: 'flex' }}>
            <Clock size={15} />
          </div>
          <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--text-main)' }}>
            {t(isPastProjection ? 'balanceHeader.pastHorizon' : 'balanceHeader.forecastHorizon')}
          </span>
          <span
            style={{
              background: `${paletteTheme.primary}1f`,
              color: paletteTheme.primary,
              border: 'none',
              padding: '2px 9px',
              borderRadius: '6px',
              fontSize: '0.76rem',
              fontWeight: '800',
              textTransform: 'capitalize'
            }}
          >
            {projectedHorizonLabel} {projectionMonthsAhead === 0 ? t('balanceHeader.currentMonthParen') : `(${isPastProjection ? '-' : '+'}${projectionMonthsAhead}m)`}
          </span>
        </div>

        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
          {(isPastProjection
            ? [
              { label: t('balanceHeader.currentMonth'), months: 0 },
              { label: t('balanceHeader.minusMonths', { count: 6 }), months: 6 },
              { label: t('balanceHeader.minusYear', { count: 1 }), months: 12 },
              { label: t('balanceHeader.minusYears', { count: 2 }), months: 24 },
              { label: t('balanceHeader.minusYears', { count: 5 }), months: 60 }
            ].filter((preset) => preset.months < maxPastMonths).concat(
              maxPastMonths > 0 ? [{ label: t('balanceHeader.calculationStart'), months: maxPastMonths }] : []
            )
            : [
              { label: t('balanceHeader.currentMonth'), months: 0 },
              { label: t('balanceHeader.plusMonths', { count: 6 }), months: 6 },
              { label: t('balanceHeader.plusYear', { count: 1 }), months: 12 },
              { label: t('balanceHeader.plusYears', { count: 2 }), months: 24 },
              { label: t('balanceHeader.plusYears', { count: 5 }), months: 60 }
            ]
          ).map((preset) => {
            const isSelected = projectionMonthsAhead === preset.months;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => setProjectionMonthsAhead(preset.months)}
                style={{
                  padding: '3px 9px',
                  borderRadius: '6px',
                  fontSize: '0.72rem',
                  fontWeight: isSelected ? '800' : '600',
                  cursor: 'pointer',
                  border: isSelected ? 'none' : '1px solid var(--border-glass)',
                  background: isSelected ? `linear-gradient(135deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)` : 'var(--bg-glass)',
                  color: isSelected ? 'var(--text-white)' : 'var(--text-muted)',
                  boxShadow: isSelected ? `0 0 10px ${paletteTheme.primary}59` : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {(() => {
        const monthLabelStyle = { fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: '700', whiteSpace: 'nowrap' };
        const sliderStyle = {
          flex: 1,
          accentColor: paletteTheme.primary,
          '--slider-thumb-color': paletteTheme.primary,
          cursor: 'pointer',
          height: '6px'
        };
        const todayLabel = t('balanceHeader.today', { month: format(todayDate, 'MMM yyyy', { locale: dateLocale }) });

        // Past: calculation start on the left, today on the right; moving left goes back in time
        if (isPastProjection) {
          const sliderValue = maxPastMonths - projectionMonthsAhead;
          const thumbPercent = maxPastMonths > 0 ? (sliderValue / maxPastMonths) * 100 : 100;
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={monthLabelStyle}>
                {t('balanceHeader.calculationStartLabel', { month: format(parseISO(`${pastStartMonth}-01`), 'MMM yyyy', { locale: dateLocale }) })}
              </span>
              <input
                type="range"
                min="0"
                max={maxPastMonths}
                step="1"
                value={sliderValue}
                disabled={maxPastMonths === 0}
                onChange={(e) => setProjectionMonthsAhead(maxPastMonths - Number(e.target.value))}
                className="timeline-range-input"
                style={{
                  ...sliderStyle,
                  background: `linear-gradient(to right, var(--border-glass) 0%, var(--border-glass) ${thumbPercent}%, ${paletteTheme.primary} ${thumbPercent}%, ${paletteTheme.primary} 100%)`
                }}
                title={t('balanceHeader.projectBackToTitle', { date: projectedHorizonLabel })}
              />
              <span style={monthLabelStyle}>{todayLabel}</span>
            </div>
          );
        }

        const sliderPercent = Math.min(100, Math.max(0, (projectionMonthsAhead / 120) * 100));
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={monthLabelStyle}>{todayLabel}</span>
            <input
              type="range"
              min="0"
              max="120"
              step="1"
              value={projectionMonthsAhead}
              onChange={(e) => setProjectionMonthsAhead(Number(e.target.value))}
              className="timeline-range-input"
              style={{
                ...sliderStyle,
                background: `linear-gradient(to right, ${paletteTheme.primary} 0%, ${paletteTheme.primary} ${sliderPercent}%, var(--border-glass) ${sliderPercent}%, var(--border-glass) 100%)`
              }}
              title={t('balanceHeader.projectToTitle', { date: projectedHorizonLabel })}
            />
            <span style={monthLabelStyle}>
              {t('balanceHeader.plusYears', { count: 10 })}
            </span>
          </div>
        );
      })()}
    </div>
  );
}
