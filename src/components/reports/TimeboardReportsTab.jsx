import React, { useEffect, useMemo, useState } from 'react';
import { FileWarning, Printer, Check, CalendarCheck, ReceiptText, HandCoins, Hammer, ScrollText, PiggyBank, LayoutGrid } from 'lucide-react';
import { format, parseISO, subMonths, endOfMonth, setMonth } from 'date-fns';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import {
  HistoryPeriod,
  HISTORY_PERIOD_MONTHS,
  ReportType,
  ReportGroupBy,
  ClosingPeriod,
  TimelineType,
  normalizeTimelineType,
  getDefaultTimelineColor,
  isPositiveStatus,
  isLoanTimelineType,
  ExpenseEventCategory,
  MovementKind,
  ReportPeriod,
  ReportPlace,
  DebtorDisplay,
  TimeboardType,
  isWalletTimelineType
} from '../../enums/index.js';
import { buildDebtorsReportHtml, buildReceiptRegisterHtml } from '../../utils/receiptGenerator.js';
import * as api from '../../services/api.js';
import { getPersonName } from '../../utils/personName.js';
import { boardClosingHtml, computeBoardClosing } from '../../utils/boardClosing.js';
import { recalculateLoanState } from '../../utils/loanCalculations.js';
import { accountingStartMonthOf, markNotComputed } from '../../../shared/finance/accountingStart.js';
import { closingMonthLabel } from '../../../shared/utils/monthClosingReport.js';
import ReceiptModal from '../modals/ReceiptModal.jsx';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { groupSpending, reportRange, spendingRows } from '../../utils/spendingReport.js';
import { buildMovementsReportHtml, buildReservesReportHtml, buildSpendingReportHtml, buildUnitFeesReportHtml } from '../../../shared/utils/spendingReportHtml.js';
import { reservesReport } from '../../utils/reservesReport.js';
import { isOwedEvent, unitFeesReport } from '../../utils/unitFeesReport.js';
import { movementsReport } from '../../utils/movementsReport.js';
import { computePocketsInitialTotal } from '../../utils/balanceMetrics.js';
import { balanceKnownCategories } from '../timeline/timelineFilterItems.js';
import { CONDO_EXPENSE_CATEGORY_META } from '../event-modals/FinancialEventModalConfig.js';

const REPORTS = [
  { id: ReportType.DEBTORS, icon: FileWarning },
  { id: ReportType.CLOSINGS, icon: CalendarCheck },
  { id: ReportType.RECEIPTS, icon: ReceiptText },
  { id: ReportType.EXPENSES, icon: HandCoins },
  { id: ReportType.IMPROVEMENTS, icon: Hammer },
  { id: ReportType.MOVEMENTS, icon: ScrollText },
  // Hidden for now, at the user's request (ready: reservesReport / unitFeesReport)
  { id: ReportType.RESERVES, icon: PiggyBank, hidden: true },
  { id: ReportType.UNIT_FEES, icon: LayoutGrid, condoOnly: true, hidden: true }
];
// Filters of the spending reports
const SPENDING_PERIOD_OPTIONS = [ReportPeriod.LAST_MONTH, ReportPeriod.LAST_6_MONTHS, ReportPeriod.LAST_12_MONTHS, ReportPeriod.LAST_5_YEARS, ReportPeriod.YEAR];
const PLACE_OPTIONS = [ReportPlace.ALL, ReportPlace.WALLET, ReportPlace.ACCOUNT];

const CLOSING_PERIOD_OPTIONS = [ClosingPeriod.MONTH, ClosingPeriod.YEAR, ClosingPeriod.GENERAL];
const MONTH_INDEXES = Array.from({ length: 12 }, (_, index) => index);

const PERIOD_OPTIONS = [
  HistoryPeriod.LAST_6_MONTHS,
  HistoryPeriod.LAST_YEAR,
  HistoryPeriod.LAST_2_YEARS,
  HistoryPeriod.LAST_5_YEARS
];

const GROUP_BY_OPTIONS = [ReportGroupBy.TIMELINE, ReportGroupBy.DEBTOR, ReportGroupBy.DATE];

// Timelines that can have debtors: income and account (owners' deposits into the account)
const DEBTOR_TIMELINE_TYPES = [TimelineType.INCOME, TimelineType.WALLET, TimelineType.INVESTMENT];



