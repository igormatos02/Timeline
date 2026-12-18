import { InvestmentEventCategory, MovementKind, isPocketTransferEvent } from '../enums/index.js';
import { classifyMovement, isActiveMovement, moneyDateOf } from './movements.js';

// Key of the account's General space (movements without a pocket)
export const GENERAL_SPACE_KEY = 'general';

/**
 * Whether a movement touches a space of the account (pocketId, or null for the General space): its own space,
 * or the destination of a transfer (except a pocket closing, shown in its pocket only).
 */
export function isMovementInSpace(ev, pocketId) {
  if (!ev) return false;
  const origin = ev.pocketId || ev.pocket_id || null;
  // A pocket closing transfer is shown in the closed pocket only (not again in the current account it fills)
  const isPocketClosing = ev.category === InvestmentEventCategory.POCKET_CLOSING;
  const target = isPocketTransferEvent(ev) && !isPocketClosing ? (ev.targetPocketId || ev.target_pocket_id || null) : undefined;
  const key = pocketId ? String(pocketId) : '';
  return String(origin || '') === key || (target !== undefined && String(target || '') === key);
}

/**
 * Signed effect of a classified movement on the savings total: + deposits (internal and external),
 * - withdrawals and savings expenses; 0 for anything else (transfers and references included).
 */
export function savingsEffect(movement) {
  if (!movement || movement.isReference) return 0;
  if (movement.kind === MovementKind.DEPOSIT_INTERNAL || movement.kind === MovementKind.DEPOSIT_EXTERNAL) return movement.amount;
  if (movement.kind === MovementKind.WITHDRAWAL || movement.kind === MovementKind.SAVINGS_EXPENSE) return -movement.amount;
  return 0;
}

/** Opening balance of the account's General space (initial value of the account timeline). */
export function accountInitialValue(account) {
  return Number(account?.initialValue ?? account?.initial_value ?? 0) || 0;
}

/** Opening balance of the whole account: the General space plus every pocket. */
export function accountInitialTotal({ account = null, pockets = [] } = {}) {
  return (pockets || []).reduce(
    (sum, p) => sum + (Number(p.initial_value ?? p.initialValue ?? 0) || 0),
    accountInitialValue(account)
  );
}

/**
 * Balance of each savings space (each pocket + the General space), including the pockets' initial values.
 * Transfers move money between two spaces without changing the total.
 * - side 'realized': effective movements only (what is really in the space); 'projected': every active one.
 * - upToMonth ('yyyy-MM') / upToDate ('yyyy-MM-dd'): only movements up to that point.
 * - excludeEventId: leaves one movement out (e.g. the one being edited).
 * - generalInitial: starting balance of the General space (the account's initial value / opening balance).
 * Returns Map(pocketId | GENERAL_SPACE_KEY → balance).
 */
export function computeSpaceBalances({
  events = [],
  pockets = [],
  timelineTypeMap = new Map(),
  side = 'realized',
  upToMonth = null,
  upToDate = null,
  excludeEventId = null,
  generalInitial = 0
}) {
  const balances = new Map([[GENERAL_SPACE_KEY, Number(generalInitial) || 0]]);
  (pockets || []).forEach((p) => balances.set(String(p.id), Number(p.initial_value ?? p.initialValue ?? 0)));

  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    if (excludeEventId && (ev.id === excludeEventId || ev.eventId === excludeEventId)) return;
    const day = moneyDateOf(ev);
    if (upToMonth && day.substring(0, 7) > upToMonth) return;
    if (upToDate && day > upToDate) return;
    const movement = classifyMovement(ev, timelineTypeMap);
    if (movement.isReference) return;
    if (side === 'realized' && !movement.isEffective) return;
    const spaceKey = (pocketId) => (pocketId ? String(pocketId) : GENERAL_SPACE_KEY);
    const addTo = (key, value) => balances.set(key, (balances.get(key) || 0) + value);
    // A transfer leaves the origin space and enters the destination one (the account total does not change)
    if (movement.kind === MovementKind.SAVINGS_TRANSFER) {
      addTo(spaceKey(movement.pocketId), -movement.amount);
      addTo(spaceKey(movement.targetPocketId), movement.amount);
      return;
    }
    const effect = savingsEffect(movement);
    if (!effect) return;
    addTo(spaceKey(movement.pocketId), effect);
  });
  return balances;
}

/**
 * Movements of one pocket, newest first: what entered it (+) and what left it (-), transfers to / from it included.
 * Each { event, day ('yyyy-MM-dd'), kind (MovementKind), amount (signed, as seen by the pocket), isEffective }.
 */
export function spaceHistory({ events = [], pocketId, timelineTypeMap = new Map() }) {
  const key = String(pocketId);
  const rows = [];
  (events || []).forEach((ev) => {
    if (!ev || !ev.date || !isActiveMovement(ev)) return;
    const movement = classifyMovement(ev, timelineTypeMap);
    if (movement.isReference) return;
    let amount = 0;
    if (movement.kind === MovementKind.SAVINGS_TRANSFER) {
      if (movement.pocketId && String(movement.pocketId) === key) amount -= movement.amount;
      if (movement.targetPocketId && String(movement.targetPocketId) === key) amount += movement.amount;
    } else if (movement.pocketId && String(movement.pocketId) === key) {
      amount = savingsEffect(movement);
    }
    if (!amount) return;
    rows.push({ event: ev, day: moneyDateOf(ev), kind: movement.kind, amount, isEffective: movement.isEffective });
  });
  return rows.sort((a, b) => b.day.localeCompare(a.day));
}

/** Balances of the spaces (computeSpaceBalances) as the account sees them: current account, reserves and total. */
export function splitAccountSpaces(balances) {
  const current = (balances && balances.get(GENERAL_SPACE_KEY)) || 0;
  let reserves = 0;
  (balances || new Map()).forEach((value, key) => {
    if (key !== GENERAL_SPACE_KEY) reserves += value || 0;
  });
  const round = (value) => Math.round(value * 100) / 100;
  return { current: round(current), reserves: round(reserves), total: round(current + reserves) };
}
