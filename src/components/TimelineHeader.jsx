import React, { Suspense, useEffect } from 'react';
import { BalanceViewMode, TimelineType, TimeboardType, isLoanTimelineType, normalizeTimelineType } from '../enums/index.js';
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
 * Balance header: always the board's figures. The all / income / outflow switch on it only narrows the list
 * below (and its categories), never the header.
 */
function BalanceHeaderByMode(props) {
  const { balanceMode = BalanceViewMode.ALL, selectedBalanceMode, onChangeBalanceMode } = props;
  const headerSwitch = onChangeBalanceMode
    ? <BalanceModeSwitch value={selectedBalanceMode || balanceMode} onChange={onChangeBalanceMode} />
    : null;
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
  // The balance keeps its board header in the person view: the person only narrows the list
  if (isCondoflow && selectedEntityId && normalizeTimelineType(timeline.type) !== TimelineType.BALANCE) {
    const headerSwitch = props.onChangeEntityDirection
      ? <EntityDirectionSwitch value={props.entityDirection} onChange={props.onChangeEntityDirection} />
      : null;
    return <IndividualTimelineHeader {...props} headerSwitch={headerSwitch} />;
  }

  if (isLoanTimelineType(timeline.type)) {
    return <LoanTimelineHeader {...props} />;
  }

  const typeLower = (timeline.type || '').toLowerCase();

  // Wallet and account: the all / income / outflow switch narrows the list only (not in the person view)
  const flowSwitch = props.onChangeBalanceMode
    ? <BalanceModeSwitch value={props.selectedBalanceMode || BalanceViewMode.ALL} onChange={props.onChangeBalanceMode} />
    : null;

  switch (typeLower) {
    case TimelineType.BALANCE:
      return <BalanceHeaderByMode {...props} />;

    case TimelineType.INCOME:
    case TimelineType.WALLET:
      return <IncomeTimelineHeader {...props} headerSwitch={flowSwitch} />;

    case TimelineType.EXPENSE:
      return <ExpenseTimelineHeader {...props} />;

    case TimelineType.INVESTMENT:
      return <InvestmentTimelineHeader {...props} headerSwitch={flowSwitch} />;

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
