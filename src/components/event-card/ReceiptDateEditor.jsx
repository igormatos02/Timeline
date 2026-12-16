import React, { useState } from 'react';
import { useEventCard } from './EventCardContext.jsx';
import { RECEIPT_DATE_POPOVER_WIDTH } from './cardUtils.js';
import { format, parseISO } from 'date-fns';
import { movesClosedMoney } from '../../../shared/finance/closedMonths.js';
import { closingMonthLabel } from '../../../shared/utils/monthClosingReport.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import ReasonField from '../ui/ReasonField.jsx';
import { createPortal } from 'react-dom';
import DueDatePicker from '../ui/DueDatePicker.jsx';
import { Check } from 'lucide-react';

// Section of the event card (TimelineEventCard.jsx): reads the card values from EventCardContext.
export default function ReceiptDateEditor() {
  const { isReceiptDateOpen, receiptDateDraft, receiptDatePos } = useEventCard();
  return isReceiptDateOpen && receiptDateDraft && receiptDatePos ? <ReceiptDatePopover /> : null;
}

// Height kept free below the popover when it also asks for the reason
const HEIGHT_WITH_REASON = 290;

// When the new day moves money of a closed month it says what changes and asks for the reason
function ReceiptDatePopover() {
  const { language } = useTranslation();
  const [reason, setReason] = useState('');
  const {
    closedUntil,
    event,
    isSavingReceiptDate,
    paletteTheme,
    receiptDateDraft,
    receiptDatePopoverRef,
    receiptDatePos,
    saveReceiptDateDraft,
    setIsReceiptDateOpen,
    setReceiptDateDraft,
    t
  } = useEventCard();

  const currentDay = event.receiptDate || event.date;
  const needsReason = movesClosedMoney(currentDay, receiptDateDraft, closedUntil);
  const labelOf = (day) => closingMonthLabel(day.substring(0, 7), language);
  const isSameMonth = currentDay.substring(0, 7) === receiptDateDraft.substring(0, 7);
  const draftObj = parseISO(receiptDateDraft);
  const smallButtonStyle = { padding: '3px 10px', fontSize: '0.7rem', minHeight: 0, display: 'inline-flex', alignItems: 'center', gap: '4px' };
  return createPortal(
    <div
      ref={receiptDatePopoverRef}
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: needsReason ? Math.max(8, Math.min(receiptDatePos.top, window.innerHeight - HEIGHT_WITH_REASON)) : receiptDatePos.top,
        left: receiptDatePos.left,
        zIndex: 1000,
        width: `${RECEIPT_DATE_POPOVER_WIDTH}px`,
        padding: '8px 8px 0',
        borderRadius: '10px',
        border: '1px solid var(--border-glass)',
        // Opaque: the card has to stay hidden behind the text
        background: 'linear-gradient(var(--bg-card), var(--bg-card)), var(--bg-main)',
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      <DueDatePicker
        compact
        date={format(draftObj, 'yyyy-MM-01')}
        day={draftObj.getDate()}
        dayLabel={t('modal.day')}
        accent={paletteTheme.primary}
        onChange={({ date: monthDate, day }) => setReceiptDateDraft(`${monthDate.substring(0, 8)}${String(day).padStart(2, '0')}`)}
      />
      {needsReason && (
        <div style={{ marginTop: '10px' }}>
          <p style={{ margin: '0 0 10px', fontSize: '0.76rem', fontWeight: '600', lineHeight: 1.4, color: 'var(--accent-amber)' }}>
            {isSameMonth
              ? t('monthLock.dateSameMonth')
              : t('monthLock.dateMoves', { from: labelOf(currentDay), to: labelOf(receiptDateDraft) })}
          </p>
          <ReasonField value={reason} onChange={setReason} />
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px', marginBottom: '8px' }}>
        <button type="button" className="btn btn-secondary btn-sm" style={smallButtonStyle} onClick={() => setIsReceiptDateOpen(false)}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={isSavingReceiptDate || (needsReason && !reason.trim())}
          onClick={() => saveReceiptDateDraft(needsReason ? reason.trim() : '')}
          style={smallButtonStyle}
        >
          <Check size={11} />
          <span>{t('common.save')}</span>
        </button>
      </div>
    </div>,
    document.body
  );
  }
