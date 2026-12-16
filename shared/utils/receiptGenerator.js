/**
 * Utility to generate a high quality 50% / 50% split Receipt & Counterfoil (Canhoto) HTML
 * that can be rendered inside a print frame or modal for preview, printing and saving as PDF.
 */
import { format, parseISO } from 'date-fns';
import { pt, enUS } from 'date-fns/locale';
import { formatCurrency } from './formatCurrency.js';
import { EventType, ClearanceDocumentType, TIMELINE_COLOR_PRESETS, ReceiptPart } from '../enums/index.js';
import { PrintTheme } from '../config/printTheme.js';
import qrcode from 'qrcode-generator';

/**
 * Computa o número de recibo baseado na timeline (cont_year) e ano corrente:
 * - Se cont_year for nulo ou 0 -> ${anoCorrente}01 (ex: 202601)
 * - Se o ano de cont_year for igual ao ano corrente -> usa cont_year
 * - Se o ano de cont_year for diferente do ano corrente -> reseta para ${anoCorrente}01
 */
export function computeReceiptNumber(timeline, event = null) {
  // Regra Nova: Se o evento já tiver em seu status cont_year, usa o cont_year do status do evento
  const eventContYear = event?.contYear !== undefined && event?.contYear !== null
    ? Number(event.contYear)
    : (event?.cont_year !== undefined && event?.cont_year !== null ? Number(event.cont_year) : 0);

  if (eventContYear && eventContYear > 0) {
    return eventContYear;
  }

  // Regra Anterior: Baseado na timeline
  const currentYear = new Date().getFullYear();
  const rawContYear = timeline?.contYear !== undefined && timeline?.contYear !== null
    ? Number(timeline.contYear)
    : (timeline?.cont_year !== undefined && timeline?.cont_year !== null ? Number(timeline.cont_year) : 0);

  if (!rawContYear || rawContYear === 0) {
    return Number(`${currentYear}01`);
  }

  const strVal = String(rawContYear);
  if (strVal.length >= 4) {
    const valYear = parseInt(strVal.substring(0, 4), 10);
    if (valYear === currentYear) {
      return rawContYear;
    }
  }

  return Number(`${currentYear}01`);
}

/**
 * Computa o próximo valor a ser salvo na timeline após a impressão ($cont + 1):
 * Ex: se gerou 202601 -> próximo é 202602
 */
export function computeNextReceiptNumber(currentReceiptNum) {
  const currentYear = new Date().getFullYear();
  if (!currentReceiptNum) {
    return Number(`${currentYear}02`);
  }

  const strVal = String(currentReceiptNum);
  if (strVal.length > 4) {
    const yearPart = strVal.substring(0, 4);
    const countPart = strVal.substring(4);
    const nextCount = parseInt(countPart, 10) + 1;
    const paddedCount = String(nextCount).padStart(countPart.length, '0');
    return Number(`${yearPart}${paddedCount}`);
  }

  return Number(currentReceiptNum) + 1;
}

function resolveObligator({ obligationPerson, persons = [], event = null }) {
  const personId = obligationPerson?.id || event?.obligationPersonId || event?.obligation_person_id;
  const livePerson = (personId && Array.isArray(persons) && persons.length > 0)
    ? (persons.find((p) => p.id === personId) || obligationPerson)
    : obligationPerson;

  const obligatorName = livePerson?.name || livePerson?.personName || event?.obligationPersonName || event?.obligation_person_name || '';
  const obligatorIdCode = livePerson?.obligatorIdentification || livePerson?.obligator_identification || livePerson?.identification || livePerson?.taxId || livePerson?.tax_id || event?.obligatorIdentification || event?.obligator_identification || event?.obligationIdentifier || '';
  const obligatorTaxId = livePerson?.taxId || livePerson?.tax_id || '';
  const obligatorDetails = [
    obligatorName,
    obligatorIdCode ? `ID: ${obligatorIdCode}` : '',
    obligatorTaxId ? `NIF/CPF: ${obligatorTaxId}` : ''
  ].filter(Boolean).join(' • ');

  return { obligatorName, obligatorDetails };
}

export function resolveIssuer({ timeboard, currentUser, t }) {
  const adminName = currentUser?.name || currentUser?.user_metadata?.full_name || currentUser?.email || t('email.roleAdmin');
  const timeboardName = timeboard?.description || t('receipt.timeboard');
  const rawPrintTemplate = timeboard?.print_template ?? timeboard?.printTemplate ?? '';
  const timeboardDesc = rawPrintTemplate
    ? String(rawPrintTemplate)
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/~~(.*?)~~/g, '<del>$1</del>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>')
    : '';
  return { adminName, timeboardName, timeboardDesc };
}

