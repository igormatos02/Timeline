import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { Loader2, Lock, LockOpen, X } from 'lucide-react';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { TimelineColor } from '../../enums/index.js';
import { canCloseMonth, canReopenMonth, isInClosedMonth } from '../../../shared/finance/closedMonths.js';
import { closingMonthLabel } from '../../../shared/utils/monthClosingReport.js';
import { usePermissions } from '../../context/PermissionsContext.jsx';
import { useTimeboard } from '../../context/TimeboardContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import ReasonField from '../ui/ReasonField.jsx';
import MonthCheckFields from '../reports/MonthCheckFields.jsx';
import { monthCheckDrafts, readMonthCheck } from '../../utils/monthCheckDrafts.js';
import * as api from '../../services/api.js';

const BUTTON = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', padding: 0,
  borderRadius: '6px', borderWidth: '1px', borderStyle: 'solid', borderColor: 'var(--border-glass)', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer'
};
// A closed month stands out in yellow
const CLOSED_BUTTON = { ...BUTTON, color: 'var(--accent-amber)', background: `${TimelineColor.AMBER}26`, borderColor: `${TimelineColor.AMBER}80` };
const ROW = { display: 'flex', alignItems: 'center', gap: '8px' };

/**
 * Padlock in the header of a month: admins close the next month or open the last closed one again, with the reason. Where it cannot be used (`isActionable` false, or not an admin) it only shows that the month is closed.
 * Closing can also compare the balances with the real money (bank statement, counted cash): optional, and a difference
 * does not stop it. `getClosing`: computes the closing of the month (computeBoardClosing), only when the window opens.
 * `startMonth`: first month of the calculation, or null.
 */
