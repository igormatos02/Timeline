import React from 'react';
import { PieChart, TrendingUp, Wallet } from 'lucide-react';
import { formatCurrency } from '../../../utils/formatCurrency';

/** Loan header, third section: debt composition, what was paid and the total cost of the loan. */
export default function LoanFinancialSummary({
  loanMetrics,
  t,
  textColorDim,
  textColorGreen,
  textColorLight,
  textColorMain,
  textColorOrange
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns:
          'repeat(auto-fit, minmax(250px, 1fr))',
        gap: '14px',
        borderTop:
          '1px solid var(--border-glass)',
        paddingTop: '12px'
      }}
    >
      {/* ===================================================
          DEBT COMPOSITION
          =================================================== */}

      <div
        style={{
          background:
            'var(--bg-glass)',
          padding: '12px',
          borderRadius: '8px',
          border:
            '1px solid var(--border-glass)'
        }}
      >
        <div
          style={{
            fontSize: '0.76rem',
            fontWeight: '800',
            color: textColorLight,
            marginBottom: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Wallet
            size={14}
            style={{
              color: textColorLight
            }}
          />

          <span>
            {t('loanHeader.debtCompositionTitle')}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '0.78rem'
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.capitalStillDueLabel'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.futureCapital ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.estimatedFutureInterest'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.futureInterest ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.estimatedFutureFees'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.futureFee ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              borderTop:
                '1px dashed var(--border-glass)',
              paddingTop: '4px',
              marginTop: '2px',
              display: 'flex',
              justifyContent:
                'space-between',
              fontWeight: '800'
            }}
          >
            <span
              style={{
                color: textColorMain
              }}
            >
              {t(
                'loanHeader.totalFutureToPay'
              )}
            </span>

            <span
              style={{
                color: textColorLight
              }}
            >
              {formatCurrency(
                loanMetrics.futureTotal ??
                0
              )}
            </span>
          </div>
        </div>
      </div>

      {/* ===================================================
          WHAT I PAID
          =================================================== */}

      <div
        style={{
          background:
            'var(--bg-glass)',
          padding: '12px',
          borderRadius: '8px',
          border:
            '1px solid var(--border-glass)'
        }}
      >
        <div
          style={{
            fontSize: '0.76rem',
            fontWeight: '800',
            color: textColorGreen,
            marginBottom: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <PieChart
            size={14}
            style={{
              color: textColorGreen
            }}
          />

          <span>
            {t('loanHeader.whatIPaidTitle')}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '0.78rem'
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.amortizedCapitalLabel'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.amortizedCapital ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.interestPaid'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.totalInterestPaid ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.feesPaid'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.totalFeePaid ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              borderTop:
                '1px dashed var(--border-glass)',
              paddingTop: '4px',
              marginTop: '2px',
              display: 'flex',
              justifyContent:
                'space-between',
              fontWeight: '800'
            }}
          >
            <span
              style={{
                color: textColorMain
              }}
            >
              {t(
                'loanHeader.totalAlreadyPaid'
              )}
            </span>

            <span
              style={{
                color: textColorGreen
              }}
            >
              {formatCurrency(
                loanMetrics.totalPaid ??
                0
              )}
            </span>
          </div>
        </div>
      </div>

      {/* ===================================================
          LOAN COST
          =================================================== */}

      <div
        style={{
          background:
            'var(--bg-glass)',
          padding: '12px',
          borderRadius: '8px',
          border:
            '1px solid var(--border-glass)'
        }}
      >
        <div
          style={{
            fontSize: '0.76rem',
            fontWeight: '800',
            color: textColorOrange,
            marginBottom: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <TrendingUp
            size={14}
            style={{
              color: textColorOrange
            }}
          />

          <span>
            {t('loanHeader.loanCostTitle')}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '0.78rem'
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.originalCapital'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.originalCapital ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.totalEstimatedInterest'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.totalEstimatedInterest ??
                loanMetrics.futureInterest ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent:
                'space-between'
            }}
          >
            <span
              style={{
                color: textColorDim
              }}
            >
              {t(
                'loanHeader.totalEstimatedFees'
              )}
            </span>

            <span
              style={{
                fontWeight: '700',
                color: textColorMain
              }}
            >
              {formatCurrency(
                loanMetrics.totalEstimatedFee ??
                0
              )}
            </span>
          </div>

          <div
            style={{
              borderTop:
                '1px dashed var(--border-glass)',
              paddingTop: '4px',
              marginTop: '2px',
              display: 'flex',
              justifyContent:
                'space-between',
              fontWeight: '800'
            }}
          >
            <span
              style={{
                color: textColorMain
              }}
            >
              {t(
                'loanHeader.totalLoanCost'
              )}
            </span>

            <span
              style={{
                color: textColorOrange
              }}
            >
              {formatCurrency(
                loanMetrics.totalLoanCost ??
                0
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
