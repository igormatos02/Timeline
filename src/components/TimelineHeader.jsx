import React, { Suspense, useEffect } from 'react';
import { BalanceViewMode, TimelineColor, TimelineType, TimeboardType, isLoanTimelineType, isWalletTimelineType, normalizeTimelineType } from '../enums/index.js';
import BalanceModeSwitch from './timeline-headers/BalanceModeSwitch.jsx';
import EntityDirectionSwitch from './timeline-headers/EntityDirectionSwitch.jsx';
import { Headers, preloadHeaders } from './timeline-headers/lazyHeaders.js';

const {
  BalanceTimelineHeader,
  IncomeTimelineHeader,
  ExpenseTimelineHeader,
  InvestmentTimelineHeader,
  LoanTimelineHeader,
  ReminderTimelineHeader,
  DiaryTimelineHeader,
  ProjectTimelineHeader,
  TodoTimelineHeader,
  FollowupTimelineHeader,
  DefaultTimelineHeader,
  IndividualTimelineHeader
} = Headers;

/**
 * Balance header following the selected mode: the balance itself, the income header (money coming in) or
 * the expense header (money going out). The income and expense headers keep their look; they receive the
 * movements listed in that mode and the wallet / outflow colors.
 */
function BalanceHeaderByMode(props) {
  const { timeline, allTimelines = [], balanceMode = BalanceViewMode.ALL, selectedBalanceMode, onChangeBalanceMode } = props;
  // The switch shows the mode just chosen; the header content follows the (deferred) mode being rendered
  const headerSwitch = onChangeBalanceMode
    ? <BalanceModeSwitch value={selectedBalanceMode || balanceMode} onChange={onChangeBalanceMode} />
    : null;
  // The mode list only has income (or outflows): the board-wide figures (commitment, accumulation) still
  // need every movement of the board
  const allEvents = props.allEvents || timeline.events;

  if (balanceMode === BalanceViewMode.INCOME) {
    // The wallet provides the color and the starting balance of the available money
    const wallet = allTimelines.find((tl) => isWalletTimelineType(tl?.type));
    const incomeTimeline = {
      ...(wallet || {}),
      id: timeline.id,
      name: timeline.name,
      description: timeline.description,
      color: wallet?.color || TimelineColor.INCOME,
      events: timeline.events
    };
    return <IncomeTimelineHeader {...props} timeline={incomeTimeline} barTimeline={timeline} allEvents={allEvents} headerSwitch={headerSwitch} />;
  }

  if (balanceMode === BalanceViewMode.OUTFLOW) {
    const expenseTimeline = allTimelines.find((tl) => normalizeTimelineType(tl?.type) === TimelineType.EXPENSE);
    const outflowTimeline = { ...timeline, color: expenseTimeline?.color || TimelineColor.EXPENSE };
    return <ExpenseTimelineHeader {...props} timeline={outflowTimeline} allEvents={allEvents} headerSwitch={headerSwitch} />;
  }

  return <BalanceTimelineHeader {...props} headerSwitch={headerSwitch} />;
}

/**
 * Dispatcher do cabeçalho da timeline.
 * Renderiza o cabeçalho dedicado para cada tipo de timeline do enum TimelineType.
 */
function TimelineHeaderContent(rawProps) {
  const { timeline, timeboard, selectedEntityId, isIndividualRole } = rawProps;

  if (!timeline) return null;

  // Individual-role users only ever see the individual header (no global view, no switch).
  if (isIndividualRole) {
    return (
      <IndividualTimelineHeader
        {...rawProps}
        isIndividualView
        onToggleIndividualView={undefined}
        onOpenClearance={undefined}
      />
    );
  }

  // The global / individual switch is gone: choosing an entity in the filter already means "show this entity"
  const props = { ...rawProps, isIndividualView: false, onToggleIndividualView: undefined };

  // Condoflow: with an entity selected, the header becomes the entity's own (figures of the current timeline,
  // the board total next to them). Instead of the balance modes it offers the entity's sides (owes / has to
  // receive), only when the entity has movements on both.
  const isCondoflow = timeboard?.type === TimeboardType.CONDOFLOW;
  if (isCondoflow && selectedEntityId) {
    const headerSwitch = props.onChangeEntityDirection
      ? <EntityDirectionSwitch value={props.entityDirection} onChange={props.onChangeEntityDirection} />
      : null;
    return <IndividualTimelineHeader {...props} headerSwitch={headerSwitch} />;
  }

  if (isLoanTimelineType(timeline.type)) {
    return <LoanTimelineHeader {...props} />;
  }

  const typeLower = (timeline.type || '').toLowerCase();

  switch (typeLower) {
    case TimelineType.BALANCE:
      return <BalanceHeaderByMode {...props} />;

    case TimelineType.INCOME:
    case TimelineType.WALLET:
      return <IncomeTimelineHeader {...props} />;

    case TimelineType.EXPENSE:
      return <ExpenseTimelineHeader {...props} />;

    case TimelineType.INVESTMENT:
      return <InvestmentTimelineHeader {...props} />;

    case TimelineType.REMINDER:
      return <ReminderTimelineHeader {...props} />;

    case TimelineType.DIARY:
      return <DiaryTimelineHeader {...props} />;

    case TimelineType.PROJECT:
      return <ProjectTimelineHeader {...props} />;

    case TimelineType.TODO:
      return <TodoTimelineHeader {...props} />;

    case TimelineType.FOLLOWUP:
      return <FollowupTimelineHeader {...props} />;

    default:
      return <DefaultTimelineHeader {...props} />;
  }
}

/** The header of the timeline: each header downloads when first shown; the board's others are fetched while idle. */
function TimelineHeader(props) {
  const { allTimelines, timeboard, isIndividualRole } = props;
  const withIndividual = Boolean(isIndividualRole) || timeboard?.type === TimeboardType.CONDOFLOW;
  const typesKey = (allTimelines || []).map((timeline) => timeline?.type).join(',');

  useEffect(() => {
    const preload = () => preloadHeaders(allTimelines, { withIndividual });
    const idle = window.requestIdleCallback ? window.requestIdleCallback(preload) : window.setTimeout(preload, 1500);
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : window.clearTimeout(idle));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typesKey, withIndividual]);

  return (
    <Suspense fallback={null}>
      <TimelineHeaderContent {...props} />
    </Suspense>
  );
}

export default React.memo(TimelineHeader);