export const RECEIPT_STYLES = `
        * { box-sizing: border-box; margin: 0; padding: 0; }
        .verify-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; padding-top: 8px; border-top: 1px dashed ${PrintTheme.border}; }
        .verify-qr svg { display: block; width: 64px; height: 64px; }
        .verify-code { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 12px; font-weight: 700; letter-spacing: 1px; color: ${PrintTheme.ink}; }
        .verify-hint { font-size: 10px; color: ${PrintTheme.muted}; }
        .electronic-note { max-width: 240px; font-size: 10px; line-height: 1.4; text-align: right; color: ${PrintTheme.muted}; font-style: italic; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          color: ${PrintTheme.inkSoft};
          background: ${PrintTheme.paper};
          padding: 24px;
        }
        .container {
          max-width: 820px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 0;
          background: ${PrintTheme.paper};
        }
        .receipt-section {
          padding: 28px 24px;
          border: 1px solid ${PrintTheme.borderStrong};
          border-radius: 8px;
          background: ${PrintTheme.paper};
        }
        .divider {
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          margin: 18px 0;
          border-top: 2px dashed ${PrintTheme.faint};
        }
        .divider-tag {
          position: absolute;
          background: ${PrintTheme.paper};
          padding: 2px 14px;
          font-size: 11px;
          color: ${PrintTheme.muted};
          letter-spacing: 0.1em;
          text-transform: uppercase;
          font-weight: 700;
        }
        .header-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          margin-bottom: 12px;
        }
        .brand-title {
          font-size: 18px;
          font-weight: 800;
          color: ${PrintTheme.ink};
          letter-spacing: -0.02em;
        }
        .brand-desc {
          font-size: 12px;
          color: ${PrintTheme.muted};
          margin-top: 2px;
        }
        .badge-tag {
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          padding: 4px 10px;
          border-radius: 6px;
          background: ${PrintTheme.panelAlt};
          color: ${PrintTheme.inkMuted};
          border: 1px solid ${PrintTheme.border};
        }
        .receipt-number-tag {
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.04em;
          padding: 4px 10px;
          border-radius: 6px;
          background: ${PrintTheme.accentTint};
          color: ${PrintTheme.accentInk};
          border: 1px solid ${PrintTheme.accentBorder};
          font-variant-numeric: tabular-nums;
        }
        .receipt-type {
          font-size: 15px;
          font-weight: 800;
          color: ${PrintTheme.link};
          margin-bottom: 16px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .grid-table {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          background: ${PrintTheme.panel};
          border: 1px solid ${PrintTheme.border};
          border-radius: 8px;
          padding: 14px;
          margin-bottom: 16px;
        }
        .cell {
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .cell.full {
          grid-column: 1 / -1;
        }
        .cell.amount-cell {
          text-align: right;
          align-items: flex-end;
        }
        .label {
          font-size: 10px;
          font-weight: 700;
          color: ${PrintTheme.muted};
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .value {
          font-size: 13px;
          color: ${PrintTheme.inkSoft};
        }
        .concept-badge-row {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 6px;
          margin-top: 4px;
        }
        .concept-badge {
          display: inline-block;
          font-size: 10px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          padding: 3px 8px;
          border-radius: 4px;
          background: ${PrintTheme.accentTintStrong};
          color: ${PrintTheme.accentInkDeep};
          border: 1px solid ${PrintTheme.accentBorder};
        }
        .concept-title {
          font-size: 14px;
          font-weight: 800;
          color: ${PrintTheme.ink};
        }
        .value.strong {
          font-weight: 700;
          color: ${PrintTheme.ink};
        }
        .value.amount {
          font-size: 18px;
          font-weight: 800;
          color: ${PrintTheme.ink};
        }
        .footer-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          margin-top: 14px;
          padding-top: 12px;
        }
        .issuer-info {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .signature-box {
          width: 200px;
          text-align: center;
        }
        .signature-line {
          border-bottom: 1px solid ${PrintTheme.ink};
          margin-bottom: 4px;
        }
        .signature-label {
          font-size: 11px;
          color: ${PrintTheme.muted};
          font-weight: 600;
        }
        @media print {
          body {
            padding: 0;
            background: ${PrintTheme.paper};
          }
          .receipt-section {
            border: 1px solid ${PrintTheme.printInk};
          }
          .divider {
            border-top: 2px dashed ${PrintTheme.printInk};
          }
          @page {
            size: A4 portrait;
            margin: 12mm;
          }
        }
        .statement {
          font-size: 14px;
          line-height: 1.6;
          margin-bottom: 16px;
        }
`;

// QR code (SVG) of a receipt's verification page
const qrSvg = (url) => {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  return qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
};

