import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Layers,
  Settings,
  PiggyBank
} from 'lucide-react';
import { format } from 'date-fns';
import { formatCurrency } from '../../utils/formatCurrency';
import { EventStatus, EventType, isCancelledStatus, isPositiveStatus, TimelineColor, MovementKind } from '../../enums/index.js';
import { TIMELINE_COLOR_PRESETS, getPaletteTheme } from '../../../shared/config/colorPalettes.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import HeaderTitleBlock from '../ui/HeaderTitleBlock.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';
import { DonutChart } from '../ui/DonutChart.jsx';
import BarChart7Months from '../ui/BarChart7Months.jsx';
import IncomeEvolutionChart from '../IncomeEvolutionChart.jsx';
import { computeMonthDiff } from '../../utils/timelineCharts.js';
import { pocketHasTarget } from '../../utils/pocketUtils.js';
import { classifyMovement, isActiveMovement } from '../../../shared/finance/movements.js';
import { accountInitialValue, computeSpaceBalances, savingsEffect, GENERAL_SPACE_KEY } from '../../../shared/finance/savingsSpaces.js';

import EntityViewSwitch from '../ui/EntityViewSwitch.jsx';
import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import { useLedgerRows } from '../../context/LedgerContext.jsx';
import { ledgerSpaces } from '../../../shared/finance/ledgerTotals.js';

