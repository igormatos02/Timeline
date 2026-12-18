import React from 'react';
import { EventType, InvestmentEventCategory, TimeboardType, TimelineColor, TimelineType, isWalletTimelineType } from '../../enums/index.js';
import { makeDiaryT } from '../../utils/diaryLabels.js';
import { readableShade } from '../../utils/readableShade.js';
import { hasLightHeaderBar } from '../../utils/timelineConfig.jsx';
import { Plus } from 'lucide-react';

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
  paletteTheme,
  t,
  timeline
}) {
  // The balance only shows: movements are added in their own timelines
  if (!onAddEventForDate || isLoanTimelineOrTab || isBalancoView) return null;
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
  // Under a light header bar (wallet, posts, reminders) the button takes the dark shade of the color, where white text reads well
  const buttonTone = (color) => (hasLightHeaderBar(timeline.type) ? readableShade(color) : color);
  const buttonStyle = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    borderRadius: '8px',
    fontSize: '0.78rem',
    fontWeight: '700',
    cursor: 'pointer',
    background: `linear-gradient(135deg, ${buttonTone(paletteTheme.primary)} 0%, ${buttonTone(paletteTheme.secondary)} 100%)`,
    borderColor: buttonTone(paletteTheme.primary),
    color: TimelineColor.WHITE
  };

  // Wallet and account are accounts: money comes in and goes out of the same timeline, in one "Add movement"
  const movementButton = (eventType, presetData) => (
    <button
      type="button"
      className="btn btn-primary btn-sm"
      style={buttonStyle}
      onClick={(e) => {
        e.stopPropagation();
        onAddEventForDate?.(targetDayStr, eventType, presetData);
      }}
      title={title}
    >
      <Plus size={14} />
      <span>{t('buttons.addMovement')}</span>
    </button>
  );

  const isWallet = isFinancialTimeline && !isInvestment && activeFinancialTab !== 'gastos' && isWalletTimelineType(timeline.type);
  if (isWallet) return movementButton(EventType.INCOME);

  if (isInvestment) {
    // The account's movements go to its current account (its reserves are managed in "Manage reserves")
    return timeline.type === TimelineType.INVESTMENT
      ? movementButton(EventType.INVESTMENT, { pocketId: null, pocketName: null, category: InvestmentEventCategory.SAVINGS })
      : null;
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
