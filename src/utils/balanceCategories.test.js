import { describe, expect, it } from 'vitest';
import { BalanceViewMode, EventStatus, EventType, ExpenseEventCategory, IncomeEventCategory, MovementKind, TimelineType } from '../enums/index.js';
import { balanceCategoryOf, isInFlowMode, matchesBalanceCategories, presentBalanceCategories } from './balanceCategories.js';

const timelineTypeMap = new Map([['cash', TimelineType.WALLET], ['bank', TimelineType.INVESTMENT], ['out', TimelineType.EXPENSE]]);
const move = (id, eventType, timelineId, category, extra = {}) => ({ id, eventId: id, date: '2026-12-05', amount: 10, status: EventStatus.PENDING, eventType, timelineId, category, ...extra });
const fee = move('fee', EventType.INCOME, 'cash', IncomeEventCategory.CONDO_PAYMENT);
const fund = move('fund', EventType.INVESTMENT, 'bank', IncomeEventCategory.RESERVE_FUND, { isExternal: true });
const light = move('light', EventType.EXPENSE, 'out', ExpenseEventCategory.ELECTRICITY);
const odd = move('odd', EventType.EXPENSE, 'out', 'made-up');
const toBank = move('to-bank', EventType.INVESTMENT, 'bank', null);
const events = [fee, fund, light, odd, toBank];

describe('category filter of the balance', () => {
  it('gives income categories in the income mode and expense categories in the outflow mode', () => {
    expect(balanceCategoryOf(fund, timelineTypeMap, BalanceViewMode.INCOME)).toBe(IncomeEventCategory.RESERVE_FUND);
    expect(balanceCategoryOf(light, timelineTypeMap, BalanceViewMode.INCOME)).toBeNull();
    expect(balanceCategoryOf(odd, timelineTypeMap, BalanceViewMode.OUTFLOW)).toBe(ExpenseEventCategory.OTHER);
    expect(balanceCategoryOf(fee, timelineTypeMap, BalanceViewMode.OUTFLOW)).toBeNull();
  });

  it('folds the categories outside the board\'s own list into "other"', () => {
    const known = { expense: [ExpenseEventCategory.WATER, ExpenseEventCategory.OTHER] };
    expect(balanceCategoryOf(light, timelineTypeMap, BalanceViewMode.OUTFLOW, known)).toBe(ExpenseEventCategory.OTHER);
  });

  it('puts the loan payments together', () => {
    const installment = move('inst', EventType.LOAN_INSTALLMENT, 'loan', null);
    expect(balanceCategoryOf(installment, new Map([['loan', TimelineType.LOAN]]), BalanceViewMode.OUTFLOW)).toBe(MovementKind.LOAN_INSTALLMENT);
  });

  it('only filters in the income and outflow modes, and only when something is chosen', () => {
    const pick = (mode, selected) => events.filter((ev) => matchesBalanceCategories(ev, { timelineTypeMap, mode, selected })).map((ev) => ev.id);
    expect(pick(BalanceViewMode.ALL, [ExpenseEventCategory.ELECTRICITY])).toHaveLength(events.length);
    expect(pick(BalanceViewMode.INCOME, [])).toHaveLength(events.length);
    expect(pick(BalanceViewMode.INCOME, [IncomeEventCategory.CONDO_PAYMENT])).toEqual(['fee']);
    expect(pick(BalanceViewMode.OUTFLOW, [ExpenseEventCategory.OTHER])).toEqual(['odd']);
  });

  it('offers only the categories the movements have', () => {
    expect([...presentBalanceCategories(events, { timelineTypeMap, mode: BalanceViewMode.INCOME })].sort()).toEqual([IncomeEventCategory.CONDO_PAYMENT, IncomeEventCategory.RESERVE_FUND].sort());
    expect(presentBalanceCategories(events, { timelineTypeMap, mode: BalanceViewMode.ALL }).size).toBe(0);
  });

  it('lists in the wallet and account modes only what comes in or goes out, never the moves between them', () => {
    const outside = move('outside', EventType.WITHDRAWAL, 'bank', ExpenseEventCategory.BANK_FEES, { isExternal: true });
    const toCash = move('to-cash', EventType.WITHDRAWAL, 'bank', null);
    const listed = (mode) => [fee, light, outside, toCash, toBank].filter((ev) => isInFlowMode(ev, { timelineTypeMap, mode })).map((ev) => ev.id);
    expect(listed(BalanceViewMode.INCOME)).toEqual(['fee']);
    expect(listed(BalanceViewMode.OUTFLOW)).toEqual(['light', 'outside']);
    expect(listed(BalanceViewMode.ALL)).toHaveLength(5);
  });
});
