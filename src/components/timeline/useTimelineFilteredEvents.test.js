import { createElement, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BalanceViewMode, EventStatus, EventType, TimelineType } from '../../enums/index.js';
import { useTimelineFilteredEvents } from './useTimelineFilteredEvents.js';

const timeline = { id: 'balance', type: TimelineType.BALANCE };
const event = (id, date) => ({
  id, date, title: id, timelineId: 'expenses', eventType: EventType.EXPENSE, status: EventStatus.PENDING
});

// Same references on every render, as in the app: only the dates change
const baseProps = {
  balanceMode: BalanceViewMode.ALL,
  entityDirectionMode: BalanceViewMode.ALL,
  isFinancialTimeline: true,
  matchesReceiptNumber: () => false,
  periodMonthIndex: null,
  periodRange: null,
  searchQuery: '',
  selectedCategoryFilter: EventStatus.ALL,
  selectedExpenseCategories: [],
  selectedLabelFilter: EventStatus.ALL,
  selectedMovementTypes: [],
  selectedOutflowTypes: [],
  selectedStatusFilters: [],
  selectedTimelineIds: [],
  selectedWalletCategories: [],
  timeline,
  timelineEvents: [event('past', '2025-06-10'), event('current', '2026-01-10'), event('future', '2026-08-10')],
  timelines: [timeline],
  todayDate: new Date(2026, 0, 15),
  todayStr: '2026-01-15'
};

// Renders the hook with `first` and then, in the same component, with `second`; returns the ids of the last render
function idsAfterChange(first, second) {
  let ids;
  function Probe() {
    const [range, setRange] = useState(first);
    ids = useTimelineFilteredEvents({ ...baseProps, ...range }).filteredEvents.map((ev) => ev.id);
    if (range === first) setRange(second);
    return null;
  }
  renderToString(createElement(Probe));
  return ids;
}

const initial = { startDateObj: new Date(2026, 0, 1), maxDateObj: new Date(2026, 0, 31) };

describe('useTimelineFilteredEvents', () => {
  it('lists the events of the future months when more months are loaded', () => {
    expect(idsAfterChange(initial, { ...initial, maxDateObj: new Date(2027, 0, 31) })).toEqual(['future', 'current']);
  });

  it('lists the events of the past months when the start goes back', () => {
    expect(idsAfterChange(initial, { ...initial, startDateObj: new Date(2025, 0, 1) })).toEqual(['current', 'past']);
  });
});
