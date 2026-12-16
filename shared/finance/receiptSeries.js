import { MovementKind, ReceiptSeries } from '../enums/index.js';
import { classifyMovement } from './movements.js';

const OUTFLOW_KINDS = new Set([
  MovementKind.EXPENSE, MovementKind.SAVINGS_EXPENSE, MovementKind.WITHDRAWAL, MovementKind.LOAN_INSTALLMENT, MovementKind.AMORTIZATION
]);

/** Series of the receipt of a movement, inside the timeline it belongs to. */
export function receiptSeriesOf(event, timelineType = null) {
  const types = timelineType ? new Map([[String(event.timelineId || event.timeline_id || ''), timelineType]]) : undefined;
  return OUTFLOW_KINDS.has(classifyMovement(event, types).kind) ? ReceiptSeries.OUTFLOW : ReceiptSeries.INCOME;
}

/** Next number of a series, as kept in its timeline. */
export const receiptCounterOf = (timeline, series) => (
  series === ReceiptSeries.OUTFLOW ? timeline?.contYearOut ?? null : timeline?.contYear ?? timeline?.cont_year ?? null
);
