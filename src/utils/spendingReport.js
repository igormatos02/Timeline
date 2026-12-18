import { addDays, format, subMonths } from 'date-fns';
import {
  BalanceViewMode,
  REPORT_PERIOD_MONTHS,
  ReportPeriod,
  ReportPlace,
  TimelineType,
  isCancelledStatus,
  isPositiveStatus,
  isWalletTimelineType,
  normalizeTimelineType
} from '../enums/index.js';
import { balanceCategoryOf } from './balanceCategories.js';
import { countsFromMonth, isActiveMovement } from '../../shared/finance/movements.js';

const cents = (value) => Math.round(value * 100) / 100;
const sum = (rows) => cents(rows.reduce((total, row) => total + row.amount, 0));

/** First and last day of a report period: the months up to today, or one calendar year. */
export function reportRange({ period, year, today = new Date() }) {
  if (period === ReportPeriod.YEAR) return { from: `${year}-01-01`, to: `${year}-12-31` };
  const months = REPORT_PERIOD_MONTHS[period] || REPORT_PERIOD_MONTHS[ReportPeriod.LAST_12_MONTHS];
  return { from: format(addDays(subMonths(today, months), 1), 'yyyy-MM-dd'), to: format(today, 'yyyy-MM-dd') };
}

/** Where a movement's money is: the wallet (cash), the bank account, or neither (loans). */
export function placeOf(ev, timelineTypeMap) {
  const type = normalizeTimelineType(timelineTypeMap.get(String(ev.timelineId || ev.timeline_id || '')));
  if (isWalletTimelineType(type)) return ReportPlace.WALLET;
  if (type === TimelineType.INVESTMENT) return ReportPlace.ACCOUNT;
  return null;
}

// The day the money moved: the payment day, else the due day
const moneyDay = (ev) => String(ev.receiptDate || ev.date || '').substring(0, 10);

/**
 * What was paid in a period, and what came in: only movements already done (paid / received), never cancelled;
 * moves between the wallet, the bank and the reserves are neither; nothing before the accounting start (`fromMonth`),
 * as in the balances. `place` keeps one place; `category` keeps one expense category. `known`: the board's own category lists ({ income, expense }).
 * Returns the payments as rows ({ day, year, category, title, notes, entityId, receiptNumber, place, amount }) and
 * the total that came in.
 */
export function spendingRows(events = [], { timelineTypeMap, from, to, place = ReportPlace.ALL, category = null, known, fromMonth = null }) {
  const rows = [];
  let income = 0;
  (events || []).forEach((ev) => {
    if (!ev || ev.isDeleted || ev.isReference || isCancelledStatus(ev.status) || !isPositiveStatus(ev.status)) return;
    if (!isActiveMovement(ev) || !countsFromMonth(ev, fromMonth)) return;
    const day = moneyDay(ev);
    if (!day || day < from || day > to) return;
    const where = placeOf(ev, timelineTypeMap);
    if (place !== ReportPlace.ALL && where !== place) return;
    const amount = Math.abs(Number(ev.amount || 0));
    if (balanceCategoryOf(ev, timelineTypeMap, BalanceViewMode.INCOME, known)) {
      income += amount;
      return;
    }
    const spentOn = balanceCategoryOf(ev, timelineTypeMap, BalanceViewMode.OUTFLOW, known);
    if (!spentOn || (category && spentOn !== category)) return;
    rows.push({
      day,
      year: day.substring(0, 4),
      category: spentOn,
      title: ev.title || ev.name || '',
      notes: ev.description || '',
      entityId: String(ev.obligationPersonId || ev.obligation_person_id || ''),
      receiptNumber: String(ev.receiptNumber || ev.receipt_number || ''),
      place: where,
      amount
    });
  });
  return { rows, income: cents(income) };
}

// Totals of the rows per key, the largest first
const totalsBy = (rows, keyOf) => {
  const totals = new Map();
  rows.forEach((row) => totals.set(keyOf(row), (totals.get(keyOf(row)) || 0) + row.amount));
  return [...totals].map(([key, total]) => ({ key, total: cents(total) })).sort((a, b) => b.total - a.total);
};

/**
 * The payments by year (oldest first). Each year has its total, the totals per key (category, entity...), the
 * services done (names, once each) and, per key, its payments by date.
 */
export function groupSpending(rows = [], keyOf) {
  const years = [...new Set(rows.map((row) => row.year))].sort();
  return {
    total: sum(rows),
    count: rows.length,
    byKey: totalsBy(rows, keyOf),
    years: years.map((year) => {
      const yearRows = rows.filter((row) => row.year === year).sort((a, b) => a.day.localeCompare(b.day));
      const byKey = totalsBy(yearRows, keyOf);
      return {
        year,
        total: sum(yearRows),
        count: yearRows.length,
        byKey,
        services: [...new Set(yearRows.map((row) => row.title).filter(Boolean))],
        groups: byKey.map(({ key, total }) => ({ key, total, rows: yearRows.filter((row) => keyOf(row) === key) }))
      };
    })
  };
}
