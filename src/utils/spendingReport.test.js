import { describe, expect, it } from 'vitest';
import { EventStatus, EventType, ExpenseEventCategory, IncomeEventCategory, ReportPeriod, ReportPlace, TimelineType } from '../enums/index.js';
import { groupSpending, reportRange, spendingRows } from './spendingReport.js';

const timelineTypeMap = new Map([['wallet', TimelineType.WALLET], ['account', TimelineType.INVESTMENT]]);
const paid = (over) => ({ status: EventStatus.PAID, eventType: EventType.EXPENSE, timelineId: 'wallet', ...over });
const events = [
  paid({ date: '2025-05-10', amount: 100, category: ExpenseEventCategory.BUILDING_IMPROVEMENTS, title: 'Porta', obligationPersonId: 'p1' }),
  paid({ date: '2026-02-01', amount: 30, category: ExpenseEventCategory.CLEANING, title: 'Limpeza' }),
  paid({ date: '2026-03-05', amount: 400, category: ExpenseEventCategory.BUILDING_IMPROVEMENTS, title: 'Telhado', eventType: EventType.POCKET_EXPENSE, timelineId: 'account', obligationPersonId: 'p2' }),
  paid({ date: '2026-04-01', amount: 50, category: ExpenseEventCategory.CLEANING, status: EventStatus.PENDING }),
  paid({ date: '2026-04-02', amount: 60, category: ExpenseEventCategory.CLEANING, status: EventStatus.CANCELLED }),
  paid({ date: '2026-01-10', amount: 200, eventType: EventType.INCOME, status: EventStatus.RECEIVED, category: IncomeEventCategory.CONDO_PAYMENT }),
  paid({ date: '2024-12-31', amount: 70, category: ExpenseEventCategory.CLEANING })
];
const range = { from: '2025-01-01', to: '2026-12-31' };

describe('spending reports', () => {
  it('covers the months up to today, or one calendar year', () => {
    const today = new Date('2026-12-18T12:00:00');
    expect(reportRange({ period: ReportPeriod.LAST_MONTH, today })).toEqual({ from: '2026-11-19', to: '2026-12-18' });
    expect(reportRange({ period: ReportPeriod.YEAR, year: 2025, today })).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  });

  it('counts only what was paid in the period, and what came in apart', () => {
    const { rows, income } = spendingRows(events, { timelineTypeMap, ...range });
    expect(rows.map((row) => row.title)).toEqual(['Porta', 'Limpeza', 'Telhado']);
    expect(income).toBe(200);
  });

  it('leaves out what is before the accounting start, as the balances do', () => {
    const titles = spendingRows(events, { timelineTypeMap, ...range, fromMonth: '2026-01' }).rows.map((row) => row.title);
    expect(titles).toEqual(['Limpeza', 'Telhado']);
  });

  it('keeps one place, or one category', () => {
    const titles = (options) => spendingRows(events, { timelineTypeMap, ...range, ...options }).rows.map((row) => row.title);
    expect(titles({ place: ReportPlace.WALLET })).toEqual(['Porta', 'Limpeza']);
    expect(titles({ place: ReportPlace.ACCOUNT })).toEqual(['Telhado']);
    expect(titles({ category: ExpenseEventCategory.BUILDING_IMPROVEMENTS })).toEqual(['Porta', 'Telhado']);
  });

  it('groups by year (oldest first), with the totals per key and the services done', () => {
    const { rows } = spendingRows(events, { timelineTypeMap, ...range });
    const report = groupSpending(rows, (row) => row.category);
    expect(report.total).toBe(530);
    expect(report.years.map((year) => [year.year, year.total])).toEqual([['2025', 100], ['2026', 430]]);
    expect(report.years[1].byKey).toEqual([
      { key: ExpenseEventCategory.BUILDING_IMPROVEMENTS, total: 400 },
      { key: ExpenseEventCategory.CLEANING, total: 30 }
    ]);
    expect(report.years[1].services).toEqual(['Limpeza', 'Telhado']);
  });
});
