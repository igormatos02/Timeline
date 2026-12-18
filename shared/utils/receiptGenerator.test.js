import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventStatus, EventType, ExpenseEventCategory, IncomeEventCategory, TimelineType } from '../enums/index.js';
import { createT } from '../i18n/index.js';
import { formatCurrency } from './formatCurrency.js';
import { buildCondoClearanceHtml, buildHistoryHtml, buildReceiptHtml, summarizeHistoryRows, computeNextReceiptNumber, computeReceiptNumber, escapeHtml } from './receiptGenerator.js';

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

describe('receipt numbers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17));
  });
  afterEach(() => vi.useRealTimers());

  it('starts the year at 01 when the timeline has no number or one of another year', () => {
    expect(computeReceiptNumber(null)).toBe(202601);
    expect(computeReceiptNumber({ contYear: 0 })).toBe(202601);
    expect(computeReceiptNumber({ contYear: 202544 })).toBe(202601);
  });

  it('uses the number of the timeline in the same year', () => {
    expect(computeReceiptNumber({ contYear: 202607 })).toBe(202607);
    expect(computeReceiptNumber({ cont_year: 202612 })).toBe(202612);
  });

  it('keeps the number the movement already has', () => {
    expect(computeReceiptNumber({ contYear: 202607 }, { contYear: 202503 })).toBe(202503);
    expect(computeReceiptNumber({ contYear: 202607 }, { cont_year: 202602 })).toBe(202602);
  });

  it('adds one to the count and keeps its width and year', () => {
    expect(computeNextReceiptNumber(202601)).toBe(202602);
    expect(computeNextReceiptNumber(202609)).toBe(202610);
    expect(computeNextReceiptNumber(202599)).toBe(2025100);
    expect(computeNextReceiptNumber(null)).toBe(202602);
    expect(computeNextReceiptNumber(41)).toBe(42);
  });
});

describe('escapeHtml', () => {
  // Names and titles typed by users go into printable HTML: they must never become markup
  it('escapes the characters that make markup', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)"> & co')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; co');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(0)).toBe('0');
  });

  // The public receipt page (/api/receipts/code/:code) serves this HTML: typed text must never run as code
  it('keeps typed names, titles and the language out of the markup of the receipt', () => {
    const typed = '<script>x()</script>';
    const html = buildReceiptHtml({
      event: { id: 'e1', date: '2026-12-08', amount: 50, timelineId: wallet.id, eventType: EventType.INCOME, title: typed, obligationPersonName: typed },
      timeboard: { description: typed, printTemplate: `**Rua** ${typed}` },
      currentUser: { name: typed },
      timeline: wallet,
      receiptNumber: 202601,
      language: '"><script>y()</script>',
      t
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;x()&lt;/script&gt;');
    expect(html).toContain('<strong>Rua</strong>');
  });

  it('keeps typed text out of the markup of a clearance declaration', () => {
    const typed = '<img src=x onerror=y()>';
    const html = buildCondoClearanceHtml({
      timeboard: { description: 'Demo' },
      currentUser: { name: 'Admin', email: typed },
      obligationPerson: { id: 'p1', name: typed, taxId: typed, obligatorIdentification: typed },
      charges: [{ date: '2026-11-01', amount: 30, statusLabel: typed }],
      t
    });
    expect(html).not.toContain('<img');
  });
});

describe('history sent to a person', () => {
  const t = createT('pt');
  const rows = [
    { date: '2026-10-05', name: 'Quota out', status: EventStatus.RECEIVED, statusLabel: 'Recebido', amount: 100 },
    { date: '2026-11-05', name: 'Quota nov', status: EventStatus.OVERDUE, statusLabel: 'Em atraso', amount: -50.5 },
    { date: '2026-09-05', name: 'Quota set', status: EventStatus.OVERDUE, statusLabel: 'Em atraso', amount: 40 },
    { date: '2026-08-05', name: 'Quota ago', status: EventStatus.CANCELLED, statusLabel: 'Cancelado', amount: 999 }
  ];

  it('puts the owed ones first, then the paid ones, then the cancelled ones, each by date, with the totals', () => {
    const { owed, paid, cancelled, owedTotal, paidTotal } = summarizeHistoryRows(rows);
    expect([...owed, ...paid, ...cancelled].map((r) => r.name)).toEqual(['Quota set', 'Quota nov', 'Quota out', 'Quota ago']);
    expect({ owedTotal, paidTotal }).toEqual({ owedTotal: 90.5, paidTotal: 100 });
  });

  it('shows the totals paid and owed at the top and the owed rows before the paid ones', () => {
    const html = buildHistoryHtml({ timeboard: { name: 'Condo' }, entityName: 'Fração A', fromDate: '2026-06-01', toDate: '2026-12-18', rows, t });
    expect(html).toContain(`<strong>${formatCurrency(100)}</strong>`);
    expect(html).toContain(`<strong>${formatCurrency(90.5)}</strong>`);
    expect(html.indexOf('Quota nov')).toBeLessThan(html.indexOf('Quota out'));
    expect(html.indexOf('Quota out')).toBeLessThan(html.indexOf('Quota ago'));
  });
});