export function buildReceiptHtml({
  event,
  timeboard,
  timeline,
  receiptNumber = null,
  currentUser,
  obligationPerson,
  persons = [],
  language = 'pt',
  t,
  paymentDate = null,
  // Receipt code (receipt_codes) and its verification page: printed with a QR code
  receiptCode = null,
  verifyUrl = null,
  // Receipt and stub (administration's print), only the receipt (sent to the payer) or only the stub (archive)
  parts = ReceiptPart.BOTH
}) {
  const isIncome = event?.eventType === EventType.INCOME;
  const isPt = language === 'pt';
  const dateLocale = isPt ? pt : enUS;

  // Title of receipt
  const receiptTypeLabel = isIncome
    ? t('receipt.receiptOfIncome')
    : t('receipt.receiptOfExpense');

  // Party labels:
  // Recebimento (Income): Pago por: [Obligator], Recebido por: [Admin / Timeboard]
  // Pagamento (Expense): Pago por: [Admin / Timeboard], Recebido de: [Obligator]
  const payerLabel = t('receipt.paidBy');
  const receiverLabel = isIncome ? t('receipt.receivedBy') : t('receipt.paidTo');

  const { obligatorName, obligatorDetails } = resolveObligator({ obligationPerson, persons, event });
  const { adminName, timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });

  const partyA = isIncome
    ? { role: payerLabel, entity: obligatorDetails || '' }
    : { role: payerLabel, entity: timeboardName };

  const partyB = isIncome
    ? { role: receiverLabel, entity: timeboardName }
    : { role: receiverLabel, entity: obligatorDetails || '' };

  // Date written on the receipt: chosen in the receipt modal, defaulting to the event date
  const eventDate = paymentDate ? parseISO(paymentDate) : (event?.date ? parseISO(event.date) : new Date());
  const formattedDate = format(
    eventDate,
    isPt ? "dd 'de' MMMM 'de' yyyy" : "MMMM dd, yyyy",
    { locale: dateLocale }
  );

  const amountFormatted = formatCurrency(Math.abs(Number(event?.amount || 0)));
  const conceptText = event?.title || event?.description || '';

  const renderSection = (badgeText, isStub = false) => `
    <div class="receipt-section ${isStub ? 'stub' : 'main-receipt'}">
      <div class="header-row">
        <div>
          <div class="brand-title">${timeboardName}</div>
          ${timeboardDesc ? `<div class="brand-desc">${timeboardDesc}</div>` : ''}
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
            <div class="badge-tag">${badgeText}</div>
            ${receiptNumber ? `<div class="receipt-number-tag">${t('receipt.numberPrefix')} ${receiptNumber}</div>` : ''}
        
        </div>
      </div>

      <div class="receipt-type">${receiptTypeLabel}</div>

      <div class="grid-table">
        <div class="cell">
          <div class="label">${partyA.role}</div>
          <div class="value strong">${partyA.entity}</div>
        </div>
        ${partyB.entity ? `
        <div class="cell">
          <div class="label">${partyB.role}</div>
          <div class="value strong">${partyB.entity}</div>
        </div>` : ''}
        <div class="cell full">
          <div class="label">${t('receipt.concept')}</div>
          <div class="value strong">${conceptText || '-'}</div>
        </div>
        <div class="cell">
          <div class="label">${t('receipt.dateOfPayment')}</div>
          <div class="value">${formattedDate}</div>
        </div>
        <div class="cell amount-cell">
          <div class="label">${t('receipt.value')}</div>
          <div class="value amount">${amountFormatted}</div>
        </div>
      </div>

      <div class="footer-row">
        <div class="issuer-info">
          <div class="label">${t('receipt.issuer')}</div>
          <div class="value">${adminName}</div>
        </div>
        ${!isStub && receiptCode ? `
        <div class="electronic-note">${t('receipt.electronicIssued')}</div>` : ''}
        ${!isStub && !receiptCode ? `
        <div class="signature-box">
          <div class="signature-line"></div>
          <div class="signature-label">${t('receipt.signaturePlaceholder')}</div>
        </div>` : ''}
      </div>
      ${receiptCode ? `
      <div class="verify-row">
        ${!isStub && verifyUrl ? `<div class="verify-qr">${qrSvg(verifyUrl)}</div>` : ''}
        <div>
          <div class="verify-code">${t('receipt.codeLabel')}: ${receiptCode}</div>
          ${!isStub && verifyUrl ? `<div class="verify-hint">${t('receipt.verifyHint', { url: verifyUrl.replace(/^https?:\/\//, '') })}</div>` : ''}
        </div>
      </div>` : ''}
    </div>
  `;

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${receiptTypeLabel} - ${obligatorName || timeboardName}</title>
      <style>
${RECEIPT_STYLES}
      </style>
    </head>
    <body>
      <div class="container">
        ${parts !== ReceiptPart.STUB ? renderSection(t('receipt.receiptTitle'), false) : ''}

        ${parts === ReceiptPart.BOTH ? `
        <!-- Cut line between the receipt and the stub -->
        <div class="divider">
          <span class="divider-tag">✂ ${t('receipt.stubTitle')}</span>
        </div>` : ''}

        ${parts !== ReceiptPart.RECEIPT ? renderSection(t('receipt.stubTitle'), true) : ''}
      </div>
    </body>
    </html>
  `;
}

// Table styles shared by the printable documents (declarations, history)
export const DOCUMENT_TABLE_STYLES = `
        .charges-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
        .charges-table th, .charges-table td { padding: 6px 8px; text-align: left; border-bottom: 1px solid currentColor; }
        .charges-table th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; }
        .charges-table .num { text-align: right; font-variant-numeric: tabular-nums; }
        .charges-table .empty { text-align: center; font-style: italic; }
