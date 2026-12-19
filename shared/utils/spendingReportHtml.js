import { format, parseISO } from 'date-fns';
import { pt, enUS } from 'date-fns/locale';
import { formatCurrency } from './formatCurrency.js';
import { DOCUMENT_TABLE_STYLES, RECEIPT_STYLES, escapeHtml, resolveIssuer } from './receiptGenerator.js';
import { PrintTheme } from '../config/printTheme.js';

const K = 'timeboardSettings.reports.spending';

// Small two-column table: a name and its amount, with the total at the end
const totalsTable = ({ header, items, total, t }) => `
          <table class="charges-table totals">
            <thead><tr><th>${escapeHtml(header)}</th><th class="num">${t(`${K}.colAmount`)}</th></tr></thead>
            <tbody>
              ${items.map(({ label, total: amount }) => `<tr><td>${escapeHtml(label)}</td><td class="num">${formatCurrency(amount)}</td></tr>`).join('')}
              <tr class="total-row"><td>${t(`${K}.total`)}</td><td class="num">${formatCurrency(total)}</td></tr>
            </tbody>
          </table>`;

// Main figures of a report in a row of boxes, the last one in bold: [{ label, value, note }]
const tilesHtml = (tiles) => `
          <div class="tiles" style="grid-template-columns: repeat(${tiles.length}, minmax(0, 1fr))">${tiles.map(({ label, value, note }, index) => `
            <div class="tile${index === tiles.length - 1 ? ' main' : ''}">
              <div class="tile-label">${escapeHtml(label)}</div>
              <div class="tile-value">${escapeHtml(value)}</div>
              ${note ? `<div class="tile-note">${escapeHtml(note)}</div>` : ''}
            </div>`).join('')}
          </div>`;