export default function MonthLockButton({ timeboardId, month, label, startMonth = null, isActionable = false, getClosing }) {
  const { t, language } = useTranslation();
  const { canManage } = usePermissions();
  const { closedUntil, onClosedUntilChange } = useTimeboard();
  const { showToast } = useToast();
  const [isAsking, setIsAsking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [reason, setReason] = useState('');
  // Real balances saved before for the month: undefined = being read, null = none
  const [check, setCheck] = useState(undefined);
  const [hasCheckFailed, setHasCheckFailed] = useState(false);
  const [drafts, setDrafts] = useState(monthCheckDrafts(null));

  const isClosed = isInClosedMonth(month, closedUntil);
  const canClose = canCloseMonth(month, { closedUntil, startMonth, currentMonth: format(new Date(), 'yyyy-MM') });
  const canAct = isActionable && canManage && (canReopenMonth(month, closedUntil) || canClose);
  // The first closing takes the months before it along: the window says which ones
  const isFirstClosing = !closedUntil && month !== startMonth;

  useEffect(() => {
    if (!isAsking) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSaving) setIsAsking(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAsking, isSaving]);

  const isClosing = isAsking && !isClosed;
  useEffect(() => {
    if (!isClosing) return undefined;
    let isOpen = true;
    setCheck(undefined);
    setHasCheckFailed(false);
    setDrafts(monthCheckDrafts(null));
    api.fetchMonthCheck(timeboardId, month)
      .then((saved) => { if (isOpen) { setCheck(saved); setDrafts(monthCheckDrafts(saved)); } })
      .catch((err) => {
        console.error('Error loading the month check:', err);
        if (isOpen) setHasCheckFailed(true);
      });
    return () => { isOpen = false; };
  }, [isClosing, timeboardId, month]);

  const board = useMemo(() => (isClosing ? getClosing?.(month) : null), [isClosing, getClosing, month]);
  const places = [['account', board?.account], ['wallet', board?.wallet]].filter(([, timeline]) => timeline).map(([key, timeline]) => ({ key, name: timeline.name }));
  const { values, isValid, hasChanges } = readMonthCheck(drafts, check);
  const isCheckReady = check !== undefined && places.length > 0;
  const isBlocked = isSaving || (isClosed ? !reason.trim() : !isValid || (check === undefined && !hasCheckFailed));

  const handleClose = () => {
    if (isSaving) return;
    setIsAsking(false);
    setReason('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isBlocked) return;
    setIsSaving(true);
    try {
      if (!isClosed && isCheckReady && hasChanges) await api.saveMonthCheck(timeboardId, month, values);
      const result = await (isClosed ? api.reopenMonth(timeboardId, month, reason.trim()) : api.closeMonth(timeboardId, month));
      showToast(t(isClosed ? 'monthLock.reopened' : 'monthLock.saved', { month: label }));
      setIsAsking(false);
      setReason('');
      onClosedUntilChange?.(timeboardId, result.closedUntil);
    } catch (err) {
      showToast(t('common.updateFailed', { message: err.message }), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  if (!canAct) {
    if (!isClosed) return null;
    const closedTitle = t(isActionable && canManage ? 'monthLock.closedLaterTitle' : 'monthLock.closedTitle', { month: label });
    return (
      <span role="img" title={closedTitle} aria-label={closedTitle} style={{ display: 'inline-flex', color: 'var(--accent-amber)' }}>
        <Lock size={14} />
      </span>
    );
  }

  // The button shows how the month is now; the window says what is going to be done
  const StateIcon = isClosed ? Lock : LockOpen;
  const ActionIcon = isClosed ? LockOpen : Lock;
  const buttonTitle = t(isClosed ? 'monthLock.reopenTitle' : 'monthLock.closeTitle', { month: label });

  return (
    <>
      <button
        type="button"
        className="action-icon-btn"
        title={buttonTitle}
        aria-label={buttonTitle}
        onClick={(e) => { e.stopPropagation(); setIsAsking(true); }}
        style={isClosed ? CLOSED_BUTTON : BUTTON}
      >
        <StateIcon size={14} />
      </button>
      {isAsking && createPortal(
        <div className="modal-overlay" onClick={(e) => { e.stopPropagation(); handleClose(); }}>
          <form
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={buttonTitle}
            style={{ maxWidth: '440px' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
          >
            <div className="modal-header" style={{ padding: '0 0 14px' }}>
              <h2 className="modal-title" style={{ ...ROW, fontSize: '1.15rem', margin: 0 }}><ActionIcon size={18} />{buttonTitle}</h2>
              <button type="button" className="modal-close-btn" aria-label={t('common.close')} onClick={handleClose}><X size={18} /></button>
            </div>
            <p style={{ fontSize: '0.92rem', color: 'var(--text-main)', margin: '16px 0' }}>
              {t(isClosed ? 'monthLock.reopenHint' : 'monthLock.closeHint', { month: label })}
            </p>
            {isFirstClosing && (
              <p style={{ fontSize: '0.86rem', fontWeight: '600', color: 'var(--accent-amber)', margin: '0 0 16px' }}>
                {startMonth ? t('monthLock.firstHintFrom', { start: closingMonthLabel(startMonth, language), month: label }) : t('monthLock.firstHint')}
              </p>
            )}
            {!isClosed && isCheckReady && (
              <MonthCheckFields closing={board.closing} places={places} drafts={drafts} values={values} onChange={(key, text) => setDrafts((prev) => ({ ...prev, [key]: text }))} />
            )}
            {!isClosed && hasCheckFailed && <p role="alert" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0 0 16px' }}>{t('monthCheck.loadFailed')}</p>}
            {isClosed && <ReasonField value={reason} onChange={setReason} />}
            <div style={{ ...ROW, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" disabled={isSaving} onClick={handleClose}>{t('monthLock.back')}</button>
              <button type="submit" className="btn btn-primary" disabled={isBlocked} style={ROW}>
                {isSaving ? <Loader2 size={15} className="animate-spin" /> : <ActionIcon size={15} />}
                {t(isClosed ? 'monthLock.reopen' : 'monthLock.close')}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </>
  );
}