`;

/**
 * Builds a clearance certificate (Comprovativo de Quitação) declaring that there are
 * no pending obligations between the obligator and the timeboard.
 * - timeboardIsCreditor = true  (income timelines): the obligator owes nothing to the timeboard
 * - timeboardIsCreditor = false (expense timelines): the timeboard owes nothing to the obligator
 */
export function buildClearanceHtml({
  timeboard,
  currentUser,
  obligationPerson,
  persons = [],
  timeboardIsCreditor = true,
  language = 'pt',
  t
}) {
  const isPt = language === 'pt';
  const dateLocale = isPt ? pt : enUS;

  const { obligatorName, obligatorDetails } = resolveObligator({ obligationPerson, persons });
  const { adminName, timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });

  const issueDate = format(
    new Date(),
    isPt ? "dd 'de' MMMM 'de' yyyy" : "MMMM dd, yyyy",
    { locale: dateLocale }
  );

  const titleLabel = t('clearance.title');
  const statement = t(
    timeboardIsCreditor ? 'clearance.statementObligatorOwesNothing' : 'clearance.statementTimeboardOwesNothing',
    { obligator: `<strong>${obligatorName}</strong>`, timeboard: `<strong>${timeboardName}</strong>`, date: issueDate }
  );

  const debtor = timeboardIsCreditor ? (obligatorDetails || obligatorName) : timeboardName;
  const creditor = timeboardIsCreditor ? timeboardName : (obligatorDetails || obligatorName);

  const declarationHtml = `
    <div class="receipt-section main-receipt">
      <div class="header-row">
        <div>
          <div class="brand-title">${timeboardName}</div>
          ${timeboardDesc ? `<div class="brand-desc">${timeboardDesc}</div>` : ''}
        </div>
        <div class="badge-tag">${t('clearance.badge')}</div>
      </div>

      <div class="receipt-type">${titleLabel}</div>

      <div class="statement">${statement}</div>

      <div class="grid-table">
        <div class="cell">
          <div class="label">${t('clearance.debtor')}</div>
          <div class="value strong">${debtor}</div>
        </div>
        <div class="cell">
          <div class="label">${t('clearance.creditor')}</div>
          <div class="value strong">${creditor}</div>
        </div>
        <div class="cell">
          <div class="label">${t('clearance.issueDate')}</div>
          <div class="value">${issueDate}</div>
        </div>
        <div class="cell amount-cell">
          <div class="label">${t('clearance.outstandingBalance')}</div>
          <div class="value amount">${formatCurrency(0)}</div>
        </div>
      </div>

      <div class="footer-row">
        <div class="issuer-info">
          <div class="label">${t('receipt.issuer')}</div>
          <div class="value">${adminName}</div>
        </div>
        <div class="signature-box">
          <div class="signature-line"></div>
          <div class="signature-label">${t('receipt.signaturePlaceholder')}</div>
        </div>
      </div>
    </div>
  `;

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${titleLabel} - ${obligatorName || timeboardName}</title>
      <style>
${RECEIPT_STYLES}
      </style>
    </head>
    <body>
      <div class="container">
        ${declarationHtml}
      </div>
    </body>
    </html>
  `;
}

/**
 * Builds the condominium clearance declaration.
 * - ClearanceDocumentType.OWNER (income/investment): "Declaração de Quitação e Encargos de Condomínio",
 *   the owner of the unit has no pending charges.
 * - ClearanceDocumentType.SERVICE_PROVIDER (expense): "Declaração de Quitação de Serviços",
 *   the condominium has settled its payments to the service provider.
 * `charges` are the current-year movements of the entity: [{ date, amount, statusLabel }].
 */
