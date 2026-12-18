import React, { useMemo } from 'react';
import { EventStatus, TimelineColor, isCancelledStatus } from '../../enums/index.js';
import { computeSpaceBalances, GENERAL_SPACE_KEY, isMovementInSpace } from '../../../shared/finance/savingsSpaces.js';
import { pocketHasTarget } from '../../utils/pocketUtils.js';
import AccountSpaceCard from './AccountSpaceCard.jsx';
import { useLedgerRows } from '../../context/LedgerContext.jsx';
import { ledgerSpaces } from '../../../shared/finance/ledgerTotals.js';

const ALL_SPACES_FILTERS = [EventStatus.ALL, 'all', 'Todos'];

/**
 * A month of the account timeline: the General space (movements without a pocket) followed by the pockets open
 * in that month, each with its balance at the end of the month and its movements. The account total is always
 * General + pockets; transfers appear in both spaces they touch.
 *
 * Props:
 *   monthKey ('yyyy-MM'), monthStartStr ('yyyy-MM-01'), isFutureMonth
 *   monthEvents        - movements of the month (already filtered by the sidebar)
 *   allEvents          - every movement of the account (for the balances)
 *   pockets            - pockets of the account
 *   generalInitial     - opening balance of the account's General space
 *   spaceFilter        - pocket filter of the sidebar: all, GENERAL_SPACE_KEY or a pocket id
 *   color, palette     - timeline color and palette theme
 *   onContribute(dateStr, pocketId), onWithdraw(dateStr, pocketId) - pocket contribution / withdrawal
 *   onEditPocket(pocket), onDeletePocket(pocket)
 *   renderEvents(events) - renders the movement cards of a space
 *   t
 */
export default function AccountMonthSpaces({
  monthKey,
  monthStartStr,
  isFutureMonth,
  monthEvents = [],
  allEvents = [],
  pockets = [],
  generalInitial = 0,
  spaceFilter = EventStatus.ALL,
  color = TimelineColor.INVESTMENT,
  palette,
  onContribute,
  onWithdraw,
  onEditPocket,
  onDeletePocket,
  isNotComputedMonth = false,
  renderEvents,
  t
}) {
  const isAllSpaces = ALL_SPACES_FILTERS.includes(spaceFilter);

  // The month is the current account's statement: the reserves live in "Manage reserves". A pocket still shows when
  // it is the one picked in the sidebar filter (open in this month)
  const visiblePockets = isAllSpaces ? [] : (pockets || []).filter((pocket) => {
    if (!isAllSpaces && String(pocket.id) !== String(spaceFilter)) return false;
    const createdMonth = (pocket.date_created || pocket.dateCreated || '').substring(0, 7) || '1900-01';
    const closedMonth = (pocket.date_closed || pocket.dateClosed || '').substring(0, 7) || null;
    return monthKey >= createdMonth && (!closedMonth || monthKey <= closedMonth);
  });
  const showGeneral = isAllSpaces || spaceFilter === GENERAL_SPACE_KEY;

  // Balance of every space at the end of the month: planned for future months, effective up to the current one
  const ledgerRows = useLedgerRows(!isFutureMonth);
  const balances = useMemo(() => (ledgerRows ? ledgerSpaces(ledgerRows, { pockets: pockets || [], generalInitial, upToMonth: monthKey }) : computeSpaceBalances({
    events: allEvents,
    pockets,
    side: isFutureMonth ? 'projected' : 'realized',
    upToMonth: monthKey,
    generalInitial
  })), [ledgerRows, allEvents, pockets, isFutureMonth, monthKey, generalInitial]);

  // Total in the reserves at the end of the month (those already created by then), next to the current account
  const reservesTotal = (pockets || [])
    .filter((pocket) => ((pocket.date_created || pocket.dateCreated || '').substring(0, 7) || '1900-01') <= monthKey)
    .reduce((acc, pocket) => acc + (balances.get(String(pocket.id)) || 0), 0);

  const activeMonthEvents = (monthEvents || []).filter(
    (ev) => ev && !ev.isDeleted && !isCancelledStatus(ev.status) && ev.status !== EventStatus.DELETED
  );
  const eventsOfSpace = (pocketId) => activeMonthEvents.filter((ev) => isMovementInSpace(ev, pocketId));
  const renderSpaceEvents = (pocketId) => {
    const events = eventsOfSpace(pocketId);
    return events.length > 0 ? renderEvents(events) : null;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {showGeneral && (
        <AccountSpaceCard
          name={t('account.general')}
          subtitle={t('account.generalHint')}
          isGeneral
          balance={isNotComputedMonth ? null : balances.get(GENERAL_SPACE_KEY) || 0}
          reservesBalance={(pockets || []).length === 0 ? undefined : (isNotComputedMonth ? null : reservesTotal)}
          isFutureMonth={isFutureMonth}
          color={color}
          palette={palette}
          t={t}
        >
          {isAllSpaces
            ? (activeMonthEvents.length > 0 ? renderEvents(activeMonthEvents) : null)
            : renderSpaceEvents(null)}
        </AccountSpaceCard>
      )}

      {visiblePockets.map((pocket) => (
        <AccountSpaceCard
          key={pocket.id}
          name={pocket.name}
          // "Closed" only in the month it was closed: before that the pocket was open
          isClosed={(pocket.date_closed || pocket.dateClosed || '').substring(0, 7) === monthKey}
          balance={isNotComputedMonth ? null : balances.get(String(pocket.id)) || 0}
          target={pocketHasTarget(pocket) ? Number(pocket.target_value ?? pocket.targetValue ?? 0) : 0}
          initialValue={Number(pocket.initial_value ?? pocket.initialValue ?? 0)}
          isFutureMonth={isFutureMonth}
          color={color}
          palette={palette}
          onContribute={onContribute ? () => onContribute(monthStartStr, pocket.id) : undefined}
          onWithdraw={onWithdraw ? () => onWithdraw(monthStartStr, pocket.id) : undefined}
          onEdit={onEditPocket ? () => onEditPocket(pocket) : undefined}
          onDelete={onDeletePocket ? () => onDeletePocket(pocket) : undefined}
          t={t}
        >
          {renderSpaceEvents(pocket.id)}
        </AccountSpaceCard>
      ))}
    </div>
  );
}
