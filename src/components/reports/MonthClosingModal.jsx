import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { closingMonthLabel } from '../../../shared/utils/monthClosingReport.js';
import { boardClosingHtml, computeBoardClosing } from '../../utils/boardClosing.js';
import ReceiptModal from '../modals/ReceiptModal.jsx';
import { usePermissions } from '../../context/PermissionsContext.jsx';
import * as api from '../../services/api.js';

/**
 * Closing of the whole board up to a month ('yyyy-MM'), opened from the header of the month in the balance: preview
 * with the print button. `timeline`: the open one, with the events and timelines of the board.
 */
export default function MonthClosingModal({ month, onClose, timeboard, timeline, pockets = [], persons = [], fromMonth = null, currentUser }) {
  const { t, language } = useTranslation();
  const { canManage } = usePermissions();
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

  const result = useMemo(() => computeBoardClosing({
    timelines: timeline?.boardTimelines || timeline?.timelines || [],
    events: timeline?.events || [],
    pockets,
    month,
    fromMonth
  }), [month, timeline, pockets, fromMonth]);

  const html = useMemo(
    () => boardClosingHtml(result, { timeboard, persons, month, currentUser, check, language, t }),
    [result, timeboard, persons, month, currentUser, check, language, t]
  );

  // The real balances are typed when the month is closed (MonthLockButton): here they are only shown
  const notice = canManage && hasCheckFailed
    ? <span role="alert" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{t('monthCheck.loadFailed')}</span>
    : null;

  return <ReceiptModal isOpen onClose={onClose} htmlContent={html} toolbar={notice} title={t('monthClosing.title', { month: closingMonthLabel(month, language) })} />;
}
