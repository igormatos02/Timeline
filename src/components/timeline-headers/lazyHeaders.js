import { lazy } from 'react';
import { TimelineType, isLoanTimelineType, normalizeTimelineType } from '../../enums/index.js';

// Each header is its own file: a board only downloads the headers of the timelines it has
const loaders = {
  BalanceTimelineHeader: () => import('./BalanceTimelineHeader.jsx'),
  IncomeTimelineHeader: () => import('./IncomeTimelineHeader.jsx'),
  ExpenseTimelineHeader: () => import('./ExpenseTimelineHeader.jsx'),
  InvestmentTimelineHeader: () => import('./InvestmentTimelineHeader.jsx'),
  LoanTimelineHeader: () => import('./LoanTimelineHeader.jsx'),
  ReminderTimelineHeader: () => import('./ReminderTimelineHeader.jsx'),
  DiaryTimelineHeader: () => import('./DiaryTimelineHeader.jsx'),
  ProjectTimelineHeader: () => import('./ProjectTimelineHeader.jsx'),
  TodoTimelineHeader: () => import('./TodoTimelineHeader.jsx'),
  FollowupTimelineHeader: () => import('./FollowupTimelineHeader.jsx'),
  DefaultTimelineHeader: () => import('./DefaultTimelineHeader.jsx'),
  IndividualTimelineHeader: () => import('./IndividualTimelineHeader.jsx')
};

export const Headers = Object.fromEntries(Object.entries(loaders).map(([name, load]) => [name, lazy(load)]));

const HEADERS_BY_TYPE = {
  // The balance also shows the income and the outflow headers (its modes)
  [TimelineType.BALANCE]: ['BalanceTimelineHeader', 'IncomeTimelineHeader', 'ExpenseTimelineHeader'],
  [TimelineType.INCOME]: ['IncomeTimelineHeader'],
  [TimelineType.WALLET]: ['IncomeTimelineHeader'],
  [TimelineType.EXPENSE]: ['ExpenseTimelineHeader'],
  [TimelineType.INVESTMENT]: ['InvestmentTimelineHeader'],
  [TimelineType.REMINDER]: ['ReminderTimelineHeader'],
  [TimelineType.DIARY]: ['DiaryTimelineHeader'],
  [TimelineType.PROJECT]: ['ProjectTimelineHeader'],
  [TimelineType.TODO]: ['TodoTimelineHeader'],
  [TimelineType.FOLLOWUP]: ['FollowupTimelineHeader']
};

/** Names of the headers a timeline type can show. */
export function headersForType(type) {
  if (isLoanTimelineType(type)) return ['LoanTimelineHeader'];
  return HEADERS_BY_TYPE[normalizeTimelineType(type)] || ['DefaultTimelineHeader'];
}

/** Downloads ahead the headers of the timelines of a board, so switching timelines never waits. */
export function preloadHeaders(timelines = [], { withIndividual = false } = {}) {
  const names = new Set(timelines.flatMap((timeline) => (timeline ? headersForType(timeline.type) : [])));
  if (withIndividual) names.add('IndividualTimelineHeader');
  names.forEach((name) => loaders[name]());
}
