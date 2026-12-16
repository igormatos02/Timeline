import React from 'react';
import { BalanceViewMode, EventType, TimeboardType, TimelineColor, TimelineType, isWalletTimelineType } from '../../enums/index.js';
import { makeDiaryT } from '../../utils/diaryLabels.js';
import { Minus, PiggyBank, Plus } from 'lucide-react';

// Extracted from VerticalTimeline.jsx (VerticalTimeline): receives every value it uses as a prop.
export default function AddEventButton({
  targetDayStr,
  title,
  activeFinancialTab,
  activeTimeboard,
  isBalancoView,
  isFinancialTimeline,
  isLoanTimelineOrTab,
  isReminders,
  onAddEventForDate,
  onOpenCreatePocket,
  paletteTheme,
  t,
  timeline,
  balanceMode = BalanceViewMode.ALL
}) {
  // The balance only adds movements in its outflows mode (they go to the wallet); income is added in the wallet
  if (!onAddEventForDate || isLoanTimelineOrTab || (isBalancoView && balanceMode !== BalanceViewMode.OUTFLOW)) return null;
  if (isBalancoView) {
    return (
      <button
        type="button"
        className="btn btn-primary btn-sm"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 12px',
          borderRadius: '8px',
          fontSize: '0.78rem',
          fontWeight: '700',
          cursor: 'pointer',
          background: TimelineColor.EXPENSE,
          borderColor: TimelineColor.EXPENSE,
          color: TimelineColor.WHITE
        }}
        onClick={(e) => {
          e.stopPropagation();
          onAddEventForDate?.(targetDayStr, EventType.EXPENSE);
        }}
        title={title}
      >
        <Minus size={14} />
        <span>{t('expenseHeader.addExpenseButton')}</span>
      </button>
    );
  }
  const isInvestment = timeline.type === TimelineType.INVESTMENT || activeFinancialTab === 'investimentos';
  const addLabel = isFinancialTimeline
    ? (activeFinancialTab === 'gastos' || timeline.type === TimelineType.EXPENSE
        ? t('expenseHeader.addExpenseButton')
        : isInvestment
          ? t('pocket.addPocket')
          : t('incomeHeader.addIncome'))
    : timeline.type === TimelineType.REMINDER
      ? t('reminderHeader.addReminder')
      : timeline.type === TimelineType.DIARY
        ? makeDiaryT(t, activeTimeboard?.type === TimeboardType.CONDOFLOW)('diaryHeader.addEntry')
        : timeline.type === TimelineType.TODO
          ? t('todoHeader.addTask')
          : timeline.type === TimelineType.FOLLOWUP
            ? t('followupHeader.addFollowup')
            : timeline.type === TimelineType.PROJECT
              ? t('projectHeader.newTaskMilestone')
              : t('buttons.addEvent');
  const buttonStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    borderRadius: '8px',
    fontSize: '0.78rem',
    fontWeight: '700',
    cursor: 'pointer',
    background: `linear-gradient(135deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)`,
    borderColor: paletteTheme.primary,
    color: TimelineColor.WHITE
  };

  // The wallet is an account: money comes in (income) and goes out (expense) from the same timeline
  const isWallet = isFinancialTimeline && !isInvestment && activeFinancialTab !== 'gastos' && isWalletTimelineType(timeline.type);
  if (isWallet) {
    return (
      <button
        type="button"
        className="btn btn-primary btn-sm"
        style={buttonStyle}
        onClick={(e) => {
          e.stopPropagation();
          onAddEventForDate?.(targetDayStr, EventType.INCOME);
        }}
        title={title}
      >
        <Plus size={14} />
        <span>{t('buttons.addMovement')}</span>
      </button>
    );
  }

  if (isInvestment) {
    return null;
  }

  return (
    <button
      type="button"
      className="btn btn-primary btn-sm"
      style={buttonStyle}
      onClick={(e) => {
        e.stopPropagation();
        onAddEventForDate?.(
          targetDayStr,
          timeline.type === TimelineType.EXPENSE || activeFinancialTab === 'gastos'
            ? EventType.EXPENSE
            : timeline.type === TimelineType.FOLLOWUP
              ? EventType.FOLLOWUP
              : isReminders
                ? EventType.REMINDER
                : EventType.INCOME
        );
      }}
      title={title}
    >
      <Plus size={14} />
      <span>{addLabel}</span>
    </button>
  );
}
