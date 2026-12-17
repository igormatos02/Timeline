import { parseISO, isBefore } from 'date-fns';
import { EventStatus, isPositiveStatus, isCancelledStatus } from '../enums/index.js';
import { getPrincipal, getInstallmentAmount, getInstallmentInterest, getInstallmentFee } from './loanAmounts.js';
import { applyAmortizationsInMemory } from './loanAmortizations.js';
import { isAbated, isAmortizationEvent, isEventForTimeline, isLoanInstallment, isSacSystem, todayISO } from './loanEventRules.js';

// Recalculation of a loan after its events change, and a new installment amount carried forward.

export function recalculateLoanState(
  timeline,
  eventsList
) {
  const today = parseISO(todayISO());

  const isSac = isSacSystem(
    timeline?.system ||
    timeline?.amortizationSystem ||
    timeline?.loanContract?.system ||
    timeline?.loanContract?.amortizationSystem
  );

  let baseEvents = eventsList;
  const timelineEvents = eventsList.filter(
    (ev) => isLoanInstallment(ev) && isEventForTimeline(ev, timeline)
  );
  if (timelineEvents.length > 0) {
    const totalCap = Number(
      timeline?.loanContract?.originalCapital ||
      timeline?.originalCapital ||
      timeline?.totalDebt ||
      0
    );
    const totalN = Number(
      timeline?.loanContract?.totalInstallments ||
      timeline?.totalInstallments ||
      timelineEvents.length
    );
    const tan =
      Number(timeline?.tanRate || 0) + Number(timeline?.spread || 0) ||
      Number(
        timeline?.interestRate ||
        timeline?.annualInterestRate ||
        timeline?.loanContract?.annualInterestRate ||
        0
      );
    const i = tan > 0 ? (tan / 100) / 12 : 0;

    if (totalCap > 0 && totalN > 0) {
      let bal = totalCap;
      const recMap = new Map();
      const sortedTl = [...timelineEvents].sort((a, b) => {
        const na = Number(a.installmentNumber || 0);
        const nb = Number(b.installmentNumber || 0);
        if (na && nb) return na - nb;
        return (a.date || '').localeCompare(b.date || '');
      });

      if (isSac) {
        const sacMonthlyCap = Math.round((totalCap / totalN) * 100) / 100;

        for (let k = 0; k < sortedTl.length; k++) {
          const ev = sortedTl[k];
          const isLast = k === sortedTl.length - 1;
          const interest = Math.round(bal * i * 100) / 100;
          let capital = sacMonthlyCap;
          if (isLast || bal <= capital) {
            capital = bal;
          }
          bal = Math.max(0, Math.round((bal - capital) * 100) / 100);
          const fee = Number(
            ev.originalInstallmentFee ??
            ev.installmentFee ??
            getInstallmentFee(ev)
          );
          const total = Math.round((capital + interest + fee) * 100) / 100;

          recMap.set(ev.id, {
            installmentCapital: capital,
            installmentInterest: interest,
            installmentFee: fee,
            installmentAmount: total,
            amount: total,
            originalInstallmentCapital: capital,
            originalInstallmentInterest: interest,
            originalInstallmentFee: fee,
            originalInstallmentAmount: total
          });
        }
      } else {
        // Price system (PMT)
        let pmt = 0;
        if (i > 0) {
          const compound = Math.pow(1 + i, totalN);
          pmt = (totalCap * (i * compound)) / (compound - 1);
        } else {
          pmt = totalCap / totalN;
        }
        pmt = Math.round(pmt * 100) / 100;

        for (let k = 0; k < sortedTl.length; k++) {
          const ev = sortedTl[k];
          const isLast = k === sortedTl.length - 1;
          const interest = Math.round(bal * i * 100) / 100;
          let capital = Math.round((pmt - interest) * 100) / 100;
          if (isLast || bal <= capital) {
            capital = bal;
          }
          bal = Math.max(0, Math.round((bal - capital) * 100) / 100);
          const fee = Number(
            ev.originalInstallmentFee ??
            ev.installmentFee ??
            getInstallmentFee(ev)
          );
          const total = Math.round((capital + interest + fee) * 100) / 100;

          recMap.set(ev.id, {
            installmentCapital: capital,
            installmentInterest: interest,
            installmentFee: fee,
            installmentAmount: total,
            amount: total,
            originalInstallmentCapital: capital,
            originalInstallmentInterest: interest,
            originalInstallmentFee: fee,
            originalInstallmentAmount: total
          });
        }
      }

      baseEvents = eventsList.map((ev) =>
        recMap.has(ev.id) ? { ...ev, ...recMap.get(ev.id) } : ev
      );
    }
  }

  const prepared =
    applyAmortizationsInMemory(
      timeline,
      baseEvents
    );

  const sorted = [...prepared].sort(
    (a, b) => {
      if (a.date === b.date) {
        return (
          (a.installmentNumber || 0) -
          (b.installmentNumber || 0)
        );
      }

      return a.date.localeCompare(
        b.date
      );
    }
  );

  let runningBalance = Number(
    timeline?.loanContract?.originalCapital ||
    timeline?.originalCapital ||
    timeline?.totalDebt ||
    0
  );

  return sorted.map((ev) => {
    if (isAmortizationEvent(ev)) {
      if (!isCancelledStatus(ev.status)) {
        const amortVal = Number(ev.amortizationAmount ?? ev.installmentAmount ?? ev.amount ?? 0);
        if (amortVal > 0) {
          runningBalance = Math.max(0, Math.round((runningBalance - amortVal) * 100) / 100);
        }
      }
      return {
        ...ev,
        balanceAfter: runningBalance
      };
    }

    if (!isLoanInstallment(ev)) {
      return ev;
    }

    if (isAbated(ev)) {
      return {
        ...ev,
        status: EventStatus.AMORTIZED,
        isAbatida: true,
        isCompleted: true,
        installmentAmount: 0,
        installmentCapital: 0,
        installmentInterest: 0,
        installmentFee: 0,
        balanceAfter: runningBalance
      };
    }

    const principal = getPrincipal(ev);
    const totalAmount = getInstallmentAmount(ev);
    const interest = getInstallmentInterest(ev);
    const fee = getInstallmentFee(ev);
    const isPaid = isPositiveStatus(ev.status);

    let status = isPaid ? ev.status : EventStatus.PENDING;

    try {
      if (!isPaid && isBefore(parseISO(ev.date), today)) {
        status = EventStatus.OVERDUE;
      }
    } catch {
      // Invalid date — keep current status
    }

    runningBalance = Math.max(
      0,
      Math.round((runningBalance - principal) * 100) / 100
    );

    return {
      ...ev,
      installmentAmount: totalAmount,
      installmentCapital: principal,
      installmentInterest: interest,
      installmentFee: fee,
      status,
      isCompleted: isPaid,
      balanceAfter: runningBalance
    };
  });
}

