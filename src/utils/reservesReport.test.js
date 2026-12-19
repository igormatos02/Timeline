import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, TimelineType } from '../enums/index.js';
import { reservesReport } from './reservesReport.js';

const timelineTypeMap = new Map([['bank', TimelineType.INVESTMENT]]);
const move = (id, date, amount, eventType, extra = {}) => ({ id, eventId: id, title: id, date, amount, eventType, status: EventStatus.COMPLETED, timelineId: 'bank', ...extra });
const pockets = [{ id: 'roof', name: 'Telhado', initialValue: 100 }, { id: 'empty', name: 'Vazia', initialValue: 0 }];
const events = [
  move('before', '2025-12-01', 30, EventType.POCKET_TRANSFER, { targetPocketId: 'roof' }),
  move('in', '2026-02-01', 200, EventType.POCKET_TRANSFER, { targetPocketId: 'roof' }),
  move('works', '2026-03-01', 50, EventType.POCKET_EXPENSE, { pocketId: 'roof', category: 'building_improvements' }),
  move('planned', '2026-04-01', 70, EventType.POCKET_EXPENSE, { pocketId: 'roof', status: EventStatus.PENDING }),
  move('after', '2027-01-05', 10, EventType.POCKET_TRANSFER, { targetPocketId: 'roof' })
];

describe('state of the reserves', () => {
  it('gives each reserve its balance at the start, what came in and went out, and its balance at the end', () => {
    const report = reservesReport({ events, pockets, timelineTypeMap, from: '2026-01-01', to: '2026-12-31' });
    expect(report.reserves.map((r) => [r.name, r.opening, r.totalIn, r.totalOut, r.closing])).toEqual([['Telhado', 130, 200, 50, 280]]);
    expect(report.reserves[0].rows.map((row) => [row.title, row.in, row.out])).toEqual([['in', 200, 0], ['works', 0, 50]]);
  });
});
