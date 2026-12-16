import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { ExpenseEventCategory, TimeboardType, TimelineType, isWalletTimelineType, normalizeTimelineType } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { computeMonthClosing } from '../../../shared/finance/monthClosing.js';
import { accountInitialValue } from '../../../shared/finance/savingsSpaces.js';
import { buildMonthClosingHtml, closingMonthLabel } from '../../../shared/utils/monthClosingReport.js';
import { CONDO_EXPENSE_CATEGORY_META } from '../event-modals/FinancialEventModalConfig.js';
import ReceiptModal from '../modals/ReceiptModal.jsx';
import MonthCheckForm from './MonthCheckForm.jsx';
import { usePermissions } from '../../context/PermissionsContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import * as api from '../../services/api.js';

/**
 * Closing of the whole board up to a month ('yyyy-MM'), opened from the header of the month in the balance: preview
 * with the print button. `timeline`: the open one, with the events and timelines of the board.
 */
export default function MonthClosingModal({ month, onClose, timeboard, timeline, pockets = [], persons = [], fromMonth = null, currentUser }) {
  const { t, language } = useTranslation();
  const { canManage } = usePermissions();
  const { showToast } = useToast();
  // Real balances of the month: undefined = being read, null = not checked yet
  const [check, setCheck] = useState(undefined);
  const [hasCheckFailed, setHasCheckFailed] = useState(false);

  useEffect(() => {
    let isOpen = true;
    setCheck(undefined);
    setHasCheckFailed(false);
    api.fetchMonthCheck(timeboard?.id, month)
      .then((saved) => { if (isOpen) setCheck(saved); })
      .catch((err) => {
        console.error('Error loading the month check:', err);
        if (isOpen) setHasCheckFailed(true);
      });
    return () => { isOpen = false; };
  }, [timeboard?.id, month]);

  const handleSaveCheck = async (values) => {
    try {
      setCheck(await api.saveMonthCheck(timeboard.id, month, values));
      showToast(t('monthCheck.saved'));
    } catch (err) {
      console.error('Error saving the month check:', err);
      showToast(t('monthCheck.saveFailed'), 'error');
    }
  };

  const { closing, wallet, account } = useMemo(() => {
    const timelines = timeline?.boardTimelines || timeline?.timelines || [];
    const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
    const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
    const result = computeMonthClosing({
      events: timeline?.events || [],
      timelineTypeMap: new Map(timelines.map((tl) => [String(tl.id), tl.type])),
      pockets,
      fromMonth,
      month,
      initialAvailable: accountInitialValue(wallet),
      initialSavings: accountInitialValue(account)
    });
    return { closing: result, wallet, account };
  }, [month, timeline, pockets, fromMonth]);

  const html = useMemo(() => {
    const expenseCategories = timeboard?.type === TimeboardType.CONDOFLOW
      ? { prefix: 'condoExpenseCategories', ids: Object.keys(CONDO_EXPENSE_CATEGORY_META) }
      : { prefix: 'expenseCategories', ids: Object.values(ExpenseEventCategory) };
    return buildMonthClosingHtml({
      timeboard, currentUser, month, isCurrentMonth: month === format(new Date(), 'yyyy-MM'), closing,
      walletName: wallet?.name, accountName: account?.name, expenseCategories, check, language, t,
      personNames: new Map((persons || []).map((person) => [String(person.id), person.name]))
    });
  }, [month, timeboard, closing, wallet, account, check, persons, currentUser, language, t]);

  const names = { wallet: wallet?.name || t('monthClosing.wallet'), account: account?.name || t('monthClosing.account') };
  let toolbar = null;
  if (canManage && hasCheckFailed) toolbar = <span role="alert" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{t('monthCheck.loadFailed')}</span>;
  else if (canManage && check !== undefined) toolbar = <MonthCheckForm closing={closing} check={check} names={names} onSave={handleSaveCheck} />;

  return <ReceiptModal isOpen onClose={onClose} htmlContent={html} toolbar={toolbar} title={t('monthClosing.title', { month: closingMonthLabel(month, language) })} />;
}
