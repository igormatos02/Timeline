import React, { useState, useMemo } from 'react';
import { PiggyBank } from 'lucide-react';
import { format } from 'date-fns';
import { EventStatus, EventType, TimelineColor, TimelineType, PocketTransferKind, getFixedTimelineColor } from '../../enums/index.js';
import { TIMELINE_COLOR_PRESETS, getPaletteTheme } from '../../../shared/config/colorPalettes.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import HeaderTitleBlock from '../ui/HeaderTitleBlock.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';
import { pocketHasTarget } from '../../utils/pocketUtils.js';
import { accountInitialValue, computeSpaceBalances, GENERAL_SPACE_KEY } from '../../../shared/finance/savingsSpaces.js';

import EntityViewSwitch from '../ui/EntityViewSwitch.jsx';
import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import { useLedgerRows } from '../../context/LedgerContext.jsx';
import { ledgerSpaces } from '../../../shared/finance/ledgerTotals.js';
import HeaderEditButton from './HeaderEditButton.jsx';
import ReservesModal from '../account/ReservesModal.jsx';
import AccountHeaderSummary from '../account/AccountHeaderSummary.jsx';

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
  onEditPocket = null,
  onDeletePocket = null,
  // Transfer form between the current account and a pocket (contribution / withdrawal)
  onOpenWithdrawModal = null,
  onEdit,
  selectedEntityId,
  isIndividualView,
  onToggleIndividualView
}) {
  const { t } = useTranslation();
  const [collapsed, setIsCollapsed] = useHeaderCollapsed();
  const [isReservesOpen, setIsReservesOpen] = useState(false);

  const paletteTheme = useMemo(() => {
    // The color chosen for the account's bar: the whole header follows it
    return getPaletteTheme(timeline?.barColor || timeline?.color, getFixedTimelineColor(TimelineType.INVESTMENT));
  }, [timeline?.barColor, timeline?.color]);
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

  const isFiltered = isPocketFiltered || (filteredEvents !== undefined);
  const eventsList = (isFiltered && filteredEvents)
    ? filteredEvents
    : (events && events.length > 0 ? events : (timeline.events || []));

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

  // Closed reserves, listed apart in "Manage reserves" with their history
  const closedReserves = isPocketFiltered ? [] : pockets.filter(isPocketClosed).map((pocket) => ({
    id: pocket.id,
    name: pocket.name,
    amount: pocketBalances.get(String(pocket.id)) || 0,
    hasTarget: pocketHasTarget(pocket),
    targetValue: Number(pocket.target_value ?? pocket.targetValue ?? 0),
    color: pocket.color || pocketColors[pockets.indexOf(pocket) % pocketColors.length],
    closedOn: String(pocket.date_closed || pocket.dateClosed).substring(0, 10)
  }));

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

  // The whole board's types: the account's deposits come from the wallet
  const timelineTypeMap = new Map((allTimelines || []).map((tl) => [tl.id, tl.type]));
  const rawComputeStart = computeStartDate || timeboard?.computeFrom || timeboard?.compute_from;
  const computeFromMonth = rawComputeStart && !String(rawComputeStart).startsWith('1900-01') && String(rawComputeStart) !== 'all'
    ? String(rawComputeStart).substring(0, 7)
    : '1900-01';

  return (
    <HeaderShell
      timeline={timeline}
      collapsed={collapsed}
      onToggle={() => setIsCollapsed(!collapsed)}
      headerColor={headerColor}
      bodyTopPadding="10px"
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
          {(onOpenCreatePocket || onOpenWithdrawModal) && (
            <button
              type="button"
              onClick={() => setIsReservesOpen(true)}
              title={t('reserves.manage')}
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
              <span>{t('reserves.manage')}</span>
            </button>
          )}
          {/* The account's reserves: list, contributions, withdrawals and history (opened in a popup) */}
          <ReservesModal
            isOpen={isReservesOpen}
            onClose={() => setIsReservesOpen(false)}
            accountName={timeline?.name}
            available={generalBalance}
            reserves={pocketList.filter((reserve) => reserve.id !== GENERAL_SPACE_KEY)}
            closedReserves={closedReserves}
            events={eventsList}
            color={paletteTheme.primary}
            onCreate={onOpenCreatePocket ? () => onOpenCreatePocket() : undefined}
            onEdit={onEditPocket ? (id) => onEditPocket(allPockets.find((pocket) => String(pocket.id) === String(id))) : undefined}
            onCloseReserve={onDeletePocket ? (id) => onDeletePocket(allPockets.find((pocket) => String(pocket.id) === String(id))) : undefined}
            onContribute={onOpenWithdrawModal ? (id) => onOpenWithdrawModal(format(new Date(), 'yyyy-MM-dd'), null, {
              eventType: EventType.POCKET_TRANSFER,
              transferKind: PocketTransferKind.CONTRIBUTION,
              pocketId: null,
              targetPocketId: id
            }) : undefined}
            onWithdraw={onOpenWithdrawModal ? (id) => onOpenWithdrawModal(format(new Date(), 'yyyy-MM-dd'), id, {
              eventType: EventType.POCKET_TRANSFER,
              transferKind: PocketTransferKind.WITHDRAWAL,
              pocketId: id,
              targetPocketId: null
            }) : undefined}
          />
          {onEdit && (
            <HeaderEditButton onClick={onEdit} />
          )}
        </div>
      }
    >
      {!collapsed && (
        <AccountHeaderSummary
          events={eventsList}
          boardEvents={allEvents && allEvents.length > 0 ? allEvents : eventsList}
          timelineTypeMap={timelineTypeMap}
          pockets={pockets}
          generalInitial={generalInitial}
          ledgerRows={ledgerRows}
          computeFromMonth={computeFromMonth}
          palette={paletteTheme}
        />
      )}
    </HeaderShell>
  );
}
