import { EventStatus, TimelineType, isPositiveStatus, isCancelledStatus } from '../enums/index.js';
import { getPrincipal, getInstallmentAmount, getInstallmentInterest, getInstallmentFee } from './loanAmounts.js';
import { computeLoanStatusBreakdown } from './loanPosition.js';
import { isAbated, isAmortizationEvent, isEventForTimeline, isLoanInstallment, todayISO } from './loanEventRules.js';

// Figures of a loan (debt, paid, cost, progress) and of several loans together.

export function getLoanMetrics(
  timeline,
  eventsList = []
) {
  const today = todayISO();

  // Filter events strictly for the specified timeline if timeline is provided
  const timelineEvents = timeline?.id
    ? eventsList.filter((ev) => isEventForTimeline(ev, timeline))
    : eventsList;

  // ---------------------------------------------------------
  // Original capital
  // ---------------------------------------------------------

  const originalCapital =
    Number(
      timeline?.originalCapital ||
      timeline?.totalDebt ||
      timeline?.loanContract?.originalCapital ||
      0
    ) ||
    timelineEvents.reduce(
      (acc, ev) => {
        if (!isLoanInstallment(ev)) {
          return acc;
        }

        return (
          acc +
          getPrincipal(ev)
        );
      },
      0
    );

  // ---------------------------------------------------------
  // Per-installment and amortization aggregations
  // ---------------------------------------------------------

  let regularPrincipalPaid = 0;
  let extraordinaryAmortized = 0;
  let interestPaid = 0;
  let feePaid = 0;
  let paidCount = 0;
  let overdueCount = 0;
  let totalCount = 0;

  let nextInstallment = null;

  for (const ev of timelineEvents) {
    if (!ev || ev.isDeleted) continue;
    const isCancelled = isCancelledStatus(ev.status);

    // Extraordinary amortization events
    if (isAmortizationEvent(ev)) {
      if (!isCancelled && (isPositiveStatus(ev.status) || ev.isCompleted)) {
        const amortVal = Number(
          ev.amortizationAmount ??
          ev.installmentAmount ??
          ev.amount ??
          0
        );
        if (amortVal > 0) {
          extraordinaryAmortized += amortVal;
          paidCount++;
        }
      }
      continue;
    }

    if (!isLoanInstallment(ev)) {
      continue;
    }

    if (isCancelled) {
      continue;
    }

    totalCount++;

    const principal =
      getPrincipal(ev);

    const interest =
      getInstallmentInterest(ev);

    const amount =
      getInstallmentAmount(ev);

    const abated =
      isAbated(ev);

    const paid =
      isPositiveStatus(ev.status);

    if (abated) {
      paidCount++;
    } else if (paid) {
      regularPrincipalPaid += principal;
      interestPaid += interest;
      feePaid += getInstallmentFee(ev);
      paidCount++;
    } else {
      if (
        ev.status === EventStatus.OVERDUE ||
        ev.date < today
      ) {
        overdueCount++;
      }

      if (
        !nextInstallment ||
        ev.date < nextInstallment.date
      ) {
        nextInstallment = ev;
      }
    }

    // Explicitly keep amount referenced so the
    // event contract is clear.
    void amount;
  }

  // Total amortized capital includes paid regular installment principal plus extraordinary amortizations
  const amortizedCapital = Math.round((regularPrincipalPaid + extraordinaryAmortized) * 100) / 100;
  const principalPaid = amortizedCapital;

  // ---------------------------------------------------------
  // Remaining capital (Remaining Debt)
  // ---------------------------------------------------------

  const remainingDebt =
    originalCapital > 0
      ? Math.max(0, Math.round((originalCapital - amortizedCapital) * 100) / 100)
      : Math.max(
        0,
        Math.round(
          timelineEvents.reduce(
            (acc, ev) => {
              if (
                !isLoanInstallment(ev) ||
                isAbated(ev) ||
                isPositiveStatus(ev.status) ||
                isCancelledStatus(ev.status)
              ) {
                return acc;
              }

              return (
                acc +
                getPrincipal(ev)
              );
            },
            0
          ) * 100
        ) / 100
      );

  // ---------------------------------------------------------
  // Future interest & Fees
  // ---------------------------------------------------------

  const futureInterest =
    Math.max(
      0,
      Math.round(
        timelineEvents.reduce(
          (acc, ev) => {
            if (
              !isLoanInstallment(ev) ||
              isAbated(ev) ||
              isPositiveStatus(ev.status)
            ) {
              return acc;
            }

            return (
              acc +
              getInstallmentInterest(ev)
            );
          },
          0
        ) * 100
      ) / 100
    );

  const futureFee =
    Math.max(
      0,
      Math.round(
        timelineEvents.reduce(
          (acc, ev) => {
            if (
              !isLoanInstallment(ev) ||
              isAbated(ev) ||
              isPositiveStatus(ev.status)
            ) {
              return acc;
            }

            return (
              acc +
              getInstallmentFee(ev)
            );
          },
          0
        ) * 100
      ) / 100
    );

  const totalEstimatedInterest =
    Math.round((interestPaid + futureInterest) * 100) / 100;

  const totalEstimatedFee =
    Math.round((feePaid + futureFee) * 100) / 100;

  const futureTotal =
    Math.round((remainingDebt + futureInterest + futureFee) * 100) / 100;

  const totalPaid =
    Math.round((amortizedCapital + interestPaid + feePaid) * 100) / 100;

  const totalLoanCost =
    Math.round((originalCapital + totalEstimatedInterest + totalEstimatedFee) * 100) / 100;

  const progressPercent =
    originalCapital > 0
      ? Math.min(
        100,
        Math.round(
          (
            amortizedCapital /
            originalCapital
          ) * 100
        )
      )
      : 0;

  let loanStatus =
    EventStatus.PLANNED;

  if (
    remainingDebt <= 0 ||
    (
      totalCount > 0 &&
      paidCount >= totalCount
    )
  ) {
    loanStatus =
      EventStatus.SETTLED;
  } else if (overdueCount > 0) {
    loanStatus =
      EventStatus.OVERDUE;
  }

  // ---------------------------------------------------------
  // Last active installment
  // ---------------------------------------------------------

  const openInstallments =
    timelineEvents
      .filter(
        (ev) =>
          isLoanInstallment(ev) &&
          !isPositiveStatus(ev.status)
      )
      .sort((a, b) =>
        a.date.localeCompare(
          b.date
        )
      );

  const lastActiveInstallment =
    openInstallments.length > 0
      ? openInstallments[
      openInstallments.length - 1
      ]
      : (
        timelineEvents
          .filter(isLoanInstallment)
          .sort((a, b) =>
            a.date.localeCompare(
              b.date
            )
          )
          .at(-1) ?? null
      );

  const estimatedPayoffDate =
    lastActiveInstallment?.date ??
    timeline?.endDate ??
    null;

  const nextDueDate =
    nextInstallment?.date ??
    null;

  const currentInstallmentAmount =
    Number(
      timeline?.installmentAmount || 0
    ) ||
    Number(
      nextInstallment?.installmentAmount || 0
    ) ||
    Number(
      timelineEvents.find(
        isLoanInstallment
      )?.installmentAmount || 0
    );

  const contractTotalInstallments = Number(
    timeline?.totalInstallments ??
    timeline?.loanContract?.totalInstallments ??
    timeline?.numberOfInstallments ??
    0
  );

  const finalTotalInstallments = contractTotalInstallments > 0 ? contractTotalInstallments : totalCount;

  return {
    // Capital
    originalCapital,

    // Debt
    remainingDebt,
    remainingBalance: remainingDebt,

    // Paid / amortized
    principalPaid,
    amortizedCapital,

    // Paid totals
    totalPaid,
    interestPaid,
    totalInterestPaid: interestPaid,
    paidInterest: interestPaid,
    feePaid,
    paidFee: feePaid,
    totalFeePaid: feePaid,

    // Loan cost
    totalLoanCost,
    totalEstimatedInterest,
    totalEstimatedFee,

    // Future
    futureCapital: remainingDebt,
    futureInterest,
    futureFee,
    futureTotal,

    // Installments and amortizations by state (pending / overdue / paid / abated / cancelled; pending /
    // realized / cancelled) and the source of the amortized capital
    statusBreakdown: computeLoanStatusBreakdown({ events: timelineEvents, today }),

    // Installment counts
    paidInstallments: paidCount,
    overdueInstallments: overdueCount,
    totalInstallments: finalTotalInstallments,

    remainingInstallments:
      Math.max(
        0,
        finalTotalInstallments - paidCount
      ),

    // Dates & amounts
    currentInstallmentAmount,
    nextInstallment,
    nextDueDate,
    estimatedPayoffDate,
    lastActiveInstallment,

    // Progress
    progressPercent,
    loanStatus
  };
}

