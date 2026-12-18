import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, MovementKind, TimelineType } from '../enums/index.js';
import { computeSpaceBalances, spaceHistory, splitAccountSpaces } from './savingsSpaces.js';

// Invented account with a Roof pocket and a Lift pocket
const typeMap = new Map([['bank', TimelineType.INVESTMENT]]);
const move = (id, date, amount, eventType, status, extra = {}) => ({ id, date, amount, eventType, status, timelineId: 'bank', ...extra });

describe('history of a reserve', () => {
  const events = [
    move('in', '2026-03-31', 300, EventType.POCKET_TRANSFER, EventStatus.COMPLETED, { targetPocketId: 'roof' }),
    move('out', '2026-05-02', 100, EventType.POCKET_TRANSFER, EventStatus.PENDING, { pocketId: 'roof' }),
    move('swap', '2026-04-10', 50, EventType.POCKET_TRANSFER, EventStatus.COMPLETED, { pocketId: 'roof', targetPocketId: 'lift' }),
    move('works', '2026-04-20', 80, EventType.POCKET_EXPENSE, EventStatus.PAID, { pocketId: 'roof' }),
    move('other', '2026-04-21', 999, EventType.POCKET_TRANSFER, EventStatus.COMPLETED, { targetPocketId: 'lift' })
  ];

  it('lists what entered and left the pocket, newest first, with the sign of the pocket', () => {
    const rows = spaceHistory({ events, pocketId: 'roof', timelineTypeMap: typeMap });
    expect(rows.map((row) => [row.event.id, row.amount, row.isEffective])).toEqual([
      ['out', -100, false],
      ['works', -80, true],
      ['swap', -50, true],
      ['in', 300, true]
    ]);
    expect(rows[0].kind).toBe(MovementKind.SAVINGS_TRANSFER);
  });

  it('sees a transfer between two pockets from each side', () => {
    const lift = spaceHistory({ events, pocketId: 'lift', timelineTypeMap: typeMap });
    expect(lift.map((row) => [row.event.id, row.amount])).toEqual([['other', 999], ['swap', 50]]);
  });
});

describe('balance of the account header', () => {
  const events = [
    move('fees', '2026-02-10', 1000, EventType.INVESTMENT, EventStatus.COMPLETED, { isExternal: true }),
    move('in', '2026-03-31', 300, EventType.POCKET_TRANSFER, EventStatus.COMPLETED, { targetPocketId: 'roof' }),
    move('out', '2026-05-02', 100, EventType.POCKET_TRANSFER, EventStatus.PENDING, { pocketId: 'roof' })
  ];
  const pockets = [{ id: 'roof', initial_value: 50 }];

  it('splits the account into current account and reserves, the moves between them leaving the total alone', () => {
    const settled = splitAccountSpaces(computeSpaceBalances({ events, pockets, timelineTypeMap: typeMap, side: 'realized', generalInitial: 20 }));
    expect(settled).toEqual({ current: 720, reserves: 350, total: 1070 });
    const planned = splitAccountSpaces(computeSpaceBalances({ events, pockets, timelineTypeMap: typeMap, side: 'projected', upToMonth: '2026-05', generalInitial: 20 }));
    expect(planned).toEqual({ current: 820, reserves: 250, total: 1070 });
  });
});