export default function InvestmentTimelineHeader({
  timeline,
  timeboard = null,
  computeStartDate = null,
  allTimelines = [],
  events = [],
  allEvents = [],
  filteredEvents,
  selectedCategoryFilter,
  selectedPocketId,
  pockets: propPockets = [],
  onOpenCreatePocket = null,
  onEdit,
  onDelete,
  onAddEvent,
  onReset,
  activeViewMode = 'summary',
  setActiveViewMode,
  selectedEntityId,
  isIndividualView,
  onToggleIndividualView
}) {
  const { t, dateLocale } = useTranslation();
  const [collapsed, setIsCollapsed] = useHeaderCollapsed();
  const [chartMode, setChartMode] = useState('realized');

  const paletteTheme = useMemo(() => {
    return getPaletteTheme(timeline?.color, TimelineColor.INVESTMENT);
  }, [timeline?.color]);
  const headerColor = paletteTheme.primary;

  const isPocketFiltered = Boolean(
    selectedPocketId ||
    (selectedCategoryFilter &&
      selectedCategoryFilter !== EventStatus.ALL &&
      selectedCategoryFilter !== 'all' &&
      selectedCategoryFilter !== 'Todos')
  );
  const activePocketId = selectedPocketId || (isPocketFiltered ? selectedCategoryFilter : null);

  const allPockets = (propPockets && propPockets.length > 0) ? propPockets : (timeline.pockets || []);
  const pockets = isPocketFiltered
    ? allPockets.filter((p) => p.id === activePocketId)
    : allPockets;

  // The ledger has no entities: with one picked, or a single pocket, the balances come from the listed movements
  const ledgerRows = useLedgerRows(!isPocketFiltered && filteredEvents === undefined && !selectedEntityId);

  if (!timeline) return null;

  const metrics = timeline.metrics || {};
  const dto = !isPocketFiltered
    ? (timeline.investmentHeaderResult || timeline.procedureMetrics || metrics.investmentHeaderResult)
    : null;

  const isFiltered = isPocketFiltered || (filteredEvents !== undefined);
  const eventsList = (isFiltered && filteredEvents)
    ? filteredEvents
    : (events && events.length > 0 ? events : (timeline.events || []));
  const currentMonthStr = new Date().toISOString().substring(0, 7);

  // 1. POUPANÇA POR COFRINHOS
  const pocketColors = paletteTheme.colors && paletteTheme.colors.length > 1 ? paletteTheme.colors : TIMELINE_COLOR_PRESETS;

  // Balance of each space (shared engine): initial value + effective movements (external ones included)
  // The account's own opening balance belongs to the General space: it is left out when one pocket is selected
  const generalInitial = !isPocketFiltered || activePocketId === GENERAL_SPACE_KEY ? accountInitialValue(timeline) : 0;
  const pocketBalances = ledgerRows ? ledgerSpaces(ledgerRows, { pockets, generalInitial }) : computeSpaceBalances({ events: eventsList, pockets, side: 'realized', generalInitial });
  let totalPocketsAccumulated = 0;
  // A closed pocket leaves the list once its closing date has passed (its months still count in the totals),
  // unless it is the pocket picked in the sidebar filter
  const todayDateStr = format(new Date(), 'yyyy-MM-dd');
  const isPocketClosed = (pocket) => {
    const closedAt = String(pocket.date_closed || pocket.dateClosed || '').substring(0, 10);
    return Boolean(closedAt) && closedAt <= todayDateStr;
  };
  const rawPocketList = pockets.flatMap((pocket, idx) => {
    if (!isPocketFiltered && isPocketClosed(pocket)) return [];
    const accumulated = pocketBalances.get(String(pocket.id)) || 0;
    totalPocketsAccumulated += accumulated;

    return [{
      id: pocket.id,
      name: pocket.name,
      amount: accumulated,
      hasTarget: pocketHasTarget(pocket),
      targetValue: Number(pocket.target_value ?? pocket.targetValue ?? 0),
      color: pocket.color || pocketColors[idx % pocketColors.length]
    }];
  });

  // The account's General space (movements without a pocket) is part of the total: Account = General + pockets
  const generalBalance = pocketBalances.get(GENERAL_SPACE_KEY) || 0;
  if (Math.abs(generalBalance) >= 0.01) {
    totalPocketsAccumulated += generalBalance;
    rawPocketList.unshift({
      id: GENERAL_SPACE_KEY,
      name: t('account.general'),
      amount: generalBalance,
      hasTarget: false,
      color: pocketColors[pockets.length % pocketColors.length]
    });
  }

  const pocketList = rawPocketList
    .map((item) => ({
      ...item,
      // A pocket with a target shows how much of it is reached; the other spaces their share of the account
      percent: item.hasTarget && item.targetValue > 0
        ? Math.round((item.amount / item.targetValue) * 100)
        : (totalPocketsAccumulated > 0 ? Math.round((item.amount / totalPocketsAccumulated) * 100) : 0)
    }))
    .sort((a, b) => b.amount - a.amount);

  // 2. COMPROMETIMENTO ANUAL — Aportes projetados nos próximos 12 meses vs Renda Anual
  const startDateObj = new Date();
  const startYear = startDateObj.getFullYear();
  const startMonth = startDateObj.getMonth();
  const startMonthKey = `${startYear}-${String(startMonth + 1).padStart(2, '0')}`;

  const endTotalMonths = startMonth + 12;
  const endYear = startYear + Math.floor(endTotalMonths / 12);
  const endMonthNum = endTotalMonths % 12;
  const endMonthKey = `${endYear}-${String(endMonthNum + 1).padStart(2, '0')}`;

  let annualTotalInvested = 0;
  let annualRegularInvested = 0;
  let annualExternalInvested = 0;
  let annualPlannedExpenses = 0;
  let currentMonthRegularInvested = 0;
  let currentMonthExternalInvested = 0;
  let annualTotalIncome = 0;

  const incomeEventsSource = (allEvents && allEvents.length > 0)
    ? allEvents
    : (isFiltered ? (events && events.length > 0 ? events : (timeline.events || [])) : eventsList);

  // Money coming into the available money in the next 12 months: income + withdrawals (references never count)
  incomeEventsSource.forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    const evMonthKey = ev.date.substring(0, 7);
    if (evMonthKey < startMonthKey || evMonthKey >= endMonthKey) return;
    const movement = classifyMovement(ev);
    if (movement.isReference) return;
    if (movement.kind === MovementKind.INCOME || movement.kind === MovementKind.WITHDRAWAL) {
      annualTotalIncome += movement.amount;
    }
  });

  const fullEventsSource = events && events.length > 0 ? events : (timeline.events || []);

  const investmentEventsForAnnual = isPocketFiltered
    ? fullEventsSource.filter((ev) => ev && (ev.pocketId === activePocketId || ev.pocket_id === activePocketId))
    : fullEventsSource;

  investmentEventsForAnnual.forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    const movement = classifyMovement(ev);
    const effect = savingsEffect(movement);
    if (!effect) return;
    const evMonthKey = ev.date.substring(0, 7);
    const isInNext12Months = evMonthKey >= startMonthKey && evMonthKey < endMonthKey;
    // Account expenses are not contributions: they are shown apart (they still lower the account balance)
    if (movement.kind === MovementKind.SAVINGS_EXPENSE) {
      if (isInNext12Months) annualPlannedExpenses += Math.abs(effect);
      return;
    }
    if (ev.date.startsWith(currentMonthStr)) {
      if (movement.isExternal) currentMonthExternalInvested += effect;
      else currentMonthRegularInvested += effect;
    }
    if (isInNext12Months) {
      if (movement.isExternal) annualExternalInvested += effect;
      else annualRegularInvested += effect;
    }
  });

  annualTotalInvested = annualRegularInvested + annualExternalInvested;

  if (annualTotalIncome === 0) {
    const monthlyFallback = timeline.monthlySalary || timeline.monthlyBudget || timeline.monthlyIncome || 0;
    annualTotalIncome = monthlyFallback * 12;
  }

  // Only regular deposits commit the income: external deposits (money coming from outside) do not
  const annualCommitmentPercent = annualTotalIncome > 0
    ? Math.min(100, Math.round((Math.max(0, annualRegularInvested) / annualTotalIncome) * 100))
    : 0;

  // 3. ATUAL: TOTAL RECEBIDO / APORTADO (INCLUINDO APORTE INICIAL & DEPÓSITOS EXTERNOS) & TARGET
  let totalInstallmentsReceived = 0;
  let totalReceivedCount = 0;
  let highestTargetVersion = -1;
  let customTarget = 0;

  eventsList.forEach((ev) => {
    if (!ev || !ev.date || ev.isNotComputed || ev.isDeleted || isCancelledStatus(ev.status)) return;
    const isInvestment =
      ev.eventType === EventType.INVESTMENT ||
      ev.eventType === EventType.WITHDRAWAL ||
      ev.isInvestment ||
      ev.isWithdrawal ||
      Boolean(ev.pocketId || ev.pocket_id);
    if (isInvestment) {
      // Only effective movements count as contributed (external deposits included)
      const movement = classifyMovement(ev);
      if (movement.isEffective && savingsEffect(movement)) {
        totalInstallmentsReceived += savingsEffect(movement);
        totalReceivedCount += 1;
      }
      const evVer = Number(ev.version !== undefined ? ev.version : (ev.eventVersion !== undefined ? ev.eventVersion : (ev.event_version || 0)));
      if (Number(ev.targetAmount || 0) > 0 && evVer >= highestTargetVersion) {
        highestTargetVersion = evVer;
        customTarget = Number(ev.targetAmount);
      }
    }
  });

  const selectedPocket = isPocketFiltered ? allPockets.find((p) => p.id === activePocketId) : null;

  let pocketsInitialSum = 0;
  let pocketsTargetSum = 0;
  allPockets.forEach((p) => {
    pocketsInitialSum += Number(p.initial_value ?? p.initialValue ?? 0);
    if (pocketHasTarget(p)) pocketsTargetSum += Number(p.target_value ?? p.targetValue ?? 0);
  });

  const initialValueAmount = isPocketFiltered
    ? Number(selectedPocket?.initial_value ?? selectedPocket?.initialValue ?? generalInitial)
    : pocketsInitialSum + generalInitial;

  const totalReceived = initialValueAmount + totalInstallmentsReceived;

  // A selected pocket without target shows only what was saved (no target donut)
  const showTarget = !isPocketFiltered || pocketHasTarget(selectedPocket);
  const targetAmount = isPocketFiltered
    ? (showTarget ? Number(selectedPocket?.target_value ?? selectedPocket?.targetValue ?? 0) : 0)
    : (customTarget > 0
        ? customTarget
        : (pocketsTargetSum > 0
            ? pocketsTargetSum
            : Number(timeline.targetAmount || timeline.target || metrics?.targetAmount || metrics?.target || dto?.target || dto?.annual_target || 0)));

  // Without any target (no pocket with target and no timeline target) the quadrant shows only what was saved
  const hasAnyTarget = showTarget && targetAmount > 0;

  const targetPercent = targetAmount > 0
    ? Math.min(100, Math.round((totalReceived / targetAmount) * 100))
    : 0;

  return (
    <HeaderShell
      timeline={timeline}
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
          <EntityViewSwitch
            selectedEntityId={selectedEntityId}
            isIndividualView={isIndividualView}
            onToggle={onToggleIndividualView}
          />
          {onOpenCreatePocket && (
            <button
              type="button"
              onClick={() => onOpenCreatePocket()}
              title={t('pocket.addPocket')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: `linear-gradient(135deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)`,
                border: 'none',
                color: TimelineColor.WHITE,
                cursor: 'pointer',
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '0.78rem',
                fontWeight: '700',
                boxShadow: `0 2px 8px ${paletteTheme.primary}40`,
                transition: 'transform 0.15s ease, box-shadow 0.15s ease'
              }}
            >
              <PiggyBank size={14} />
              <span>{t('pocket.addPocket')}</span>
            </button>
          )}
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              title={t('common.edit')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: 'var(--primary-glow)',
                border: '1px solid var(--border-glass-glow)',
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
          )}
        </div>
      }
    >
      {/* Conteúdo Expandido */}
      {!collapsed && (
        <div style={{ paddingTop: '14px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Alternador de Modo de Visão */}
          {setActiveViewMode && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <div
                style={{
                  display: 'inline-flex',
                  background: 'var(--bg-app)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '8px',
                  padding: '3px',
                  gap: '3px',
                  height: '32px',
                  alignItems: 'center'
                }}
              >
                <button
                  type="button"
                  onClick={() => setActiveViewMode('summary')}
                  className={`btn-view-toggle ${activeViewMode === 'summary' ? 'active' : ''}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '0.74rem',
                    fontWeight: activeViewMode === 'summary' ? '800' : '600',
                    cursor: 'pointer',
                    background: activeViewMode === 'summary' ? `${paletteTheme.primary}2e` : 'transparent',
                    color: activeViewMode === 'summary' ? paletteTheme.primary : 'var(--text-muted)'
                  }}
                >
                  <Layers size={13} />
                  <span>{t('investmentHeader.summaryView')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveViewMode('graph')}
                  className={`btn-view-toggle ${activeViewMode === 'graph' ? 'active' : ''}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    border: 'none',
                    fontSize: '0.74rem',
                    fontWeight: activeViewMode === 'graph' ? '800' : '600',
                    cursor: 'pointer',
                    background: activeViewMode === 'graph' ? `${paletteTheme.primary}2e` : 'transparent',
                    color: activeViewMode === 'graph' ? paletteTheme.primary : 'var(--text-muted)'
                  }}
                >
                  <Sparkles size={13} />
                  <span>{t('investmentHeader.evolutionView')}</span>
                </button>
              </div>
            </div>
          )}

          {activeViewMode === 'graph' ? (
            <IncomeEvolutionChart
              timeline={timeline}
              allTimelines={allTimelines}
              events={eventsList}
              computeStartDate={computeStartDate}
            />
          ) : (
            <>
              {/* Grid Principal 2x2 */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
                {/* Quadrante 1: POUPANÇA POR COFRINHOS (Linhas de Progresso por Cofrinho) */}
                <div style={{ background: 'var(--bg-glass)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {t('investmentHeader.categoriesTitle')}
                  </div>
                  {(() => {
                    if (!pocketList || pocketList.length === 0) {
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '4px', padding: '6px 0' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                            {t('investmentHeader.noPockets')}
                          </span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', lineHeight: 1.3 }}>
                            {t('investmentHeader.noPocketsHint')}
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          marginTop: '2px',
                          maxHeight: '120px',
                          overflowY: 'auto',
                          paddingRight: pocketList.length > 3 ? '4px' : '0'
                        }}
                      >
                        {pocketList.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px'
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                fontSize: '0.76rem'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                <span
                                  style={{
                                    width: '8px',
                                    height: '8px',
                                    borderRadius: '50%',
                                    background: item.color,
                                    flexShrink: 0
                                  }}
                                />
                                <span
                                  style={{
                                    color: 'var(--text-main)',
                                    fontWeight: '600',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis'
                                  }}
                                  title={item.name}
                                >
                                  {item.name}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                                <span style={{ color: 'var(--text-dim)', fontSize: '0.72rem' }}>
                                  {formatCurrency(item.amount)}
                                </span>
                                <span
                                  style={{
                                    color: 'var(--text-main)',
                                    fontWeight: '700',
                                    fontSize: '0.76rem'
                                  }}
                                >
                                  {item.hasTarget ? `${item.percent}%` : null}
                                </span>
                              </div>
                            </div>

                            {/* Goal progress bar only for pockets with a target */}
                            {item.hasTarget && (
                              <div
                                style={{
                                  width: '100%',
                                  height: '6px',
                                  background: 'var(--border-glass)',
                                  borderRadius: '9999px',
                                  overflow: 'hidden'
                                }}
                              >
                                <div
                                  style={{
                                    width: `${Math.min(100, Math.max(0, item.percent))}%`,
                                    height: '100%',
                                    background: item.color,
                                    borderRadius: '9999px',
                                    transition: 'width 0.4s cubic-bezier(0.4, 0, 0.2, 1)'
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Quadrante 2: COMPROMETIMENTO ANUAL (Aportes vs Renda — Donut Chart) */}
                <div style={{ background: 'var(--bg-glass)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {t('investmentHeader.annualProjectionTitle')}
                  </div>
                  {(() => {
                    if (annualTotalInvested === 0 && annualTotalIncome === 0) {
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
                              {t('investmentHeader.noInvestments')}
                            </span>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', lineHeight: 1.3 }}>
                              {t('investmentHeader.noInvestmentsHint')}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    const sliceColor = annualCommitmentPercent > 60 ? TimelineColor.WARNING : paletteTheme.primary;

                    return (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
                        <DonutChart
                          percent={annualCommitmentPercent}
                          sliceColor={sliceColor}
                          remainingColor="var(--border-glass)"
                          title={`${t('investmentHeader.annualProjectionTitle')}: ${annualCommitmentPercent}%`}
                          label={`${annualCommitmentPercent}%`}
                        />

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: '600' }}>
                            {t('investmentHeader.projectionNext12Months')}
                          </div>
                          <div style={{ fontSize: '0.94rem', fontWeight: '800', color: 'var(--text-main)' }}>
                            {formatCurrency(annualRegularInvested)}
                          </div>
                          {annualExternalInvested !== 0 && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {t('investmentHeader.externalDepositsLabel', { amount: formatCurrency(annualExternalInvested) })}
                            </div>
                          )}
                          {annualPlannedExpenses > 0 && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {t('investmentHeader.plannedExpensesLabel', { amount: formatCurrency(annualPlannedExpenses) })}
                            </div>
                          )}
                          {annualTotalIncome > 0 ? (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {t('investmentHeader.annualTarget', { amount: formatCurrency(annualTotalIncome) })}
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              {t('investmentHeader.projectionNext12Months')}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Quadrante 3: ATUAL (Valor Inicial, Total Aportado & Target) */}
                <div style={{ background: 'var(--bg-glass)', padding: '14px', borderRadius: '10px', border: '1px solid var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {t('investmentHeader.currentTitle')}
                  </div>
                  {!hasAnyTarget && (
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-main)', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                      <span style={{ color: 'var(--text-muted)' }}>{t('investmentHeader.receivedTotalLabel')}</span>
                      <strong style={{ color: TimelineColor.SUCCESS, fontSize: '0.86rem' }}>{formatCurrency(totalReceived)}</strong>
                    </div>
                  )}
                  {hasAnyTarget && (() => {
                    const targetReachedLabel = t('investmentHeader.targetReached', { percent: targetPercent });
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
                        <DonutChart
                          percent={targetPercent}
                          sliceColor={paletteTheme.primary}
                          remainingColor={`${paletteTheme.primary}33`}
                          title={targetReachedLabel}
                          label={`${targetPercent}%`}
                        />

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-main)', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ color: 'var(--text-muted)' }}>{t('investmentHeader.receivedTotalLabel')}</span>
                            <strong style={{ color: TimelineColor.SUCCESS, fontSize: '0.86rem' }}>{formatCurrency(totalReceived)}</strong>
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-main)', fontWeight: '600', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ color: 'var(--text-muted)' }}>{t('investmentHeader.targetLabel')}</span>
                            <strong style={{ color: paletteTheme.primary, fontSize: '0.86rem' }}>{formatCurrency(targetAmount)}</strong>
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)', marginTop: '2px' }}>
                            {targetReachedLabel}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Rodapé com Comparações, Projeção Anual & Gráfico de Colunas dos últimos 6 meses + mês atual */}
              {(() => {
                const timeboardComputeStart = timeboard?.computeFrom || timeboard?.compute_from;
                const ownComputeStart = timeline?.computeStartDate || timeline?.compute_start_date || timeline?.computeFrom || timeline?.compute_from;
                const rawComputeStart = computeStartDate || timeboardComputeStart || ownComputeStart;
                const computeFromMonth = rawComputeStart && String(rawComputeStart) !== '1900-01' && !String(rawComputeStart).startsWith('1900-01') && String(rawComputeStart) !== 'all'
                  ? String(rawComputeStart).substring(0, 7)
                  : null;

                const currentDateObj = new Date();
                const last7Months = [];
                for (let i = 6; i >= 0; i--) {
                  const year = new Date(currentDateObj.getFullYear(), currentDateObj.getMonth() - i, 1).getFullYear();
                  const month = new Date(currentDateObj.getFullYear(), currentDateObj.getMonth() - i, 1).getMonth() + 1;
                  const monthStr = String(month).padStart(2, '0');
                  const key = `${year}-${monthStr}`;

                  const d = new Date(year, month - 1, 1);
                  const label = format(d, 'MMM', { locale: dateLocale }).replace('.', '').toUpperCase();
                  const isNotComputed = Boolean(computeFromMonth && key < computeFromMonth);
                  last7Months.push({ key, label, total: 0, isNotComputed });
                }

                eventsList.forEach((ev) => {
                  if (!ev || !ev.date || ev.isNotComputed || ev.isDeleted || isCancelledStatus(ev.status) || ev.status === EventStatus.DELETED) return;
                  const isInvestment =
                    ev.eventType === EventType.INVESTMENT ||
                    ev.eventType === EventType.WITHDRAWAL ||
                    ev.isInvestment ||
                    ev.isWithdrawal ||
                    Boolean(ev.pocketId || ev.pocket_id);
                  if (isInvestment) {
                    const isPaid = isPositiveStatus(ev.status) || Boolean(ev.isCompleted);
                    if (chartMode === 'realized' && !isPaid) return;

                    const evKey = ev.date.substring(0, 7);
                    if (computeFromMonth && evKey < computeFromMonth) return;
                    const foundMonth = last7Months.find((m) => m.key === evKey);
                    if (foundMonth) {
                      foundMonth.total += savingsEffect(classifyMovement(ev));
                    }
                  }
                });

                // Add pocket initial values as contributions in their creation month
                allPockets.forEach((pocket) => {
                  const pInitial = Number(pocket.initial_value ?? pocket.initialValue ?? 0);
                  if (pInitial <= 0) return;
                  const createdRaw = pocket.date_created || pocket.dateCreated || '';
                  if (!createdRaw) return;
                  const createdKey = createdRaw.substring(0, 7);
                  if (computeFromMonth && createdKey < computeFromMonth) return;
                  const foundMonth = last7Months.find((m) => m.key === createdKey);
                  if (foundMonth) {
                    foundMonth.total += pInitial;
                  }
                });

                const { diffPercentStr, isDiffPositive } = computeMonthDiff(last7Months);

                const annualProj = annualRegularInvested + annualExternalInvested;

                return (
                  <BarChart7Months
                    months={last7Months}
                    chartTitle={t('investmentHeader.chartTitle')}
                    monthVsPrevLabel={t('investmentHeader.monthVsPrevMonth')}
                    diffPercentStr={diffPercentStr}
                    isGoodChange={isDiffPositive}
                    goodColor={paletteTheme.primary}
                    sparklesLabel={t('investmentHeader.annualProjectionLabel')}
                    projection={annualProj}
                    sparklesColor={paletteTheme.primary}
                    projectionColor={paletteTheme.primary}
                    currentGradient={`linear-gradient(180deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)`}
                    mutedGradientTop={paletteTheme.primary}
                    mutedGradientBottom={paletteTheme.secondary}
                    currentTextColor={paletteTheme.primary}
                    mode={chartMode}
                    onToggleMode={setChartMode}
                    accentColor={paletteTheme.primary}
                  />
                );
              })()}
            </>
          )}
        </div>
      )}
    </HeaderShell>
  );
}