// Page of a period report, with the compact head of the month closing: condominium and issuer on one line, then the
// title with the period and the place, then the body
function documentShell({ timeboard, currentUser, title, from, to, placeLabel, body, language, t, landscape = false }) {
  const isPt = language === 'pt';
  const dateLocale = isPt ? pt : enUS;
  const longDateFormat = isPt ? "dd 'de' MMMM 'de' yyyy" : 'MMMM dd, yyyy';
  const { timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  // Print template: its last line (usually the administrator) goes to the top right corner, the others in one line
  const issuerLines = timeboardDesc ? timeboardDesc.split('<br>').map((line) => line.trim()).filter(Boolean) : [];
  const cornerLine = issuerLines.length > 1 ? issuerLines.pop() : '';
  const period = t('timeboardSettings.reports.debtors.fromTo', {
    from: `<strong>${format(parseISO(from), longDateFormat, { locale: dateLocale })}</strong>`,
    to: `<strong>${format(parseISO(to), longDateFormat, { locale: dateLocale })}</strong>`
  });
  const place = placeLabel ? t(`${K}.place`, { place: `<strong>${escapeHtml(placeLabel)}</strong>` }) : '';
  return `<!DOCTYPE html>
    <html lang="${escapeHtml(language)}">
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(title)} - ${timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        .history { font-size: 11.5px; line-height: 1.4; color: ${PrintTheme.ink}; }
        .history.receipt-section { padding: 18px 20px; }
        .report-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 8px; margin-bottom: 8px; border-bottom: 1px solid ${PrintTheme.border}; }
        .report-head .board { font-size: 14px; font-weight: 800; }
        .report-head .issuer, .report-head .corner { font-size: 11px; color: ${PrintTheme.inkMuted}; }
        .report-head .corner { max-width: 45%; text-align: right; }
        .report-title { margin-bottom: 10px; }
        .report-title .title { font-size: 17px; font-weight: 800; }
        .report-title .hint { font-size: 10.5px; color: ${PrintTheme.inkMuted}; }
        .tiles { display: grid; gap: 8px; margin-bottom: 12px; break-inside: avoid; }
        .tile { min-width: 0; border: 1px solid ${PrintTheme.borderStrong}; border-radius: 8px; padding: 8px 10px; }
        .tile.main { border: 2px solid ${PrintTheme.ink}; }
        .tile-label { font-size: 10px; font-weight: 700; color: ${PrintTheme.inkMuted}; }
        .tile-value { font-size: 16px; font-weight: 800; white-space: nowrap; }
        .tile-note { font-size: 9.5px; color: ${PrintTheme.inkMuted}; }
        .block-title { font-size: 12.5px; font-weight: 800; margin: 4px 0; break-after: avoid; }
        .history .year-title { font-size: 13.5px; font-weight: 800; margin: 16px 0 6px; border-bottom: 2px solid ${PrintTheme.ink}; padding-bottom: 3px; break-after: avoid; }
        .history .services { margin: 0 0 6px; font-size: 10.5px; }
        .history .charges-table { margin-bottom: 8px; font-size: 11px; }
        .history .charges-table th, .history .charges-table td { padding: 3px 6px; border-bottom-color: ${PrintTheme.border}; }
        .history .charges-table th { font-size: 9px; }
        .history .charges-table tr { break-inside: avoid; }
        .charges-table .group-row td { font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; padding-top: 10px; }
        .charges-table .subtotal-row td { font-weight: 700; font-style: italic; }
        .charges-table .total-row td { font-weight: 800; border-top: 2px solid ${PrintTheme.ink}; }
        .charges-table .internal td { font-style: italic; color: ${PrintTheme.inkMuted}; }
        .history .owed { font-style: italic; }
        .history .note { font-size: 9.5px; color: ${PrintTheme.inkMuted}; margin-top: 4px; }
        .fees-table th, .fees-table td { white-space: nowrap; font-size: 9.5px; }
        @media print {
          .container { max-width: none; }
          .history.receipt-section { border: none; padding: 8mm; }
          ${landscape ? '@page { size: A4 landscape; margin: 0; }' : ''}
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section history">
          <div class="report-head">
            <div>
              <div class="board">${timeboardName}</div>
              ${issuerLines.length > 0 ? `<div class="issuer">${issuerLines.join(' · ')}</div>` : ''}
            </div>
            ${cornerLine ? `<div class="corner">${cornerLine}</div>` : ''}
          </div>
          <div class="report-title">
            <div class="title">${escapeHtml(title)}</div>
            <div class="hint">${period}${place ? ` · ${place}` : ''}</div>
          </div>
          ${body}
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Printable spending report (spending of a period, building improvements...): the figures and the totals per key of
 * the whole period, then one section per year with the services done (optional), the payments per key by date and the
 * year's total.
 * - report: groupSpending() result; keyLabel(key): name of a key (category, entity...); keyHeader: its column title
 * - detailHeader / detailOf(row): the third column (entity of an expense, notes of a work...)
 * - summary: [{ label, value, note }] figures shown first in boxes (what came in, spent, difference...)
 * - placeLabel: where the money was ('' for everywhere); placeName(row): the place column (only when showPlace)
 */
export function buildSpendingReportHtml({
  timeboard, currentUser, title, from, to, placeLabel = '', summary = [], report,
  keyLabel, keyHeader, detailHeader, detailOf, showServices = false, showPlace = false, placeName = () => '',
  language = 'pt', t
}) {
  const hasReceipts = report.years.some((year) => year.groups.some((group) => group.rows.some((row) => row.receiptNumber)));
  const columns = 4 + (hasReceipts ? 1 : 0) + (showPlace ? 1 : 0);
  const labelled = (items) => items.map((item) => ({ ...item, label: keyLabel(item.key) }));

  const yearHtml = (year) => `
          <h3 class="year-title">${escapeHtml(year.year)}</h3>
          ${showServices && year.services.length > 0 ? `
          <div class="services"><strong>${t(`${K}.services`)}:</strong> ${year.services.map(escapeHtml).join(' · ')}</div>` : ''}
          <table class="charges-table">
            <thead>
              <tr>
                <th>${t(`${K}.colDate`)}</th>
                <th>${t(`${K}.colDescription`)}</th>
                <th>${escapeHtml(detailHeader)}</th>
                ${hasReceipts ? `<th>${t(`${K}.colReceipt`)}</th>` : ''}
                ${showPlace ? `<th>${t(`${K}.colPlace`)}</th>` : ''}
                <th class="num">${t(`${K}.colAmount`)}</th>
              </tr>
            </thead>
            <tbody>
              ${year.groups.map((group) => `
              <tr class="group-row"><td colspan="${columns}">${escapeHtml(keyLabel(group.key))}</td></tr>
              ${group.rows.map((row) => `
              <tr>
                <td>${format(parseISO(row.day), 'dd/MM/yyyy')}</td>
                <td>${escapeHtml(row.title) || '—'}</td>
                <td>${escapeHtml(detailOf(row)) || '—'}</td>
                ${hasReceipts ? `<td>${escapeHtml(row.receiptNumber) || '—'}</td>` : ''}
                ${showPlace ? `<td>${escapeHtml(placeName(row)) || '—'}</td>` : ''}
                <td class="num">${formatCurrency(row.amount)}</td>
              </tr>`).join('')}
              <tr class="subtotal-row"><td colspan="${columns - 1}">${t(`${K}.subtotal`)}</td><td class="num">${formatCurrency(group.total)}</td></tr>`).join('')}
              <tr class="total-row"><td colspan="${columns - 1}">${t(`${K}.yearTotal`, { year: year.year })}</td><td class="num">${formatCurrency(year.total)}</td></tr>
            </tbody>
          </table>`;

  const body = report.count === 0 ? `<p class="empty">${t(`${K}.empty`)}</p>` : `
          ${tilesHtml(summary)}
          ${totalsTable({ header: keyHeader, items: labelled(report.byKey), total: report.total, t })}
          ${report.years.map(yearHtml).join('')}`;
  return documentShell({ timeboard, currentUser, title, from, to, placeLabel, body, language, t });
}

/**
 * Printable statement of a period: the balance at the start, what came in and went out, the balance at the end; then
 * each month with its balance at the start, its movements by date and its balance at the end. Internal moves (between
 * the wallet and the bank, or the reserves) are listed apart and never counted.
 * - categoryOf(row) / entityOf(row) / placeName(row): the texts of a row; showPlace: the place column (whole board)
 */
export function buildMovementsReportHtml({
  timeboard, currentUser, title, from, to, placeLabel = '', report, categoryOf, entityOf, showPlace = false,
  placeName = () => '', language = 'pt', t
}) {
  const dateLocale = language === 'pt' ? pt : enUS;
  const columns = 6 + (showPlace ? 1 : 0);
  const lead = columns - 2;
  const money = (value) => (value ? formatCurrency(value) : '');
  const monthHtml = (month) => `
              <tr class="group-row"><td colspan="${columns}">${escapeHtml(format(parseISO(`${month.month}-01`), 'MMMM yyyy', { locale: dateLocale }))}</td></tr>
              <tr class="subtotal-row"><td colspan="${lead}">${t(`${K}.monthOpening`)}</td><td colspan="2" class="num">${formatCurrency(month.opening)}</td></tr>
              ${month.rows.map((row) => `
              <tr class="${row.internal ? 'internal' : ''}">
                <td>${format(parseISO(row.day), 'dd/MM/yyyy')}</td>
                <td>${escapeHtml(row.title) || '—'}</td>
                <td>${escapeHtml(categoryOf(row)) || '—'}</td>
                <td>${escapeHtml(entityOf(row)) || '—'}</td>
                ${showPlace ? `<td>${escapeHtml(placeName(row)) || '—'}</td>` : ''}
                ${row.internal
                  ? `<td colspan="2" class="num">${t(`${K}.internal`)} · ${formatCurrency(row.amount)}</td>`
                  : `<td class="num">${money(row.in)}</td><td class="num">${money(row.out)}</td>`}
              </tr>`).join('')}
              <tr class="subtotal-row"><td colspan="${lead}">${t(`${K}.monthTotals`)}</td><td class="num">${formatCurrency(month.totalIn)}</td><td class="num">${formatCurrency(month.totalOut)}</td></tr>
              <tr class="total-row"><td colspan="${lead}">${t(`${K}.monthClosing`)}</td><td colspan="2" class="num">${formatCurrency(month.closing)}</td></tr>`;
  const summary = [
    [t(`${K}.openingBalance`), report.opening],
    [t(`${K}.totalIn`), report.totalIn],
    [t(`${K}.totalOut`), report.totalOut],
    [t(`${K}.closingBalance`), report.closing]
  ].map(([label, value]) => ({ label, value: formatCurrency(value) }));
  const body = `
          ${tilesHtml(summary)}
          ${report.count === 0 ? `<p class="empty">${t(`${K}.emptyMovements`)}</p>` : `
          <table class="charges-table">
            <thead>
              <tr>
                <th>${t(`${K}.colDate`)}</th>
                <th>${t(`${K}.colDescription`)}</th>
                <th>${t(`${K}.colCategory`)}</th>
                <th>${t(`${K}.colEntity`)}</th>
                ${showPlace ? `<th>${t(`${K}.colPlace`)}</th>` : ''}
                <th class="num">${t(`${K}.colIn`)}</th>
                <th class="num">${t(`${K}.colOut`)}</th>
              </tr>
            </thead>
            <tbody>${report.months.map(monthHtml).join('')}
            </tbody>
          </table>`}`;
  return documentShell({ timeboard, currentUser, title, from, to, placeLabel, body, language, t });
}

/**
 * Printable state of the reserves: the balance at the start and at the end of all of them, a line per reserve, then
 * each reserve with its movements by date. kindOf(row): what a movement is (transfer, payment...).
 */
export function buildReservesReportHtml({ timeboard, currentUser, title, from, to, report, kindOf, language = 'pt', t }) {
  const money = (value) => (value ? formatCurrency(value) : '');
  const tiles = [
    [t(`${K}.openingBalance`), report.opening],
    [t(`${K}.totalIn`), report.totalIn],
    [t(`${K}.totalOut`), report.totalOut],
    [t(`${K}.closingBalance`), report.closing]
  ].map(([label, value]) => ({ label, value: formatCurrency(value) }));
  const reserveHtml = (reserve) => `
          <div class="block-title">${escapeHtml(reserve.name)}</div>
          <table class="charges-table">
            <thead><tr><th>${t(`${K}.colDate`)}</th><th>${t(`${K}.colDescription`)}</th><th>${t(`${K}.colType`)}</th><th class="num">${t(`${K}.colIn`)}</th><th class="num">${t(`${K}.colOut`)}</th></tr></thead>
            <tbody>
              <tr class="subtotal-row"><td colspan="3">${t(`${K}.openingBalance`)}</td><td colspan="2" class="num">${formatCurrency(reserve.opening)}</td></tr>
              ${reserve.rows.length === 0 ? `<tr><td colspan="5" class="empty">${t(`${K}.emptyMovements`)}</td></tr>` : reserve.rows.map((row) => `
              <tr>
                <td>${format(parseISO(row.day), 'dd/MM/yyyy')}</td><td>${escapeHtml(row.title) || '—'}</td><td>${escapeHtml(kindOf(row)) || '—'}</td>
                <td class="num">${money(row.in)}</td><td class="num">${money(row.out)}</td>
              </tr>`).join('')}
              <tr class="total-row"><td colspan="3">${t(`${K}.closingBalance`)}</td><td colspan="2" class="num">${formatCurrency(reserve.closing)}</td></tr>
            </tbody>
          </table>`;
  const body = report.reserves.length === 0 ? `<p class="empty">${t(`${K}.emptyReserves`)}</p>` : `
          ${tilesHtml(tiles)}
          <table class="charges-table">
            <thead><tr><th>${t(`${K}.colReserve`)}</th><th class="num">${t(`${K}.colStart`)}</th><th class="num">${t(`${K}.totalIn`)}</th><th class="num">${t(`${K}.totalOut`)}</th><th class="num">${t(`${K}.colEnd`)}</th></tr></thead>
            <tbody>
              ${report.reserves.map((reserve) => `<tr><td>${escapeHtml(reserve.name)}</td><td class="num">${formatCurrency(reserve.opening)}</td><td class="num">${formatCurrency(reserve.totalIn)}</td><td class="num">${formatCurrency(reserve.totalOut)}</td><td class="num">${formatCurrency(reserve.closing)}</td></tr>`).join('')}
              <tr class="total-row"><td>${t(`${K}.total`)}</td><td class="num">${formatCurrency(report.opening)}</td><td class="num">${formatCurrency(report.totalIn)}</td><td class="num">${formatCurrency(report.totalOut)}</td><td class="num">${formatCurrency(report.closing)}</td></tr>
            </tbody>
          </table>
          ${report.reserves.map(reserveHtml).join('')}`;
  return documentShell({ timeboard, currentUser, title, from, to, placeLabel: '', body, language, t });
}

/**
 * Printable fees per unit in a year (A4 landscape): a line per unit with what it paid and owes in each month, by the
 * due date. ownerOf(unit): the owner's name, or '' to show only the unit (the list is shown to the whole building).
 */
export function buildUnitFeesReportHtml({ timeboard, currentUser, title, year, report, ownerOf = null, language = 'pt', t }) {
  const dateLocale = language === 'pt' ? pt : enUS;
  const monthNames = Array.from({ length: 12 }, (_, index) => format(new Date(Number(year), index, 1), 'MMM', { locale: dateLocale }));
  const cell = ({ paid, owed }) => [
    paid ? formatCurrency(paid) : '',
    owed ? `<span class="owed">(${formatCurrency(owed)})</span>` : ''
  ].filter(Boolean).join('<br>');
  const tiles = [
    { label: t(`${K}.owed`), value: formatCurrency(report.owed) },
    { label: t(`${K}.paid`), value: formatCurrency(report.paid) }
  ];
  const lead = ownerOf ? 2 : 1;
  const body = report.units.length === 0 ? `<p class="empty">${t(`${K}.emptyUnits`)}</p>` : `
          ${tilesHtml(tiles)}
          <table class="charges-table fees-table">
            <thead><tr>
              <th>${t(`${K}.colUnit`)}</th>${ownerOf ? `<th>${t(`${K}.colOwner`)}</th>` : ''}
              ${monthNames.map((name) => `<th class="num">${escapeHtml(name)}</th>`).join('')}
              <th class="num">${t(`${K}.paid`)}</th><th class="num">${t(`${K}.owed`)}</th>
            </tr></thead>
            <tbody>
              ${report.units.map((unit) => `
              <tr>
                <td>${escapeHtml(unit.unit)}</td>${ownerOf ? `<td>${escapeHtml(ownerOf(unit)) || '—'}</td>` : ''}
                ${unit.months.map((month) => `<td class="num">${cell(month)}</td>`).join('')}
                <td class="num">${formatCurrency(unit.paid)}</td><td class="num">${unit.owed ? `<span class="owed">${formatCurrency(unit.owed)}</span>` : ''}</td>
              </tr>`).join('')}
              <tr class="total-row">
                <td colspan="${lead}">${t(`${K}.total`)}</td>
                ${report.months.map((month) => `<td class="num">${cell(month)}</td>`).join('')}
                <td class="num">${formatCurrency(report.paid)}</td><td class="num">${formatCurrency(report.owed)}</td>
              </tr>
            </tbody>
          </table>
          <div class="note">${t(`${K}.owedNote`)}</div>`;
  return documentShell({
    timeboard, currentUser, title, from: `${year}-01-01`, to: `${year}-12-31`, placeLabel: '', body, language, t, landscape: true
  });
}
