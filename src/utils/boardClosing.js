import { format } from 'date-fns';
import { ExpenseEventCategory, TimeboardType, TimelineType, isWalletTimelineType, normalizeTimelineType } from '../enums/index.js';
import { computeMonthClosing } from '../../shared/finance/monthClosing.js';
import { accountInitialValue } from '../../shared/finance/savingsSpaces.js';
import { getPersonName } from './personName.js';
import { buildMonthClosingHtml } from '../../shared/utils/monthClosingReport.js';
import { CONDO_EXPENSE_CATEGORY_META } from '../components/event-modals/FinancialEventModalConfig.js';

/**
 * Closing of a board (computeMonthClosing), the same wherever it is opened: header of a month and reports.
 * `timelines`: all of the board; `fromMonth`: start of the calculation. → { closing, wallet, account }
 */
export function computeBoardClosing({ timelines = [], events = [], pockets = [], month, periodFrom = null, fromMonth = null }) {
  const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
  const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
  const closing = computeMonthClosing({
    events,
    timelineTypeMap: new Map(timelines.map((tl) => [String(tl.id), tl.type])),
    pockets,
    fromMonth,
    periodFrom,
    month,
    initialAvailable: accountInitialValue(wallet),
    initialSavings: accountInitialValue(account)
  });
  return { closing, wallet, account };
}

/** Printable document of computeBoardClosing. */
export function boardClosingHtml({ closing, wallet, account }, { timeboard, persons = [], month, ...options }) {
  const expenseCategories = timeboard?.type === TimeboardType.CONDOFLOW
    ? { prefix: 'condoExpenseCategories', ids: Object.keys(CONDO_EXPENSE_CATEGORY_META) }
    : { prefix: 'expenseCategories', ids: Object.values(ExpenseEventCategory) };
  return buildMonthClosingHtml({
    ...options,
    timeboard,
    month,
    closing,
    isCurrentMonth: month === format(new Date(), 'yyyy-MM'),
    walletName: wallet?.name,
    accountName: account?.name,
    expenseCategories,
    personNames: new Map((persons || []).map((person) => [String(person.id), getPersonName(person)]))
  });
}
