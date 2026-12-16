import { accountInitialTotal } from '../../shared/finance/savingsSpaces.js';
import React, { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  BarChart2,
  Calendar,
  Sparkles,
  Clock
} from 'lucide-react';
import { format, parseISO, addMonths } from 'date-fns';
import { formatCurrency } from '../utils/formatCurrency';
import { balanceByMonth } from '../utils/balanceMetrics.js';
import { EventType, TimelineType, isLoanTimelineType, isWalletTimelineType, TimelineColor, isPositiveStatus, MovementKind } from '../enums/index.js';
import { classifyMovement } from '../../shared/finance/movements.js';
import { savingsEffect } from '../../shared/finance/savingsSpaces.js';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { getPaletteTheme } from '../../shared/config/colorPalettes.js';
import { useBoardHorizon } from '../context/BoardHorizonContext.jsx';

export default function IncomeEvolutionChart({
  timeline = {},
  timelines = [],
  allTimelines = [],
  events = [],
  todayStr = format(new Date(), 'yyyy-MM-dd'),
  activeFinancialTab = null,
  computeStartDate = null,
  // Balance: initial values of the wallet and the account, where the accumulated line starts
  initialBalance = 0
}) {
  const { t, dateLocale } = useTranslation();

  // Chart Mode: 'acumulado_real' (Historical Real Received up to Today), 'acumulativo' (Cumulative with Future Projection), 'variante' (Monthly Variation)
  const [chartMode, setChartMode] = useState('variante');

  // Horizon in Years: 1 to 10 years ahead
  const [horizonYears, setHorizonYears] = useState(2);

  // Hover state for interactive tooltips
  const [hoveredData, setHoveredData] = useState(null);

  const activeTimelineList = allTimelines?.length > 0 ? allTimelines : (timelines?.length > 0 ? timelines : []);
  const incomeTimeline = activeTimelineList.find((t) => isWalletTimelineType(t?.type));
  const expenseTimeline = activeTimelineList.find((t) => t?.type === TimelineType.EXPENSE);
  const investmentTimeline = activeTimelineList.find((t) => t?.type === TimelineType.INVESTMENT);

  // Overall Statistics for the active view
  const isBalance = timeline?.type === TimelineType.BALANCE;
  const isExpense = timeline?.type === TimelineType.EXPENSE || timeline?.type === TimelineType.LOAN;
  const isInvestment = timeline?.type === TimelineType.INVESTMENT;
  const isIncome = isWalletTimelineType(timeline?.type);

  const paletteTheme = useMemo(() => {
    const fallback = isExpense ? TimelineColor.EXPENSE : isInvestment ? TimelineColor.INVESTMENT : isBalance ? TimelineColor.CYAN : TimelineColor.INCOME;
    return getPaletteTheme(timeline?.color, fallback);
  }, [timeline?.color, isExpense, isInvestment, isBalance]);

  const incomePalette = useMemo(() => {
    return getPaletteTheme(incomeTimeline?.color, TimelineColor.INCOME);
  }, [incomeTimeline?.color]);

  const expensePalette = useMemo(() => {
    return getPaletteTheme(expenseTimeline?.color, TimelineColor.EXPENSE);
  }, [expenseTimeline?.color]);

  const investmentPalette = useMemo(() => {
    return getPaletteTheme(investmentTimeline?.color, TimelineColor.INVESTMENT);
  }, [investmentTimeline?.color]);

  // ----------------------------------------------------
  // Generate projection dataset across selected mode & horizon
  // ----------------------------------------------------
  const { monthsAhead: loadedMonths, loadAllFuture } = useBoardHorizon();
  const { chartData, isWaitingForFuture } = useMemo(() => {
    let start;
    let isWaiting = false;
    try {
      if (computeStartDate) {
        start = parseISO(computeStartDate.length === 7 ? `${computeStartDate}-01` : computeStartDate);
      } else {
        start = parseISO(timeline?.startDate || (activeFinancialTab === 'emprestimos' ? '2024-05-15' : '2026-01-01'));
      }
      if (isNaN(start.getTime())) start = new Date(2026, 7, 1);
    } catch {
      start = new Date(2026, 7, 1);
    }
    const currentMonthKey = todayStr.substring(0, 7); // '2026-08'

    // For 'acumulado_real', calculate exact number of months from start to current month (no future progression)
    let totalMonths;
    if (chartMode === 'acumulado_real') {
      let todayDate;
      try {
        todayDate = parseISO(todayStr);
      } catch {
        todayDate = new Date(2026, 7, 21);
      }
      const startYear = start.getFullYear();
      const startMonth = start.getMonth();
      const curYear = todayDate.getFullYear();
      const curMonth = todayDate.getMonth();
      totalMonths = Math.max(1, (curYear - startYear) * 12 + (curMonth - startMonth) + 1);
    } else {
      const wantedMonths = Math.max(12, horizonYears * 12);
      // Only months that are loaded, never an incomplete one: the rest shows once it arrives
      const [year, month] = currentMonthKey.split('-').map(Number);
      const loadedTotal = (year - start.getFullYear()) * 12 + (month - 1 - start.getMonth()) + loadedMonths + 1;
      totalMonths = Math.max(1, Math.min(wantedMonths, loadedTotal));
      isWaiting = totalMonths < wantedMonths;
    }

    const data = [];
    let runningTotal = 0;
    if (activeFinancialTab === 'investimentos' || isInvestment) {
      const initialTotal = accountInitialTotal({ account: timeline, pockets: timeline?.pockets });
      if (initialTotal > 0) {
        runningTotal += initialTotal;
      } else {
        const seenInitial = new Set();
        (events || []).forEach((ev) => {
          const isInvestmentEv = ev.eventType === EventType.INVESTMENT || ev.isInvestment === true || Boolean(ev.pocketId || ev.pocket_id);
          if (isInvestmentEv && ev.initialInvestedAmount) {
            const key = ev.pocketId || ev.pocket_id || ev.eventId || ev.seriesId || ev.id;
            if (!seenInitial.has(key)) {
              runningTotal += Number(ev.initialInvestedAmount) || 0;
              seenInitial.add(key);
            }
          }
        });
      }
    }

    // Index existing known events by YYYY-MM
    const eventsByMonth = {};
    (events || []).forEach((ev) => {
      // Loans keep their whole history: what is owed does not depend on the accounting start
      if (ev && ev.date && (!ev.isNotComputed || isLoanTimelineType(timeline?.type))) {
        const key = ev.date.substring(0, 7); // 'YYYY-MM'
        if (!eventsByMonth[key]) eventsByMonth[key] = [];
        eventsByMonth[key].push(ev);
      }
    });

    // Balance: the whole board (wallet and account), as in the totals of its header
    const boardMonths = timeline?.type === TimelineType.BALANCE
      ? balanceByMonth({
        events,
        timelineTypeMap: new Map((allTimelines || []).map((tl) => [String(tl.id), tl.type])),
        months: Array.from({ length: totalMonths }, (_, i) => format(addMonths(start, i), 'yyyy-MM')),
        initial: initialBalance,
        side: chartMode === 'acumulado_real' ? 'realized' : 'projected'
      })
      : null;

    let curDate = start;
    for (let i = 0; i < totalMonths; i++) {
      const monthKey = format(curDate, 'yyyy-MM');
      const labelShort = format(curDate, 'MMM yy', { locale: dateLocale });
      const isPast = monthKey < currentMonthKey;
      const isCurrent = monthKey === currentMonthKey;

      let monthIncome = 0;
      let monthExpense = 0;
      let monthInvestment = 0;
      let eventCount = 0;

      if (eventsByMonth[monthKey] && eventsByMonth[monthKey].length > 0) {
        eventsByMonth[monthKey].forEach((ev) => {
          const amt = Number(ev.amount || 0);
          const isReceived = isPositiveStatus(ev.status) || Boolean(ev.isCompleted);

          // Shared financial engine: references (a withdrawal shown as income) never count as income
          const movement = classifyMovement(ev);
          const isLoan = ev.eventType === EventType.AMORTIZATION || ev.eventType === EventType.LOAN_INSTALLMENT || ev.isSystemLoanEvent;
          const isIncomeEv = movement.kind === MovementKind.INCOME && !movement.isReference;
          const savingsDelta = savingsEffect(movement);
          const isInvestmentEv = savingsDelta !== 0;

          const isValid = chartMode === 'acumulado_real' ? isReceived : true;
          if (isValid) {
            if (isIncomeEv) {
              monthIncome += amt;
              if (activeFinancialTab === 'entradas') eventCount++;
            }
            if ((ev.eventType === EventType.EXPENSE || ev.isExpense || isLoan) && !movement.isReference) {
              monthExpense += amt;
              if (activeFinancialTab === 'gastos' || activeFinancialTab === 'emprestimos' || activeFinancialTab === 'jeep' || activeFinancialTab === 'dacia' || activeFinancialTab === 'casa1' || activeFinancialTab === 'casa2') eventCount++;
            }
            if (isInvestmentEv) {
              monthInvestment += savingsDelta;
              if (activeFinancialTab === 'investimentos') eventCount++;
            }
            if (timeline?.type === TimelineType.BALANCE) {
              eventCount++;
            }
          }
        });
      }

      let monthTotal = 0;
      if (isWalletTimelineType(timeline?.type)) {
        monthTotal = monthIncome;
      } else if (timeline?.type === TimelineType.EXPENSE || timeline?.type === TimelineType.LOAN) {
        monthTotal = monthExpense;
      } else if (timeline?.type === TimelineType.INVESTMENT) {
        monthTotal = monthInvestment;
      } else {
        const month = boardMonths?.get(monthKey);
        monthIncome = month?.income ?? monthIncome;
        monthExpense = month?.outflows ?? monthExpense;
        monthTotal = month?.result ?? monthIncome - monthExpense;
      }

      runningTotal = boardMonths?.get(monthKey)?.balance ?? runningTotal + monthTotal;

      data.push({
        index: i,
        dateKey: monthKey,
        label: labelShort,
        monthTotal,
        monthIncome,
        monthExpense,
        monthInvestment,
        runningTotal,
        isPast,
        isCurrent,
        isFuture: !isPast && !isCurrent,
        eventCount
      });

      curDate = addMonths(curDate, 1);
    }

    return { chartData: data, isWaitingForFuture: isWaiting };
  }, [timeline?.startDate, timeline?.type, events, horizonYears, todayStr, chartMode, activeFinancialTab, computeStartDate, dateLocale, loadedMonths, allTimelines, initialBalance]);
  useEffect(() => {
    if (isWaitingForFuture) loadAllFuture();
  }, [isWaitingForFuture, horizonYears, loadAllFuture]);

  const maxCumulative = chartData.length > 0 ? chartData[chartData.length - 1].runningTotal : 0;
  const maxMonthly = Math.max(...chartData.map((d) => Math.abs(d.monthTotal)), 1);
  const nonZeroMonths = chartData.filter((d) => Math.abs(d.monthTotal) > 0);
  const averageMonthly = nonZeroMonths.length > 0
    ? Math.round(nonZeroMonths.reduce((sum, d) => sum + d.monthTotal, 0) / nonZeroMonths.length)
    : 0;

  // Max/Min for Balanço with negative and positive values
  const maxPositiveBalanco = Math.max(0, ...chartData.map((d) => d.monthTotal));
  const minNegativeBalanco = Math.min(0, ...chartData.map((d) => d.monthTotal));
  const balancoSpan = (maxPositiveBalanco - minNegativeBalanco) || 1000;

  // SVG Dimensions & Scales
  const width = 860;
  const height = 240;
  const padding = { top: 25, right: 30, bottom: 40, left: 65 };
  const graphWidth = width - padding.left - padding.right;
  const graphHeight = height - padding.top - padding.bottom;

  // Scaling helpers
  const getX = (idx) => padding.left + (idx / Math.max(1, chartData.length - 1)) * graphWidth;

  const getYCumulative = (val) => {
    if (isBalance) {
      const maxCum = Math.max(1, ...chartData.map((d) => Math.abs(d.runningTotal)));
      return padding.top + graphHeight / 2 - (val / maxCum) * (graphHeight / 2);
    }
    const maxCum = Math.max(1, ...chartData.map((d) => d.runningTotal));
    return padding.top + graphHeight - (val / maxCum) * graphHeight;
  };

  const getZeroY = () => {
    if (isBalance) {
      return padding.top + (maxPositiveBalanco / balancoSpan) * graphHeight;
    }
    return padding.top + graphHeight;
  };

  const getYMonthly = (val) => {
    if (isBalance) {
      return padding.top + ((maxPositiveBalanco - val) / balancoSpan) * graphHeight;
    }
    const maxVal = Math.max(1, ...chartData.map((d) => d.monthTotal));
    return padding.top + graphHeight - (val / maxVal) * graphHeight;
  };

  // Build SVG Path for Cumulative Curve
  const cumulativePath = useMemo(() => {
    if (chartData.length === 0) return '';
    return chartData
      .map((d, i) => {
        const x = getX(i);
        const y = getYCumulative(d.runningTotal);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [chartData, graphWidth, graphHeight, isBalance]);

  const cumulativeAreaPath = useMemo(() => {
    if (!cumulativePath || chartData.length === 0) return '';
    const firstX = getX(0);
    const lastX = getX(chartData.length - 1);
    const zeroY = getZeroY();
    return `${cumulativePath} L ${lastX.toFixed(1)} ${zeroY} L ${firstX.toFixed(1)} ${zeroY} Z`;
  }, [cumulativePath, chartData, graphWidth, graphHeight, isBalance, maxPositiveBalanco, balancoSpan]);

  // Find index of Today in dataset
  const todayIndex = chartData.findIndex((d) => d.isCurrent);
  const todayX = todayIndex >= 0 && chartMode !== 'acumulado_real' ? getX(todayIndex) : null;

  // Active theme color definitions
  const activeColor = paletteTheme.primary;
  
  const handleMouseMove = (e) => {
    if (!chartData || chartData.length === 0) return;
    const svgRect = e.currentTarget.getBoundingClientRect();
    if (!svgRect.width) return;
    const clientX = e.clientX - svgRect.left;
    const svgX = (clientX / svgRect.width) * width;

    if (svgX < padding.left || svgX > width - padding.right) {
      setHoveredData(null);
      return;
    }

    const relRatio = (svgX - padding.left) / graphWidth;
    const rawIdx = relRatio * (chartData.length - 1);
    const closestIdx = Math.min(chartData.length - 1, Math.max(0, Math.round(rawIdx)));
    setHoveredData(chartData[closestIdx]);
  };

  return (
    <div
      style={{
        background: 'var(--border-glass)',
        border: '1px solid var(--border-glass)',
        borderRadius: '16px',
        padding: '18px 20px',
        marginTop: '16px',
        backdropFilter: 'blur(16px)'
      }}
    >
      {/* 🔝 Controls Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
          marginBottom: '16px',
          paddingBottom: '14px',
          borderBottom: '1px solid var(--border-glass)'
        }}
      >
        {/* Left: Mode Switcher (3 Tabs) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div
            style={{
              display: 'inline-flex',
              background: 'var(--bg-app)',
              padding: '3px',
              borderRadius: '8px',
              border: '1px solid var(--border-glass)'
            }}
          >
            <button
              type="button"
              onClick={() => setChartMode('variante')}
              className={`btn btn-sm ${chartMode === 'variante' ? 'btn-primary' : 'btn-ghost'}`}
              style={{
                padding: '4px 12px',
                fontSize: '0.78rem',
                borderRadius: '6px',
                background: chartMode === 'variante' ? `linear-gradient(135deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)` : 'transparent',
                color: chartMode === 'variante' ? 'var(--text-white)' : 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title={t('evolutionChart.monthlyVariation')}
            >
              <BarChart2 size={13} />
              <span>{t('evolutionChart.monthlyVariation')}</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('acumulado_real')}
              className={`btn btn-sm ${chartMode === 'acumulado_real' ? 'btn-primary' : 'btn-ghost'}`}
              style={{
                padding: '4px 12px',
                fontSize: '0.78rem',
                borderRadius: '6px',
                background: chartMode === 'acumulado_real' ? `linear-gradient(135deg, ${incomePalette.primary} 0%, ${incomePalette.secondary} 100%)` : 'transparent',
                color: chartMode === 'acumulado_real' ? 'var(--text-white)' : 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title={t('evolutionChart.historicalReal')}
            >
              <Sparkles size={13} />
              <span>{t('evolutionChart.historicalReal')}</span>
            </button>
            <button
              type="button"
              onClick={() => setChartMode('acumulativo')}
              className={`btn btn-sm ${chartMode === 'acumulativo' ? 'btn-primary' : 'btn-ghost'}`}
              style={{
                padding: '4px 12px',
                fontSize: '0.78rem',
                borderRadius: '6px',
                background: chartMode === 'acumulativo' ? `linear-gradient(135deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)` : 'transparent',
                color: chartMode === 'acumulativo' ? 'var(--text-white)' : 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
              title={t('evolutionChart.cumulativeProjection')}
            >
              <TrendingUp size={13} />
              <span>{t('evolutionChart.cumulativeProjection')}</span>
            </button>
          </div>
        </div>

        {/* Center: Stat Badges */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: '700' }}>
              {isBalance ? t('evolutionChart.avgMonthlyBalance') : isExpense ? t('evolutionChart.avgMonthlyExpense') : isInvestment ? t('evolutionChart.avgMonthlyInvestment') : t('evolutionChart.avgMonthlyIncome')}
            </span>
            <span
              style={{
                fontSize: '0.95rem',
                fontWeight: '800',
                color: isBalance
                  ? (averageMonthly >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE)
                  : activeColor
              }}
            >
              {isBalance && averageMonthly > 0 ? '+' : isExpense && averageMonthly > 0 ? '-' : ''}
              {formatCurrency(averageMonthly)}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', borderLeft: '1px solid var(--border-glass)', paddingLeft: '12px' }}>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-dim)', textTransform: 'uppercase', fontWeight: '700' }}>
              {chartMode === 'variante' ? t('evolutionChart.monthlyPeak') : t('evolutionChart.totalInPeriod')}
            </span>
            <span
              style={{
                fontSize: '0.95rem',
                fontWeight: '800',
                color: chartMode === 'variante' ? TimelineColor.WARNING : activeColor
              }}
            >
              {chartMode === 'variante' ? formatCurrency(maxMonthly) : formatCurrency(maxCumulative)}
            </span>
          </div>
        </div>

        {/* Right: Contextual Horizon Controller */}
        {chartMode === 'acumulado_real' ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              background: 'var(--success-glow)',
              padding: '6px 14px',
              borderRadius: '8px',
              border: '1px solid var(--success-glow)'
            }}
          >
            <Calendar size={14} style={{ color: TimelineColor.SUCCESS }} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '0.68rem', fontWeight: '700', color: TimelineColor.SUCCESS, textTransform: 'uppercase' }}>
                {t('evolutionChart.realizedHistory')}
              </span>
              <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--text-main)' }}>
                {chartData.length > 0 ? `${chartData[0].label} — ${chartData[chartData.length - 1].label}` : ''} ({chartData.length} {t('evolutionChart.months')})
              </span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', background: 'var(--bg-card)', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
            <Clock size={14} style={{ color: 'var(--primary-light)' }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                  {t('evolutionChart.horizon')}
                </span>
                <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--primary-light)' }}>
                  {horizonYears} {horizonYears === 1 ? t('evolutionChart.year') : t('evolutionChart.years')} ({chartData.length}m)
                </span>
              </div>
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                value={horizonYears}
                onChange={(e) => setHorizonYears(Number(e.target.value))}
                style={{
                  width: '120px',
                  accentColor: 'var(--primary-light)',
                  cursor: 'pointer',
                  height: '4px'
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 📊 Interactive SVG Chart Area */}
      <div style={{ width: '100%', position: 'relative', overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', height: 'auto', minWidth: '600px', display: 'block', cursor: 'crosshair' }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoveredData(null)}
        >
          <defs>
            {/* Custom Bar Gradient for current timeline */}
            <linearGradient id="customBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={paletteTheme.primary} stopOpacity="0.9" />
              <stop offset="100%" stopColor={paletteTheme.secondary} stopOpacity="0.45" />
            </linearGradient>

            {/* Custom Area Gradient for current timeline */}
            <linearGradient id="customAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={paletteTheme.primary} stopOpacity="0.4" />
              <stop offset="100%" stopColor={paletteTheme.primary} stopOpacity="0.02" />
            </linearGradient>

            {/* Origin Income Bar Gradient */}
            <linearGradient id="incomeBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={incomePalette.primary} stopOpacity="0.9" />
              <stop offset="100%" stopColor={incomePalette.secondary} stopOpacity="0.45" />
            </linearGradient>

            {/* Origin Expense Bar Gradient */}
            <linearGradient id="expenseBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={expensePalette.primary} stopOpacity="0.9" />
              <stop offset="100%" stopColor={expensePalette.secondary} stopOpacity="0.45" />
            </linearGradient>

            {/* Origin Investment Bar Gradient */}
            <linearGradient id="investmentBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={investmentPalette.primary} stopOpacity="0.9" />
              <stop offset="100%" stopColor={investmentPalette.secondary} stopOpacity="0.45" />
            </linearGradient>

            {/* Amber Gradient for Peaks */}
            <linearGradient id="amberBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={TimelineColor.WARNING} stopOpacity="0.95" />
              <stop offset="100%" stopColor={TimelineColor.AMBER} stopOpacity="0.45" />
            </linearGradient>
          </defs>

          {/* Grid Background Lines (Horizontal) */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = padding.top + ratio * graphHeight;
            return (
              <line
                key={`grid-h-${ratio}`}
                x1={padding.left}
                y1={y}
                x2={padding.left + graphWidth}
                y2={y}
                stroke="var(--border-glass)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* Zero Baseline for Balance Mode */}
          {isBalance && (
            <line
              x1={padding.left}
              y1={getZeroY()}
              x2={padding.left + graphWidth}
              y2={getZeroY()}
              stroke="var(--border-glass)"
              strokeWidth="1.5"
            />
          )}

          {/* Vertical Guides for Years */}
          {chartData.map((d, i) => {
            if (i % 12 !== 0 && i !== 0) return null;
            const x = getX(i);
            return (
              <line
                key={`grid-v-${d.dateKey}`}
                x1={x}
                y1={padding.top}
                x2={x}
                y2={padding.top + graphHeight}
                stroke="var(--border-glass)"
                strokeWidth="1"
                strokeDasharray="2 4"
              />
            );
          })}

          {/* Y Axis Reference Labels */}
          {isBalance ? (
            [-1, -0.5, 0, 0.5, 1].map((step) => {
              const val = step > 0 ? (step * maxPositiveBalanco) : (Math.abs(step) * minNegativeBalanco);
              const y = getYMonthly(val);
              return (
                <g key={`y-axis-${step}`} pointerEvents="none">
                  <line
                    x1={padding.left}
                    y1={y}
                    x2={padding.left + graphWidth}
                    y2={y}
                    stroke={step === 0 ? 'var(--border-glass)' : 'var(--border-glass)'}
                    strokeWidth={step === 0 ? '1.5' : '1'}
                    strokeDasharray={step === 0 ? '' : '3 3'}
                  />
                  <text
                    x={padding.left - 10}
                    y={y + 4}
                    fill={step === 0 ? 'var(--text-main)' : 'var(--text-dim)'}
                    fontSize="10"
                    fontWeight={step === 0 ? '700' : '500'}
                    textAnchor="end"
                    fontFamily="inherit"
                  >
                    {step === 0 ? '0 €' : `${val >= 0 ? '+' : ''}${Math.round(val / 1000)}k €`}
                  </text>
                </g>
              );
            })
          ) : (
            [0, 0.33, 0.66, 1].map((ratio) => {
              const y = padding.top + graphHeight - ratio * graphHeight;
              const maxRef = chartMode === 'variante' ? maxMonthly : maxCumulative;
              const labelVal = ratio * maxRef;
              return (
                <g key={`y-axis-${ratio}`} pointerEvents="none">
                  <line
                    x1={padding.left}
                    y1={y}
                    x2={padding.left + graphWidth}
                    y2={y}
                    stroke={ratio === 0 ? 'var(--border-glass)' : 'var(--border-glass)'}
                    strokeDasharray="4 4"
                  />
                  <text
                    x={padding.left - 10}
                    y={y + 4}
                    fill="var(--text-dim)"
                    fontSize="10"
                    textAnchor="end"
                    fontFamily="inherit"
                  >
                    {labelVal >= 1000 ? `${Math.round(labelVal / 1000)}k €` : `${Math.round(labelVal)} €`}
                  </text>
                </g>
              );
            })
          )}

          {/* Indicator: Today Vertical Line */}
          {todayX !== null && (
            <g pointerEvents="none">
              <line
                x1={todayX}
                y1={padding.top}
                x2={todayX}
                y2={padding.top + graphHeight}
                stroke={TimelineColor.PRIMARY}
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <rect
                x={todayX - 28}
                y={padding.top - 18}
                width="56"
                height="16"
                rx="4"
                fill={TimelineColor.PRIMARY}
              />
              <text
                x={todayX}
                y={padding.top - 6}
                fill="var(--text-white)"
                fontSize="9"
                fontWeight="800"
                textAnchor="middle"
                fontFamily="inherit"
              >
                📍 {t('evolutionChart.today')}
              </text>
            </g>
          )}

          {/* Hovered Guide Line */}
          {hoveredData && (
            <g pointerEvents="none">
              <line
                x1={getX(hoveredData.index)}
                y1={padding.top}
                x2={getX(hoveredData.index)}
                y2={padding.top + graphHeight}
                stroke="var(--border-glass)"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            </g>
          )}

          {/* MODE 1 & 2: Acumulado Real & Projeção Acumulativa (Area and Line) */}
          {(chartMode === 'acumulativo' || chartMode === 'acumulado_real') && (
            <g pointerEvents="none">
              <path d={cumulativeAreaPath} fill="url(#customAreaGrad)" />
              <path
                d={cumulativePath}
                fill="none"
                stroke={activeColor}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* Data Points on Hover / Milestones */}
              {chartData.map((d, i) => {
                const x = getX(i);
                const y = getYCumulative(d.runningTotal);
                const isHovered = hoveredData?.dateKey === d.dateKey;
                const isYearMarker = i % 12 === 0;

                return (
                  <g key={d.dateKey}>
                    {(isHovered || isYearMarker || d.isCurrent) && (
                      <circle
                        cx={x}
                        cy={y}
                        r={isHovered ? 6 : isYearMarker ? 4 : 3}
                        fill={d.isCurrent ? TimelineColor.PRIMARY : activeColor}
                        stroke="var(--bg-app)"
                        strokeWidth="2"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* MODE 3: Variante Mensal (Bar columns) */}
          {chartMode === 'variante' && (
            <g pointerEvents="none">
              {chartData.map((d, i) => {
                const x = getX(i);
                const barWidth = Math.max(3, Math.min(18, (graphWidth / chartData.length) * 0.75));
                const zeroY = getZeroY();
                const isHovered = hoveredData?.dateKey === d.dateKey;

                let barY = zeroY;
                let barHeight = 0;
                let barFill = 'url(#customBarGrad)';

                if (isBalance) {
                  if (d.monthTotal >= 0) {
                    const topY = getYMonthly(d.monthTotal);
                    barY = topY;
                    barHeight = Math.max(2, zeroY - topY);
                    barFill = 'url(#incomeBarGrad)'; // Cor da timeline de Entrada de origem
                  } else {
                    const bottomY = getYMonthly(d.monthTotal);
                    barY = zeroY;
                    barHeight = Math.max(2, bottomY - zeroY);
                    barFill = 'url(#expenseBarGrad)'; // Cor da timeline de Gastos de origem
                  }
                } else {
                  const topY = getYMonthly(d.monthTotal);
                  barY = topY;
                  barHeight = Math.max(2, padding.top + graphHeight - topY);
                  barFill = 'url(#customBarGrad)'; // Cor da paleta da própria timeline
                }

                return (
                  <g key={d.dateKey}>
                    {Math.abs(d.monthTotal) > 0 ? (
                      <rect
                        x={x - barWidth / 2}
                        y={barY}
                        width={barWidth}
                        height={barHeight}
                        rx={barWidth > 6 ? 3 : 1}
                        fill={barFill}
                        opacity={isHovered ? 1 : d.isPast ? 0.95 : 0.8}
                        stroke={isHovered ? 'var(--text-white)' : 'transparent'}
                        strokeWidth="1.5"
                      />
                    ) : (
                      <circle
                        cx={x}
                        cy={zeroY}
                        r={isHovered ? 3 : 1.5}
                        fill="var(--text-dim)"
                      />
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* X Axis Labels (Years & Key Months) */}
          {chartData.map((d, i) => {
            const step = chartMode === 'acumulado_real' ? 6 : 12;
            const isMarker = i % step === 0;
            if (!isMarker && i !== chartData.length - 1) return null;
            const x = getX(i);
            const y = padding.top + graphHeight + 18;

            return (
              <text
                key={`lbl-${d.dateKey}`}
                x={x}
                y={y}
                fill="var(--text-muted)"
                fontSize="10"
                fontWeight="700"
                textAnchor="middle"
                fontFamily="inherit"
                pointerEvents="none"
              >
                {d.label}
              </text>
            );
          })}
        </svg>

        {/* 💬 Dynamic Tooltip Card on Hover */}
        {hoveredData && (
          <div
            style={{
              position: 'absolute',
              top: '10px',
              right: '20px',
              background: 'var(--bg-card)',
              backdropFilter: 'blur(12px)',
              border: '1px solid var(--border-glass)',
              borderRadius: '10px',
              padding: '10px 14px',
              boxShadow: 'var(--shadow-glow)',
              minWidth: '220px',
              pointerEvents: 'none',
              zIndex: 10
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--primary-light)', textTransform: 'uppercase' }}>
                🗓️ {hoveredData.dateKey} ({hoveredData.label})
              </span>
              <span
                style={{
                  fontSize: '0.65rem',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  background: chartMode === 'acumulado_real' ? 'var(--success-glow)' : hoveredData.isPast ? 'var(--success-glow)' : hoveredData.isCurrent ? 'var(--primary-glow)' : 'var(--bg-glass)',
                  color: chartMode === 'acumulado_real' ? TimelineColor.SUCCESS : hoveredData.isPast ? TimelineColor.SUCCESS : hoveredData.isCurrent ? 'var(--primary-light)' : 'var(--text-muted)',
                  fontWeight: '700'
                }}
              >
                {chartMode === 'acumulado_real' ? t('evolutionChart.realized') : hoveredData.isPast ? t('evolutionChart.settled') : hoveredData.isCurrent ? t('evolutionChart.currentMonth') : t('evolutionChart.projection')}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                <span style={{ color: 'var(--text-dim)' }}>
                  {isBalance ? t('evolutionChart.netBalance') : isExpense ? t('evolutionChart.totalOutflows') : isInvestment ? t('evolutionChart.totalInvestments') : t('evolutionChart.totalInflows')}
                </span>
                <span
                  style={{
                    fontWeight: '800',
                    color: isBalance
                      ? (hoveredData.monthTotal >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE)
                      : activeColor
                  }}
                >
                  {isBalance && hoveredData.monthTotal > 0 ? '+' : isExpense && hoveredData.monthTotal > 0 ? '-' : ''}
                  {formatCurrency(hoveredData.monthTotal)}
                </span>
              </div>

              {isBalance && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  <span>{t('evolutionChart.inflowsVsOutflows')}</span>
                  <span>
                    <span style={{ color: incomePalette.primary }}>+{formatCurrency(hoveredData.monthIncome)}</span> / <span style={{ color: expensePalette.primary }}>-{formatCurrency(hoveredData.monthExpense)}</span>
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                <span style={{ color: 'var(--text-dim)' }}>{chartMode === 'acumulado_real' ? t('evolutionChart.realizedAccumulated') : t('evolutionChart.totalAccumulated')}</span>
                <span style={{ fontWeight: '800', color: activeColor }}>
                  {formatCurrency(hoveredData.runningTotal)}
                </span>
              </div>

              {hoveredData.eventCount > 0 && (
                <div style={{ marginTop: '2px', fontSize: '0.68rem', color: 'var(--text-dim)', textAlign: 'right', borderTop: '1px solid var(--border-glass)', paddingTop: '4px' }}>
                  {t('evolutionChart.movementsRecorded', { count: hoveredData.eventCount })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
