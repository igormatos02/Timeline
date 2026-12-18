import React from 'react';
import { ArrowLeftRight, ArrowRight, Ban, CheckCircle2 } from 'lucide-react';
import { useEventCard } from './EventCardContext.jsx';
import { TimelineColor, TimelineType, getFixedTimelineColor } from '../../enums/index.js';
import { getPaletteGradient } from '../../../shared/config/colorPalettes.js';
import { settledCardBackground } from './settledCardStyles.js';
import EditableAmount from './EditableAmount.jsx';
import StatusDropdownButton from './StatusDropdownButton.jsx';
import EventActionButtons from './EventActionButtons.jsx';

// Clicks on the controls of the card do not open the form
const keepClick = (e) => e.stopPropagation();

/**
 * Card of a move that only changes where the money is (TimelineEventCard.jsx): `thin` between the account and one of
 * its pockets (one neutral line), medium between the wallet and the bank (two lines, in the color of where the
 * money goes). No category, person or receipt; the actions show on hover and a click opens the form.
 */
export default function CompactMoveBody({ thin = false }) {
  const {
    effectiveStatusKey,
    event,
    isCancelled,
    isCompleted,
    isLockedPositive,
    isPocketClosingTransfer,
    isVirtual,
    isVirtualWithdrawal,
    onEdit,
    pocketName,
    t,
    virtualWithdrawalDisplayTitle,
    walletBankRoute,
    walletBankTransfer
  } = useEventCard();

  const canOpenForm = Boolean(onEdit) && !isVirtual && !isLockedPositive && !isCancelled && !isPocketClosingTransfer;
  const openForm = canOpenForm ? () => onEdit(event) : undefined;

  if (thin) {
    // Between the general space and a pocket: contribution (into the pocket) or withdrawal (out of it)
    const fromId = event.pocketId || event.pocket_id;
    const toId = event.targetPocketId || event.target_pocket_id;
    const label = !fromId && toId
      ? `${t('account.reserveContribution')} · ${pocketName(toId)}`
      : fromId && !toId
        ? `${t('account.reserveWithdrawal')} · ${pocketName(fromId)}`
        : `${t('account.reserveTransfer')} · ${pocketName(fromId) || t('account.general')} → ${pocketName(toId) || t('account.general')}`;
    return (
      <div
        className="compact-move"
        onClick={openForm}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '4px 10px',
          borderRadius: '8px',
          border: '1px dashed var(--border-glass)',
          background: 'var(--bg-glass)',
          color: 'var(--text-muted)',
          fontSize: '0.78rem',
          cursor: canOpenForm ? 'pointer' : 'default',
          opacity: isCancelled ? 0.6 : 1
        }}
      >
        <ArrowLeftRight size={13} style={{ flexShrink: 0 }} />
        <span style={{ fontWeight: '700', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        <div onClick={keepClick} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="compact-move-actions"><EventActionButtons /></span>
          <EditableAmount fontSize="0.86rem" defaultColor={isCancelled ? TimelineColor.SLATE : 'var(--text-main)'} />
          <StatusDropdownButton buttonProps={{
            title: t('timeline.clickToChangeStatus'),
            style: {
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: isCompleted || isCancelled ? '2px' : '2px 10px',
              borderRadius: '9999px',
              border: isCompleted || isCancelled ? 'none' : '1px solid var(--border-glass)',
              background: 'transparent',
              color: isCancelled ? TimelineColor.SLATE : (isCompleted ? TimelineColor.SUCCESS : 'var(--text-muted)'),
              fontSize: '0.72rem',
              fontWeight: '700',
              cursor: 'pointer'
            }
          }}>
            {isCancelled ? <Ban size={14} /> : isCompleted ? <CheckCircle2 size={15} /> : <span>{t('status.actionSettle')}</span>}
          </StatusDropdownButton>
        </div>
      </div>
    );
  }

  // Between the wallet and the bank: the color of where the money goes (bank indigo, wallet brown)
  const isDeposit = Boolean(walletBankRoute?.isDeposit);
  const color = getFixedTimelineColor(isDeposit ? TimelineType.INVESTMENT : TimelineType.WALLET);
  const settled = isCompleted && !isCancelled;
  // Sign as seen from the timeline: money comes into the bank with a deposit and into the wallet with a withdrawal;
  // the balance shows both ends, so no sign
  const sign = walletBankTransfer ? '' : (isDeposit === Boolean(walletBankRoute?.inWallet) ? '-' : '+');
  const title = isVirtualWithdrawal ? virtualWithdrawalDisplayTitle : event.title;
  const textColor = settled ? TimelineColor.WHITE : 'var(--text-main)';
  const dimColor = settled ? TimelineColor.WHITE : 'var(--text-dim)';

  return (
    <div
      className="compact-move"
      onClick={openForm}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        padding: '7px 10px',
        borderRadius: '8px',
        border: settled ? `1px solid ${TimelineColor.WHITE}40` : '1px solid var(--border-glass)',
        background: settled ? settledCardBackground(color) : 'transparent',
        color: textColor,
        cursor: canOpenForm ? 'pointer' : 'default',
        opacity: isCancelled ? 0.6 : 1
      }}
    >
      {/* Line 1: what it is and how much */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <ArrowLeftRight size={15} style={{ flexShrink: 0, color: settled ? TimelineColor.WHITE : color }} />
        <span style={{ fontSize: '0.9rem', fontWeight: '800', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <div onClick={keepClick} style={{ marginLeft: 'auto' }}>
          <EditableAmount prefix={sign} fontSize="0.95rem" defaultColor={isCancelled ? TimelineColor.SLATE : (settled ? TimelineColor.WHITE : color)} />
        </div>
      </div>
      {/* Line 2: from where to where, and its status */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {walletBankRoute && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', fontWeight: '700', color: dimColor }}>
            {walletBankRoute.fromName}
            <ArrowRight size={12} />
            {walletBankRoute.toName}
          </span>
        )}
        <div onClick={keepClick} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="compact-move-actions"><EventActionButtons /></span>
          <StatusDropdownButton buttonProps={{
            className: `btn btn-sm ${settled || isCancelled ? '' : 'status-outline-btn'}`,
            title: t('timeline.clickToChangeStatus'),
            style: {
              '--status-fill': getPaletteGradient(color),
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              height: '24px',
              padding: '3px 10px',
              borderRadius: '9999px',
              border: settled ? `1px solid ${TimelineColor.WHITE}66` : `1px solid ${isCancelled ? TimelineColor.SLATE_LIGHT : color}`,
              background: settled ? getPaletteGradient(color) : 'transparent',
              color: isCancelled ? TimelineColor.SLATE : (settled ? TimelineColor.WHITE : color),
              fontSize: '0.74rem',
              fontWeight: '700',
              boxShadow: 'none'
            }
          }}>
            {isCancelled ? (
              <><Ban size={13} /><span>{t('status.cancelled')}</span></>
            ) : settled ? (
              <><CheckCircle2 size={13} /><span>{t(`status.${effectiveStatusKey}`)}</span></>
            ) : (
              <span>{t(isDeposit ? 'status.actionDeposit' : 'status.actionWithdraw')}</span>
            )}
          </StatusDropdownButton>
        </div>
      </div>
    </div>
  );
}
