import React from 'react';
import { DonutChart } from '../../ui/DonutChart.jsx';
import { TimelineColor } from '../../../enums/index.js';
import { formatCurrency } from '../../../utils/formatCurrency';

/** Loan header, first section: remaining debt, yearly commitment against income, amortized capital and the progress of the contract. */
export default function LoanDebtCards({
  annualCommitmentPct,
  annualIncomeProjected,
  annualLoanCost,
  isInactive,
  loanMetrics,
  paletteTheme,
  progressPercent,
  t,
  textColorDim,
  textColorGreen,
  textColorLight,
  textColorMain,
  textColorMuted,
  timeline
}) {
  return (
    <>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '14px'
        }}
      >
        {/* 1. SALDO DEVEDOR card */}
        <div
          style={{
            background: 'var(--bg-glass)',
            padding: '14px',
            borderRadius: '10px',
            border: '1px solid var(--border-glass)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: '8px'
          }}
        >
          <div
            style={{
              fontSize: '0.74rem',
              color: textColorDim,
              textTransform: 'uppercase',
              fontWeight: '800',
              letterSpacing: '0.5px'
            }}
          >
            {t('loanHeader.remainingDebt')}
          </div>

          {(() => {
            const remDebt = loanMetrics.remainingDebt ?? loanMetrics.remainingBalance ?? 0;
            const futureTotalInstallments = loanMetrics.futureTotal ?? (remDebt + (loanMetrics.futureInterest ?? 0) + (loanMetrics.futureFee ?? 0));

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>
                  <div
                    style={{
                      fontSize: '1.25rem',
                      fontWeight: '800',
                      color: isInactive ? 'var(--text-dim)' : textColorLight,
                      lineHeight: 1.1
                    }}
                  >
                    {formatCurrency(remDebt)}
                  </div>
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: textColorMuted,
                      marginTop: '2px'
                    }}
                  >
                    {t('loanHeader.capitalStillDue')}
                  </div>
                </div>

                <div style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '6px' }}>
                  <div
                    style={{
                      fontSize: '1.25rem',
                      fontWeight: '800',
                      color: isInactive ? 'var(--text-dim)' : textColorMain,
                      lineHeight: 1.1
                    }}
                  >
                    {formatCurrency(futureTotalInstallments)}
                  </div>
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: textColorMuted,
                      marginTop: '2px'
                    }}
                  >
                    {t('loanHeader.installmentStillDue')}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* 2. ANNUAL COMMITMENT Donut card */}
        <div
          style={{
            background: 'var(--bg-glass)',
            padding: '14px',
            borderRadius: '10px',
            border: '1px solid var(--border-glass)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <div
            style={{
              fontSize: '0.74rem',
              color: textColorDim,
              textTransform: 'uppercase',
              fontWeight: '800',
              letterSpacing: '0.5px'
            }}
          >
            {t('loanHeader.annualCommitmentTitle')}
          </div>

          {(() => {
            if (annualLoanCost === 0 && annualIncomeProjected === 0) {
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '4px', padding: '6px 0' }}>
                  <div style={{ position: 'relative', width: '76px', height: '76px', flexShrink: 0 }}>
                    <svg viewBox="-1 -1 2 2" style={{ transform: 'rotate(-90deg)', width: '100%', height: '100%' }}>
                      <circle cx="0" cy="0" r="0.82" fill="none" stroke="var(--border-glass)" strokeWidth="0.25" strokeDasharray="3 3" />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '42px',
                        height: '42px',
                        borderRadius: '50%',
                        background: 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '1px solid var(--border-glass)',
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        color: 'var(--text-dim)'
                      }}
                    >
                      0%
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                      {t('loanHeader.noAnnualCommitment')}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', lineHeight: 1.3 }}>
                      {t('loanHeader.noAnnualCommitmentHint')}
                    </span>
                  </div>
                </div>
              );
            }

            const sliceColor = isInactive ? TimelineColor.SLATE : annualCommitmentPct >= 80 ? TimelineColor.DANGER : TimelineColor.WARNING;

            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
                <DonutChart
                  percent={annualCommitmentPct}
                  sliceColor={sliceColor}
                  remainingColor="var(--border-glass)"
                  title={`${t('loanHeader.annualCommitmentLabel')} ${annualCommitmentPct}%`}
                  label={`${annualCommitmentPct}%`}
                />

                {/* Informações Numéricas de Dívidas vs Entradas Anuais */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: '600' }}>
                    {t('loanHeader.annualCommitmentLabel')}
                  </div>
                  <div style={{ fontSize: '0.94rem', fontWeight: '800', color: isInactive ? 'var(--text-dim)' : 'var(--text-main)' }}>
                    {formatCurrency(annualLoanCost)}
                  </div>
                  {annualIncomeProjected > 0 ? (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {t('loanHeader.ofAnnualTotal', { amount: formatCurrency(annualIncomeProjected) })}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {t('loanHeader.projectedNext12Months')}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>

        {/* 3. CAPITAL AMORTIZADO Donut card */}
        <div
          style={{
            background: 'var(--bg-glass)',
            padding: '14px',
            borderRadius: '10px',
            border: '1px solid var(--border-glass)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}
        >
          <div
            style={{
              fontSize: '0.74rem',
              color: textColorDim,
              textTransform: 'uppercase',
              fontWeight: '800',
              letterSpacing: '0.5px'
            }}
          >
            {t('loanHeader.amortizedCapital')}
          </div>

          {(() => {
            const amortizedCap = loanMetrics.amortizedCapital ?? 0;
            const origCapital = loanMetrics.originalCapital ?? timeline.loanContract?.financedAmount ?? 0;

            if (amortizedCap === 0 && origCapital === 0) {
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '4px', padding: '6px 0' }}>
                  <div style={{ position: 'relative', width: '76px', height: '76px', flexShrink: 0 }}>
                    <svg viewBox="-1 -1 2 2" style={{ transform: 'rotate(-90deg)', width: '100%', height: '100%' }}>
                      <circle cx="0" cy="0" r="0.82" fill="none" stroke="var(--border-glass)" strokeWidth="0.25" strokeDasharray="3 3" />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: '42px',
                        height: '42px',
                        borderRadius: '50%',
                        background: 'var(--bg-card)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: '1px solid var(--border-glass)',
                        fontSize: '0.7rem',
                        fontWeight: '700',
                        color: 'var(--text-dim)'
                      }}
                    >
                      0%
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)' }}>
                      {formatCurrency(0)}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-dim)', lineHeight: 1.3 }}>
                      {t('loanHeader.ofOriginalCapital', { percent: 0 })}
                    </span>
                  </div>
                </div>
              );
            }

            const sliceColor = isInactive ? TimelineColor.SLATE : textColorGreen;

            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '2px' }}>
                <DonutChart
                  percent={progressPercent}
                  sliceColor={sliceColor}
                  remainingColor="var(--border-glass)"
                  title={`${t('loanHeader.amortizedCapital')} ${progressPercent}%`}
                  label={`${progressPercent}%`}
                />

                {/* Informações Numéricas de Capital Amortizado */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)', fontWeight: '600' }}>
                    {t('loanHeader.amortizedCapital')}
                  </div>
                  <div style={{ fontSize: '0.94rem', fontWeight: '800', color: isInactive ? 'var(--text-dim)' : textColorGreen }}>
                    {formatCurrency(amortizedCap)}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    {origCapital > 0
                      ? t('loanHeader.ofOriginalCapitalAmount', { amount: formatCurrency(origCapital) })
                      : t('loanHeader.ofOriginalCapital', { percent: progressPercent })}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>


      {/* Progress */}
      <div className="timeline-progress-container">
        <div
          className="progress-header"
          style={{
            fontSize: '0.72rem',
            marginBottom: '3px',
            color: textColorMuted
          }}
        >
          <span>
            {t(
              'loanHeader.progressTitle'
            )}
          </span>

          <span>
            {(
              t(
                'loanHeader.percentAmortized'
              )
            ).replace(
              '{percent}',
              progressPercent
            )}
          </span>
        </div>

        <div
          className="progress-track"
          style={{ height: '6px' }}
        >
          <div
            className="progress-fill"
            style={{
              width: `${progressPercent}%`,
              background: isInactive
                ? TimelineColor.SLATE
                : `linear-gradient(90deg, ${paletteTheme.primary} 0%, ${paletteTheme.secondary} 100%)`,
              boxShadow: isInactive ? 'none' : `0 0 10px ${paletteTheme.primary}45`
            }}
          />
        </div>
      </div>
    </>
  );
}
