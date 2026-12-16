import React, { useState, useEffect, useMemo } from 'react';
import { Trash2, X, Calendar, Repeat, AlertTriangle, Lock } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { formatCurrency } from '../utils/formatCurrency';
import { EventType, EventDeletionMode, TimelineColor } from '../enums/index.js';
import { deletionModesFor, isSeriesMonth } from '../../shared/finance/seriesEdits.js';
import { fetchDeletionImpact } from '../services/api.js';
import ReasonField from './ui/ReasonField.jsx';
import { useTranslation } from '../i18n/LanguageContext.jsx';
import { usePermissions } from '../context/PermissionsContext.jsx';
import { isLockableMovement } from '../../shared/finance/corrections.js';

// Categories of one-time movements that were stored with a recurring flag in older data
const ONE_TIME_LEGACY_CATEGORIES = ['saida_esporadica', 'entrada_esporadica', 'amortizacao'];

/**
 * Deletes an event, or part of a recurring series:
 * - recorded money: the series ends from this month on, or is deleted whole (one month is cancelled, not deleted);
 * - when months already done disappear, only an admin can do it, sees what they add up to and writes the reason
 *   (the server keeps a full copy in the audit log first);
 * - reminders can also lose only one month.
 */
export default function DeleteEventModal({
  isOpen,
  onClose,
  event,
  onConfirmDelete
}) {
  const { t, dateLocale } = useTranslation();
  const { canOverride } = usePermissions();

  const isIncome = event?.eventType === EventType.INCOME;
  const isExpense = event?.eventType === EventType.EXPENSE;
  const isInvestment = event?.eventType === EventType.INVESTMENT;

  const isRecurring = Boolean(event) &&
    isSeriesMonth(event) &&
    !ONE_TIME_LEGACY_CATEGORIES.includes(event.category) &&
    !event.isAmortization;

  const isRecorded = Boolean(event) && isLockableMovement(event);
  const modes = useMemo(() => (isRecurring ? deletionModesFor(event) : [EventDeletionMode.EVERYTHING]), [event, isRecurring]);
  const [deletionMode, setDeletionMode] = useState(modes[0]);
  const [reason, setReason] = useState('');
  // What each option takes away (months already done), asked to the server: the screen may not have every year loaded
  const [impacts, setImpacts] = useState({});
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!isOpen || !event) return undefined;
    let active = true;
    setDeletionMode(modes[0]);
    setReason('');
    setImpacts({});
    setLoadError('');
    if (isRecorded) {
      Promise.all(modes.map(async (mode) => [mode, await fetchDeletionImpact(event.id, { date: event.date, deletionMode: mode })]))
        .then((entries) => { if (active) setImpacts(Object.fromEntries(entries)); })
        .catch(() => { if (active) setLoadError(t('deleteEventModal.impactError')); });
    }
    return () => { active = false; };
  }, [isOpen, event, isRecorded, modes, t]);

  const doneIn = (mode) => impacts[mode]?.doneCount || 0;
  const isModeAllowed = (mode) => canOverride || doneIn(mode) === 0;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !event) return null;

  const formattedDate = event.date ? format(parseISO(event.date), 'PPP', { locale: dateLocale }) : '';
  const impact = impacts[deletionMode];
  const needsReason = isRecorded && doneIn(deletionMode) > 0;
  const selectedAllowed = isModeAllowed(deletionMode) && (!isRecorded || Boolean(impact)) && (!needsReason || Boolean(reason.trim()));
  const isEnding = deletionMode === EventDeletionMode.FROM_NOW_ON;

  const handleDelete = () => {
    if (!selectedAllowed) return;
    if (onConfirmDelete) {
      onConfirmDelete(event.id, deletionMode, { event, deletionMode, reason: reason.trim() });
    }
    onClose();
  };

  const scopeOption = (mode, titleKey, descKey) => {
    const allowed = isModeAllowed(mode);
    const isSelected = deletionMode === mode;
    return (
      <div
        key={mode}
        onClick={() => allowed && setDeletionMode(mode)}
        title={allowed ? undefined : t('deleteEventModal.lockedOption', { count: doneIn(mode) })}
        style={{
          background: isSelected ? `${TimelineColor.EXPENSE}1f` : 'var(--bg-app)',
          border: isSelected ? `2px solid ${TimelineColor.EXPENSE}` : '1px solid var(--border-glass)',
          borderRadius: '10px',
          padding: '10px 14px',
          cursor: allowed ? 'pointer' : 'not-allowed',
          opacity: allowed ? 1 : 0.55,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          transition: 'all 0.15s ease'
        }}
      >
        <input
          type="radio"
          name="deletionMode"
          checked={isSelected}
          disabled={!allowed}
          onChange={() => allowed && setDeletionMode(mode)}
          style={{ accentColor: TimelineColor.EXPENSE, cursor: allowed ? 'pointer' : 'not-allowed' }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={{ fontSize: '0.84rem', fontWeight: '700', color: isSelected ? TimelineColor.EXPENSE : 'var(--text-main)' }}>
            {t(titleKey)}
          </span>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{t(descKey)}</span>
          {!allowed && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.7rem', fontWeight: '700', color: TimelineColor.WARNING }}>
              <Lock size={11} /> {t('deleteEventModal.lockedOption', { count: doneIn(mode) })}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="modal-overlay">
      <div className="modal-card" style={{ maxWidth: '500px' }}>
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: `${TimelineColor.EXPENSE}26`,
                border: `1px solid ${TimelineColor.EXPENSE}4d`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: TimelineColor.EXPENSE
              }}
            >
              <Trash2 size={18} strokeWidth={2.2} />
            </div>
            <div>
              <h2 className="modal-title" style={{ fontSize: '1.2rem', margin: 0 }}>
                {t('deleteEventModal.title')}
              </h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
                {t('deleteEventModal.subtitle')}
              </p>
            </div>
          </div>

          <button type="button" className="modal-close-btn" onClick={onClose} aria-label={t('common.close')}>
            <X size={18} />
          </button>
        </div>

        {/* Item Summary Card */}
        <div
          style={{
            background: 'var(--bg-app)',
            border: '1px solid var(--border-glass)',
            borderRadius: '12px',
            padding: '12px 16px',
            marginBottom: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
            <span style={{ fontSize: '0.96rem', fontWeight: '700', color: 'var(--text-main)', flex: 1 }}>
              {(event.title || '').replace(/\s*\([\d.,\s€]+?\)\s*$/i, '')}
            </span>
            {event.amount !== undefined && (
              <span
                style={{
                  fontSize: '0.96rem',
                  fontWeight: '800',
                  color: isIncome ? TimelineColor.INCOME : isExpense ? TimelineColor.EXPENSE : isInvestment ? 'var(--primary-light)' : 'var(--text-main)'
                }}
              >
                {isIncome ? '+' : isExpense ? '-' : ''}{formatCurrency(event.amount)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '0.78rem', color: 'var(--text-dim)' }}>
            {formattedDate && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={13} style={{ color: 'var(--primary-light)' }} />
                {formattedDate}
              </span>
            )}
            {isRecurring && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'var(--primary-glow)',
                  color: 'var(--primary-light)',
                  padding: '2px 7px',
                  borderRadius: '9999px',
                  fontSize: '0.7rem',
                  fontWeight: '700'
                }}
              >
                <Repeat size={11} /> {t('deleteEventModal.recurringBadge')}
              </span>
            )}
          </div>
        </div>

        {/* Scope of the deletion */}
        {isRecurring ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
            {modes.includes(EventDeletionMode.ONLY_THIS) && scopeOption(EventDeletionMode.ONLY_THIS, 'deleteEventModal.onlyThisTitle', 'deleteEventModal.onlyThisDesc')}
            {scopeOption(EventDeletionMode.FROM_NOW_ON, 'deleteEventModal.fromNowOnTitle', 'deleteEventModal.fromNowOnDesc')}
            {scopeOption(EventDeletionMode.EVERYTHING, 'deleteEventModal.everythingTitle', 'deleteEventModal.everythingDesc')}
          </div>
        ) : (
          <p style={{ margin: '0 0 14px 0', fontSize: '0.86rem', color: 'var(--text-muted)', lineHeight: '1.45' }}>
            {t('deleteEventModal.confirmSingle')}
          </p>
        )}

        {isRecurring && isRecorded && (
          <p style={{ margin: '0 0 14px 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{t('deleteEventModal.cancelHint')}</p>
        )}

        {/* Admins deleting months already done: what disappears, why, and that a full copy is kept */}
        {canOverride && needsReason && (
          <>
            <div
              style={{
                display: 'flex',
                gap: '10px',
                alignItems: 'flex-start',
                padding: '10px 12px',
                marginBottom: '14px',
                borderRadius: '10px',
                background: `${TimelineColor.WARNING}1f`,
                border: `1px solid ${TimelineColor.WARNING}59`,
                fontSize: '0.8rem',
                color: 'var(--text-main)'
              }}
            >
              <AlertTriangle size={16} style={{ color: TimelineColor.WARNING, flexShrink: 0, marginTop: '1px' }} />
              <span>
                {t('deleteEventModal.effectiveWarning', { count: impact.doneCount, amount: formatCurrency(impact.doneTotal) })}
                {impact.receiptCount > 0 ? ` ${t('deleteEventModal.receiptsWarning', { count: impact.receiptCount })}` : ''}
              </span>
            </div>
            <ReasonField value={reason} onChange={setReason} />
          </>
        )}

        {loadError && <p role="alert" style={{ margin: '0 0 14px 0', fontSize: '0.8rem', color: TimelineColor.DANGER }}>{loadError}</p>}

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            style={{ padding: '8px 16px', fontSize: '0.86rem' }}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!selectedAllowed}
            style={{
              background: TimelineColor.EXPENSE,
              color: TimelineColor.WHITE,
              border: '1px solid var(--border-glass)',
              borderRadius: 'var(--radius-sm)',
              padding: '8px 18px',
              fontSize: '0.86rem',
              fontWeight: '700',
              cursor: selectedAllowed ? 'pointer' : 'not-allowed',
              opacity: selectedAllowed ? 1 : 0.5,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: `0 4px 14px ${TimelineColor.EXPENSE}59`,
              transition: 'all 0.15s ease'
            }}
          >
            <Trash2 size={15} />
            <span>{t(isRecurring && isEnding ? 'deleteEventModal.endSeries' : 'common.delete')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
