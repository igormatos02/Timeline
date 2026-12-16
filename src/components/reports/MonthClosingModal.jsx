import React, { useMemo } from 'react';
import { format } from 'date-fns';
import { ExpenseEventCategory, TimeboardType, TimelineType, isWalletTimelineType, normalizeTimelineType } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { computeMonthClosing } from '../../../shared/finance/monthClosing.js';
import { accountInitialValue } from '../../../shared/finance/savingsSpaces.js';
import { buildMonthClosingHtml, closingMonthLabel } from '../../../shared/utils/monthClosingReport.js';
import { CONDO_EXPENSE_CATEGORY_META } from '../event-modals/FinancialEventModalConfig.js';
import ReceiptModal from '../modals/ReceiptModal.jsx';

/**
 * Closing of the whole board up to a month ('yyyy-MM'), opened from the header of the month in the balance: preview
 * with the print button. `timeline`: the open one, with the events and timelines of the board.
 */
export default function MonthClosingModal({ month, onClose, timeboard, timeline, pockets = [], persons = [], fromMonth = null, currentUser }) {
  const { t, language } = useTranslation();

  const html = useMemo(() => {
    const timelines = timeline?.boardTimelines || timeline?.timelines || [];
    const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
    const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
    const closing = computeMonthClosing({
      events: timeline?.events || [],
      timelineTypeMap: new Map(timelines.map((tl) => [String(tl.id), tl.type])),
      pockets,
      fromMonth,
      month,
      initialAvailable: accountInitialValue(wallet),
      initialSavings: accountInitialValue(account)
    });
    const expenseCategories = timeboard?.type === TimeboardType.CONDOFLOW
      ? { prefix: 'condoExpenseCategories', ids: Object.keys(CONDO_EXPENSE_CATEGORY_META) }
      : { prefix: 'expenseCategories', ids: Object.values(ExpenseEventCategory) };
    return buildMonthClosingHtml({
      timeboard, currentUser, month, isCurrentMonth: month === format(new Date(), 'yyyy-MM'), closing,
      walletName: wallet?.name, accountName: account?.name, expenseCategories, language, t,
      personNames: new Map((persons || []).map((person) => [String(person.id), person.name]))
    });
  }, [month, timeboard, timeline, pockets, persons, fromMonth, currentUser, language, t]);

  return <ReceiptModal isOpen onClose={onClose} htmlContent={html} title={t('monthClosing.title', { month: closingMonthLabel(month, language) })} />;
}
