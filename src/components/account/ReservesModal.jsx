import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO } from 'date-fns';
import { ArrowLeft, CheckCircle2, ChevronRight, Lock, Pencil, PiggyBank, Plus, Target, TrendingDown, TrendingUp, XCircle } from 'lucide-react';
import { InvestmentEventCategory, MovementKind, TimelineColor } from '../../enums/index.js';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { formatCurrency } from '../../utils/formatCurrency';
import { spaceHistory } from '../../../shared/finance/savingsSpaces.js';
import ModalShell from '../ui/ModalShell.jsx';

const rowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid var(--border-glass)',
  background: 'var(--bg-glass)'
};
const linkButton = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  border: 'none',
  background: 'transparent',
  color: 'var(--text-muted)',
  fontSize: '0.78rem',
  fontWeight: '700',
  cursor: 'pointer',
  padding: '4px 6px'
};

/**
 * "Manage reserves" of the account: the list of its reserves (pockets) with their balance, and inside one, contribute /
 * withdraw buttons and its history. Moving money in or out opens the transfer form, so this popup closes first.
 * `reserves`: [{ id, name, amount, color, hasTarget, targetValue }]; `closedReserves` the same plus closedOn ('yyyy-MM-dd'),
 * shown apart and read-only. The handlers are missing for who cannot use them.
 */
