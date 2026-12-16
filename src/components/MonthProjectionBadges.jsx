import React, { useState, useMemo } from 'react';
import { Clock, TrendingDown, TrendingUp, PiggyBank, Landmark, Scale, ChevronDown, CheckCircle2 } from 'lucide-react';
import { formatCurrency as defaultFormatCurrency } from '../utils/formatCurrency.js';
import {
  TimelineColor,
  TimelineType,
  isWalletTimelineType,
  normalizeTimelineType,
  isLoanTimelineType
} from '../enums/index.js';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { MonthFlowView } from '../../shared/finance/financialPosition.js';

/**
 * MonthProjectionBadges
 * Renders the unified monthly projection / realized bar (+Entradas, -Saídas, Investimentos, Empréstimos, Balance/Saldo)
 * across financial views with a dropdown to toggle between "Month Projection" and "Real Projection".
 */
export default function MonthProjectionBadges({
  rowFlows = null,
  income,
  expense,
  investment,
  investmentInternal,
  investmentExternal,
  loan,
  saldo,
  monthProjectedIncome,
  monthProjectedExpense,
  monthProjectedInvestment,
  monthProjectedInvestmentInternal,
  monthProjectedInvestmentExternal,
  monthProjectedInvestmentDeduction,
  monthProjectedLoan,
  monthProjectedSaldo,
  monthRealizedIncome,
  monthRealizedExpense,
  monthRealizedInvestment,
  monthRealizedInvestmentInternal,
  monthRealizedInvestmentExternal,
  monthRealizedInvestmentDeduction,
  monthRealizedLoan,
  monthRealizedSaldo,
  projectionMode = 'realized',
  onToggleProjectionMode,
  timelines = [],
  hasIncomeTimeline,
  hasExpenseTimeline,
  hasInvestmentTimeline,
  hasLoanTimeline,
  isFutureMonth = false,
  isNotComputedMonth = false,
  showIncome = true,
  showExpense = true,
  showInvestment = true,
  showLoan = true,
  showBalance = true,
  formatCurrency = defaultFormatCurrency,
  showProgress = false,
  t: propT
}) {
  const { t: contextT } = useTranslation();
  const t = propT || contextT;

  const incomeColor = useMemo(() => {
    const tl = (timelines || []).find((x) => isWalletTimelineType(x?.type));
    return tl?.color || TimelineColor.INCOME;
  }, [timelines]);

  const expenseColor = useMemo(() => {
    const tl = (timelines || []).find((x) => normalizeTimelineType(x?.type) === TimelineType.EXPENSE);
    return tl?.color || TimelineColor.EXPENSE;
  }, [timelines]);

  const investmentColor = useMemo(() => {
    const tl = (timelines || []).find((x) => normalizeTimelineType(x?.type) === TimelineType.INVESTMENT);
    return tl?.color || TimelineColor.INVESTMENT;
  }, [timelines]);

  const loanColor = useMemo(() => {
    const tl = (timelines || []).find((x) => isLoanTimelineType(x?.type));
    return tl?.color || TimelineColor.LOAN;
  }, [timelines]);

  const [localMode, setLocalMode] = useState('realized');
  const currentMode = onToggleProjectionMode ? projectionMode : localMode;
  const handleModeChange = (newMode) => {
    if (onToggleProjectionMode) {
      onToggleProjectionMode(newMode);
    } else {
      setLocalMode(newMode);
    }
  };

  const isRealizedMode = currentMode === 'realized';

  // Values based on active mode
  const actualIncome = isRealizedMode
    ? (monthRealizedIncome !== undefined ? monthRealizedIncome : 0)
    : (monthProjectedIncome !== undefined ? monthProjectedIncome : (income || 0));

  const actualExpense = isRealizedMode
    ? (monthRealizedExpense !== undefined ? monthRealizedExpense : 0)
    : (monthProjectedExpense !== undefined ? monthProjectedExpense : (expense || 0));

  const actualInvestmentInternal = isRealizedMode
    ? (monthRealizedInvestmentInternal !== undefined
      ? monthRealizedInvestmentInternal
      : (monthRealizedInvestmentDeduction !== undefined ? monthRealizedInvestmentDeduction : 0))
    : (monthProjectedInvestmentInternal !== undefined
      ? monthProjectedInvestmentInternal
      : (monthProjectedInvestmentDeduction !== undefined ? monthProjectedInvestmentDeduction : (investmentInternal || 0)));

  const actualInvestmentExternal = isRealizedMode
    ? (monthRealizedInvestmentExternal !== undefined ? monthRealizedInvestmentExternal : 0)
    : (monthProjectedInvestmentExternal !== undefined ? monthProjectedInvestmentExternal : (investmentExternal || 0));

  const actualInvestmentTotal = isRealizedMode
    ? (monthRealizedInvestment !== undefined ? monthRealizedInvestment : (actualInvestmentInternal + actualInvestmentExternal))
    : (monthProjectedInvestment !== undefined
      ? monthProjectedInvestment
      : (investment !== undefined ? investment : (actualInvestmentInternal + actualInvestmentExternal)));

  const actualLoan = isRealizedMode
    ? (monthRealizedLoan !== undefined ? monthRealizedLoan : 0)
    : (monthProjectedLoan !== undefined ? monthProjectedLoan : (loan || 0));

  const actualSaldo = isRealizedMode
    ? (monthRealizedSaldo !== undefined ? monthRealizedSaldo : null)
    : (monthProjectedSaldo !== undefined ? monthProjectedSaldo : saldo);

  const actualShowIncome = hasIncomeTimeline !== undefined ? hasIncomeTimeline : showIncome;
  const actualShowExpense = hasExpenseTimeline !== undefined ? hasExpenseTimeline : showExpense;
  const actualShowInvestment = hasInvestmentTimeline !== undefined ? hasInvestmentTimeline : showInvestment;
  const actualShowLoan = hasLoanTimeline !== undefined ? hasLoanTimeline : showLoan;

  const hasAnyBadge = actualShowIncome || actualShowExpense || actualShowInvestment || actualShowLoan || showBalance;
  if (!hasAnyBadge) return null;

  const numIncome = Math.abs(Number(actualIncome || 0));
  const numExpense = Math.abs(Number(actualExpense || 0));
  const numInvestmentInternal = Number(actualInvestmentInternal || 0);
  const numInvestmentExternal = Number(actualInvestmentExternal || 0);
  const numInvestmentTotal = Number(actualInvestmentTotal || 0);
  const numLoan = Math.abs(Number(actualLoan || 0));

  const calculatedSaldo = actualSaldo !== null && actualSaldo !== undefined
    ? Number(actualSaldo)
    : (numIncome - (numExpense + numInvestmentInternal + numLoan));

  // Month progress: how much of what was planned for the month (all flows, absolute) was settled in that month
  const sumFlows = (inc, exp, inv, ln) => [inc, exp, inv, ln].reduce((acc, v) => acc + Math.abs(Number(v || 0)), 0);
  const plannedFlows = rowFlows ? rowFlows.projected.income + rowFlows.projected.outflows : sumFlows(monthProjectedIncome, monthProjectedExpense, monthProjectedInvestment, monthProjectedLoan);
  const realizedFlows = rowFlows ? rowFlows.settled.income + rowFlows.settled.outflows : sumFlows(monthRealizedIncome, monthRealizedExpense, monthRealizedInvestment, monthRealizedLoan);
  const progressPercent = plannedFlows > 0 ? Math.min(100, Math.round((realizedFlows / plannedFlows) * 100)) : 0;
  const shouldShowProgress = showProgress && plannedFlows > 0 && !isNotComputedMonth;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: '100%', opacity: isNotComputedMonth ? 0.82 : 1 }}>
      {/* 🏷️ Dropdown Seletor: Month Projection vs Real Projection */}
      <div
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          marginRight: '2px'
        }}
      >
        <select
          value={currentMode}
          onChange={(e) => handleModeChange(e.target.value)}
          aria-label={t('timeline.selectProjectionMode')}
          style={{
            appearance: 'none',
            WebkitAppearance: 'none',
            MozAppearance: 'none',
            background: TimelineColor.WHITE,
            border: '1px solid var(--border-glass)',
            borderRadius: '6px',
            padding: '2px 22px 2px 24px',
            fontSize: '0.72rem',
            fontWeight: '700',
            color: 'var(--primary)',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            cursor: 'pointer',
            outline: 'none',
            height: '24px',
            lineHeight: '20px',
            boxShadow: 'var(--shadow-xs)',
            transition: 'all 0.15s ease'
          }}
          title={t('timeline.selectProjectionMode')}
        >
          <option value="projected" style={{ background: TimelineColor.WHITE, color: 'var(--text-main)' }}>
            {t('timeline.monthProjection')}
          </option>
          <option value="realized" style={{ background: TimelineColor.WHITE, color: 'var(--text-main)' }}>
            {t('timeline.realProjection')}
          </option>
        </select>
        {isRealizedMode ? (
          <CheckCircle2
            size={12}
            style={{
              position: 'absolute',
              left: '7px',
              pointerEvents: 'none',
              color: 'var(--primary)'
            }}
          />
        ) : (
          <Clock
            size={12}
            style={{
              position: 'absolute',
              left: '7px',
              pointerEvents: 'none',
              color: 'var(--primary)'
            }}
          />
        )}
        <ChevronDown
          size={12}
          style={{
            position: 'absolute',
            right: '6px',
            pointerEvents: 'none',
            color: 'var(--primary)'
          }}
        />
      </div>

      {rowFlows ? (() => {
        // Income / outflows / result of the timeline's view (see getMonthRowFlows), with the parts in the tooltip
        const flows = isRealizedMode ? rowFlows.realized : rowFlows.projected;
        const walletName = ((timelines || []).find((x) => isWalletTimelineType(x?.type)) || {}).name || '';
        const hintKey = {
          [MonthFlowView.BOARD]: 'monthFlows.boardHint',
          [MonthFlowView.WALLET]: 'monthFlows.walletHint',
          [MonthFlowView.ACCOUNT]: 'monthFlows.accountHint'
        }[rowFlows.view];
        const partsTitle = (titleKey, parts) => [
          `${t(titleKey)} (${t(isRealizedMode ? 'timeline.realProjection' : 'timeline.monthProjection')})`,
          ...(hintKey ? [t(hintKey, { wallet: walletName })] : []),
          ...parts.map(([key, value]) => `• ${t(`monthFlows.${key}`, { wallet: walletName })}: ${formatCurrency(Math.abs(value))}`)
        ].join('\n');
        const itemStyle = (color) => ({
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          color: isFutureMonth ? 'var(--text-dim)' : color,
          fontWeight: '800',
          fontSize: '0.76rem',
          cursor: 'help'
        });
        const resultColor = flows.result >= 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE;
        return (
          <>
            <span style={itemStyle(flows.income > 0 ? TimelineColor.SUCCESS : 'var(--text-dim)')} title={partsTitle('monthFlows.incomeTitle', flows.incomeParts)}>
              <TrendingUp size={12} />
              <span>+{formatCurrency(flows.income)}</span>
            </span>
            <span style={itemStyle(flows.outflows > 0 ? TimelineColor.EXPENSE : 'var(--text-dim)')} title={partsTitle('monthFlows.outflowsTitle', flows.outflowParts)}>
              <TrendingDown size={12} />
              <span>-{formatCurrency(flows.outflows)}</span>
            </span>
            {showBalance && (
              <span
                style={{
                  ...itemStyle(resultColor),
                  color: resultColor,
                  marginLeft: 'auto',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: `${resultColor}1f`
                }}
                title={[t('monthFlows.resultTitle'), ...(hintKey ? [t(hintKey, { wallet: walletName })] : [])].join('\n')}
              >
                <Scale size={12} />
                <span>{t('timeline.balance')}: {flows.result >= 0 ? '+' : ''}{formatCurrency(flows.result)}</span>
              </span>
            )}
          </>
        );
      })() : (
      <>
      {/* 1. Entradas */}
      {showIncome && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            background: 'transparent',
            border: 'none',
            color: isFutureMonth
              ? 'var(--text-dim)'
              : (numIncome > 0 ? incomeColor : 'var(--text-dim)'),
            fontWeight: '800',
            fontSize: '0.76rem'
          }}
          title={isRealizedMode ? t('timeline.monthRealizedIncomeTitle') : t('timeline.monthIncomeTitle')}
        >
          <TrendingUp size={12} />
          <span>+{formatCurrency(numIncome)}</span>
        </span>
      )}

      {/* 2. Gastos */}
      {showExpense && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            background: 'transparent',
            border: 'none',
            color: isFutureMonth
              ? 'var(--text-dim)'
              : (numExpense > 0 ? expenseColor : 'var(--text-dim)'),
            fontWeight: '800',
            fontSize: '0.76rem'
          }}
          title={isRealizedMode ? t('timeline.monthRealizedExpenseTitle') : t('timeline.monthExpenseTitle')}
        >
          <TrendingDown size={12} />
          <span>-{formatCurrency(numExpense)}</span>
        </span>
      )}

      {/* 3. Investimentos */}
      {showInvestment && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            background: 'transparent',
            border: 'none',
            color: isFutureMonth
              ? 'var(--text-dim)'
              : (numInvestmentTotal !== 0 || numInvestmentInternal !== 0 || numInvestmentExternal !== 0 ? investmentColor : 'var(--text-dim)'),
            fontWeight: '800',
            fontSize: '0.76rem'
          }}
          title={isRealizedMode ? t('timeline.monthRealizedInvestmentTitle') : t('timeline.monthInvestmentTitle')}
        >
          <PiggyBank size={12} />
          {numInvestmentExternal !== 0 ? (
            <span>
              (- {formatCurrency(Math.abs(numInvestmentInternal))} ⇌ {formatCurrency(Math.abs(numInvestmentExternal))})
            </span>
          ) : (
            <span>
              -{formatCurrency(Math.abs(numInvestmentTotal !== 0 ? numInvestmentTotal : numInvestmentInternal))}
            </span>
          )}
        </span>
      )}

      {/* 4. Empréstimos */}
      {showLoan && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            background: 'transparent',
            border: 'none',
            color: isFutureMonth
              ? 'var(--text-dim)'
              : (numLoan > 0 ? loanColor : 'var(--text-dim)'),
            fontWeight: '800',
            fontSize: '0.76rem'
          }}
          title={isRealizedMode ? t('timeline.monthRealizedLoanTitle') : t('timeline.monthLoanTitle')}
        >
          <Landmark size={12} />
          <span>-{formatCurrency(numLoan)}</span>
        </span>
      )}

      {/* 5. Saldo Líquido */}
      {showBalance && (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            marginLeft: 'auto',
            padding: '2px 8px',
            borderRadius: '6px',
            background: `${calculatedSaldo >= 0 ? TimelineColor.INCOME : TimelineColor.EXPENSE}1f`,
            border: 'none',
            color: calculatedSaldo >= 0 ? TimelineColor.INCOME : TimelineColor.EXPENSE,
            fontWeight: '800',
            fontSize: '0.76rem'
          }}
          title={isRealizedMode ? t('timeline.monthRealizedBalanceTitle') : t('timeline.monthBalanceTitle')}
        >
          <Scale size={12} />
          <span>{t('timeline.balance')}: {calculatedSaldo >= 0 ? '+' : ''}{formatCurrency(calculatedSaldo)}</span>
        </span>
      )}

      </>
      )}

      {/* 6. Barra de progresso fina: realizado vs planeado no mês */}
      {shouldShowProgress && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent}
          aria-label={t('timeline.monthProgressTitle', { percent: progressPercent })}
          title={t('timeline.monthProgressTitle', { percent: progressPercent })}
          style={{
            flexBasis: '100%',
            height: '3px',
            borderRadius: '999px',
            background: 'var(--border-glass)',
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              width: `${progressPercent}%`,
              height: '100%',
              borderRadius: '999px',
              background: progressPercent >= 100 ? TimelineColor.SUCCESS : 'var(--primary)',
              transition: 'width 0.3s ease'
            }}
          />
        </div>
      )}
    </div>
  );
}
