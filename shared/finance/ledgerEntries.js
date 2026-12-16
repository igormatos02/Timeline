import { MovementKind } from '../enums/index.js';
import { classifyMovement, isActiveMovement, moneyDateOf } from './movements.js';

const text = (value) => (value ? String(value) : null);

/**
 * Ledger entries of the occurrences already done (received, paid, deposited...), classified by the same rules as the
 * balances. Pending and cancelled ones, references of other timelines and reminders have none.
 * - timelineTypes: Map of timeline id -> type
 */
export function ledgerEntriesFor(occurrences, timelineTypes = new Map()) {
  return occurrences
    .filter((ev) => ev?.date && isActiveMovement(ev))
    .map((ev) => ({ ev, movement: classifyMovement(ev, timelineTypes) }))
    .filter(({ movement }) => movement.isEffective && !movement.isReference && movement.kind !== MovementKind.NON_FINANCIAL)
    .map(({ ev, movement }) => ({
      occurrence_date: String(ev.date).substring(0, 10),
      paid_on: moneyDateOf(ev),
      timeboard_id: ev.timeboardId || ev.timeboard_id,
      timeline_id: text(ev.timelineId || ev.timelineOriginId),
      kind: movement.kind,
      amount: Math.round(movement.amount * 100) / 100,
      is_external: movement.isExternal,
      pocket_id: text(movement.pocketId),
      target_pocket_id: text(movement.targetPocketId),
      category: text(ev.category),
      person_id: text(ev.obligationPersonId || ev.obligation_person_id),
      status: String(ev.status)
    }));
}
