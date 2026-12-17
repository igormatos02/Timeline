import { MovementKind, TimelineType, isWalletTimelineType, normalizeTimelineType } from '../../enums/index.js';
import { classifyMovement } from '../../../shared/finance/movements.js';
import { MonthFlowView } from '../../../shared/finance/financialPosition.js';

/**
 * Money moved between the wallet and the bank in a Balance narrowed to some lines: with both places (or none, or no
 * filter) it cancels out, as for the whole board; with only one of them it counts for that place. A withdrawal from the
 * bank enters the wallet and leaves the account; a deposit does the opposite.
 */

/** Month row view of the Balance for the lines chosen in its filter ([] = all). */
export function balanceRowView({ timelines = [], selectedTimelineIds = [] }) {
  if (!selectedTimelineIds?.length) return MonthFlowView.BOARD;
  const isChosen = (match) => (timelines || []).some((tl) => match(tl) && selectedTimelineIds.includes(tl.id));
  const wallet = isChosen((tl) => isWalletTimelineType(tl.type));
  const account = isChosen((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
  if (wallet && !account) return MonthFlowView.BOARD_WALLET;
  if (account && !wallet) return MonthFlowView.BOARD_ACCOUNT;
  return MonthFlowView.BOARD;
}

/** Whether a movement moves money between the wallet and the bank (a deposit from the wallet or a withdrawal to it). */
export function isWalletBankTransfer(ev, timelineTypeMap = new Map()) {
  const movement = classifyMovement(ev, timelineTypeMap);
  if (movement.isReference) return false;
  return movement.kind === MovementKind.DEPOSIT_INTERNAL || (movement.kind === MovementKind.WITHDRAWAL && !movement.isExternal);
}

/**
 * Whether an event is in the Balance narrowed to `selectedTimelineIds`: those of the chosen lines and, when only one
 * of the two places is chosen (`rowView`), also the transfers between the wallet and the bank stored in the other.
 */
export function isInBalanceSelection(ev, { selectedTimelineIds = [], rowView = MonthFlowView.BOARD, timelineTypeMap }) {
  if (!selectedTimelineIds?.length) return true;
  const ids = [ev.timelineId, ev.timelineOriginId, ev.timeline_id, ev.timeline_origin_id];
  if (ids.some((id) => id && selectedTimelineIds.includes(id))) return true;
  return rowView !== MonthFlowView.BOARD && isWalletBankTransfer(ev, timelineTypeMap);
}
