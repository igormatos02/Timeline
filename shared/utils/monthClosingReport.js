import { compareMonthCheck } from '../finance/monthCheck.js';
import { endOfMonth, format, parseISO } from 'date-fns';
import { enUS, pt } from 'date-fns/locale';
import { PrintTheme } from '../config/printTheme.js';
import { ExpenseEventCategory, TimelineColor } from '../enums/index.js';
import { ClosingGroup } from '../finance/monthClosing.js';
import { formatCurrency } from './formatCurrency.js';
import { DOCUMENT_TABLE_STYLES, RECEIPT_STYLES, escapeHtml, resolveIssuer } from './receiptGenerator.js';

// Blue and red: told apart on paper also by who does not see red and green (the app's income green is not)
const SERIES = { income: TimelineColor.BLUE, outflows: TimelineColor.EXPENSE };

/** Name of a month in the language of the document, e.g. "dezembro de 2026". */
export const closingMonthLabel = (month, language = 'pt') => (
  language === 'pt' ? format(parseISO(`${month}-01`), "MMMM 'de' yyyy", { locale: pt }) : format(parseISO(`${month}-01`), 'MMMM yyyy', { locale: enUS })
);

/**
 * Printable closing of a month (computeMonthClosing): balances, income and outflows of the wallet, the account and the
 * total, what was planned and settled in the month, the tables by category and, at the end, what is still open.
 * - personNames: Map of person id -> name
 * - walletName / accountName: names of the timelines; expenseCategories: { ids, prefix } of the board's categories
 * - periodTitle: title of a closing of a period (computeMonthClosing with periodFrom); without it, up to the month
 */