export function buildCondoClearanceHtml({
  timeboard,
  currentUser,
  obligationPerson,
  persons = [],
  charges = [],
  documentType = ClearanceDocumentType.OWNER,
  serviceDescription = '',
  language = 'pt',
  t
}) {
  const isProvider = documentType === ClearanceDocumentType.SERVICE_PROVIDER;
  const isPt = language === 'pt';
  const dateLocale = isPt ? pt : enUS;
  const longDateFormat = isPt ? "dd 'de' MMMM 'de' yyyy" : "MMMM dd, yyyy";

  const personId = obligationPerson?.id;
  const livePerson = (personId && Array.isArray(persons) && persons.length > 0)
    ? (persons.find((p) => String(p.id) === String(personId)) || obligationPerson)
    : obligationPerson;

  const ownerName = livePerson?.name || livePerson?.personName || livePerson?.person_name || '';
  const ownerTaxId = livePerson?.taxId || livePerson?.tax_id || '—';
  const unitId = livePerson?.obligatorIdentification || livePerson?.obligator_identification || livePerson?.identification || '—';

  const { adminName, timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  const adminContact = currentUser?.email || '';

  const issueDate = format(new Date(), longDateFormat, { locale: dateLocale });

  const rowsHtml = charges.length > 0
    ? charges.map((c) => `
          <tr>
            <td>${format(parseISO(c.date), 'MM/yyyy')}</td>
            <td class="num">${formatCurrency(Math.abs(Number(c.amount || 0)))}</td>
            <td>${c.statusLabel}</td>
          </tr>`).join('')
    : `
          <tr><td colspan="3" class="empty">${t('clearance.noCharges')}</td></tr>`;

  const titleLabel = isProvider ? t('clearance.providerTitle') : t('clearance.condoTitle');

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${titleLabel} - ${ownerName || timeboardName}</title>
      <style>
${RECEIPT_STYLES}
        .declaration { line-height: 1.6; font-size: 13px; }
        .declaration p { margin-bottom: 12px; }
        .declaration .doc-title { font-size: 16px; font-weight: 800; text-align: center; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 20px; }
        .declaration .identity { margin: 4px 0 14px 16px; }
        .declaration .identity div { margin-bottom: 4px; }
        .declaration .section-title { font-weight: 800; margin: 18px 0 8px; }
${DOCUMENT_TABLE_STYLES}
        .sign-block { margin-top: 36px; }
        .sign-block .signature-line { width: 240px; margin-bottom: 4px; }
        .stamp-box { margin-top: 28px; width: 180px; height: 90px; border: 1px dashed currentColor; border-radius: 6px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 6px; font-size: 11px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section declaration">
          <div class="doc-title">${titleLabel}</div>

          <p><strong>${t('clearance.condoLabel')}</strong> ${timeboardName}${timeboardDesc ? `<br>${timeboardDesc}` : ''}</p>

          <p>${isProvider ? t('clearance.providerIntro') : t('clearance.condoIntro')}</p>

          <div class="identity">
            <div><strong>${isProvider ? t('clearance.provider') : t('clearance.owner')}</strong> ${ownerName}</div>
            <div><strong>${t('clearance.taxId')}</strong> ${ownerTaxId}</div>
            ${isProvider
              ? `<div><strong>${t('clearance.service')}</strong> ${serviceDescription || '—'}</div>`
              : `<div><strong>${t('clearance.unit')}</strong> ${unitId}</div>`}
          </div>

          <p>${t(isProvider ? 'clearance.providerStatement' : 'clearance.condoStatement', { date: `<strong>${issueDate}</strong>` })}</p>

          <div class="section-title">${isProvider ? t('clearance.paymentsTitle') : t('clearance.chargesTitle')}</div>
          <table class="charges-table">
            <thead>
              <tr>
                <th>${t('clearance.colMonth')}</th>
                <th class="num">${t('clearance.colValue')}</th>
                <th>${t('clearance.colStatus')}</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}
            </tbody>
          </table>

          <p>${t('clearance.issuedOnRequest')}</p>

          <div class="sign-block">
            <div class="signature-line"></div>
            <div><strong>${adminName}</strong></div>
            ${adminContact ? `<div>${adminContact}</div>` : ''}
          </div>

          <div class="sign-block">
            <div><strong>${timeboardName}</strong></div>
            <div class="stamp-box">${t('clearance.stamp')}</div>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Builds the printable movement history of an entity:
 * title, condominium name, print template, period (from - to) and the list of movements.
 * `rows`: [{ date, name, statusLabel }]
 */
export function buildHistoryHtml({
  timeboard,
  currentUser,
  entityName = '',
  fromDate,
  toDate,
  rows = [],
  language = 'pt',
  t
}) {
  const isPt = language === 'pt';
  const dateLocale = isPt ? pt : enUS;
  const longDateFormat = isPt ? "dd 'de' MMMM 'de' yyyy" : "MMMM dd, yyyy";

  const { timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  const titleLabel = t('history.title');

  const rowsHtml = rows.length > 0
    ? rows.map((r) => `
          <tr>
            <td>${format(parseISO(r.date), 'dd/MM/yyyy')}</td>
            <td>${r.name || '—'}</td>
            <td>${r.statusLabel}</td>
          </tr>`).join('')
    : `
          <tr><td colspan="3" class="empty">${t('history.empty')}</td></tr>`;

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${titleLabel} - ${entityName || timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        .history { line-height: 1.5; font-size: 13px; }
        .history .doc-title { font-size: 16px; font-weight: 800; text-align: center; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
        .history .condo-name { font-size: 14px; font-weight: 700; text-align: center; margin-bottom: 4px; }
        .history .print-layout { text-align: center; margin-bottom: 16px; }
        .history .period { margin-bottom: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section history">
          <div class="doc-title">${titleLabel}</div>
          <div class="condo-name">${timeboardName}</div>
          ${timeboardDesc ? `<div class="print-layout">${timeboardDesc}</div>` : ''}

          <div class="period">
            ${entityName ? `<div><strong>${t('history.entity')}</strong> ${entityName}</div>` : ''}
            <div>${t('history.fromTo', {
              from: `<strong>${format(parseISO(fromDate), longDateFormat, { locale: dateLocale })}</strong>`,
              to: `<strong>${format(parseISO(toDate), longDateFormat, { locale: dateLocale })}</strong>`
            })}</div>
          </div>

          <table class="charges-table">
            <thead>
              <tr>
                <th>${t('history.colDate')}</th>
                <th>${t('history.colName')}</th>
                <th>${t('history.colStatus')}</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}
            </tbody>
          </table>
        </div>
      </div>
    </body>
    </html>
  `;
}

// Escapes user-provided text (names, titles) before it is inserted into the printable HTML
export const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/**
 * Builds the printable debtors report: title, condominium name, print template, period (from - to)
 * and a table (due date, event, debtor, amount) split into groups (the group title names the timeline, debtor or month) with subtotals and a grand total.
 * `groups`: [{ label, subtotal, rows: [{ timelineName, date, debtorName, eventName, amount }] }]
 */
export function buildDebtorsReportHtml({
  timeboard,
  currentUser,
  fromDate,
  toDate,
  groups = [],
  total = 0,
  language = 'pt',
  t
}) {
  const isPt = language === 'pt';
  const dateLocale = isPt ? pt : enUS;
  const longDateFormat = isPt ? "dd 'de' MMMM 'de' yyyy" : "MMMM dd, yyyy";

  const { timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  const titleLabel = t('timeboardSettings.reports.debtors.title');

  const groupsHtml = groups.length > 0
    ? groups.map((group) => `
          <tr class="group-row"><td colspan="4">${escapeHtml(group.label)}</td></tr>
          ${group.rows.map((r) => `
          <tr>
            <td>${format(parseISO(r.date), 'dd/MM/yyyy')}</td>
            <td>${escapeHtml(r.eventName) || '—'}</td>
            <td>${escapeHtml(r.debtorName) || '—'}</td>
            <td class="num">${formatCurrency(r.amount)}</td>
          </tr>`).join('')}
          <tr class="subtotal-row">
            <td colspan="3">${t('timeboardSettings.reports.debtors.subtotal')}</td>
            <td class="num">${formatCurrency(group.subtotal)}</td>
          </tr>`).join('')
    : `
          <tr><td colspan="4" class="empty">${t('timeboardSettings.reports.debtors.empty')}</td></tr>`;

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${titleLabel} - ${timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        .history { line-height: 1.5; font-size: 13px; }
        .history .doc-title { font-size: 16px; font-weight: 800; text-align: center; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
        .history .condo-name { font-size: 14px; font-weight: 700; text-align: center; margin-bottom: 4px; }
        .history .print-layout { text-align: center; margin-bottom: 16px; }
        .history .period { margin-bottom: 12px; }
        .charges-table .group-row td { font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; padding-top: 14px; }
        .charges-table .subtotal-row td { font-weight: 700; font-style: italic; }
        .charges-table .total-row td { font-weight: 800; font-size: 13px; border-top: 2px solid currentColor; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section history">
          <div class="doc-title">${titleLabel}</div>
          <div class="condo-name">${timeboardName}</div>
          ${timeboardDesc ? `<div class="print-layout">${timeboardDesc}</div>` : ''}

          <div class="period">
            <div>${t('timeboardSettings.reports.debtors.fromTo', {
              from: `<strong>${format(parseISO(fromDate), longDateFormat, { locale: dateLocale })}</strong>`,
              to: `<strong>${format(parseISO(toDate), longDateFormat, { locale: dateLocale })}</strong>`
            })}</div>
          </div>

          <table class="charges-table">
            <thead>
              <tr>
                <th>${t('timeboardSettings.reports.debtors.colDueDate')}</th>
                <th>${t('timeboardSettings.reports.debtors.colEvent')}</th>
                <th>${t('timeboardSettings.reports.debtors.colDebtor')}</th>
                <th class="num">${t('timeboardSettings.reports.debtors.colAmount')}</th>
              </tr>
            </thead>
            <tbody>${groupsHtml}
            ${groups.length > 0 ? `
              <tr class="total-row">
                <td colspan="3">${t('timeboardSettings.reports.debtors.total')}</td>
                <td class="num">${formatCurrency(total)}</td>
              </tr>` : ''}
            </tbody>
          </table>
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Register of the receipts issued in a period (for the condominium's book): one line per receipt, by receipt
 * number — number, payment date, unit, payer, concept, amount and receipt code — with the total.
 * rows: [{ receiptNumber, paymentDate, unit, payer, concept, amount, code }]
 */
export function buildReceiptRegisterHtml({ timeboard, currentUser, periodLabel, rows = [], language = 'pt', t }) {
  const { timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  const titleLabel = t('timeboardSettings.reports.receiptRegister.title');
  const total = rows.reduce((sum, row) => sum + Math.abs(Number(row.amount || 0)), 0);
  const hasCodes = rows.some((row) => row.code);
  const columns = hasCodes ? 7 : 6;
  const rowsHtml = rows.length > 0
    ? rows.map((r) => `
          <tr>
            <td>${r.receiptNumber ?? '—'}</td>
            <td>${r.paymentDate ? format(parseISO(r.paymentDate), 'dd/MM/yyyy') : '—'}</td>
            <td>${escapeHtml(r.unit) || '—'}</td>
            <td>${escapeHtml(r.payer) || '—'}</td>
            <td>${escapeHtml(r.concept) || '—'}</td>
            <td class="num">${formatCurrency(Math.abs(Number(r.amount || 0)))}</td>
            ${hasCodes ? `<td class="code">${escapeHtml(r.code) || '—'}</td>` : ''}
          </tr>`).join('')
    : `
          <tr><td colspan="${columns}" class="empty">${t('timeboardSettings.reports.receiptRegister.empty')}</td></tr>`;

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${titleLabel} - ${timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        .history { line-height: 1.5; font-size: 13px; }
        .history .doc-title { font-size: 16px; font-weight: 800; text-align: center; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
        .history .condo-name { font-size: 14px; font-weight: 700; text-align: center; margin-bottom: 4px; }
        .history .print-layout { text-align: center; margin-bottom: 16px; }
        .history .period { margin-bottom: 12px; text-align: center; }
        .charges-table .code { font-family: "SF Mono", Menlo, Consolas, monospace; font-size: 10px; }
        .charges-table .total-row td { font-weight: 800; font-size: 13px; border-top: 2px solid currentColor; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section history">
          <div class="doc-title">${titleLabel}</div>
          <div class="condo-name">${timeboardName}</div>
          ${timeboardDesc ? `<div class="print-layout">${timeboardDesc}</div>` : ''}
          <div class="period">${periodLabel}</div>
          <table class="charges-table">
            <thead>
              <tr>
                <th>${t('timeboardSettings.reports.receiptRegister.colNumber')}</th>
                <th>${t('timeboardSettings.reports.receiptRegister.colDate')}</th>
                <th>${t('timeboardSettings.reports.receiptRegister.colUnit')}</th>
                <th>${t('timeboardSettings.reports.receiptRegister.colPayer')}</th>
                <th>${t('timeboardSettings.reports.receiptRegister.colConcept')}</th>
                <th class="num">${t('timeboardSettings.reports.receiptRegister.colAmount')}</th>
                ${hasCodes ? `<th>${t('timeboardSettings.reports.receiptRegister.colCode')}</th>` : ''}
              </tr>
            </thead>
            <tbody>${rowsHtml}
            ${rows.length > 0 ? `
              <tr class="total-row">
                <td colspan="5">${t('timeboardSettings.reports.receiptRegister.total', { count: rows.length })}</td>
                <td class="num">${formatCurrency(total)}</td>
                ${hasCodes ? '<td></td>' : ''}
              </tr>` : ''}
            </tbody>
          </table>
        </div>
      </div>
    </body>
    </html>
  `;
}

/**
 * Builds the printable closing report (month, year or general up to a date): income, savings and expenses
 * of the period, the balance, percentage bar charts (expenses and income by category, savings by pocket)
 * and the amounts still pending. `report` comes from computeClosingReport.
 */
export function buildClosingReportHtml({
  timeboard,
  currentUser,
  periodLabel,
  report,
  moneySummary = null,
  language = 'pt',
  t
}) {
  const { timeboardName, timeboardDesc } = resolveIssuer({ timeboard, currentUser, t });
  const tk = (key, params) => t(`timeboardSettings.reports.closings.${key}`, params);

  // "Where is my money" at the end of the period (positions) and during the period (flows)
  const moneySummarySection = () => {
    if (!moneySummary) return '';
    const ms = (key, params) => t(`moneySummary.${key}`, params);
    const rows = [
      [ms('available'), moneySummary.available],
      [ms('savings'), moneySummary.savingsTotal],
      ...moneySummary.spaces.map((space) => [`&nbsp;&nbsp;${escapeHtml(space.isGeneral ? t('account.general') : space.name)}`, space.balance]),
      [ms('received'), moneySummary.received],
      [ms('expected'), moneySummary.expectedToReceive],
      [ms('spent'), moneySummary.spentFromAvailable + moneySummary.spentViaSavings],
      [ms('transferred'), moneySummary.transferred],
      [ms('withdrawn'), moneySummary.withdrawn],
      [ms('putIntoSavings'), moneySummary.putIntoSavingsInternal + moneySummary.putIntoSavingsExternal],
      [ms('loanPaid'), moneySummary.loanPaid],
      [ms('amortized'), moneySummary.amortized],
      [ms('owed'), moneySummary.owed]
    ];
    return `
          <div class="section">
            <div class="section-title"><span>${ms('title')}</span></div>
            <table class="summary-table">${rows.map(([label, value]) => `
              <tr><td>${label}</td><td class="num">${formatCurrency(value)}</td></tr>`).join('')}
              <tr class="balance-row"><td>${ms('wealth')}</td><td class="num">${formatCurrency(moneySummary.wealth)}</td></tr>
            </table>
          </div>`;
  };
  const titleLabel = tk('title');

  const rowsTable = (rows, emptyKey) => `
          <table class="charges-table">
            <thead>
              <tr>
                <th>${tk('colDate')}</th>
                <th>${tk('colEvent')}</th>
                <th>${tk('colCategory')}</th>
                <th class="num">${tk('colAmount')}</th>
              </tr>
            </thead>
            <tbody>${rows.length > 0 ? rows.map((r) => `
              <tr>
                <td>${format(parseISO(r.date), 'dd/MM/yyyy')}</td>
                <td>${escapeHtml(r.name) || '—'}</td>
                <td>${escapeHtml(r.groupLabel)}</td>
                <td class="num">${formatCurrency(r.amount)}</td>
              </tr>`).join('') : `
              <tr><td colspan="4" class="empty">${tk(emptyKey)}</td></tr>`}
            </tbody>
          </table>`;

  const section = (titleKey, block, emptyKey) => `
          <div class="section">
            <div class="section-title"><span>${tk(titleKey)}</span><span>${formatCurrency(block.total)}</span></div>
            ${rowsTable(block.rows, emptyKey)}
          </div>`;

  const barChart = (titleKey, items) => `
          <div class="chart">
            <div class="chart-title">${tk(titleKey)}</div>
            ${items.length > 0 ? items.map((item, i) => {
              const color = TIMELINE_COLOR_PRESETS[i % TIMELINE_COLOR_PRESETS.length];
              return `
            <div class="bar-row">
              <div class="bar-label">${escapeHtml(item.label)}</div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.max(item.percent, 1)}%;background:${color}"></div></div>
              <div class="bar-value">${item.percent}% · ${formatCurrency(item.amount)}</div>
            </div>`;
            }).join('') : `<div class="empty">${tk('noData')}</div>`}
          </div>`;

  const { income, savings, expenses, balance, pending } = report;

  return `
    <!DOCTYPE html>
    <html lang="${language}">
    <head>
      <meta charset="utf-8" />
      <title>${titleLabel} - ${timeboardName}</title>
      <style>
${RECEIPT_STYLES}
${DOCUMENT_TABLE_STYLES}
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .history { line-height: 1.5; font-size: 13px; }
        .history .doc-title { font-size: 16px; font-weight: 800; text-align: center; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
        .history .condo-name { font-size: 14px; font-weight: 700; text-align: center; margin-bottom: 4px; }
        .history .print-layout { text-align: center; margin-bottom: 16px; }
        .history .period { margin-bottom: 16px; text-align: center; font-weight: 700; }
        .section { margin-bottom: 14px; break-inside: auto; }
        .section-title { display: flex; justify-content: space-between; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 2px solid currentColor; padding-bottom: 4px; margin-bottom: 6px; }
        .summary-table { width: 100%; border-collapse: collapse; margin: 6px 0 18px; font-size: 13px; }
        .summary-table td { padding: 5px 8px; border-bottom: 1px solid currentColor; }
        .summary-table .num { text-align: right; font-variant-numeric: tabular-nums; }
        .summary-table .balance-row td { font-weight: 800; font-size: 14px; border-top: 2px solid currentColor; }
        .note { font-size: 11px; font-style: italic; margin-top: -12px; margin-bottom: 16px; }
        .charts { display: grid; grid-template-columns: 1fr; gap: 14px; margin-bottom: 18px; break-inside: avoid; }
        .chart-title { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 6px; }
        .bar-row { display: grid; grid-template-columns: 30% 1fr 30%; align-items: center; gap: 8px; margin-bottom: 4px; font-size: 11px; }
        .bar-track { height: 10px; border-radius: 5px; border: 1px solid currentColor; overflow: hidden; }
        .bar-fill { height: 100%; }
        .bar-value { text-align: right; font-variant-numeric: tabular-nums; }
        .empty { font-style: italic; font-size: 11px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="receipt-section history">
          <div class="doc-title">${titleLabel}</div>
          <div class="condo-name">${timeboardName}</div>
          ${timeboardDesc ? `<div class="print-layout">${timeboardDesc}</div>` : ''}
          <div class="period">${escapeHtml(periodLabel)}</div>

          ${section('incomeTitle', income, 'noIncome')}
          ${section('savingsTitle', savings, 'noSavings')}
          ${section('expensesTitle', expenses, 'noExpenses')}

          <div class="section">
            <div class="section-title"><span>${tk('balanceTitle')}</span></div>
            <table class="summary-table">
              <tr><td>${tk('incomeTitle')}</td><td class="num">+${formatCurrency(income.total)}</td></tr>
              <tr><td>${tk('expensesTitle')}</td><td class="num">-${formatCurrency(expenses.total)}</td></tr>
              <tr><td>${tk('savingsDeducted')}</td><td class="num">-${formatCurrency(savings.deducted)}</td></tr>
              <tr class="balance-row"><td>${tk('balanceTitle')}</td><td class="num">${balance >= 0 ? '+' : ''}${formatCurrency(balance)}</td></tr>
            </table>
            ${savings.hasExternal ? `<div class="note">${tk('externalNote')}</div>` : ''}
          </div>

          ${moneySummarySection()}

          <div class="charts">
            ${barChart('expensesByCategory', expenses.breakdown)}
            ${barChart('incomeByCategory', income.breakdown)}
            ${barChart('savingsByPocket', savings.breakdown)}
          </div>

          ${section('receivableTitle', pending.receivable, 'noPending')}
          ${section('payableTitle', pending.payable, 'noPending')}
        </div>
      </div>
    </body>
    </html>
  `;
}
