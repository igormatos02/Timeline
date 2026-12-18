import React, { useMemo } from 'react';
import { Wallet } from 'lucide-react';
import {
  EventStatus,
  isCancelledStatus,
  TIMELINE_COLOR_PRESETS,
  TimelineType,
  IncomeEventCategory,
  MovementKind,
  getDefaultTimelineColor
} from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { classifyMovement } from '../../../shared/finance/movements.js';
import { collectBoardEvents, computeMonthlyFlows, sumMonthlyFlows } from '../../../shared/finance/financialPosition.js';
import HeaderTitleBlock from '../ui/HeaderTitleBlock.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';
import { PieDonut, DonutLegend } from '../ui/DonutChart.jsx';
import { getPaletteTheme } from '../../../shared/config/colorPalettes.js';
import EntityViewSwitch from '../ui/EntityViewSwitch.jsx';
import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import { useLedgerRows } from '../../context/LedgerContext.jsx';
import HeaderEditButton, { EditButtonTone } from './HeaderEditButton.jsx';
import MoneyHeaderSummary from './MoneyHeaderSummary.jsx';
import { CategoryDonutCard, ConsumptionDonutCard } from './HeaderChartCards.jsx';
import { pendingOfWallet, walletBalanceAt, walletOutflowsByCategory } from '../../utils/balanceMetrics.js';