export function buildMonthClosingHtml({ timeboard, currentUser, month, periodTitle = null, isCurrentMonth = false, closing, walletName, accountName, expenseCategories, personNames = new Map(), check = null, language = 'pt', t }) {
  // Already escaped by resolveIssuer
  const { timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  const tk = (key, params) => t(`monthClosing.${key}`, params);
  const title = periodTitle || tk('title', { month: closingMonthLabel(month, language) });
  const hint = isCurrentMonth ? 'hintCurrent' : 'hint';
  const wallet = walletName || tk('wallet');
  const account = accountName || tk('account');
  const places = [[wallet, closing.wallet], [account, closing.account], [tk('total'), closing.total]];

  const labelOf = ({ group, key }) => {
    if (group === ClosingGroup.INCOME) return t(`incomeCategories.${key}`);
    if (group === ClosingGroup.DEPOSIT) return t(`investmentCategories.${key}`);
    if (group === ClosingGroup.FLOW) return t(`monthFlows.${key}`);
    return t(`${expenseCategories.prefix}.${expenseCategories.ids.includes(key) ? key : ExpenseEventCategory.OTHER}`);
  };
  // Different stored categories can have the same name (unknown ones are "other"): one row each name
  const named = (rows) => [...rows.reduce((map, row) => {
    const label = labelOf(row);
    const prev = map.get(label) || { label, wallet: 0, account: 0, total: 0, percent: 0 };
    return map.set(label, {
      label, wallet: prev.wallet + row.wallet, account: prev.account + row.account, total: prev.total + row.total, percent: prev.percent + row.percent
    });
  }, new Map()).values()].sort((a, b) => b.total - a.total);

  const highest = Math.max(...places.flatMap(([, place]) => [place.income, place.outflows]), 0);
  const bar = (series, amount) => `
              <div class="flow-bar">
                <div class="flow-track"><div class="flow-fill" style="width:${highest > 0 ? (amount / highest) * 100 : 0}%;background:${SERIES[series]}"></div></div>
                <div class="flow-value">${formatCurrency(amount)}</div>
              </div>`;

  const categoryTable = (series, rows, titleKey, emptyKey) => `
          <div class="block">
            <div class="block-title"><span>${tk(titleKey)}</span><span>${formatCurrency(closing.total[series])}</span></div>
            <table class="charges-table">
              <thead><tr>
                <th>${tk('category')}</th><th class="num">${escapeHtml(wallet)}</th><th class="num">${escapeHtml(account)}</th>
                <th class="num">${tk('total')}</th><th class="share">${tk('share')}</th>
              </tr></thead>
              <tbody>${rows.length > 0 ? rows.map((row) => `
                <tr>
                  <td>${escapeHtml(row.label)}</td>
                  <td class="num">${row.wallet ? formatCurrency(row.wallet) : '—'}</td>
                  <td class="num">${row.account ? formatCurrency(row.account) : '—'}</td>
                  <td class="num strong">${formatCurrency(row.total)}</td>
                  <td class="share"><div class="share-cell"><div class="share-track"><div class="flow-fill" style="width:${row.percent}%;background:${SERIES[series]}"></div></div><span>${row.percent > 0 && row.percent < 1 ? '&lt;1' : Math.round(row.percent)}%</span></div></td>
                </tr>`).join('') : `
                <tr><td colspan="5" class="empty">${tk(emptyKey)}</td></tr>`}
              </tbody>
            </table>
          </div>`;

  // What was planned for the month (or the period) and what was really received and paid in it
  const planRows = [['income', 'income'], ['outflows', 'outflows'], ['result', 'result']].map(([key, label]) => {
    const difference = Math.round((closing.settled[key] - closing.planned[key]) * 100) / 100;
    return `
                <tr${key === 'result' ? ' class="total-row"' : ''}>
                  <td>${tk(label)}</td><td class="num">${formatCurrency(closing.planned[key])}</td><td class="num">${formatCurrency(closing.settled[key])}</td>
                  <td class="num strong">${difference > 0 ? '+' : ''}${formatCurrency(difference)}</td>
                </tr>`;
  }).join('');
  const planned = t('timeline.monthProjection');
  const settled = t('timeline.realProjection');
  const planTitle = periodTitle ? tk('planTitlePeriod', { planned, settled }) : tk('planTitle', { planned, settled, month: closingMonthLabel(month, language) });

  const lastDay = format(endOfMonth(parseISO(`${month}-01`)), 'dd/MM/yyyy');
  const openTable = (name, { rows, total }, emptyKey) => `
            <div class="open-title"><span>${escapeHtml(name)}</span><span>${formatCurrency(total)}</span></div>
            <table class="charges-table">
              <thead><tr><th class="date">${tk('date')}</th><th>${tk('description')}</th><th class="person">${tk('person')}</th><th class="num">${tk('amount')}</th></tr></thead>
              <tbody>${rows.length > 0 ? rows.map((row) => `
                <tr>
                  <td class="date">${format(parseISO(row.date), 'dd/MM/yyyy')}</td><td>${escapeHtml(row.name) || '—'}</td>
                  <td class="person">${escapeHtml(personNames.get(String(row.personId))) || '—'}</td><td class="num">${formatCurrency(row.amount)}</td>
                </tr>`).join('') : `
                <tr><td colspan="4" class="empty">${tk(emptyKey)}</td></tr>`}
              </tbody>
            </table>`;
  const { receivable, payable, moves } = closing.open;
  const signed = (amount) => `${amount > 0 ? '+' : ''}${formatCurrency(amount)}`;
  const day = (date) => format(parseISO(date), 'dd/MM/yyyy');
  // What was done outside the month it was planned for: it explains the difference between the two
  const shiftedTable = (titleKey, { rows, total }) => (rows.length === 0 ? '' : `
            <div class="open-title"><span>${tk(titleKey)}</span><span>${signed(total)}</span></div>
            <table class="charges-table">
              <thead><tr><th class="date">${tk('plannedOn')}</th><th class="date">${tk('paidOn')}</th><th>${tk('description')}</th><th class="person">${tk('person')}</th><th class="num">${tk('amount')}</th></tr></thead>
              <tbody>${rows.map((row) => `
                <tr>
                  <td class="date">${day(row.date)}</td><td class="date">${day(row.paidOn)}</td><td>${escapeHtml(row.name) || '—'}</td>
                  <td class="person">${escapeHtml(personNames.get(String(row.personId))) || '—'}</td><td class="num">${signed(row.amount)}</td>
                </tr>`).join('')}
              </tbody>
            </table>`);
  const { received, advanced } = closing.shifted;
  const period = periodTitle ? 'Period' : 'Month';
  // Real money typed by the admin for the month, when there is
  const compared = compareMonthCheck(closing, check);
  const checkLines = (result) => (result ? `<div class="tile-check">${t('monthCheck.real', { amount: formatCurrency(result.real) })} · <strong>${
    result.difference === 0 ? t('monthCheck.equal') : t('monthCheck.difference', { amount: formatCurrency(result.difference) })}</strong></div>` : '');

  return `<!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(title)} - ${timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .closing { font-size: 13px; line-height: 1.5; color: ${PrintTheme.ink}; }
        .closing-head { text-align: center; margin-bottom: 20px; }
        .closing-head .board { font-size: 14px; font-weight: 700; }
        .closing-head .title { font-size: 20px; font-weight: 800; margin: 4px 0; }
        .closing-head .hint { font-size: 11px; color: ${PrintTheme.inkMuted}; }
        .tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 24px; }
        .tile { border: 1px solid ${PrintTheme.borderStrong}; border-radius: 8px; padding: 12px 14px; }
        .tile.main { border: 2px solid ${PrintTheme.ink}; }
        .tile-label { font-size: 11px; font-weight: 700; color: ${PrintTheme.inkMuted}; }
        .tile-value { font-size: 20px; font-weight: 800; white-space: nowrap; }
        .tile-opening { font-size: 11px; color: ${PrintTheme.inkMuted}; }
        .tile-check { font-size: 11px; margin-top: 4px; }
        .block { margin-bottom: 24px; }
        .block-title { display: flex; justify-content: space-between; font-size: 14px; font-weight: 800; margin-bottom: 8px; break-after: avoid; }
        .legend { display: flex; gap: 16px; font-size: 11px; margin-bottom: 10px; }
        .legend span { display: inline-flex; align-items: center; gap: 6px; }
        .legend i { width: 10px; height: 10px; border-radius: 2px; }
        .flow-chart { break-inside: avoid; }
        .flow-row { display: grid; grid-template-columns: 110px 1fr; gap: 12px; align-items: center; margin-bottom: 12px; }
        .flow-name { font-weight: 700; overflow-wrap: anywhere; }
        .flow-bars { display: grid; gap: 2px; border-left: 1px solid ${PrintTheme.borderStrong}; }
        .flow-bar { display: grid; grid-template-columns: 1fr 100px; gap: 8px; align-items: center; }
        .flow-track { height: 14px; }
        .flow-fill { height: 100%; border-radius: 0 4px 4px 0; }
        .flow-value { font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; }
        .closing .charges-table { margin-bottom: 6px; }
        .closing .charges-table th, .closing .charges-table td { border-bottom-color: ${PrintTheme.border}; }
        .closing .charges-table tr { break-inside: avoid; }
        .closing .charges-table .strong, .closing .total-row td { font-weight: 800; }
        .closing .charges-table .share { width: 22%; }
        .share-cell { display: grid; grid-template-columns: 1fr 34px; gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
        .share-cell span { text-align: right; }
        .share-track { height: 8px; }
        .closing .charges-table th.date, .closing .charges-table td.date { white-space: nowrap; }
        .plan { break-inside: avoid; }
        .open-title { display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; margin: 12px 0 4px; break-after: avoid; }
        .closing .charges-table .date { width: 90px; }
        .closing .charges-table .person { width: 28%; }
        .note { font-size: 11px; color: ${PrintTheme.inkMuted}; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section closing">
          <div class="closing-head">
            <div class="board">${timeboardName}</div>
            ${timeboardDesc ? `<div>${timeboardDesc}</div>` : ''}
            <div class="title">${escapeHtml(title)}</div>
            <div class="hint">${tk(periodTitle ? 'hintPeriod' : hint)}</div>
          </div>

          <div class="tiles">${[[account, closing.account], [wallet, closing.wallet], [tk('total'), closing.total]].map(([name, place], index) => `
            <div class="tile${index === 2 ? ' main' : ''}"><div class="tile-label">${escapeHtml(name)}</div><div class="tile-value">${formatCurrency(place.balance)}</div><div class="tile-opening">${tk('opening')}: ${formatCurrency(place.opening)}</div>${checkLines([compared.account, compared.wallet][index])}</div>`).join('')}
          </div>

          <div class="block">
            <div class="flow-chart">
              <div class="block-title"><span>${tk('flowsTitle')}</span></div>
              <div class="legend"><span><i style="background:${SERIES.income}"></i>${tk('income')}</span><span><i style="background:${SERIES.outflows}"></i>${tk('outflows')}</span></div>
              ${places.map(([name, place]) => `
              <div class="flow-row"><div class="flow-name">${escapeHtml(name)}</div><div class="flow-bars">${bar('income', place.income)}${bar('outflows', place.outflows)}</div></div>`).join('')}
            </div>
            <div class="note">${escapeHtml(tk('transfersNote', { wallet, account }))}</div>
          </div>

          <div class="block plan">
            <div class="block-title"><span>${escapeHtml(planTitle)}</span></div>
            <table class="charges-table">
              <thead><tr><th></th><th class="num">${planned}</th><th class="num">${settled}</th><th class="num">${tk('difference')}</th></tr></thead>
              <tbody>${planRows}
              </tbody>
            </table>
            <div class="note">${tk('planHint', { planned, settled })}</div>
          </div>

          <div class="block">
            <div class="block-title"><span>${tk('shiftedTitle')}</span></div>
            ${received.rows.length + advanced.rows.length === 0 ? `<div class="note">${tk('shiftedNone')}</div>` : ''}
            ${shiftedTable(`shiftedReceived${period}`, received)}
            ${shiftedTable(`shiftedAdvanced${period}`, advanced)}
            <div class="note">${tk('shiftedHint')}</div>
          </div>

          ${categoryTable('outflows', named(closing.categories.outflows), 'outflowsByCategory', 'noOutflows')}
          ${categoryTable('income', named(closing.categories.income), 'incomeByCategory', 'noIncome')}

          <div class="block">
            <div class="block-title"><span>${tk('openTitle', { date: lastDay })}</span></div>
            <div class="note">${tk('openHint')}</div>
            ${openTable(tk('receivable'), receivable, 'noReceivable')}
            ${openTable(tk('payable'), payable, 'noPayable')}
            ${moves.rows.length > 0 ? openTable(tk('moves', { wallet, account }), moves, 'noPayable') : ''}
          </div>
        </div>
      </div>
    </body>
    </html>`;
}