export function getConsolidatedLoanMetrics(
  timelines,
  selectedIds = null
) {
  const loans =
    (timelines || []).filter(
      (tl) =>
        (
          tl.type === TimelineType.LOAN ||
          (tl.type || '')
            .toLowerCase()
            .includes('loan')
        ) &&
        (
          !selectedIds ||
          selectedIds.includes(tl.id)
        )
    );

  let totalContractedDebt = 0;
  let totalRemainingDebt = 0;
  let totalPaid = 0;
  let totalPrincipalPaid = 0;
  let totalInterestPaid = 0;
  let totalInstallments = 0;
  let paidInstallments = 0;
  let overdueInstallments = 0;

  for (const tl of loans) {
    const metrics =
      getLoanMetrics(
        tl,
        tl.events || []
      );

    totalContractedDebt +=
      metrics.originalCapital;

    totalRemainingDebt +=
      metrics.remainingDebt;

    totalPaid +=
      metrics.totalPaid;

    totalPrincipalPaid +=
      metrics.principalPaid;

    totalInterestPaid +=
      metrics.totalInterestPaid;

    totalInstallments +=
      metrics.totalInstallments;

    paidInstallments +=
      metrics.paidInstallments;

    overdueInstallments +=
      metrics.overdueInstallments;
  }

  return {
    activeCreditsCount: loans.length,

    totalContractedDebt,
    totalRemainingDebt,

    totalPaid,
    totalPrincipalPaid,
    totalInterestPaid,

    totalInstallments,
    paidInstallments,
    overdueInstallments,

    progressPercent:
      totalContractedDebt > 0
        ? Math.min(
          100,
          Math.round(
            (
              totalPrincipalPaid /
              totalContractedDebt
            ) * 100
          )
        )
        : 0
  };
}

