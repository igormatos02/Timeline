import React, { useState } from 'react';
import { addMonths, differenceInCalendarMonths, format, parseISO } from 'date-fns';
import { AlertTriangle, CheckCircle2, Clock, Landmark, PiggyBank, TrendingDown, TrendingUp } from 'lucide-react';
import { ProjectionView, TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { useBoardHorizon } from '../../context/BoardHorizonContext.jsx';
import { formatCurrency } from '../../utils/formatCurrency';
import { readableShade } from '../../utils/readableShade.js';
import { pendingOfAccount } from '../../utils/balanceMetrics.js';
import { pastStartMonthOf } from '../../utils/balanceHeaderFigures.js';
import { ledgerSpaces } from '../../../shared/finance/ledgerTotals.js';
import { computeSpaceBalances, splitAccountSpaces } from '../../../shared/finance/savingsSpaces.js';
import ProjectionHorizonPicker from '../timeline-headers/ProjectionHorizonPicker.jsx';
import SegmentedSwitch from '../ui/SegmentedSwitch.jsx';
import FilledCheck from '../ui/FilledCheck.jsx';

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
 * Body of the account header, like the balance one but for the bank account: its balance at a horizon month (current
 * account + reserves), the movements still to be done and the projection. Effective figures (back in time) by default, planned ones (ahead) with the switch. All in the account's
 * palette (`palette`, from the color chosen for its bar).
 * - events: the account's movements; boardEvents + timelineTypeMap: the whole board (deposits come from the wallet)
 * - pockets: every reserve
 */
export default function AccountHeaderSummary({
  events = [],
  boardEvents = [],
  timelineTypeMap,
  pockets = [],
  generalInitial = 0,
  ledgerRows = null,
  computeFromMonth = '1900-01',
  palette
}) {
  const { t, dateLocale } = useTranslation();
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

  // Balance of the account at the end of a month: effective (from the ledger when there is one) or planned
  const balanceAt = (month, planned) => {
    const created = pockets.filter((pocket) => ((pocket.date_created || pocket.dateCreated || '').substring(0, 7) || '1900-01') <= month);
    const balances = !planned && ledgerRows
      ? ledgerSpaces(ledgerRows, { pockets: created, generalInitial, upToMonth: month })
      : computeSpaceBalances({ events, pockets: created, side: planned ? 'projected' : 'realized', upToMonth: month, generalInitial });
    return splitAccountSpaces(balances);
  };

  const summary = balanceAt(horizonMonth, isPlanned);
  // Late ones (effective view) or every one up to the horizon (planned view)
  const pending = pendingOfAccount(isPlanned
    ? { events: boardEvents, timelineTypeMap, toMonth: horizonMonth }
    : { events: boardEvents, timelineTypeMap, beforeDay: format(today, 'yyyy-MM-dd') });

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
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{t('accountHeader.movementsCount', { count: side.count })}</span>
            </div>
          </div>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>
            <CheckCircle2 size={16} style={{ color: TimelineColor.SUCCESS }} />
            {t(isPlanned ? 'accountHeader.nothingPending' : 'accountHeader.nothingLate')}
          </span>
        )}
      </div>
    );
  };

  const summaryView = (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
        {/* Balance of the account: current account + reserves */}
        <div style={cardStyle}>
          {(() => {
            const isPositive = summary.total >= 0;
            const boxColor = isPositive ? strong : readableShade(TimelineColor.EXPENSE);
            return (
              <div style={{ background: boxColor, color: 'var(--text-white)', boxShadow: `0 4px 14px color-mix(in srgb, ${boxColor} 30%, transparent)`, borderRadius: '12px', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Landmark size={14} style={{ opacity: 0.9, flexShrink: 0 }} />
                  <span style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px', opacity: 0.92 }}>
                    {t('accountHeader.balanceUntil', { month: horizonShortLabel })}
                  </span>
                </div>
                <div style={{ fontSize: '1.85rem', fontWeight: '900', lineHeight: 1.1, letterSpacing: '-0.025em' }}>
                  {formatCurrency(summary.total)}
                </div>
              </div>
            );
          })()}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 2px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-dim)' }}><Landmark size={13} />{t('accountHeader.currentAccount')}</span>
              <strong style={{ fontSize: '0.84rem', color: summary.current < 0 ? TimelineColor.EXPENSE : strong }}>{formatCurrency(summary.current)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-dim)' }}><PiggyBank size={13} />{t('accountHeader.inReserves')}</span>
              <strong style={{ fontSize: '0.84rem', color: light }}>{formatCurrency(summary.reserves)}</strong>
            </div>
          </div>
        </div>

        {pendingCard(isPlanned ? 'balanceHeader.pendingIncomeUntil' : 'balanceHeader.lateIncome', pending.income, TrendingUp)}
        {pendingCard(isPlanned ? 'balanceHeader.pendingOutflowsUntil' : 'balanceHeader.lateOutflows', pending.outflows, TrendingDown)}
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', marginBottom: '2px' }}>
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
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {summaryView}
      </div>
    </div>
  );
}
