import React, { useState } from 'react';
import { addMonths, differenceInCalendarMonths, format, parseISO } from 'date-fns';
import { AlertTriangle, CheckCircle2, Clock, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import { HeaderViewMode, ProjectionView, TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { useBoardHorizon } from '../../context/BoardHorizonContext.jsx';
import { formatCurrency } from '../../utils/formatCurrency';
import { readableShade } from '../../utils/readableShade.js';
import { pastStartMonthOf } from '../../utils/balanceHeaderFigures.js';
import ProjectionHorizonPicker from './ProjectionHorizonPicker.jsx';
import HeaderViewToggle from './HeaderViewToggle.jsx';
import SegmentedSwitch from '../ui/SegmentedSwitch.jsx';
import FilledCheck from '../ui/FilledCheck.jsx';
import { lateCutoffDay } from '../../utils/balanceMetrics.js';

const cardStyle = {
  background: 'var(--bg-glass)',
  padding: '14px',
  borderRadius: '10px',
  border: '1px solid var(--border-glass)',
  display: 'flex',
  flexDirection: 'column',
  gap: '10px'
};
const cardTitleStyle = { fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px', color: 'var(--text-dim)' };

/**
 * Body of the header of a place where money is (wallet, account), like the balance one: its balance at a horizon month,
 * the movements still to be done and the projection; with `charts`, a "Charts" tab next to the summary. Effective
 * figures (back in time) by default, planned ones (ahead) with the switch. All in the place's palette (`palette`, from
 * the color chosen for its bar).
 * - balanceAt(month, planned) -> { total }; lines(summary) -> [{ key, Icon, labelKey, value, light }] shown under it
 * - pendingAt({ beforeDay } | { toMonth }) -> { income, outflows }, each { count, amount }
 * - events + computeFromMonth: how far back the projection goes
 * - charts: the charts tab (a node, or a function computed only when the tab is open)
 */
export default function MoneyHeaderSummary({
  events = [],
  computeFromMonth = '1900-01',
  palette,
  balanceTitleKey,
  BalanceIcon = Landmark,
  balanceAt,
  lines = () => [],
  pendingAt,
  charts = null
}) {
  const { t, dateLocale } = useTranslation();
  const [viewMode, setViewMode] = useState(HeaderViewMode.SUMMARY);
  const showCharts = Boolean(charts) && viewMode === HeaderViewMode.GRAPH;
  const [projectionView, setProjectionView] = useState(ProjectionView.REALIZED);
  const [chosenMonthsAhead, setMonthsAhead] = useState(0);
  const isPlanned = projectionView === ProjectionView.PLANNED;

  // Ahead, only up to what is loaded (the rest is loaded first), as in the balance header
  const { monthsAhead: loadedMonths, loadAllFuture } = useBoardHorizon();
  const monthsAhead = isPlanned ? Math.min(chosenMonthsAhead, loadedMonths) : chosenMonthsAhead;
  React.useEffect(() => {
    if (monthsAhead < chosenMonthsAhead) loadAllFuture();
  }, [monthsAhead, chosenMonthsAhead, loadAllFuture]);

  const today = new Date();
  const currentMonth = format(today, 'yyyy-MM');
  const horizonDate = addMonths(today, isPlanned ? monthsAhead : -monthsAhead);
  const horizonMonth = format(horizonDate, 'yyyy-MM');
  const horizonLabel = format(horizonDate, 'MMM yyyy', { locale: dateLocale });
  const horizonShortLabel = format(horizonDate, 'MMM/yyyy', { locale: dateLocale });
  const pastStartMonth = pastStartMonthOf(computeFromMonth, events, currentMonth);
  const maxPastMonths = Math.max(0, differenceInCalendarMonths(parseISO(`${currentMonth}-01`), parseISO(`${pastStartMonth}-01`)));

  const summary = balanceAt(horizonMonth, isPlanned);
  // Late ones (effective view: today, or at the end of the past month chosen) or every one up to the horizon (planned)
  const isPastMonth = !isPlanned && horizonMonth < currentMonth;
  const pending = pendingAt(isPlanned ? { toMonth: horizonMonth } : { beforeDay: lateCutoffDay(horizonMonth, today) });

  const strong = readableShade(palette.primary);
  const light = readableShade(palette.secondary);

  const pendingCard = (titleKey, side, Icon) => {
    const hasAny = side.count > 0;
    const tone = hasAny && !isPlanned ? readableShade(TimelineColor.WARNING) : strong;
    return (
      <div style={cardStyle}>
        <span style={cardTitleStyle}>{t(titleKey, { month: horizonShortLabel })}</span>
        {hasAny ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ background: `${tone}1f`, color: tone, padding: '8px', borderRadius: '10px', display: 'flex' }}>
              {isPlanned ? <Icon size={18} /> : <AlertTriangle size={18} />}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <strong style={{ fontSize: '1.25rem', fontWeight: '900', color: tone }}>{formatCurrency(side.amount)}</strong>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('moneyHeader.movementsCount', { count: side.count })}</span>
            </div>
          </div>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>
            <CheckCircle2 size={16} style={{ color: TimelineColor.SUCCESS }} />
            {t(isPlanned ? 'moneyHeader.nothingPending' : 'moneyHeader.nothingLate')}
          </span>
        )}
      </div>
    );
  };

  const summaryView = (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
        {/* Balance of the place, with its parts under it */}
        <div style={cardStyle}>
          {(() => {
            const isPositive = summary.total >= 0;
            const boxColor = isPositive ? strong : readableShade(TimelineColor.EXPENSE);
            return (
              <div style={{ background: boxColor, color: 'var(--text-white)', boxShadow: `0 4px 14px color-mix(in srgb, ${boxColor} 30%, transparent)`, borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <BalanceIcon size={14} style={{ opacity: 0.9, flexShrink: 0 }} />
                  <span style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px', opacity: 0.92 }}>
                    {t(balanceTitleKey, { month: horizonShortLabel })}
                  </span>
                </div>
                <div style={{ fontSize: '1.85rem', fontWeight: '900', lineHeight: 1.1, letterSpacing: '-0.025em' }}>
                  {formatCurrency(summary.total)}
                </div>
              </div>
            );
          })()}
          {lines(summary).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 2px' }}>
              {lines(summary).map(({ key, Icon, labelKey, value, light: isLight }) => (
                <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-dim)' }}><Icon size={13} />{t(labelKey)}</span>
                  <strong style={{ fontSize: '0.84rem', color: value < 0 ? TimelineColor.EXPENSE : (isLight ? light : strong) }}>{formatCurrency(value)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {pendingCard(isPlanned ? 'balanceHeader.pendingIncomeUntil' : (isPastMonth ? 'balanceHeader.lateIncomeAt' : 'balanceHeader.lateIncome'), pending.income, TrendingUp)}
        {pendingCard(isPlanned ? 'balanceHeader.pendingOutflowsUntil' : (isPastMonth ? 'balanceHeader.lateOutflowsAt' : 'balanceHeader.lateOutflows'), pending.outflows, TrendingDown)}
      </div>

      {/* Projection: back in time with the effective view, ahead with the planned one */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.05em', color: strong, display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: strong, display: 'inline-block' }} />
          {t(isPlanned ? 'balanceHeader.futureProjection' : 'balanceHeader.pastProjection')}
        </span>
        <ProjectionHorizonPicker
          palette={{ ...palette, primary: strong, secondary: light }}
          isPast={!isPlanned}
          monthsAhead={monthsAhead}
          onChange={setMonthsAhead}
          maxPastMonths={maxPastMonths}
          pastStartMonth={pastStartMonth}
          horizonLabel={horizonLabel}
        />
      </div>
    </>
  );

  // Same spacing as the balance header: 2px between the switch and the cards
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: charts ? 'space-between' : 'flex-end', gap: '8px', flexWrap: 'wrap', marginBottom: '2px' }}>
        {charts && (
          <HeaderViewToggle
            plain
            value={viewMode}
            onChange={setViewMode}
            color={strong}
            options={[
              { id: HeaderViewMode.SUMMARY, labelKey: 'balanceHeader.summaryView' },
              { id: HeaderViewMode.GRAPH, labelKey: 'balanceHeader.chartsView' }
            ]}
          />
        )}
        {!showCharts && (
        <SegmentedSwitch
          iconOnly
          ariaLabel={t('balanceHeader.projectionViewLabel')}
          value={projectionView}
          onChange={(view) => { setProjectionView(view); setMonthsAhead(0); }}
          options={[
            { id: ProjectionView.PLANNED, labelKey: 'balanceHeader.planned', hintKey: 'balanceHeader.plannedViewHint', icon: Clock, color: strong },
            { id: ProjectionView.REALIZED, labelKey: 'balanceHeader.realized', hintKey: 'balanceHeader.realizedViewHint', icon: FilledCheck, color: strong }
          ]}
        />
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {showCharts ? (typeof charts === 'function' ? charts() : charts) : summaryView}
      </div>
    </div>
  );
}
