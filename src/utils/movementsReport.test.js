import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, ReportPlace, TimelineType } from '../enums/index.js';
import { movementsReport } from './movementsReport.js';

const timelineTypeMap = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT]]);
const done = (over) => ({ status: EventStatus.PAID, timelineId: 'wallet', eventType: EventType.EXPENSE, ...over });
const events = [
  done({ date: '2025-12-20', amount: 30, title: 'Antes' }),
  done({ date: '2026-01-05', amount: 200, title: 'Quota', eventType: EventType.INCOME, status: EventStatus.RECEIVED }),
  done({ date: '2026-01-10', amount: 50, title: 'Limpeza' }),
  done({ date: '2026-02-03', amount: 100, title: 'Depósito', timelineId: 'account', eventType: EventType.INVESTMENT, isExternal: false, status: EventStatus.INVESTED }),
  done({ date: '2026-02-20', amount: 300, title: 'Telhado', timelineId: 'account', eventType: EventType.POCKET_EXPENSE }),
  done({ date: '2026-02-25', amount: 40, title: 'Pendente', status: EventStatus.PENDING })
];
const options = { timelineTypeMap, from: '2026-01-01', to: '2026-02-28', initials: { wallet: 100, account: 1000 } };
const summary = (report) => report.months.map((m) => [m.month, m.opening, m.totalIn, m.totalOut, m.closing]);

describe('statement of movements', () => {
  it('whole board: wallet <-> bank moves are listed as internal and never counted', () => {
    const report = movementsReport(events, options);
    expect(report.opening).toBe(1070);
    expect(summary(report)).toEqual([['2026-01', 1070, 200, 50, 1220], ['2026-02', 1220, 0, 300, 920]]);
    expect(report.months[1].rows.map((row) => [row.title, row.internal])).toEqual([['Depósito', true], ['Telhado', false]]);
  });

  it('wallet: a deposit in the bank is money that leaves it', () => {
    const report = movementsReport(events, { ...options, place: ReportPlace.WALLET });
    expect(summary(report)).toEqual([['2026-01', 70, 200, 50, 220], ['2026-02', 220, 0, 100, 120]]);
  });

  it('account: the deposit from the wallet comes in, its payments go out', () => {
    const report = movementsReport(events, { ...options, place: ReportPlace.ACCOUNT });
    expect(summary(report)).toEqual([['2026-02', 1000, 100, 300, 800]]);
  });
});
