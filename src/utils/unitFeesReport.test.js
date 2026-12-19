import { describe, expect, it } from 'vitest';
import { EventStatus, EventType } from '../enums/index.js';
import { unitFeesReport } from './unitFeesReport.js';

const persons = [
  { id: 'p10', name: 'Ana', obligatorIdentification: '10' },
  { id: 'p2', name: 'Rui', obligatorIdentification: '2' },
  { id: 'firm', name: 'Serralharia' }
];
const fee = (id, person, date, status, extra = {}) => ({ id, obligationPersonId: person, date, amount: 45, eventType: EventType.INCOME, status, ...extra });
const events = [
  fee('a1', 'p10', '2026-01-08', EventStatus.RECEIVED),
  fee('a2', 'p10', '2026-02-08', EventStatus.PENDING),
  fee('a3', 'p10', '2026-12-28', EventStatus.PENDING),
  fee('r1', 'p2', '2026-01-08', EventStatus.RECEIVED, { receiptDate: '2026-03-01' }),
  fee('r0', 'p2', '2025-12-08', EventStatus.PENDING),
  fee('x', 'p2', '2026-02-08', EventStatus.CANCELLED),
  fee('w', 'firm', '2026-01-08', EventStatus.RECEIVED)
];

describe('fees per unit', () => {
  it('lists every unit by its number, with what is paid and owed in each month of its due date', () => {
    const report = unitFeesReport(events, { persons, year: '2026', today: '2026-12-19' });
    expect(report.units.map((u) => [u.unit, u.paid, u.owed])).toEqual([['2', 45, 0], ['10', 45, 45]]);
    expect(report.units[1].months.slice(0, 2)).toEqual([{ paid: 45, owed: 0 }, { paid: 0, owed: 45 }]);
    expect([report.paid, report.owed, report.months[0].paid]).toEqual([90, 45, 90]);
  });
});