// 'yyyy-MM' of the month before `monthKey`
const prevMonthKey = (monthKey) => {
  const [y, m] = monthKey.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

// Shared empty list (a new [] each render would defeat the board figures cache)
const EMPTY_EVENTS = [];

export default function IncomeTimelineHeader({
  // Extra control shown next to the header actions (the balance mode switch)
  headerSwitch = null,
  timeline,
  // The timeline whose bar (color, icon) the header shows: the balance when it lists its income
  barTimeline = null,
  timeboard = null,
  allTimelines = [],
  events = [],
  allEvents = [],
  filteredEvents,
  selectedCategoryFilter,
  onEdit,
  computeStartDate = null,
  selectedEntityId,
  isIndividualView,
  onToggleIndividualView
}) {
  const { t } = useTranslation();
  // Balance up to today from the ledger (whole board, so not with an entity picked)
  const ledgerRows = useLedgerRows(!selectedEntityId);
  const [collapsed, setIsCollapsed] = useHeaderCollapsed();

  // The color chosen for the wallet's bar: the whole header follows it
  const paletteTheme = useMemo(() => getPaletteTheme(timeline?.barColor || timeline?.color, getDefaultTimelineColor(timeline?.type)), [timeline?.barColor, timeline?.color, timeline?.type]);

  // Mapa rápido de id -> tipo de timeline para classificação precisa
  const timelineTypeMap = useMemo(() => {
    const map = new Map();
    (allTimelines || []).forEach((tl) => {
      if (tl && tl.id) {
        map.set(String(tl.id), tl.type);
      }
    });
    return map;
  }, [allTimelines]);

  // Income owned by this timeline (references such as a savings withdrawal shown here are excluded)
  const isOwnIncome = (ev) => {
    const movement = classifyMovement(ev, timelineTypeMap);
    return movement.kind === MovementKind.INCOME && !movement.isReference;
  };

  if (!timeline) return null;

  // The wallet's own color (brown) when the timeline has none
  const headerColor = timeline.color || getDefaultTimelineColor(timeline.type);
  // Header frame (title, actions, switches); the body below is only computed and rendered when it is open
  const renderShell = (body) => (
      <HeaderShell
        timeline={barTimeline || timeline}
        collapsed={collapsed}
        onToggle={() => setIsCollapsed(!collapsed)}
        headerColor={headerColor}
        left={
          <HeaderTitleBlock
            collapsed={collapsed}
            color={headerColor}
            name={timeline.name}
            description={timeline.description}
            id={timeline.id}
          />
        }
        right={
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {headerSwitch}
            <EntityViewSwitch
              selectedEntityId={selectedEntityId}
              isIndividualView={isIndividualView}
              onToggle={onToggleIndividualView}
            />
            {onEdit && (
              <HeaderEditButton onClick={onEdit} tone={EditButtonTone.APP} />
            )}
          </div>
        }
      >
      {body}
    </HeaderShell>
  );
  // Closed header: nothing of the body is computed (it ran on every render before, even when hidden)
  if (collapsed) return renderShell(null);

  const isFiltered = (selectedCategoryFilter && selectedCategoryFilter !== EventStatus.ALL) || (filteredEvents !== undefined);

  const eventsList = (isFiltered && filteredEvents) ? filteredEvents : (timeline.events || events || EMPTY_EVENTS);
  const currentMonthStr = new Date().toISOString().substring(0, 7);

  // 1. RENDIMENTOS POR ORIGEM / CATEGORIA & TOTAL DO MÊS
  const validEnumValues = Object.values(IncomeEventCategory);
  const getCategoryLabel = (cat) => t(`incomeCategories.${cat}`);

  // 2. CONSUMO / COMPROMETIMENTO DA ENTRADA (Janela de 12 meses a partir de hoje)
  const startDateObj = new Date();
  const startYear = startDateObj.getFullYear();
  const startMonth = startDateObj.getMonth();
  const startMonthKey = `${startYear}-${String(startMonth + 1).padStart(2, '0')}`;
  const endTotalMonths = startMonth + 12;
  const endYear = startYear + Math.floor(endTotalMonths / 12);
  const endMonthNum = endTotalMonths % 12;
  const endMonthKey = `${endYear}-${String(endMonthNum + 1).padStart(2, '0')}`;

  // Unique events of the whole board (cached per input arrays, so the board figures below are computed once)
  const allBoardEvents = collectBoardEvents(allTimelines, allEvents, eventsList);

  // Month-by-month flows of the whole board from the shared financial engine: references (e.g. the
  // withdrawal shown in this timeline) never count twice, and savings expenses / costs stay in the savings
  const boardFlows = computeMonthlyFlows({ events: allBoardEvents, timelineTypeMap });

  // Next 12 months (all planned movements): money coming into the available money vs what it is committed to
  const next12 = sumMonthlyFlows(boardFlows, { fromMonth: startMonthKey, toMonth: prevMonthKey(endMonthKey), side: 'projected' });
  const annualTotalIncome = next12.income + next12.allWithdrawals;
  const annualLoans = next12.installments + next12.amortizations;
  const annualExpenses = next12.expensesFromAvailable;
  const annualInvestments = next12.depositsInternal;

  const annualCommitted = annualLoans + annualExpenses + annualInvestments;
  const commitmentPercent = annualTotalIncome > 0
    ? Math.round((annualCommitted / annualTotalIncome) * 100)
    : (annualCommitted > 0 ? 100 : 0);

  // 3. ACUMULAÇÃO ATUAL & PROJETADA (Soma dos Balanços mensais desde computeFrom do Timeboard até o final do ano corrente + Valor Inicial da Timeline)
  const balanceTimeline = (allTimelines || []).find((tl) => tl && tl.type === TimelineType.BALANCE);
  const timeboardComputeStart = timeboard?.computeFrom || timeboard?.compute_from;
  const balanceComputeStart = balanceTimeline?.computeStartDate || balanceTimeline?.compute_start_date || balanceTimeline?.computeFrom || balanceTimeline?.compute_from;
  const ownComputeStart = timeline?.computeStartDate || timeline?.compute_start_date || timeline?.computeFrom || timeline?.compute_from || timeline?.startDate || timeline?.start_date;
  const rawComputeStart = computeStartDate || timeboardComputeStart || balanceComputeStart || ownComputeStart;

  const computeFromMonth = rawComputeStart
    ? (String(rawComputeStart) === '1900-01' || String(rawComputeStart).startsWith('1900-01') || String(rawComputeStart) === EventStatus.ALL ? '1900-01' : String(rawComputeStart).substring(0, 7))
    : '1900-01';

  const currentCalendarYear = new Date().getFullYear().toString();
  const initialValueAmount = Number(timeline.initialValue ?? timeline.initial_value ?? 0);

  // 1. RENDIMENTOS POR ORIGEM: income of the current year by category (from the calculation start),
  // so categories that only occur in some months (e.g. a yearly reserve fund) are also shown
  let yearTotalIncome = 0;
  const categoryTotals = {};
  eventsList.forEach((ev) => {
    if (!ev || !ev.date || ev.isNotComputed || ev.isDeleted || isCancelledStatus(ev.status) || ev.status === EventStatus.DELETED) return;
    const evMonthKey = ev.date.substring(0, 7);
    if (computeFromMonth && computeFromMonth !== '1900-01' && evMonthKey < computeFromMonth) return;
    if (!isOwnIncome(ev) || !ev.date.startsWith(currentCalendarYear)) return;
    const amt = Math.abs(Number(ev.amount || 0));
    yearTotalIncome += amt;
    let cat = (ev.category || '').toLowerCase();
    if (!validEnumValues.includes(cat)) {
      cat = IncomeEventCategory.OTHER;
    }
    categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;
  });

  const categoryList = Object.entries(categoryTotals)
    .map(([cat, amt]) => ({
      rawCat: cat,
      name: getCategoryLabel(cat),
      amount: amt,
      percent: yearTotalIncome > 0 ? Math.round((amt / yearTotalIncome) * 100) : 0
    }))
    .sort((a, b) => b.amount - a.amount);

  // 3. SAÍDAS POR ORIGEM: what goes out of the wallet this year, per expense category (loan payments together)
  const chartColors = paletteTheme.colors && paletteTheme.colors.length > 1 ? paletteTheme.colors : TIMELINE_COLOR_PRESETS;
  const outflowRows = walletOutflowsByCategory({
    events: allBoardEvents,
    timelineTypeMap,
    year: currentCalendarYear,
    fromMonth: computeFromMonth === '1900-01' ? null : computeFromMonth
  });
  const outflowLabel = (category) => (category === MovementKind.LOAN_INSTALLMENT ? t('incomeHeader.loansSlice') : t(`expenseCategories.${category}`));

  // Charts tab: where the income comes from, how much of it is committed and where the money goes
  const chartsGrid = (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
      {/* Quadrante 1: RENDIMENTOS POR ORIGEM (PieChart SVG & Legenda) */}
      <div style={{ background: 'var(--bg-app)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          {t('incomeHeader.sourcesTitleYear', { year: currentCalendarYear })}
        </div>
        {(() => {
          const categoryColors = paletteTheme.colors && paletteTheme.colors.length > 1 ? paletteTheme.colors : TIMELINE_COLOR_PRESETS;
  
          if (!categoryList || categoryList.length === 0) {
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '4px', padding: '6px 0' }}>
                <div style={{ position: 'relative', width: '76px', height: '76px', flexShrink: 0 }}>
                  <svg viewBox="-1 -1 2 2" style={{ transform: 'rotate(-90deg)', width: '100%', height: '100%' }}>
                    <circle cx="0" cy="0" r="0.82" fill="none" stroke="var(--border-glass)" strokeWidth="0.25" strokeDasharray="3 3" />
                  </svg>
                  <div
                    style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: '42px',
                      height: '42px',
                      borderRadius: '50%',
                      background: 'var(--bg-card)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid var(--border-glass)',
                      fontSize: '0.7rem',
                      fontWeight: '700',
                      color: 'var(--text-dim)'
                    }}
                  >
                    0%
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                    {t('incomeHeader.noIncome')}
                  </span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', lineHeight: 1.3 }}>
                    {t('incomeHeader.noIncomeHint')}
                  </span>
                </div>
              </div>
            );
          }
  
          const items = categoryList.map((c, i) => ({
            ...c,
            color: categoryColors[i % categoryColors.length]
          }));
  
          return (
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
              <PieDonut items={items} centerColor={paletteTheme.primary} />
              <DonutLegend items={items} />
            </div>
          );
        })()}
      </div>
  
      {/* Quadrante 2: CONSUMO DA ENTRADA */}
      <ConsumptionDonutCard
        title={t('incomeHeader.incomeConsumptionTitle')}
        percent={commitmentPercent}
        committedLabel={t('incomeHeader.committedLabel')}
        freeLabel={t('incomeHeader.freeAvailableLabel')}
      />

      {/* Quadrante 3: SAÍDAS POR ORIGEM */}
      <CategoryDonutCard
        title={t('incomeHeader.outflowsTitleYear', { year: currentCalendarYear })}
        rows={outflowRows}
        labelOf={outflowLabel}
        colors={chartColors}
        centerColor={paletteTheme.primary}
        emptyLabel={t('incomeHeader.noOutflows')}
      />
    </div>
  );

  return renderShell(
    <>
      {!collapsed && (
        <MoneyHeaderSummary
          events={eventsList}
          computeFromMonth={computeFromMonth}
          palette={paletteTheme}
          balanceTitleKey="walletHeader.balanceUntil"
          BalanceIcon={Wallet}
          balanceAt={(month, planned) => ({
            total: walletBalanceAt({
              events: allBoardEvents,
              timelineTypeMap,
              computeFromMonth,
              currentMonthStr,
              horizonMonth: month,
              planned,
              walletInitial: initialValueAmount,
              ledgerRows
            })
          })}
          pendingAt={(range) => pendingOfWallet({ events: allBoardEvents, timelineTypeMap, ...range })}
          charts={chartsGrid}
        />
      )}
    </>
  );
}
