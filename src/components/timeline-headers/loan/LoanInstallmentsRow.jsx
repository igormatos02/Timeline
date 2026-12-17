import React from 'react';
import { formatCurrency } from '../../../utils/formatCurrency';

/** Loan header, second section: the installments (current, next, paid and remaining). */
export default function LoanInstallmentsRow({
  formatDateShort,
  loanMetrics,
  t,
  textColorDim,
  textColorLight,
  textColorMain,
  textColorMuted,
  timeline
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns:
          'repeat(auto-fit, minmax(140px, 1fr))',
        gap: '12px',
        borderTop:
          '1px solid var(--border-glass)',
        paddingTop: '12px'
      }}
    >
      <div>
        <div
          style={{
            fontSize: '0.7rem',
            color: textColorDim,
            textTransform: 'uppercase',
            fontWeight: '700'
          }}
        >
          {t('loanHeader.installments')}
        </div>

        <div
          style={{
            fontSize: '1.05rem',
            fontWeight: '800',
            color: textColorMain
          }}
        >
          {loanMetrics.paidInstallments ?? 0}{' '}
          /{' '}
          {timeline.totalInstallments || timeline.loanContract?.totalInstallments || loanMetrics.totalInstallments || 0}
        </div>

        <div
          style={{
            fontSize: '0.7rem',
            color: textColorMuted
          }}
        >
          {(
            t(
              'loanHeader.installmentsRemaining'
            )
          ).replace(
            '{count}',
            Math.max(0, (timeline.totalInstallments || timeline.loanContract?.totalInstallments || loanMetrics.totalInstallments || 0) - (loanMetrics.paidInstallments || 0))
          )}
        </div>
      </div>

      <div>
        <div
          style={{
            fontSize: '0.7rem',
            color: textColorDim,
            textTransform: 'uppercase',
            fontWeight: '700'
          }}
        >
          {t(
            'loanHeader.estimatedPayoff'
          )}
        </div>

        <div
          style={{
            fontSize: '1.05rem',
            fontWeight: '800',
            color: textColorMain
          }}
        >
          {formatDateShort(
            loanMetrics.estimatedPayoffDate
          ) || '-'}
        </div>
      </div>

      <div>
        <div
          style={{
            fontSize: '0.7rem',
            color: textColorDim,
            textTransform: 'uppercase',
            fontWeight: '700'
          }}
        >
          {t(
            'loanHeader.currentInstallment'
          )}
        </div>

        <div
          style={{
            fontSize: '1.05rem',
            fontWeight: '800',
            color: textColorLight
          }}
        >
          {formatCurrency(
            loanMetrics.currentInstallmentAmount ??
            0
          )}
        </div>
      </div>

      <div>
        <div
          style={{
            fontSize: '0.7rem',
            color: textColorDim,
            textTransform: 'uppercase',
            fontWeight: '700'
          }}
        >
          {t(
            'loanHeader.nextDueDate'
          )}
        </div>

        <div
          style={{
            fontSize: '1.05rem',
            fontWeight: '800',
            color: textColorMain
          }}
        >
          {formatDateShort(
            loanMetrics.nextDueDate
          ) || '-'}
        </div>
      </div>
    </div>
  );
}
