import React, { useMemo } from 'react';
import {
  Building2,
  FileText
} from 'lucide-react';
import { format, parseISO, differenceInCalendarDays } from 'date-fns';
import { pt } from 'date-fns/locale';
import { useTranslation } from '../../i18n/LanguageContext.jsx';
import { TimelineColor, TimelineStatus } from '../../enums/index.js';
import LoanStatusBreakdown from './LoanStatusBreakdown.jsx';
import { getPaletteTheme } from '../../../shared/config/colorPalettes.js';
import CopyIdButton from '../ui/CopyIdButton.jsx';
import HeaderShell from '../ui/HeaderShell.jsx';

import { useHeaderCollapsed } from '../../context/TimeboardContext.jsx';
import HeaderEditButton from './HeaderEditButton.jsx';
import LoanDebtCards from './loan/LoanDebtCards.jsx';
import LoanInstallmentsRow from './loan/LoanInstallmentsRow.jsx';
import LoanFinancialSummary from './loan/LoanFinancialSummary.jsx';
import { commitmentPercent, incomeOfNextTwelveMonths, yearlyLoanCost } from '../../utils/loanCommitment.js';

export default function LoanTimelineHeader({
  timeline,
  allTimelines = [],
  events = [],
  filteredEvents,
  onEdit,
  selectedEntityId,
  isIndividualView,
  onToggleIndividualView,
  onToggleStatus,
  onDelete,
  onAddEvent,
  onOpenAmortizationModal
}) {
  const { t } = useTranslation();
  const [collapsed, setIsCollapsed] = useHeaderCollapsed();

  const paletteTheme = useMemo(() => {
    return getPaletteTheme(timeline?.color, TimelineColor.PRIMARY);
  }, [timeline?.color]);

  if (!timeline) return null;

  const isInactive =
    timeline.status === TimelineStatus.INACTIVE ||
    timeline.status === 'inactive';

  const headerColor = isInactive
    ? TimelineColor.SLATE
    : paletteTheme.primary;

  /*
   * getLoanMetrics() is responsible for reading the TimelineEvent
   * properties:
   *
   *   installmentAmount
   *   installmentCapital
   *   installmentInterest
   *   installmentFee
   *
   * This component only consumes the calculated metrics and never
   * accesses legacy event properties such as:
   *
   *   amount
   *   principalAmount
   *   interestPortion
   *   taxAmount
   *   interestAmount
   */
  const loanMetrics =
    timeline.loanHeaderResult ||
    timeline.procedureMetrics ||
    timeline.metrics ||
    {};

  const contractNumber =
    timeline.contractNumber ||
    timeline.contract_number ||
    timeline.loanContract?.contractNumber ||
    timeline.loanContract?.contract_number ||
    loanMetrics.contractNumber ||
    loanMetrics.contract_number ||
    '';

  const bankName =
    timeline.bankName ||
    timeline.bank_name ||
    timeline.loanContract?.bankName ||
    timeline.loanContract?.bank_name ||
    timeline.institution ||
    timeline.loanContract?.institution ||
    loanMetrics.bankName ||
    loanMetrics.bank_name ||
    '';

  const formatDateShort = (dateStr) => {
    try {
      if (!dateStr) return '';

      return format(
        parseISO(dateStr),
        'dd/MM/yyyy',
        { locale: pt }
      );
    } catch {
      return dateStr;
    }
  };

  const totalDays = (() => {
    try {
      if (
        !timeline.startDate ||
        !timeline.endDate
      ) {
        return 0;
      }

      return differenceInCalendarDays(
        parseISO(timeline.endDate),
        parseISO(timeline.startDate)
      );
    } catch {
      return 0;
    }
  })();

  const progressPercent =
    loanMetrics.progressPercent ?? 0;

  // Annual Commitment — monthly installment × 12 vs projected annual income
  const loanEvents = filteredEvents !== undefined ? filteredEvents : (timeline.events || events || []);
  const annualLoanCost = yearlyLoanCost({ loanMetrics, timeline, events: loanEvents });
  const annualIncomeProjected = incomeOfNextTwelveMonths(loanEvents, new Date());
  const annualCommitmentPct = commitmentPercent(annualLoanCost, annualIncomeProjected);

  // Visual text colors
  const textColorMain = isInactive
    ? TimelineColor.SLATE
    : 'var(--text-main)';

  const textColorLight = isInactive
    ? TimelineColor.SLATE
    : paletteTheme.primary;

  const textColorGreen = isInactive
    ? TimelineColor.SLATE
    : TimelineColor.SUCCESS;

  const textColorOrange = isInactive
    ? TimelineColor.SLATE
    : TimelineColor.WARNING;

  const textColorDim = isInactive
    ? TimelineColor.SLATE
    : 'var(--text-dim)';

  const textColorMuted = isInactive
    ? TimelineColor.SLATE
    : 'var(--text-muted)';

  return (
    <HeaderShell
      timeline={timeline}
      collapsed={collapsed}
      onToggle={() => setIsCollapsed(!collapsed)}
      headerColor={headerColor}
      toggleColor={textColorMain}
      containerStyle={{
        transition: 'filter 0.3s ease',
        filter: isInactive
          ? 'grayscale(85%) opacity(0.85)'
          : 'none'
      }}
      left={
        <div
          style={
            collapsed
              ? { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 12px' }
              : { display: 'flex', flexDirection: 'column', gap: '2px' }
          }
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap'
            }}
          >
            <h1
              style={{
                margin: 0,
                fontSize: '1.2rem',
                fontWeight: '800',
                color: textColorMain,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <span>{timeline.name}</span>
              {timeline.id && <CopyIdButton id={timeline.id} />}
            </h1>

            {/* Active / inactive */}
            {(onToggleStatus || onEdit) && (
              <div
                title={
                  isInactive
                    ? t('loanHeader.activateTitle')
                    : t('loanHeader.deactivateTitle')
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginLeft: '4px'
                }}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={!isInactive}
                  onClick={() => {
                    const newStatus =
                      isInactive
                        ? 'active'
                        : 'inactive';

                    if (onToggleStatus) {
                      onToggleStatus(
                        timeline,
                        newStatus
                      );
                    } else if (onEdit) {
                      onEdit({
                        ...timeline,
                        status: newStatus
                      });
                    }
                  }}
                  style={{
                    width: '36px',
                    height: '20px',
                    borderRadius: '9999px',
                    background: isInactive
                      ? `${TimelineColor.SLATE_LIGHT}4d`
                      : `linear-gradient(135deg, ${TimelineColor.SUCCESS} 0%, ${TimelineColor.SUCCESS}d9 100%)`,
                    border: 'none',
                    cursor: 'pointer',
                    position: 'relative',
                    transition:
                      'background 0.25s ease, box-shadow 0.25s ease',
                    padding: 0,
                    boxShadow: isInactive
                      ? 'none'
                      : `0 0 8px ${TimelineColor.SUCCESS}66`,
                    flexShrink: 0
                  }}
                >
                  <span
                    style={{
                      display: 'block',
                      width: '14px',
                      height: '14px',
                      borderRadius: '50%',
                      background: TimelineColor.WHITE,
                      position: 'absolute',
                      top: '3px',
                      left: isInactive
                        ? '3px'
                        : '19px',
                      transition:
                        'left 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                      boxShadow:
                        'var(--shadow-xs)'
                    }}
                  />
                </button>

                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: '700',
                    color: isInactive
                      ? 'var(--text-muted)'
                      : TimelineColor.SUCCESS,
                    userSelect: 'none'
                  }}
                >
                  {isInactive
                    ? t('loanHeader.statusInactive')
                    : t('loanHeader.statusActive')}
                </span>
              </div>
            )}
          </div>

          <div
            style={{
              margin: collapsed ? 0 : '3px 0 0',
              fontSize: '0.78rem',
              color: textColorMuted,
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap'
            }}
          >
            {!collapsed && timeline.description && (
              <span>
                {timeline.description}
              </span>
            )}

            {bankName && (
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '600',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: isInactive
                    ? `${TimelineColor.SLATE_LIGHT}1a`
                    : 'var(--primary-glow)',
                  border: isInactive
                    ? `1px solid ${TimelineColor.SLATE_LIGHT}33`
                    : `1px solid ${headerColor}33`,
                  color: isInactive ? 'var(--text-muted)' : headerColor,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
                title={t('loanModal.bankNameLabel')}
              >
                <Building2 size={12} style={{ flexShrink: 0 }} />
                <span>{bankName}</span>
              </span>
            )}

            {contractNumber && (
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '600',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: 'var(--bg-glass)',
                  border: '1px solid var(--border-glass)',
                  color: textColorMain,
                  fontFamily: 'monospace',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
                title={t('loanModal.contractNumberLabel')}
              >
                <FileText size={12} style={{ color: headerColor, flexShrink: 0 }} />
                <span>{t('loanHeader.contractNumberShort')}: {contractNumber}</span>
              </span>
            )}
          </div>
        </div>
      }
      right={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          {onEdit && (
            <HeaderEditButton onClick={onEdit} />
          )}
        </div>
      }
    >
      {/* =========================================================
          METRICS
          ========================================================= */}

      {!collapsed && (
        <div
          style={{
            paddingTop: '14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}
        >
          <LoanDebtCards
            annualCommitmentPct={annualCommitmentPct}
            annualIncomeProjected={annualIncomeProjected}
            annualLoanCost={annualLoanCost}
            isInactive={isInactive}
            loanMetrics={loanMetrics}
            paletteTheme={paletteTheme}
            progressPercent={progressPercent}
            t={t}
            textColorDim={textColorDim}
            textColorGreen={textColorGreen}
            textColorLight={textColorLight}
            textColorMain={textColorMain}
            textColorMuted={textColorMuted}
            timeline={timeline}
          />

          <LoanInstallmentsRow
            formatDateShort={formatDateShort}
            loanMetrics={loanMetrics}
            t={t}
            textColorDim={textColorDim}
            textColorLight={textColorLight}
            textColorMain={textColorMain}
            textColorMuted={textColorMuted}
            timeline={timeline}
          />

          <LoanFinancialSummary
            loanMetrics={loanMetrics}
            t={t}
            textColorDim={textColorDim}
            textColorGreen={textColorGreen}
            textColorLight={textColorLight}
            textColorMain={textColorMain}
            textColorOrange={textColorOrange}
          />

          {/* Installments and amortizations by state, and where the amortized capital came from */}
          <LoanStatusBreakdown breakdown={loanMetrics.statusBreakdown} t={t} />
        </div>
      )}
    </HeaderShell>
  );
}