import { describe, expect, it } from 'vitest';
import { EventType, ExpenseEventCategory, IncomeEventCategory, TimelineType } from '../enums/index.js';
import { createT } from '../i18n/index.js';
import { buildReceiptHtml } from './receiptGenerator.js';

const t = createT('pt');
const account = { id: 'a1', type: TimelineType.INVESTMENT };
const wallet = { id: 'w1', type: TimelineType.WALLET };
const isIncomeReceipt = (event, timeline) => {
  const html = buildReceiptHtml({ event: { id: 'e1', date: '2026-12-08', amount: 50, timelineId: timeline.id, ...event }, timeboard: { description: 'Demo' }, timeline, receiptNumber: 202601, t });
  const [income, expense] = ['receipt.receiptOfIncome', 'receipt.receiptOfExpense'].map((key) => html.includes(t(key)));
  expect(income).not.toBe(expense);
  return income;
};

describe('title of a receipt', () => {
  it('money received straight into the account is income, like in the wallet', () => {
    expect(isIncomeReceipt({ eventType: EventType.INCOME, category: IncomeEventCategory.CONDO_PAYMENT }, wallet)).toBe(true);
    expect(isIncomeReceipt({ eventType: EventType.INVESTMENT, isExternal: true, category: IncomeEventCategory.CONDO_PAYMENT }, account)).toBe(true);
  });

  it('what is paid from either of them is a payment', () => {
    expect(isIncomeReceipt({ eventType: EventType.EXPENSE, category: ExpenseEventCategory.ELECTRICITY }, wallet)).toBe(false);
    expect(isIncomeReceipt({ eventType: EventType.POCKET_EXPENSE, category: ExpenseEventCategory.ELECTRICITY }, account)).toBe(false);
  });
});
