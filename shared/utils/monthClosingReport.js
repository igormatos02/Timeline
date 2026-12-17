import { compareMonthCheck } from '../finance/monthCheck.js';
import { endOfMonth, format, parseISO } from 'date-fns';
import { enUS, pt } from 'date-fns/locale';
import { PrintTheme } from '../config/printTheme.js';
import { ExpenseEventCategory, MovementKind } from '../enums/index.js';
import { ClosingGroup, ClosingPlace } from '../finance/monthClosing.js';
import { formatCurrency } from './formatCurrency.js';
import { DOCUMENT_TABLE_STYLES, RECEIPT_STYLES, escapeHtml, resolveIssuer } from './receiptGenerator.js';

// Dark green and light red: the app's colors, still told apart when printed in black and white
const SERIES = { income: PrintTheme.incomeInk, outflows: PrintTheme.outflowsInk };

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

  // Income and outflows of a place as a small ring (blue / red), its share starting at the top
  const donut = (place) => {
    const sum = place.income + place.outflows;
    const share = sum > 0 ? (place.income / sum) * 100 : 0;
    const ring = (color, length, offset) => `<circle r="15.915" cx="18" cy="18" fill="none" stroke="${color}" stroke-width="5" stroke-dasharray="${length} ${100 - length}" stroke-dashoffset="${offset}"/>`;
    return `<svg class="tile-donut" viewBox="0 0 36 36" aria-hidden="true">${sum > 0
      ? ring(SERIES.income, share, 25) + ring(SERIES.outflows, 100 - share, 25 - share)
      : ring(PrintTheme.border, 100, 25)}</svg>`;
  };

  const categoryTable = (series, rows, titleKey, emptyKey) => `
          <div>
            <div class="block-title"><span>${tk(titleKey)}</span><span>${formatCurrency(closing.total[series])}</span></div>
            <table class="charges-table">
              <thead><tr><th>${tk('category')}</th><th class="num">${tk('total')}</th><th class="share">${tk('share')}</th></tr></thead>
              <tbody>${rows.length > 0 ? rows.map((row) => `
                <tr>
                  <td>${escapeHtml(row.label)}</td>
                  <td class="num strong">${formatCurrency(row.total)}</td>
                  <td class="share"><div class="share-cell"><div class="share-track"><div class="flow-fill" style="width:${row.percent}%;background:${SERIES[series]}"></div></div><span>${row.percent > 0 && row.percent < 1 ? '&lt;1' : Math.round(row.percent)}%</span></div></td>
                </tr>`).join('') : `
                <tr><td colspan="3" class="empty">${tk(emptyKey)}</td></tr>`}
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
  // Every movement received or paid in the month, day by day, to audit it against the bank statements
  const placeOf = (row) => ({
    [MovementKind.DEPOSIT_INTERNAL]: `${wallet} → ${account}`,
    [MovementKind.WITHDRAWAL]: `${account} → ${wallet}`
  }[row.kind] || (row.place === ClosingPlace.WALLET ? wallet : account));
  // The money moved between the wallet and the account goes both ways: no total
  const doneTable = (name, { rows, total }, emptyKey, hasTotal = true) => `
            <div class="open-title"><span>${escapeHtml(name)}</span><span>${hasTotal ? formatCurrency(total) : ''}</span></div>
            <table class="charges-table done-table">
              <colgroup><col class="c-date"><col class="c-date"><col class="c-receipt"><col><col class="c-place"><col class="c-num"></colgroup>
              <thead><tr><th class="date">${tk('paidOn')}</th><th class="date">${tk('plannedOn')}</th><th>${tk('doneReceipt')}</th><th>${tk('description')}</th><th>${tk('donePlace')}</th><th class="num">${tk('amount')}</th></tr></thead>
              <tbody>${rows.length > 0 ? rows.map((row) => {
                const who = escapeHtml(personNames.get(String(row.personId)));
                return `
                <tr>
                  <td class="date">${format(parseISO(row.paidOn), 'dd/MM/yyyy')}</td><td class="date">${format(parseISO(row.date), 'dd/MM/yyyy')}</td><td>${row.receiptNumber || '—'}</td>
                  <td>${escapeHtml(row.name) || '—'}${who ? ` <span class="who">· ${who}</span>` : ''}</td><td>${escapeHtml(placeOf(row))}</td><td class="num">${formatCurrency(row.amount)}</td>
                </tr>`;
              }).join('') : `
                <tr><td colspan="6" class="empty">${tk(emptyKey)}</td></tr>`}
              </tbody>
            </table>`;
  const openTable = (name, { rows, total }, emptyKey, wide = false) => `
          <div${wide ? ' class="wide"' : ''}>
            <div class="open-title"><span>${escapeHtml(name)}</span><span>${formatCurrency(total)}</span></div>
            <table class="charges-table">
              <thead><tr><th class="date">${tk('date')}</th><th>${tk('description')}</th><th class="num">${tk('amount')}</th></tr></thead>
              <tbody>${rows.length > 0 ? rows.map((row) => {
                const who = escapeHtml(personNames.get(String(row.personId)));
                return `
                <tr>
                  <td class="date">${format(parseISO(row.date), 'dd/MM/yyyy')}</td>
                  <td>${escapeHtml(row.name) || '—'}${who ? ` <span class="who">· ${who}</span>` : ''}</td><td class="num">${formatCurrency(row.amount)}</td>
                </tr>`;
              }).join('') : `
                <tr><td colspan="3" class="empty">${tk(emptyKey)}</td></tr>`}
              </tbody>
            </table>
          </div>`;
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

  const hasShifted = received.rows.length + advanced.rows.length > 0;
  // Explanations of the tables, together in small print at the end
  const notes = [
    escapeHtml(tk('transfersNote', { wallet, account })),
    tk('planHint', { planned, settled }),
    ...(hasShifted ? [tk('shiftedHint')] : []),
    tk('openHint')
  ];
  // Print template: its last line (usually the administrator) goes to the top right corner, the others in one line
  const issuerLines = timeboardDesc ? timeboardDesc.split('<br>').map((line) => line.trim()).filter(Boolean) : [];
  const cornerLine = issuerLines.length > 1 ? issuerLines.pop() : '';

  return `<!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(title)} - ${timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .closing { font-size: 11.5px; line-height: 1.4; color: ${PrintTheme.ink}; }
        .closing.receipt-section { padding: 18px 20px; }
        .closing-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid ${PrintTheme.border}; }
        .closing-head .board { font-size: 14px; font-weight: 800; }
        .closing-head .issuer, .closing-head .corner { font-size: 11px; color: ${PrintTheme.inkMuted}; }
        .closing-head .corner { max-width: 45%; text-align: right; }
        .closing-title { margin-bottom: 8px; }
        .closing-title .title { font-size: 17px; font-weight: 800; }
        .closing-title .hint { font-size: 10px; color: ${PrintTheme.inkMuted}; }
        .legend { display: flex; justify-content: flex-end; gap: 12px; font-size: 10px; margin-bottom: 4px; }
        .legend span, .tile-legend span { display: inline-flex; align-items: center; gap: 4px; }
        .legend i, .tile-legend i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; }
        .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-bottom: 14px; break-inside: avoid; }
        .tile { min-width: 0; display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 1px solid ${PrintTheme.borderStrong}; border-radius: 8px; padding: 8px 10px; }
        .tile.main { border: 2px solid ${PrintTheme.ink}; }
        .tile-label { font-size: 10px; font-weight: 700; color: ${PrintTheme.inkMuted}; }
        .tile-value { font-size: 16px; font-weight: 800; white-space: nowrap; }
        .tile-opening { font-size: 9.5px; color: ${PrintTheme.inkMuted}; }
        .tile-check { font-size: 9.5px; margin-top: 2px; }
        .tile-flows { display: flex; align-items: center; gap: 6px; }
        .tile-donut { width: 34px; height: 34px; flex: none; }
        .tile-legend { display: grid; gap: 1px; font-size: 9.5px; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .block { margin-bottom: 12px; }
        .block-title { display: flex; justify-content: space-between; font-size: 12.5px; font-weight: 800; margin-bottom: 4px; break-after: avoid; }
        .pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; margin-bottom: 12px; }
        .pair .wide { grid-column: 1 / -1; }
        .closing .charges-table { margin-bottom: 4px; font-size: 11px; }
        .closing .charges-table th, .closing .charges-table td { padding: 3px 6px; border-bottom-color: ${PrintTheme.border}; }
        .closing .charges-table th { font-size: 9px; }
        .closing .charges-table tr { break-inside: avoid; }
        .closing .charges-table .strong, .closing .total-row td { font-weight: 800; }
        .closing .charges-table .share { width: 34%; }
        .share-cell { display: grid; grid-template-columns: 1fr 30px; gap: 6px; align-items: center; font-variant-numeric: tabular-nums; }
        .share-cell span { text-align: right; }
        .share-track { height: 6px; }
        .flow-fill { height: 100%; border-radius: 0 3px 3px 0; }
        .closing .charges-table .date { width: 72px; white-space: nowrap; }
        .closing .charges-table .person { width: 24%; }
        .who { color: ${PrintTheme.inkMuted}; }
        .plan { break-inside: avoid; }
        .open-title { display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 700; margin: 6px 0 2px; break-after: avoid; }
        .done-table { table-layout: fixed; width: 100%; }
        .done-table .c-date { width: 78px; } .done-table .c-receipt { width: 62px; } .done-table .c-place { width: 110px; } .done-table .c-num { width: 80px; }
        .done-table td { overflow-wrap: anywhere; }
        .done-hint { font-size: 9.5px; color: ${PrintTheme.inkMuted}; margin: -4px 0 4px; }
        .notes { margin-top: 10px; padding-top: 6px; border-top: 1px solid ${PrintTheme.border}; font-size: 9px; color: ${PrintTheme.inkMuted}; }
        .notes p + p { margin-top: 2px; }
        @media print {
          /* The margin is inside the document: some browsers (Safari) ignore the page margins of @page */
          .container { max-width: none; }
          .closing.receipt-section { border: none; padding: 8mm; }
          @page { size: A4 portrait; margin: 0; }
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section closing">
          <div class="closing-head">
            <div>
              <div class="board">${timeboardName}</div>
              ${issuerLines.length > 0 ? `<div class="issuer">${issuerLines.join(' · ')}</div>` : ''}
            </div>
            ${cornerLine ? `<div class="corner">${cornerLine}</div>` : ''}
          </div>
          <div class="closing-title">
            <div class="title">${escapeHtml(title)}</div>
            <div class="hint">${tk(periodTitle ? 'hintPeriod' : hint)}</div>
          </div>

          <div class="legend"><span><i style="background:${SERIES.income}"></i>${tk('income')}</span><span><i style="background:${SERIES.outflows}"></i>${tk('outflows')}</span></div>
          <div class="tiles">${[[account, closing.account], [wallet, closing.wallet], [tk('total'), closing.total]].map(([name, place], index) => `
            <div class="tile${index === 2 ? ' main' : ''}">
              <div>
                <div class="tile-label">${escapeHtml(name)}</div><div class="tile-value">${formatCurrency(place.balance)}</div>
                <div class="tile-opening">${tk('opening')}: ${formatCurrency(place.opening)}</div>${checkLines([compared.account, compared.wallet][index])}
              </div>
              <div class="tile-flows">${donut(place)}<div class="tile-legend"><span><i style="background:${SERIES.income}"></i>${formatCurrency(place.income)}</span><span><i style="background:${SERIES.outflows}"></i>${formatCurrency(place.outflows)}</span></div></div>
            </div>`).join('')}
          </div>

          <div class="block plan">
            <div class="block-title"><span>${escapeHtml(planTitle)}</span></div>
            <table class="charges-table">
              <thead><tr><th></th><th class="num">${planned}</th><th class="num">${settled}</th><th class="num">${tk('difference')}</th></tr></thead>
              <tbody>${planRows}
              </tbody>
            </table>
          </div>
${hasShifted ? `
          <div class="block">
            <div class="block-title"><span>${tk('shiftedTitle')}</span></div>
            ${shiftedTable(`shiftedReceived${period}`, received)}
            ${shiftedTable(`shiftedAdvanced${period}`, advanced)}
          </div>` : ''}

          <div class="pair">
            ${categoryTable('outflows', named(closing.categories.outflows), 'outflowsByCategory', 'noOutflows')}
            ${categoryTable('income', named(closing.categories.income), 'incomeByCategory', 'noIncome')}
          </div>

          <div class="block-title"><span>${tk('openTitle', { date: lastDay })}</span></div>
          <div class="pair">
            ${openTable(tk('receivable'), receivable, 'noReceivable')}
            ${openTable(tk('payable'), payable, 'noPayable')}
            ${moves.rows.length > 0 ? openTable(tk('moves', { wallet, account }), moves, 'noPayable', true) : ''}
          </div>

          <div class="block done">
            <div class="block-title"><span>${periodTitle ? tk('doneTitlePeriod') : tk('doneTitle', { month: closingMonthLabel(month, language) })}</span></div>
            <div class="done-hint">${tk('doneHint')}</div>
            ${doneTable(tk('doneReceived'), closing.done.income, 'noIncome')}
            ${doneTable(tk('donePaid'), closing.done.outflows, 'noOutflows')}
            ${closing.done.moves.rows.length > 0 ? doneTable(tk('doneMoves', { wallet, account }), closing.done.moves, 'noPayable', false) : ''}
          </div>

          <div class="notes">${notes.map((note) => `<p>${note}</p>`).join('')}</div>
        </div>
      </div>
    </body>
    </html>`;
}