export default function ReservesModal({
  isOpen, onClose, accountName, available, reserves = [], closedReserves = [], events = [], color,
  onCreate, onEdit, onCloseReserve, onContribute, onWithdraw
}) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState(null);
  const selected = [...reserves, ...closedReserves].find((reserve) => String(reserve.id) === String(selectedId)) || null;
  const isClosed = Boolean(selected?.closedOn);
  const showGoal = Boolean(selected && !isClosed && selected.hasTarget && selected.targetValue > 0);
  const goalPercent = showGoal ? Math.max(0, Math.min(100, Math.round((selected.amount / selected.targetValue) * 100))) : 0;
  const history = useMemo(
    () => (selected ? spaceHistory({ events, pocketId: selected.id }) : []),
    [selected, events]
  );

  const close = () => {
    setSelectedId(null);
    onClose();
  };
  // The other forms open over the page, not over this popup
  const thenClose = (action) => () => {
    close();
    action();
  };

  const historyLabel = (row) => {
    if (row.kind !== MovementKind.SAVINGS_TRANSFER) return row.event.title;
    if (row.event.category === InvestmentEventCategory.POCKET_CLOSING) return t('reserves.closing');
    const fromId = row.event.pocketId || row.event.pocket_id;
    const toId = row.event.targetPocketId || row.event.target_pocket_id;
    if (!fromId) return t('account.reserveContribution');
    if (!toId) return t('account.reserveWithdrawal');
    return t('account.reserveTransfer');
  };

  const list = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ ...rowStyle, justifyContent: 'space-between', background: 'transparent' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>{t('reserves.available')}</span>
        <strong style={{ fontSize: '0.95rem', color: available < 0 ? TimelineColor.EXPENSE : 'var(--text-main)' }}>{formatCurrency(available)}</strong>
      </div>
      {reserves.length === 0 && closedReserves.length === 0 && (
        <p style={{ margin: '8px 0', fontSize: '0.82rem', color: 'var(--text-dim)', textAlign: 'center' }}>{t('reserves.empty')}</p>
      )}
      {reserves.map((reserve) => (
        <button
          key={reserve.id}
          type="button"
          onClick={() => setSelectedId(reserve.id)}
          style={{ ...rowStyle, width: '100%', cursor: 'pointer', textAlign: 'left', color: 'var(--text-main)' }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: reserve.color, flexShrink: 0 }} />
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: '0.88rem', fontWeight: '800', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{reserve.name}</span>
            {reserve.hasTarget && reserve.targetValue > 0 && (
              <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{t('reserves.target', { amount: formatCurrency(reserve.targetValue) })}</span>
            )}
          </span>
          <strong style={{ fontSize: '0.92rem' }}>{formatCurrency(reserve.amount)}</strong>
          <ChevronRight size={16} style={{ color: 'var(--text-dim)' }} />
        </button>
      ))}
      {closedReserves.length > 0 && (
        <span style={{ marginTop: '6px', fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('reserves.closedList')}</span>
      )}
      {closedReserves.map((reserve) => (
        <button
          key={reserve.id}
          type="button"
          onClick={() => setSelectedId(reserve.id)}
          style={{ ...rowStyle, width: '100%', cursor: 'pointer', textAlign: 'left', color: 'var(--text-muted)', background: 'transparent', borderStyle: 'dashed' }}
        >
          <Lock size={13} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
          <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: '0.86rem', fontWeight: '700', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{reserve.name}</span>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>{t('reserves.closedOn', { date: format(parseISO(reserve.closedOn), 'dd/MM/yyyy') })}</span>
          </span>
          <ChevronRight size={16} style={{ color: 'var(--text-dim)' }} />
        </button>
      ))}
    </div>
  );

  const detail = selected && (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setSelectedId(null)} style={linkButton}>
          <ArrowLeft size={14} />
          <span>{t('reserves.back')}</span>
        </button>
        <div style={{ display: 'flex', gap: '4px' }}>
          {onEdit && !isClosed && (
            <button type="button" onClick={thenClose(() => onEdit(selected.id))} style={linkButton}>
              <Pencil size={13} />
              <span>{t('buttons.edit')}</span>
            </button>
          )}
          {onCloseReserve && !isClosed && (
            <button type="button" onClick={thenClose(() => onCloseReserve(selected.id))} style={{ ...linkButton, color: TimelineColor.EXPENSE }}>
              <XCircle size={13} />
              <span>{t('reserves.closeReserve')}</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ ...rowStyle, flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.86rem', fontWeight: '800' }}>
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: selected.color }} />
          {selected.name}
        </span>
        <strong style={{ fontSize: '1.6rem', fontWeight: '900', color: 'var(--text-main)' }}>{formatCurrency(selected.amount)}</strong>
        {isClosed && (
          <span style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>{t('reserves.closedOn', { date: format(parseISO(selected.closedOn), 'dd/MM/yyyy') })}</span>
        )}
        {showGoal && (
          <div style={{ width: '100%', marginTop: '6px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '0.74rem', fontWeight: '700', color, marginBottom: '5px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Target size={12} />
                {t('pocket.goalProgress', { accumulated: formatCurrency(selected.amount), target: formatCurrency(selected.targetValue) })}
              </span>
              <span style={{ color: goalPercent >= 100 ? TimelineColor.SUCCESS : color, fontWeight: '800' }}>
                {goalPercent >= 100 ? t('pocket.goalReached') : t('pocket.reachedPercent', { percent: goalPercent })}
              </span>
            </div>
            <div style={{ height: '6px', background: 'var(--border-glass)', borderRadius: '9999px', overflow: 'hidden' }}>
              <div style={{ width: `${goalPercent}%`, height: '100%', borderRadius: '9999px', background: goalPercent >= 100 ? TimelineColor.SUCCESS : color }} />
            </div>
          </div>
        )}
      </div>

      {!isClosed && (onContribute || onWithdraw) && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {onContribute && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={thenClose(() => onContribute(selected.id))}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '9px 14px', borderRadius: '8px', border: 'none', background: color, color: 'var(--text-white)', fontWeight: '700', cursor: 'pointer' }}
            >
              <TrendingUp size={15} />
              <span>{t('reserves.contribute')}</span>
            </button>
          )}
          {onWithdraw && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={thenClose(() => onWithdraw(selected.id))}
              style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', padding: '9px 14px', borderRadius: '8px', border: `1px solid ${color}`, background: 'transparent', color, fontWeight: '700', cursor: 'pointer' }}
            >
              <TrendingDown size={15} />
              <span>{t('reserves.withdraw')}</span>
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{t('reserves.history')}</span>
        {history.length === 0 && (
          <span style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>{t('reserves.noHistory')}</span>
        )}
        {history.map((row) => (
          <div key={row.event.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 4px', borderBottom: '1px dashed var(--border-glass)', fontSize: '0.8rem' }}>
            <span style={{ color: 'var(--text-dim)', fontVariantNumeric: 'tabular-nums' }}>{format(parseISO(row.day), 'dd/MM/yyyy')}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-main)', fontWeight: '600' }}>{historyLabel(row)}</span>
            {row.isEffective
              ? <CheckCircle2 size={14} style={{ color: TimelineColor.SUCCESS }} />
              : <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>{t('balanceHeader.planned')}</span>}
            <strong style={{ color: row.amount > 0 ? TimelineColor.SUCCESS : TimelineColor.EXPENSE }}>
              {row.amount > 0 ? '+' : ''}{formatCurrency(row.amount)}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );

  // On the page itself: the header that opens it must not hold a fixed popup
  return createPortal(
    <ModalShell
      isOpen={isOpen}
      onClose={close}
      barHeader
      icon={PiggyBank}
      title={t('reserves.manage')}
      subtitle={accountName}
      maxWidth="520px"
      footer={!selected && onCreate ? (
        <button
          type="button"
          onClick={thenClose(onCreate)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '8px', border: 'none', background: color, color: 'var(--text-white)', fontWeight: '700', cursor: 'pointer' }}
        >
          <Plus size={15} />
          <span>{t('reserves.newReserve')}</span>
        </button>
      ) : null}
    >
      {selected ? detail : list}
    </ModalShell>,
    document.body
  );
}