export function propagateInstallmentAmountForward(
  eventsList,
  targetEventId,
  newTotalAmount,
  newPrincipal = null,
  newInterest = null
) {
  const total =
    Number(newTotalAmount);

  const targetEvent = eventsList.find((e) => e.id === targetEventId);
  const targetTimelineId = targetEvent?.timelineId || targetEvent?.timelineOriginId;

  const computePrincipal = () =>
    newPrincipal !== null
      ? Number(newPrincipal)
      : Math.round(
        total * 0.82 * 100
      ) / 100;

  const computeInterest = (principal) =>
    newInterest !== null
      ? Number(newInterest)
      : Math.round(
        (
          total -
          principal
        ) * 100
      ) / 100;

  let targetFound = false;

  return eventsList.map((ev) => {
    if (ev.id === targetEventId) {
      targetFound = true;

      const principal =
        computePrincipal();

      const interest =
        computeInterest(principal);

      return {
        ...ev,

        installmentAmount: total,
        installmentCapital: principal,
        installmentInterest: interest
      };
    }

    const matchesTimeline = !targetTimelineId ||
      ev.timelineId === targetTimelineId ||
      ev.timelineOriginId === targetTimelineId;

    if (
      targetFound &&
      matchesTimeline &&
      isLoanInstallment(ev) &&
      !isPositiveStatus(ev.status)
    ) {
      const principal =
        computePrincipal();

      const interest =
        computeInterest(principal);

      return {
        ...ev,

        installmentAmount: total,
        installmentCapital: principal,
        installmentInterest: interest
      };
    }

    return ev;
  });
}
