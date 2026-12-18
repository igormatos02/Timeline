import React, { useState } from 'react';
import {
  Clock,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { format, parseISO, differenceInCalendarMonths } from 'date-fns';
import { pt, enUS } from 'date-fns/locale';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { formatCurrency } from '../../utils/formatCurrency';
import { computeBalanceTotals, computePocketsInitialTotal, lateCutoffDay, pendingByPlace, plannedBalances, settledBalances } from '../../utils/balanceMetrics.js';
import { readableShade } from '../../utils/readableShade.js';

// Third view of the balance header: "Where is my money"
import { isReferenceMovement } from '../../../shared/finance/movements.js';
import {
  EventType,
  EventStatus,
  TimelineType,
  isWalletTimelineType,
  TimelineStatus,
  LoanEventCategory,
  AmortizationEventCategory,
  AmortizationStrategy,
  TimelineColor,
  TIMELINE_COLOR_PRESETS,
  ProjectionView,
  isCancelledStatus,
  isLoanTimelineType,
  normalizeTimelineType,
  TimeboardType,
  getFixedTimelineColor,
  HeaderViewMode
} from '../../enums/index.js';
import * as api from '../../services/api.js';
import HeaderTitleBlock from '../ui/HeaderTitleBlock.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';
import { PieDonut } from '../ui/DonutChart.jsx';
import { getPaletteTheme } from '../../../shared/config/colorPalettes.js';
import { balanceHeaderFigures, pastStartMonthOf } from '../../utils/balanceHeaderFigures.js';


import EntityViewSwitch from '../ui/EntityViewSwitch.jsx';
import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import { useBoardHorizon } from '../../context/BoardHorizonContext.jsx';
import { useLedgerRows } from '../../context/LedgerContext.jsx';
import HeaderEditButton from './HeaderEditButton.jsx';
import HeaderViewToggle from './HeaderViewToggle.jsx';
import BalancePendingCard from './BalancePendingCard.jsx';
import ProjectionHorizonPicker from './ProjectionHorizonPicker.jsx';
import SegmentedSwitch from '../ui/SegmentedSwitch.jsx';
import FilledCheck from '../ui/FilledCheck.jsx';
import PersonDocumentButtons from './PersonDocumentButtons.jsx';

export default function BalanceTimelineHeader({
  // Extra control shown next to the header actions (the balance mode switch)
  headerSwitch = null,
  timeline,
  timeboard = null,
  allTimelines = [],
  events = [],
  filteredEvents,
  pockets = [],
  onEdit,
  _onDelete,
  _onReset,
  computeStartDate = null,
  hasLoanTimeline: propHasLoanTimeline,
  hasInvestmentTimeline: propHasInvestmentTimeline,
  selectedEntityId,
  isIndividualView,
  onToggleIndividualView,
  // Person chosen in the list (the header stays the board's): their history and clearance documents
  personDocuments = null,
  onOpenHistory,
  onOpenClearance,
  // The board's reports (only for who may print): a "Reports" tab next to the summary, built only when open
  reports = null
}) {
  const { t, language } = useTranslation();
  const dateLocale = language === 'en' ? enUS : pt;
  const currentMonthStr = format(new Date(), 'yyyy-MM');
  const [collapsed, setIsCollapsed] = useHeaderCollapsed();
  const [chosenMonthsAhead, setProjectionMonthsAhead] = useState(0);
  // Settled or planned: chosen at the top of the header, it drives its figures (summary, projection); settled by default
  const [projectionView, setProjectionView] = useState(ProjectionView.REALIZED);
  const [viewMode, setViewMode] = useState(HeaderViewMode.SUMMARY);
  const showReports = Boolean(reports) && viewMode === HeaderViewMode.REPORTS;
  // The projection looks ahead with the planned view (only what is planned is in the future) and back with the
  // settled one (only the past has what was done)
  const isPastProjection = projectionView === ProjectionView.REALIZED;
  // Further than what is loaded: the rest is loaded first, and until then the projection stays at the last month
  // that has all its movements (never an incomplete value)
  const { monthsAhead: loadedMonths, loadAllFuture } = useBoardHorizon();
  const projectionMonthsAhead = isPastProjection ? chosenMonthsAhead : Math.min(chosenMonthsAhead, loadedMonths);
  React.useEffect(() => {
    if (projectionMonthsAhead < chosenMonthsAhead) loadAllFuture();
  }, [projectionMonthsAhead, chosenMonthsAhead, loadAllFuture]);
  // Signed month offset of the horizon relative to the current month
  const projectionOffset = isPastProjection ? -projectionMonthsAhead : projectionMonthsAhead;
  const isFutureProjection = !isPastProjection && projectionMonthsAhead > 0;

  const incomeTimeline = React.useMemo(() => (allTimelines || []).find((t) => isWalletTimelineType(t?.type)), [allTimelines]);
  const expenseTimeline = React.useMemo(() => (allTimelines || []).find((t) => normalizeTimelineType(t?.type) === TimelineType.EXPENSE), [allTimelines]);
  const investmentTimeline = React.useMemo(() => (allTimelines || []).find((t) => normalizeTimelineType(t?.type) === TimelineType.INVESTMENT), [allTimelines]);
  const primaryLoanTimeline = React.useMemo(() => (allTimelines || []).find((t) => isLoanTimelineType(t?.type)), [allTimelines]);

  // The color chosen for the balance (its bar); the cards keep the fixed one
  const paletteTheme = React.useMemo(() => getPaletteTheme(timeline?.barColor || timeline?.color, getFixedTimelineColor(TimelineType.BALANCE)), [timeline?.barColor, timeline?.color]);
  // Each timeline in the color chosen for it (its bar, as in the side menu)
  const incomePalette = React.useMemo(() => getPaletteTheme(incomeTimeline?.barColor || incomeTimeline?.color, TimelineColor.INCOME), [incomeTimeline?.barColor, incomeTimeline?.color]);
  const expensePalette = React.useMemo(() => getPaletteTheme(expenseTimeline?.barColor || expenseTimeline?.color, TimelineColor.EXPENSE), [expenseTimeline?.barColor, expenseTimeline?.color]);
  const investmentPalette = React.useMemo(() => getPaletteTheme(investmentTimeline?.barColor || investmentTimeline?.color, TimelineColor.INVESTMENT), [investmentTimeline?.barColor, investmentTimeline?.color]);
  const loanPalette = React.useMemo(() => getPaletteTheme(primaryLoanTimeline?.barColor || primaryLoanTimeline?.color, TimelineColor.LOAN), [primaryLoanTimeline?.barColor, primaryLoanTimeline?.color]);

  // Mapa de tipo por ID de timeline para resolução precisa de eventos
  const timelineTypeMap = React.useMemo(() => {
    const map = new Map();
    (allTimelines || []).forEach((t) => {
      if (t && t.id) map.set(String(t.id), t.type);
    });
    if (timeline && timeline.id) {
      map.set(String(timeline.id), timeline.type);
    }
    return map;
  }, [allTimelines, timeline]);

  const validTimelineIds = React.useMemo(() => {
    const set = new Set();
    (allTimelines || []).forEach((t) => {
      if (t && t.id) set.add(String(t.id));
    });
    if (timeline && timeline.id) {
      set.add(String(timeline.id));
    }
    return set;
  }, [allTimelines, timeline]);

  // Balances up to today from the ledger, when the header shows the whole board
  const ledgerRows = useLedgerRows(filteredEvents === undefined && !selectedEntityId);

  const eventsList = React.useMemo(() => {
    if (filteredEvents !== undefined) {
      return filteredEvents;
    }
    const map = new Map();
    const addIfValid = (e) => {
      if (!e || !e.id) return;
      // References (withdrawal income, outflows of other timelines) are counted in their owner timeline
      if (isReferenceMovement(e)) return;
      if (validTimelineIds.size > 0) {
        const hasValid = (e.timelineId && validTimelineIds.has(String(e.timelineId))) ||
          (e.timelineOriginId && validTimelineIds.has(String(e.timelineOriginId))) ||
          (e.timeline_id && validTimelineIds.has(String(e.timeline_id)));
        const isPocketEvent = Boolean(e.pocketId || e.pocket_id);
        if (!hasValid && !isPocketEvent) return;
      }
      map.set(e.id, e);
    };

    if (events && Array.isArray(events)) {
      events.forEach(addIfValid);
    }
    if (timeline?.events && Array.isArray(timeline.events)) {
      timeline.events.forEach(addIfValid);
    }
    (allTimelines || []).forEach((t) => {
      if (t.events && Array.isArray(t.events)) {
        t.events.forEach(addIfValid);
      }
    });
    return Array.from(map.values());
  }, [filteredEvents, events, timeline?.events, allTimelines, validTimelineIds]);

  const [fetchedPockets, setFetchedPockets] = useState([]);

  React.useEffect(() => {
    if (Array.isArray(pockets) && pockets.length > 0) {
      return;
    }
    const invTl = (allTimelines || []).find((tl) => normalizeTimelineType(tl?.type) === TimelineType.INVESTMENT);
    const tbId = timeboard?.id || timeline?.timeboardId || timeline?.timeboard_id;
    const tlId = invTl?.id;

    if (tlId || tbId) {
      const params = tlId ? { timelineId: tlId } : { timeboardId: tbId };
      api.getPockets(params).then((res) => {
        if (Array.isArray(res)) setFetchedPockets(res);
        else if (res && Array.isArray(res.data)) setFetchedPockets(res.data);
      }).catch((e) => console.error('Failed to fetch pockets in BalanceTimelineHeader:', e));
    }
  }, [pockets, allTimelines, timeboard?.id, timeline?.timeboardId, timeline?.timeboard_id]);

  const effectivePockets = (Array.isArray(pockets) && pockets.length > 0) ? pockets : fetchedPockets;

  const totalPocketsInitial = React.useMemo(
    () => computePocketsInitialTotal({ pockets: effectivePockets, timelines: allTimelines, events: eventsList }),
    [effectivePockets, allTimelines, eventsList]
  );

  const headerColor = paletteTheme.primary;

  // Helper de data de horizonte projetado
  const projectedHorizonLabel = (() => {
    try {
      const baseDate = new Date();
      const targetDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + projectionOffset, 1);
      return format(targetDate, 'MMM yyyy', { locale: dateLocale });
    } catch {
      return format(new Date(), 'MMM yyyy', { locale: dateLocale });
    }
  })();

  const rawComputeStart = computeStartDate || timeboard?.computeFrom || timeboard?.compute_from || timeline?.computeFrom || timeline?.compute_from || timeline?.startDate || timeline?.start_date;
  const computeFromMonth = rawComputeStart
    ? (String(rawComputeStart) === '1900-01' || String(rawComputeStart).startsWith('1900-01') || String(rawComputeStart) === 'all' ? '1900-01' : String(rawComputeStart).substring(0, 7))
    : '1900-01';

  // Past projection limit: the calculation start month (or the first event when all history is computed)
  const pastStartMonth = pastStartMonthOf(computeFromMonth, eventsList, currentMonthStr);
  const maxPastMonths = Math.max(0, differenceInCalendarMonths(parseISO(`${currentMonthStr}-01`), parseISO(`${pastStartMonth}-01`)));

  const targetHorizonMonthStr = (() => {
    try {
      const baseDate = new Date();
      const targetDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + projectionOffset, 1);
      return format(targetDate, 'yyyy-MM');
    } catch {
      return currentMonthStr;
    }
  })();

  // Extrair métricas consolidadas seguras da Stored Procedure ou fallback
  const dto = timeline.balanceHeaderResult || timeline.procedureMetrics;
  const rawMetrics = dto || timeline.metrics || {};

  // Calcular saldo devedor vindo de todas as timelines de empréstimos ATIVAS
  const activeLoanTimelines = (allTimelines || []).filter((t) => {
    const isLoan = isLoanTimelineType(t.type);
    const isActive = t.status === TimelineStatus.ACTIVE || !t.status;
    return isLoan && isActive;
  });
  const hasLoanTimeline = propHasLoanTimeline !== undefined
    ? propHasLoanTimeline
    : activeLoanTimelines.length > 0;
  const hasInvestmentTimeline = propHasInvestmentTimeline !== undefined
    ? propHasInvestmentTimeline
    : (allTimelines || []).some((t) => normalizeTimelineType(t?.type) === TimelineType.INVESTMENT && t.status !== TimelineStatus.INACTIVE && t.isActive !== false);

  if (!timeline) return null;
  // Header frame (title, actions, switches); the body below is only computed and rendered when it is open
  const renderShell = (body) => (
      <HeaderShell
        timeline={timeline}
        bodyTopPadding="10px"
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {personDocuments && (
              <PersonDocumentButtons onOpenHistory={onOpenHistory} onOpenClearance={onOpenClearance} hasOpenDebt={personDocuments.hasOpenDebt} />
            )}
            {headerSwitch}
            <EntityViewSwitch
              selectedEntityId={selectedEntityId}
              isIndividualView={isIndividualView}
              onToggle={onToggleIndividualView}
            />
            {onEdit && (
              <HeaderEditButton onClick={onEdit} />
            )}
          </div>
        }
      >
      {body}
    </HeaderShell>
  );
  // Closed header: nothing of the body is computed (it ran on every render before, even when hidden)
  if (collapsed) return renderShell(null);


  const todayDate = new Date();

  // 1. Initial Value from Income Timeline (Timeline de Entrada)
  const incomeInitialValue = Number(
    incomeTimeline?.initialValue ??
    incomeTimeline?.initial_value ??
    (isWalletTimelineType(timeline?.type) ? (timeline.initialValue ?? timeline.initial_value ?? 0) : 0)
  );

  // 2. Realized totals (REALIZADO até o mês atual) - used in Quadrante 1 (Saldo Líquido Acumulado)
  // This does NOT change with the slider progression (projectionMonthsAhead)
  const balanceTotals = computeBalanceTotals({
    events: eventsList,
    timelineTypeMap,
    computeFromMonth,
    currentMonthStr,
    targetHorizonMonthStr,
    ledgerRows
  });
  const { pendingReceived, pendingSpent, plannedAmortized } = balanceTotals;

  const { finMetrics, isPlannedView, horizonReceived, horizonSpent } = balanceHeaderFigures({
    totals: balanceTotals,
    rawMetrics,
    incomeInitialValue,
    totalPocketsInitial,
    activeLoanTimelines,
    isFutureProjection,
    projectionView
  });
  // The money there is (initial values included): today, or at the horizon with everything entered up to it
  const balanceInitials = { walletInitial: incomeInitialValue, accountInitial: totalPocketsInitial };
  const summaryBalances = isPlannedView ? plannedBalances(balanceTotals, balanceInitials) : settledBalances(balanceTotals, balanceInitials);
  const horizonMonthLabel = format(parseISO(`${targetHorizonMonthStr}-01`), 'MMM/yyyy', { locale: dateLocale });
  // Movements still to be done: the late ones (settled view) or every one up to the horizon (planned view)
  const pending = pendingByPlace(isPlannedView
    ? { events: eventsList, timelineTypeMap, toMonth: targetHorizonMonthStr }
    : { events: eventsList, timelineTypeMap, beforeDay: lateCutoffDay(targetHorizonMonthStr, todayDate) });
  // Back in time the late cards show what was late at the end of the chosen month
  const isPastMonth = !isPlannedView && targetHorizonMonthStr < currentMonthStr;

  return renderShell(
    <>
        {/* Conteúdo Expandido com Métricas e Gráficos */}
        {!collapsed && (
          <div>
            {/* Barra de Controles: Switcher Resumo / Onde está o dinheiro / Gráfico */}
            {(
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: reports ? 'space-between' : 'flex-end', gap: '8px', flexWrap: 'wrap', marginBottom: '2px' }}>
                {reports && (
                  <HeaderViewToggle
                    plain
                    value={viewMode}
                    onChange={setViewMode}
                    color={paletteTheme.primary}
                    options={[
                      { id: HeaderViewMode.SUMMARY, labelKey: 'balanceHeader.summaryView' },
                      { id: HeaderViewMode.REPORTS, labelKey: 'balanceHeader.reportsView' }
                    ]}
                  />
                )}
                {!showReports && (
                <SegmentedSwitch
                  iconOnly
                  ariaLabel={t('balanceHeader.projectionViewLabel')}
                  value={projectionView}
                  onChange={(view) => { setProjectionView(view); setProjectionMonthsAhead(0); }}
                  options={[
                    { id: ProjectionView.PLANNED, labelKey: 'balanceHeader.planned', hintKey: 'balanceHeader.plannedViewHint', icon: Clock, color: paletteTheme.primary },
                    { id: ProjectionView.REALIZED, labelKey: 'balanceHeader.realized', hintKey: 'balanceHeader.realizedViewHint', icon: FilledCheck, color: paletteTheme.primary }
                  ]}
                />
                )}
              </div>
            )}
  
            {showReports ? (typeof reports === 'function' ? reports() : reports) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {/* Net balance and what is still pending */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                  {/* Net balance: the money there is, in the wallet and in the account */}
                  <div style={{ background: 'var(--bg-glass)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {(() => {
                      // In cents, so the color follows the amount shown: red whenever it is below zero
                      const totalVal = Math.round(summaryBalances.total * 100) / 100 || 0;
                      const isPositive = totalVal >= 0;
                      // Solid, dark enough for the white text
                      const netColor = readableShade(isPositive ? TimelineColor.SUCCESS : TimelineColor.EXPENSE);
                      return (
                        <>
                          <div
                            style={{
                              background: netColor,
                              color: 'var(--text-white)',
                              boxShadow: `0 4px 14px color-mix(in srgb, ${netColor} 30%, transparent)`,
                              borderRadius: '12px',
                              padding: '12px 14px',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '6px'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <Wallet size={14} style={{ opacity: 0.9, flexShrink: 0 }} />
                              <span style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px', opacity: 0.92 }}>
                                {t('balanceHeader.accumulatedUntil', { month: horizonMonthLabel })}
                              </span>
                            </div>
                            <div style={{ fontSize: '1.85rem', fontWeight: '900', lineHeight: 1.1, letterSpacing: '-0.025em' }}>
                              {isPositive ? '+' : ''}{formatCurrency(totalVal)}
                            </div>
                          </div>

                          {(hasInvestmentTimeline || summaryBalances.account !== 0) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '0 2px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', alignItems: 'center' }}>
                                <span style={{ color: 'var(--text-dim)' }}>
                                  {t(timeboard?.type === TimeboardType.CONDOFLOW ? 'balanceHeader.walletBalanceCondo' : 'balanceHeader.walletBalance')}
                                </span>
                                <strong style={{ color: summaryBalances.wallet < 0 ? TimelineColor.EXPENSE : incomePalette.primary, fontSize: '0.84rem' }}>{formatCurrency(summaryBalances.wallet)}</strong>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', alignItems: 'center' }}>
                                <span style={{ color: 'var(--text-dim)' }}>{t('balanceHeader.bankBalance')}</span>
                                <strong style={{ color: investmentPalette.primary, fontSize: '0.84rem' }}>{formatCurrency(summaryBalances.account)}</strong>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                  {/* What is still to be done, in the wallet and in the account */}
                  <BalancePendingCard
                    title={isPlannedView ? t('balanceHeader.pendingIncomeUntil', { month: projectedHorizonLabel }) : (isPastMonth ? t('balanceHeader.lateIncomeAt', { month: projectedHorizonLabel }) : t('balanceHeader.lateIncome'))}
                    side={pending.income}
                    walletName={incomeTimeline?.name}
                    walletColor={incomePalette.primary}
                    accountName={investmentTimeline?.name}
                    accountColor={investmentPalette.primary}
                  />
                  <BalancePendingCard
                    title={isPlannedView ? t('balanceHeader.pendingOutflowsUntil', { month: projectedHorizonLabel }) : (isPastMonth ? t('balanceHeader.lateOutflowsAt', { month: projectedHorizonLabel }) : t('balanceHeader.lateOutflows'))}
                    side={pending.outflows}
                    walletName={incomeTimeline?.name}
                    walletColor={incomePalette.primary}
                    accountName={investmentTimeline?.name}
                    accountColor={investmentPalette.primary}
                  />
                </div>

                  {/* Quadrante 3: EMPRÉSTIMOS E FINANCIAMENTOS */}
                  {hasLoanTimeline && (
                    <div style={{ background: 'var(--bg-glass)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {t('balanceHeader.loansAndFinancing')}
                      </div>
                      {(() => {
                        const loanColors = TIMELINE_COLOR_PRESETS;
  
                        const activeLoanTimelines = (allTimelines || []).filter((t) => {
                          const isLoan = isLoanTimelineType(t.type);
                          const isActive = t.status === TimelineStatus.ACTIVE || !t.status;
                          return isLoan && isActive;
                        });
  
                        // Calcular dinamicamente o saldo devedor e o capital amortizado de CADA empréstimo até o horizonte projetado
                        const loanDynamicMetricsMap = new Map();
  
                        activeLoanTimelines.forEach((t) => {
                          const tid = String(t.id);
                          const m = t.metrics || t.loanHeaderResult || t.procedureMetrics || {};
                          const baseRemainingDebt = Number(m.remaining_debt ?? m.remainingDebt ?? m.total_debt ?? m.totalDebt ?? t.totalDebt ?? 0);
                          const baseAmortizedCapital = Number(m.amortized_capital ?? m.amortizedCapital ?? m.paid_capital ?? 0);
                          const baseTotalCost = Number(m.total_loan_cost ?? m.totalLoanCost ?? m.totalCost ?? 0);
  
                          let futureAmortized = 0;
  
                          if (isFutureProjection) {
                            eventsList.forEach((ev) => {
                              if (!ev || !ev.date || ev.isDeleted || isCancelledStatus(ev.status) || ev.status === EventStatus.DELETED) return;
                              const evTid = String(ev.timelineId || ev.timeline_id || ev.timelineOriginId || '');
                              if (evTid !== tid) return;
  
                              const eventMonthStr = ev.date.substring(0, 7);
                              if (eventMonthStr <= currentMonthStr || eventMonthStr > targetHorizonMonthStr) return;
  
                              const isAmort = ev.eventType === EventType.AMORTIZATION ||
                                ev.eventType === 'amortization' ||
                                ev.category === 'amortizacao' ||
                                ev.category === 'amortization' ||
                                ev.category === AmortizationEventCategory.REDUCE_TERM ||
                                ev.category === AmortizationEventCategory.REDUCE_INSTALLMENT ||
                                ev.category === AmortizationStrategy.REDUCE_TERM ||
                                ev.category === AmortizationStrategy.REDUCE_INSTALLMENT;
  
                              const isInstallment = ev.eventType === EventType.LOAN_INSTALLMENT ||
                                ev.eventType === 'loan_installment' ||
                                ev.category === 'parcela_emprestimo' ||
                                ev.category === LoanEventCategory.LOAN_INSTALLMENT ||
                                (Boolean(ev.isSystemLoanEvent) && !isAmort);
  
                              if (isAmort) {
                                futureAmortized += Number(ev.amount || 0);
                              } else if (isInstallment) {
                                const cap = Number(ev.installmentCapital ?? ev.principalAmount ?? ev.principal_amount ?? 0);
                                const amt = Number(ev.installmentAmount !== undefined && ev.installmentAmount !== null ? ev.installmentAmount : (ev.amount || 0));
                                const principal = cap > 0 ? cap : (amt * 0.82);
                                futureAmortized += principal;
                              }
                            });
                          }
  
                          const projectedDebt = Math.max(0, baseRemainingDebt - futureAmortized);
                          const projectedAmortized = baseAmortizedCapital + Math.min(baseRemainingDebt, futureAmortized);
  
                          loanDynamicMetricsMap.set(tid, {
                            remainingDebt: projectedDebt,
                            amortizedCapital: projectedAmortized,
                            totalCost: baseTotalCost,
                            name: t.name,
                            color: t.color
                          });
                        });
  
                        const loanItems = activeLoanTimelines.map((t, idx) => {
                          const m = loanDynamicMetricsMap.get(String(t.id)) || {};
                          const debt = Number(m.remainingDebt ?? 0);
                          const tPalette = getPaletteTheme(t.color, loanColors[idx % loanColors.length]);
                          return {
                            id: t.id,
                            name: t.name,
                            amount: debt,
                            color: tPalette.primary
                          };
                        });
  
                        const totalDebtSum = loanItems.reduce((acc, i) => acc + (i.amount || 0), 0);
                        const itemsWithPct = loanItems.map((i) => ({
                          ...i,
                          percent: totalDebtSum > 0 ? Math.round((i.amount / totalDebtSum) * 100) : 0
                        }));
  
                        const totalAmortizedVal = activeLoanTimelines.reduce((sum, t) => {
                          const m = loanDynamicMetricsMap.get(String(t.id)) || {};
                          return sum + Number(m.amortizedCapital ?? 0);
                        }, 0);
  
                        const totalRemainingDebtVal = totalDebtSum;
  
                        const computedActiveTotalLoanCost = activeLoanTimelines.reduce((sum, t) => {
                          const m = t.metrics || t.loanHeaderResult || t.procedureMetrics || {};
                          const totalCost = Number(m.total_loan_cost ?? m.totalLoanCost ?? m.totalCost ?? 0);
                          if (totalCost > 0) return sum + totalCost;
                          const originalCap = Number(m.original_capital ?? m.originalCapital ?? m.total_debt ?? m.totalDebt ?? t.totalDebt ?? 0);
                          const estInt = Number(m.total_estimated_interest ?? m.totalEstimatedInterest ?? m.future_interest ?? m.futureInterest ?? 0);
                          const estFee = Number(m.total_estimated_fee ?? m.totalEstimatedFee ?? m.future_fee ?? m.futureFee ?? 0);
                          return sum + (originalCap + estInt + estFee);
                        }, 0);
  
                        const totalRealCostVal = activeLoanTimelines.length > 0
                          ? computedActiveTotalLoanCost
                          : Number(finMetrics.totalLoanCost ?? finMetrics.total_loan_cost ?? (totalRemainingDebtVal + totalAmortizedVal));
  
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
                              <PieDonut
                                items={itemsWithPct.filter((i) => i.amount > 0)}
                                empty={totalDebtSum === 0}
                                emptyLabel="0€"
                                centerFontSize="0.64rem"
                                centerColor={paletteTheme.primary}
                              />
  
                              {/* Lista com percentagem de cada financiamento */}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, maxHeight: '90px', overflowY: 'auto' }}>
                                {itemsWithPct.map((item, idx) => (
                                  <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: item.color, flexShrink: 0 }} />
                                      <span style={{ color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {item.name}
                                      </span>
                                    </div>
                                    <span style={{ color: 'var(--text-muted)', fontWeight: '800', marginLeft: '6px' }}>
                                      {item.percent}%
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
  
                            {/* Resumo de Totais */}
                            <div style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '8px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px', alignItems: 'flex-start' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <span style={{ fontSize: '0.66rem', color: 'var(--text-dim)', fontWeight: '600', whiteSpace: 'nowrap' }}>{t('balanceHeader.amortizedCapital')}</span>
                                <strong style={{ color: TimelineColor.SUCCESS, fontSize: '0.84rem', fontWeight: '800' }}>
                                  {formatCurrency(totalAmortizedVal)}
                                </strong>
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                                <span style={{ fontSize: '0.66rem', color: 'var(--text-dim)', fontWeight: '600', whiteSpace: 'nowrap' }}>{t('balanceHeader.debtCapital')}</span>
                                <strong style={{ color: expensePalette.primary, fontSize: '0.84rem', fontWeight: '800' }}>
                                  {formatCurrency(totalRemainingDebtVal)}
                                </strong>
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                                <span style={{ fontSize: '0.66rem', color: 'var(--text-dim)', fontWeight: '600', whiteSpace: 'nowrap' }} title={t('balanceHeader.realCapitalCostTitle')}>{t('balanceHeader.realCapitalCost')}</span>
                                <strong style={{ color: paletteTheme.primary, fontSize: '0.84rem', fontWeight: '800' }}>
                                  {formatCurrency(totalRealCostVal)}
                                </strong>
                              </div>
                            </div>

                            {/* Net worth: the money there is (wallet and bank) minus the capital still owed, at the horizon */}
                            {(() => {
                              const netWorth = Math.round((summaryBalances.total - totalRemainingDebtVal) * 100) / 100 || 0;
                              return (
                                <div title={t('balanceHeader.netWorthHint')} style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                                  <span style={{ color: 'var(--text-dim)', fontWeight: '600' }}>{t('moneySummary.netWorth')}</span>
                                  <strong style={{ color: netWorth >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE, fontSize: '0.9rem', fontWeight: '800' }}>{formatCurrency(netWorth)}</strong>
                                </div>
                              );
                            })()}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                {/* 🔵 LINHA 2: PREVISTOS & PROJEÇÃO */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.05em', color: paletteTheme.primary, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: `linear-gradient(135deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)`, display: 'inline-block' }} />
                      {t(isPastProjection ? 'balanceHeader.pastProjection' : 'balanceHeader.futureProjection')}
                    </span>
                  </div>
  
                  {/* Slider de Horizonte */}
                  <ProjectionHorizonPicker
                    palette={paletteTheme}
                    isPast={isPastProjection}
                    monthsAhead={projectionMonthsAhead}
                    onChange={setProjectionMonthsAhead}
                    maxPastMonths={maxPastMonths}
                    pastStartMonth={pastStartMonth}
                    horizonLabel={projectedHorizonLabel}
                  />

                  {/* Cards Projetados dinâmicos */}
                  {(() => {
                    const netProj = finMetrics.netProjected;
                    const plannedAmort = plannedAmortized;
  
                    return (
                      <div className="hero-meta-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
                        <div className="meta-item" style={{ padding: '8px 12px' }}>
                          <div className="meta-icon-box" style={{ background: `${paletteTheme.primary}1f`, color: paletteTheme.primary }}>
                            <TrendingUp size={16} />
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
                              <span style={{ display: 'flex', flexDirection: 'column' }}>
                                <span className="meta-label" style={{ fontSize: '0.7rem' }}>{t(isPlannedView ? 'balanceHeader.projectedBalance' : 'balanceHeader.realizedBalance')}</span>
                                <span style={{ fontSize: '0.66rem', color: 'var(--text-dim)' }}>{t(isPlannedView ? 'balanceHeader.projectedBalanceHint' : 'balanceHeader.realizedBalanceHint')}</span>
                              </span>
                              <span style={{ color: netProj >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE, fontSize: '0.96rem', fontWeight: '800' }}>
                                {netProj >= 0 ? '+' : ''}{formatCurrency(netProj)}
                              </span>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', marginTop: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                <span style={{ fontSize: '0.69rem', color: 'var(--text-dim)' }}>{t(isPlannedView ? 'balanceHeader.plannedInflows' : 'balanceHeader.realizedInflows')}
                                  {isPlannedView && pendingReceived > 0 && ` (${t('balanceHeader.stillPending', { amount: formatCurrency(pendingReceived) })})`}
                                </span>
                                <span style={{ color: incomePalette.primary, fontSize: '0.78rem', fontWeight: '700' }}>
                                  {horizonReceived > 0 ? '+' : ''}{formatCurrency(horizonReceived)}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                <span style={{ fontSize: '0.69rem', color: 'var(--text-dim)' }}>{t(isPlannedView ? 'balanceHeader.plannedOutflows' : 'balanceHeader.realizedOutflows')}
                                  {isPlannedView && pendingSpent > 0 && ` (${t('balanceHeader.stillPending', { amount: formatCurrency(pendingSpent) })})`}
                                </span>
                                <span style={{ color: expensePalette.primary, fontSize: '0.78rem', fontWeight: '700' }}>
                                  {horizonSpent > 0 ? '-' : ''}{formatCurrency(horizonSpent)}
                                </span>
                              </div>
                              {(isPlannedView && hasLoanTimeline && plannedAmort > 0) && (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                  <span style={{ fontSize: '0.69rem', color: 'var(--text-dim)' }}>{t('balanceHeader.amortizedCapital')}:</span>
                                  <span style={{ color: loanPalette.primary, fontSize: '0.78rem', fontWeight: '700' }}>
                                    +{formatCurrency(plannedAmort)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>
        )}
    </>
  );
}