export function getConsolidatedLoanMetricsAtHorizon(
  timelines,
  targetHorizonMonth = null,
  selectedIds = null
) {
  const loans =
    (timelines || []).filter(
      (tl) =>
        (
          tl.type === TimelineType.LOAN ||
          (tl.type || '')
            .toLowerCase()
            .includes('loan')
        ) &&
        (
          !selectedIds ||
          selectedIds.includes(tl.id)
        )
    );

  let totalContractedDebt = 0;
  let totalPrincipalPaid = 0;
  let totalRemainingDebt = 0;

  for (const tl of loans) {
    const {
      originalCapital
    } = getLoanMetrics(
      tl,
      tl.events || []
    );

    totalContractedDebt +=
      originalCapital;

    let paidForLoan = 0;

    for (const ev of tl.events || []) {
      if (!ev?.date) {
        continue;
      }

      if (
        ev.status === EventStatus.CANCELLED ||
        ev.status === EventStatus.DELETED
      ) {
        continue;
      }

      if (
        targetHorizonMonth &&
        ev.date.substring(0, 7) >
        targetHorizonMonth
      ) {
        continue;
      }

      if (!isLoanInstallment(ev)) {
        continue;
      }

      paidForLoan +=
        getPrincipal(ev);
    }

    const capped =
      Math.min(
        originalCapital,
        paidForLoan
      );

    totalPrincipalPaid += capped;

    totalRemainingDebt +=
      Math.max(
        0,
        originalCapital - capped
      );
  }

  return {
    totalContractedDebt,
    totalPrincipalPaid,
    totalRemainingDebt
  };
}
