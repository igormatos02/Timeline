import { EventStatus, isCancelledStatus, isKindInBalanceViewMode, isPositiveStatus } from '../enums/index.js';
import { classifyMovement } from '../../shared/finance/movements.js';

/** An obligation is open (overdue or pending) when it is not completed, cancelled or deleted. */
export const isOpenObligation = (ev) => {
  if (!ev || ev.isDeleted) return false;
  if (ev.status === EventStatus.DELETED) return false;
  if (isCancelledStatus(ev.status)) return false;
  if (isPositiveStatus(ev.status) || ev.isCompleted) return false;
  return true;
};

/**
 * Open amount of a person over the whole board on one side: BalanceViewMode.INCOME is what they owe,
 * BalanceViewMode.OUTFLOW what is owed to them. Any amount on the side they owe blocks their clearance.
 */
export function openObligationsTotal(events = [], timelineTypeMap = new Map(), direction) {
  return Math.round((events || [])
    .filter((ev) => isOpenObligation(ev) && isKindInBalanceViewMode(classifyMovement(ev, timelineTypeMap).kind, direction))
    .reduce((sum, ev) => sum + Math.abs(Number(ev.amount || 0)), 0) * 100) / 100;
}