/**
 * Reports tab of the timeboard settings: list of reports; the selected one shows its filter ribbon
 * and prints through the shared print preview modal.
 */
export default function TimeboardReportsTab({ timeboard, timelines = [], events = [], pockets = [], persons = [], currentUser }) {
  const { t, language, dateLocale } = useTranslation();
  const [selectedReport, setSelectedReport] = useState(null);
  const [period, setPeriod] = useState(HistoryPeriod.LAST_6_MONTHS);
  const [groupBy, setGroupBy] = useState(ReportGroupBy.TIMELINE);
  const [printHtml, setPrintHtml] = useState('');
  // Closings: month (month + year), year (year) or general (up to a date, default)
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [closingPeriod, setClosingPeriod] = useState(ClosingPeriod.GENERAL);
  const [closingMonth, setClosingMonth] = useState(new Date().getMonth());
  const [closingYear, setClosingYear] = useState(new Date().getFullYear());
  const [closingUntilDate, setClosingUntilDate] = useState(todayStr);
  const [spendPeriod, setSpendPeriod] = useState(ReportPeriod.LAST_12_MONTHS);
  const [spendYear, setSpendYear] = useState(new Date().getFullYear());
  const [spendPlace, setSpendPlace] = useState(ReportPlace.ALL);

  // Esc closes the print preview only (captured before the settings modal's own Esc handler)
  useEffect(() => {
    if (!printHtml) return undefined;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setPrintHtml('');
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [printHtml]);

  const boardTimelines = useMemo(
    () => timelines.filter((tl) => (tl.timeboardId || tl.timeboard_id) === timeboard?.id),
    [timelines, timeboard?.id]
  );

  // Years offered by the closing pickers: from the first event of the timeboard up to next year
  const closingYears = useMemo(() => {
    const boardIds = new Set(boardTimelines.map((tl) => String(tl.id)));
    let firstYear = new Date().getFullYear();
    events.forEach((ev) => {
      if (!ev?.date || !boardIds.has(String(ev.timelineId || ev.timeline_id || ''))) return;
      firstYear = Math.min(firstYear, Number(ev.date.substring(0, 4)));
    });
    const lastYear = new Date().getFullYear() + 1;
    return Array.from({ length: lastYear - firstYear + 1 }, (_, index) => lastYear - index);
  }, [events, boardTimelines]);

  // Period chosen in the filters of the register of receipts
  const closingRange = () => {
    let fromDate;
    let toDate;
    let periodLabel;
    if (closingPeriod === ClosingPeriod.MONTH) {
      const monthStart = new Date(closingYear, closingMonth, 1);
      fromDate = format(monthStart, 'yyyy-MM-dd');
      toDate = format(endOfMonth(monthStart), 'yyyy-MM-dd');
      periodLabel = t('timeboardSettings.reports.closings.periodMonth', { month: format(monthStart, 'MMMM yyyy', { locale: dateLocale }) });
    } else if (closingPeriod === ClosingPeriod.YEAR) {
      fromDate = `${closingYear}-01-01`;
      toDate = `${closingYear}-12-31`;
      periodLabel = t('timeboardSettings.reports.closings.periodYear', { year: closingYear });
    } else {
      // General: from the timeboard's calculation start up to the chosen date
      const rawComputeFrom = String(timeboard?.computeFrom || timeboard?.compute_from || '');
      fromDate = rawComputeFrom && !rawComputeFrom.startsWith('1900-01') ? `${rawComputeFrom.substring(0, 7)}-01` : null;
      toDate = closingUntilDate || todayStr;
      periodLabel = t('timeboardSettings.reports.closings.periodGeneral', { date: format(parseISO(toDate), 'dd/MM/yyyy') });
    }
    return { fromDate, toDate, periodLabel };
  };

  // Closing: the same calculation and document as the one of the month header. A month, a year (the current one up to
  // this month) or everything up to a month
  const currentMonth = todayStr.substring(0, 7);
  const chosenMonth = `${closingYear}-${String(closingMonth + 1).padStart(2, '0')}`;
  const closingOf = {
    [ClosingPeriod.MONTH]: { periodFrom: chosenMonth, month: chosenMonth },
    [ClosingPeriod.YEAR]: { periodFrom: `${closingYear}-01`, month: closingYear === Number(currentMonth.substring(0, 4)) ? currentMonth : `${closingYear}-12` },
    [ClosingPeriod.GENERAL]: { periodFrom: null, month: chosenMonth }
  }[closingPeriod];
  const startMonth = accountingStartMonthOf(timeboard);
  const canPrintClosing = closingOf.month <= currentMonth && (!startMonth || closingOf.month >= startMonth);

  const buildClosingsHtml = () => {
    const { month } = closingOf;
    // Nothing exists before the start of the calculation: a period that begins earlier opens with the initial values
    const periodFrom = closingOf.periodFrom && startMonth && closingOf.periodFrom < startMonth ? startMonth : closingOf.periodFrom;
    const timelineTypes = new Map(boardTimelines.map((tl) => [String(tl.id), tl.type]));
    const boardEvents = boardTimelines.filter((tl) => isLoanTimelineType(tl.type)).reduce(
      (list, loanTimeline) => recalculateLoanState(loanTimeline, list),
      markNotComputed(events, timeboard, timelineTypes)
    );
    const periodTitles = {
      [ClosingPeriod.MONTH]: t('monthClosing.titleMonth', { month: closingMonthLabel(month, language) }),
      [ClosingPeriod.YEAR]: t('monthClosing.titleYear', { year: closingYear }),
      [ClosingPeriod.GENERAL]: null
    };
    return boardClosingHtml(
      computeBoardClosing({ timelines: boardTimelines, events: boardEvents, pockets, month, periodFrom, fromMonth: startMonth }),
      { timeboard, persons, month, periodTitle: periodTitles[closingPeriod], currentUser, language, t }
    );
  };

  const debtorTimelines = useMemo(
    () => boardTimelines.filter((tl) => DEBTOR_TIMELINE_TYPES.includes(normalizeTimelineType(tl.type))),
    [boardTimelines]
  );
  // Timelines excluded from the debtors report (all included by default)
  const [excludedDebtorTimelineIds, setExcludedDebtorTimelineIds] = useState([]);
  const selectedDebtorTimelineIds = debtorTimelines
    .map((tl) => String(tl.id))
    .filter((id) => !excludedDebtorTimelineIds.includes(id));
  const toggleDebtorTimeline = (timelineId) => {
    setExcludedDebtorTimelineIds((prev) => (
      prev.includes(timelineId) ? prev.filter((id) => id !== timelineId) : [...prev, timelineId]
    ));
  };

  // Debtors by name, or only by unit (the list is shown to the whole building)
  const [debtorDisplay, setDebtorDisplay] = useState(DebtorDisplay.NAME);
  const buildDebtorsHtml = () => {
    const months = HISTORY_PERIOD_MONTHS[period] || HISTORY_PERIOD_MONTHS[HistoryPeriod.LAST_6_MONTHS];
    const fromDate = format(subMonths(new Date(), months), 'yyyy-MM-dd');
    const reportTimelines = debtorTimelines.filter((tl) => selectedDebtorTimelineIds.includes(String(tl.id)));
    const timelineById = new Map(reportTimelines.map((tl) => [String(tl.id), tl]));
    const timelineOrder = new Map(reportTimelines.map((tl, index) => [String(tl.id), index]));
    const personById = new Map(persons.map((p) => [String(p.id), p]));

    const rows = events
      .filter((ev) => isOwedEvent(ev, todayStr) && ev.date >= fromDate)
      .map((ev) => {
        const timelineId = String(ev.timelineId || ev.timelineOriginId || ev.timeline_id || '');
        const personId = ev.obligationPersonId || ev.obligation_person_id;
        const person = personId ? personById.get(String(personId)) : null;
        const debtorName = getPersonName(person)
          || getPersonName(ev.obligationPerson)
          || ev.obligationPersonName
          || ev.obligation_person_name
          || '';
        // Only by unit: the name never shows, not even when the debtor has no unit
        const unit = person?.obligatorIdentification || person?.obligator_identification || ev.obligatorIdentification || '';
        const unitName = unit ? t('timeboardSettings.reports.debtors.unitName', { unit }) : t('timeboardSettings.reports.debtors.noUnit');
        return {
          timelineId,
          timelineName: timelineById.get(timelineId)?.name || '',
          date: ev.date,
          debtorName: debtorName && debtorDisplay === DebtorDisplay.UNIT ? unitName : debtorName,
          eventName: ev.title || ev.name || '',
          amount: Math.abs(Number(ev.amount || 0))
        };
      })
      .filter((row) => timelineById.has(row.timelineId) && row.debtorName);

    // Group key / label / order for the selected grouping
    const groupOf = (row) => {
      if (groupBy === ReportGroupBy.DEBTOR) return { key: row.debtorName, label: row.debtorName };
      if (groupBy === ReportGroupBy.DATE) {
        const monthKey = row.date.substring(0, 7);
        return { key: monthKey, label: format(parseISO(`${monthKey}-01`), 'MMMM yyyy', { locale: dateLocale }) };
      }
      return { key: row.timelineId, label: row.timelineName };
    };
    const compareGroups = (a, b) => {
      if (groupBy === ReportGroupBy.DEBTOR) return a.key.localeCompare(b.key);
      if (groupBy === ReportGroupBy.DATE) return b.key.localeCompare(a.key);
      return (timelineOrder.get(a.key) ?? 0) - (timelineOrder.get(b.key) ?? 0);
    };

    const groupMap = new Map();
    rows.forEach((row) => {
      const { key, label } = groupOf(row);
      if (!groupMap.has(key)) groupMap.set(key, { key, label, rows: [], subtotal: 0 });
      const group = groupMap.get(key);
      group.rows.push(row);
      group.subtotal += row.amount;
    });

    const groups = [...groupMap.values()]
      .sort(compareGroups)
      .map((group) => ({ ...group, rows: group.rows.sort((a, b) => b.date.localeCompare(a.date)) }));
    const total = groups.reduce((sum, group) => sum + group.subtotal, 0);

    return buildDebtorsReportHtml({ timeboard, currentUser, fromDate, toDate: todayStr, groups, total, language, t });
  };

  // Register of receipts: every received obligation of the period (by payment date) with its receipt number and code
  const buildReceiptRegisterHtmlForPeriod = async () => {
    const { fromDate, toDate, periodLabel } = closingRange();
    const boardIds = new Set(boardTimelines.map((tl) => String(tl.id)));
    const personById = new Map(persons.map((p) => [String(p.id), p]));
    const codes = await api.fetchReceiptCodes(timeboard.id, { from: fromDate, to: toDate });
    const codeByOccurrence = new Map(codes.map((c) => [`${c.eventId}|${c.occurrenceDate}`, c.code]));
    const rows = events
      .filter((ev) => ev?.date && !ev.isNotComputed && !ev.isVirtual && !ev.isReference && boardIds.has(String(ev.timelineId || ev.timeline_id || ''))
        && (ev.obligationPersonId || ev.obligation_person_id) && isPositiveStatus(ev.status))
      .map((ev) => {
        const person = personById.get(String(ev.obligationPersonId || ev.obligation_person_id));
        const paymentDate = String(ev.receiptDate || ev.receipt_date || ev.date).substring(0, 10);
        return {
          receiptNumber: Number(ev.contYear ?? ev.cont_year) > 0 ? Number(ev.contYear ?? ev.cont_year) : null,
          paymentDate,
          unit: person?.obligatorIdentification || '',
          payer: getPersonName(person),
          concept: ev.title || ev.name || '',
          amount: Math.abs(Number(ev.amount || 0)),
          code: codeByOccurrence.get(`${ev.eventId || ev.id}|${ev.date}`) || ''
        };
      })
      .filter((row) => (!fromDate || row.paymentDate >= fromDate) && row.paymentDate <= toDate)
      .sort((a, b) => (a.receiptNumber ?? Infinity) - (b.receiptNumber ?? Infinity) || a.paymentDate.localeCompare(b.paymentDate));
    return buildReceiptRegisterHtml({ timeboard, currentUser, periodLabel, rows, language, t });
  };

  // Spending reports: what was paid in the period (all of it by category, or the building improvements by entity)
  const buildSpendingHtml = (reportType) => {
    const isImprovements = reportType === ReportType.IMPROVEMENTS;
    const isCondoflow = timeboard?.type === TimeboardType.CONDOFLOW;
    const timelineTypeMap = new Map(boardTimelines.map((tl) => [String(tl.id), tl.type]));
    const personById = new Map(persons.map((p) => [String(p.id), p]));
    const { from, to } = reportRange({ period: spendPeriod, year: spendYear });
    const { rows, income } = spendingRows(events, {
      timelineTypeMap, from, to, place: spendPlace, known: balanceKnownCategories(isCondoflow), fromMonth: accountingStartMonthOf(timeboard),
      category: isImprovements ? ExpenseEventCategory.BUILDING_IMPROVEMENTS : null
    });
    const entityName = (personId) => (personId ? getPersonName(personById.get(personId)) : '');
    const categoryName = (category) => {
      if (category === MovementKind.LOAN_INSTALLMENT) return t('incomeHeader.loansSlice');
      return isCondoflow && CONDO_EXPENSE_CATEGORY_META[category] ? t(`condoExpenseCategories.${category}`) : t(`expenseCategories.${category}`);
    };
    const report = groupSpending(rows, (row) => (isImprovements ? row.entityId : row.category));
    const K = 'timeboardSettings.reports.spending';
    // Improvements: spent from the account, from the wallet and in all (with the number of payments)
    const spentIn = (place) => rows.filter((row) => row.place === place).reduce((total, row) => total + row.amount, 0);
    const summary = isImprovements
      ? [
        { label: t(`timeboardSettings.reports.places.${ReportPlace.ACCOUNT}`), value: formatCurrency(spentIn(ReportPlace.ACCOUNT)) },
        { label: t(`timeboardSettings.reports.places.${ReportPlace.WALLET}`), value: formatCurrency(spentIn(ReportPlace.WALLET)) },
        { label: t(`${K}.total`), value: formatCurrency(report.total), note: `${t(`${K}.works`)}: ${report.count}` }
      ]
      : [
        { label: t(`${K}.income`), value: formatCurrency(income) },
        { label: t(`${K}.spent`), value: formatCurrency(report.total) },
        { label: t(`${K}.difference`), value: formatCurrency(income - report.total) }
      ];
    return buildSpendingReportHtml({
      timeboard, currentUser, from, to, report, summary, language, t,
      title: t(`timeboardSettings.reports.types.${reportType}`),
      placeLabel: spendPlace === ReportPlace.ALL ? '' : t(`timeboardSettings.reports.places.${spendPlace}`),
      showPlace: spendPlace === ReportPlace.ALL,
      placeName: (row) => (row.place ? t(`timeboardSettings.reports.places.${row.place}`) : ''),
      keyLabel: isImprovements ? (key) => entityName(key) || t(`${K}.noEntity`) : categoryName,
      keyHeader: t(isImprovements ? `${K}.byEntity` : `${K}.byCategory`),
      detailHeader: t(isImprovements ? `${K}.colNotes` : `${K}.colEntity`),
      detailOf: isImprovements ? (row) => row.notes : (row) => entityName(row.entityId),
      showServices: isImprovements
    });
  };

  // Statement of the period: movements by month with the balance at the start and the end (as the headers count it)
  const buildMovementsHtml = () => {
    const isCondoflow = timeboard?.type === TimeboardType.CONDOFLOW;
    const timelineTypeMap = new Map(boardTimelines.map((tl) => [String(tl.id), tl.type]));
    const personById = new Map(persons.map((p) => [String(p.id), p]));
    const wallet = boardTimelines.find((tl) => isWalletTimelineType(tl.type));
    const initials = {
      wallet: Number(wallet?.initialValue ?? wallet?.initial_value ?? 0),
      account: computePocketsInitialTotal({ pockets, timelines: boardTimelines, events })
    };
    const { from, to } = reportRange({ period: spendPeriod, year: spendYear });
    const report = movementsReport(events, {
      timelineTypeMap, from, to, place: spendPlace, initials, fromMonth: accountingStartMonthOf(timeboard),
      known: balanceKnownCategories(isCondoflow)
    });
    const expenseName = (category) => {
      if (category === MovementKind.LOAN_INSTALLMENT) return t('incomeHeader.loansSlice');
      return isCondoflow && CONDO_EXPENSE_CATEGORY_META[category] ? t(`condoExpenseCategories.${category}`) : t(`expenseCategories.${category}`);
    };
    const categoryOf = (row) => {
      if (row.incomeCategory) return t(`incomeCategories.${row.incomeCategory}`);
      if (row.outflowCategory) return expenseName(row.outflowCategory);
      if (row.kind === MovementKind.DEPOSIT_INTERNAL) return t('account.opDeposit');
      if (row.kind === MovementKind.WITHDRAWAL) return t('account.opWithdraw');
      return t('account.reserveTransfer');
    };
    return buildMovementsReportHtml({
      timeboard, currentUser, from, to, report, language, t, categoryOf,
      title: t(`timeboardSettings.reports.types.${ReportType.MOVEMENTS}`),
      placeLabel: spendPlace === ReportPlace.ALL ? '' : t(`timeboardSettings.reports.places.${spendPlace}`),
      showPlace: spendPlace === ReportPlace.ALL,
      placeName: (row) => (row.place ? t(`timeboardSettings.reports.places.${row.place}`) : ''),
      entityOf: (row) => (row.entityId ? getPersonName(personById.get(row.entityId)) : '')
    });
  };

  // What a movement of a reserve is: a transfer, a deposit or withdrawal, or the category of what it paid / received
  const reserveKindOf = (row) => {
    const isCondoflow = timeboard?.type === TimeboardType.CONDOFLOW;
    const expenseName = (category) => {
      if (!category) return '';
      return isCondoflow && CONDO_EXPENSE_CATEGORY_META[category] ? t(`condoExpenseCategories.${category}`) : t(`expenseCategories.${category}`);
    };
    if (row.kind === MovementKind.SAVINGS_TRANSFER) return t('account.reserveTransfer');
    if (row.kind === MovementKind.DEPOSIT_INTERNAL) return t('account.opDeposit');
    if (row.kind === MovementKind.DEPOSIT_EXTERNAL) return row.category ? t(`incomeCategories.${row.category}`) : '';
    if (row.kind === MovementKind.WITHDRAWAL && !row.isExternal) return t('account.opWithdraw');
    return expenseName(row.category);
  };

  const buildReservesHtml = () => {
    const timelineTypeMap = new Map(boardTimelines.map((tl) => [String(tl.id), tl.type]));
    const { from, to } = reportRange({ period: spendPeriod, year: spendYear });
    const report = reservesReport({ events, pockets, timelineTypeMap, from, to });
    return buildReservesReportHtml({
      timeboard, currentUser, from, to, report, language, t, kindOf: reserveKindOf,
      title: t(`timeboardSettings.reports.types.${ReportType.RESERVES}`)
    });
  };

  // Fees per unit: the owner's name only when the debtors are shown by name
  const buildUnitFeesHtml = () => {
    const report = unitFeesReport(events, { persons, year: String(spendYear), today: todayStr });
    return buildUnitFeesReportHtml({
      timeboard, currentUser, year: spendYear, report, language, t,
      title: t(`timeboardSettings.reports.types.${ReportType.UNIT_FEES}`),
      ownerOf: debtorDisplay === DebtorDisplay.NAME ? (unit) => getPersonName(unit.person) : null
    });
  };

  const handlePrint = async () => {
    if (selectedReport === ReportType.RESERVES) setPrintHtml(buildReservesHtml());
    if (selectedReport === ReportType.UNIT_FEES) setPrintHtml(buildUnitFeesHtml());
    if (selectedReport === ReportType.MOVEMENTS) setPrintHtml(buildMovementsHtml());
    if (selectedReport === ReportType.EXPENSES || selectedReport === ReportType.IMPROVEMENTS) setPrintHtml(buildSpendingHtml(selectedReport));
    if (selectedReport === ReportType.DEBTORS) setPrintHtml(buildDebtorsHtml());
    if (selectedReport === ReportType.CLOSINGS) setPrintHtml(buildClosingsHtml());
    if (selectedReport === ReportType.RECEIPTS) setPrintHtml(await buildReceiptRegisterHtmlForPeriod());
  };

  const renderSegmented = (label, options, value, onChange, labelOf) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '4px', background: 'var(--bg-glass)', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '3px' }}
      >
        {options.map((opt) => {
          const isActive = value === opt;
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChange(opt)}
              style={{
                padding: '5px 10px',
                borderRadius: '7px',
                border: 'none',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 600,
                background: isActive ? 'var(--primary)' : 'transparent',
                color: isActive ? 'var(--text-white)' : 'var(--text-muted)'
              }}
            >
              {labelOf(opt)}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderPicker = (label, control) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        {label}
      </span>
      {control}
    </label>
  );
  const pickerStyle = { width: 'auto', padding: '5px 10px', fontSize: '0.78rem', background: 'var(--bg-card)' };

  // Debtors report: choose which timelines appear in the report
  const renderTimelinePicker = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
      <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        {t('timeboardSettings.reports.timelinesLabel')}
      </span>
      <div role="group" aria-label={t('timeboardSettings.reports.timelinesLabel')} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {debtorTimelines.map((tl) => {
          const tlId = String(tl.id);
          const isSelected = selectedDebtorTimelineIds.includes(tlId);
          const color = tl.color || getDefaultTimelineColor(normalizeTimelineType(tl.type));
          return (
            <button
              key={tlId}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggleDebtorTimeline(tlId)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '9999px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: `1px solid ${isSelected ? color : 'var(--border-glass)'}`,
                background: isSelected ? `${color}1f` : 'var(--bg-glass)',
                color: isSelected ? 'var(--text-main)' : 'var(--text-muted)'
              }}
            >
              {isSelected ? <Check size={12} style={{ color }} /> : <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, opacity: 0.5 }} />}
              <span>{tl.name}</span>
            </button>
          );
        })}
        {debtorTimelines.length === 0 && (
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t('timeboardSettings.reports.noTimelines')}</span>
        )}
      </div>
    </div>
  );

  // Month and year; only the register of receipts goes up to a day
  const renderClosingFilters = (hasUntilDate) => (
    <>
      {renderSegmented(t('timeboardSettings.reports.closings.typeLabel'), CLOSING_PERIOD_OPTIONS, closingPeriod, setClosingPeriod, (opt) => t(`timeboardSettings.reports.closings.periods.${opt}`))}
      {(closingPeriod === ClosingPeriod.MONTH || (closingPeriod === ClosingPeriod.GENERAL && !hasUntilDate)) && renderPicker(
        t('timeboardSettings.reports.closings.monthLabel'),
        <select className="form-input" style={pickerStyle} value={closingMonth} onChange={(e) => setClosingMonth(Number(e.target.value))}>
          {MONTH_INDEXES.map((index) => (
            <option key={index} value={index}>{format(setMonth(new Date(2000, 0, 1), index), 'MMMM', { locale: dateLocale })}</option>
          ))}
        </select>
      )}
      {(closingPeriod !== ClosingPeriod.GENERAL || !hasUntilDate) && renderPicker(
        t('timeboardSettings.reports.closings.yearLabel'),
        <select className="form-input" style={pickerStyle} value={closingYear} onChange={(e) => setClosingYear(Number(e.target.value))}>
          {closingYears.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
      )}
      {closingPeriod === ClosingPeriod.GENERAL && hasUntilDate && renderPicker(
        t('timeboardSettings.reports.closings.untilDateLabel'),
        <input type="date" className="form-input" style={pickerStyle} value={closingUntilDate} onChange={(e) => setClosingUntilDate(e.target.value)} />
      )}
    </>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        {t('timeboardSettings.reports.listLabel')}
      </span>

      <div role="listbox" aria-label={t('timeboardSettings.reports.listLabel')} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {REPORTS.filter(({ condoOnly, hidden }) => !hidden && (!condoOnly || timeboard?.type === TimeboardType.CONDOFLOW)).map(({ id, icon: Icon }) => {
          const isSelected = selectedReport === id;
          return (
            <div key={id} style={{ display: 'flex', flexDirection: 'column' }}>
              <button
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => setSelectedReport(isSelected ? null : id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 14px',
                  borderRadius: isSelected ? '10px 10px 0 0' : '10px',
                  border: `1px solid ${isSelected ? 'var(--primary)' : 'var(--border-glass)'}`,
                  background: isSelected ? 'var(--primary-glow)' : 'var(--bg-glass)',
                  color: 'var(--text-main)',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <span
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    background: 'var(--primary-glow)',
                    color: 'var(--primary-light)'
                  }}
                >
                  <Icon size={18} />
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: 0 }}>
                  <span style={{ fontSize: '0.9rem', fontWeight: '700' }}>{t(`timeboardSettings.reports.types.${id}`)}</span>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{t(`timeboardSettings.reports.typesDesc.${id}`)}</span>
                </span>
                {isSelected && <Check size={16} style={{ color: 'var(--primary-light)', flexShrink: 0 }} />}
              </button>

              {/* Filter ribbon of the selected report */}
              {isSelected && (
                <div
                  aria-label={t('timeboardSettings.reports.filtersLabel')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    flexWrap: 'wrap',
                    padding: '10px 14px',
                    borderRadius: '0 0 10px 10px',
                    border: '1px solid var(--primary)',
                    borderTop: 'none',
                    background: 'var(--bg-card-hover)'
                  }}
                >
                  {id === ReportType.DEBTORS && (
                    <>
                      {renderSegmented(t('timeboardSettings.reports.periodLabel'), PERIOD_OPTIONS, period, setPeriod, (opt) => t(`history.periods.${opt}`))}
                      {renderSegmented(t('timeboardSettings.reports.groupByLabel'), GROUP_BY_OPTIONS, groupBy, setGroupBy, (opt) => t(`timeboardSettings.reports.groupBy.${opt}`))}
                      {timeboard?.type === TimeboardType.CONDOFLOW && renderSegmented(t('timeboardSettings.reports.debtors.showLabel'), Object.values(DebtorDisplay), debtorDisplay, setDebtorDisplay, (opt) => t(`timeboardSettings.reports.debtors.display.${opt}`))}
                      {renderTimelinePicker()}
                    </>
                  )}
                  {(id === ReportType.CLOSINGS || id === ReportType.RECEIPTS) && renderClosingFilters(id === ReportType.RECEIPTS)}
                  {id === ReportType.RESERVES && (
                    <>
                      {renderSegmented(t('timeboardSettings.reports.periodLabel'), SPENDING_PERIOD_OPTIONS, spendPeriod, setSpendPeriod, (opt) => t(`timeboardSettings.reports.periods.${opt}`))}
                      {spendPeriod === ReportPeriod.YEAR && renderSegmented(t('timeboardSettings.reports.yearLabel'), closingYears.filter((year) => year <= new Date().getFullYear()), spendYear, setSpendYear, String)}
                    </>
                  )}
                  {id === ReportType.UNIT_FEES && (
                    <>
                      {renderSegmented(t('timeboardSettings.reports.yearLabel'), closingYears, spendYear, setSpendYear, String)}
                      {renderSegmented(t('timeboardSettings.reports.debtors.showLabel'), Object.values(DebtorDisplay), debtorDisplay, setDebtorDisplay, (opt) => t(`timeboardSettings.reports.debtors.display.${opt}`))}
                    </>
                  )}
                  {(id === ReportType.EXPENSES || id === ReportType.IMPROVEMENTS || id === ReportType.MOVEMENTS) && (
                    <>
                      {renderSegmented(t('timeboardSettings.reports.periodLabel'), SPENDING_PERIOD_OPTIONS, spendPeriod, setSpendPeriod, (opt) => t(`timeboardSettings.reports.periods.${opt}`))}
                      {spendPeriod === ReportPeriod.YEAR && renderSegmented(t('timeboardSettings.reports.yearLabel'), closingYears.filter((year) => year <= new Date().getFullYear()), spendYear, setSpendYear, String)}
                      {renderSegmented(t('timeboardSettings.reports.placeLabel'), PLACE_OPTIONS, spendPlace, setSpendPlace, (opt) => t(`timeboardSettings.reports.places.${opt}`))}
                    </>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handlePrint}
                    disabled={
                      (id === ReportType.CLOSINGS && !canPrintClosing) ||
                      (id === ReportType.RECEIPTS && closingPeriod === ClosingPeriod.GENERAL && !closingUntilDate) ||
                      (id === ReportType.DEBTORS && selectedDebtorTimelineIds.length === 0)
                    }
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: 'auto' }}
                  >
                    <Printer size={14} />
                    <span>{t('timeboardSettings.reports.print')}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ReceiptModal
        isOpen={Boolean(printHtml)}
        onClose={() => setPrintHtml('')}
        htmlContent={printHtml}
        title={t(`timeboardSettings.reports.types.${selectedReport || ReportType.DEBTORS}`)}
      />
    </div>
  );
}
