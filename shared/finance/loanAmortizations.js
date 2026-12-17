import { generateUUID } from '../utils/uuid.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { EventType, EventStatus, LoanEventCategory, EventPriority, isPositiveStatus, isCancelledStatus, AmortizationEventCategory, AmortizationStrategy } from '../enums/index.js';
import { getPrincipal, getInstallmentAmount, getInstallmentInterest, getInstallmentFee } from './loanAmounts.js';
import { isAbated, isEventForTimeline, isLoanInstallment, isSacSystem } from './loanEventRules.js';

// Extra amortizations of a loan: lower installment or shorter term, applied to the open installments.

/** Helper predicate to find open installments eligible for amortization. */
function isOpenInstallmentForAmortization(ev, timeline) {
  return (
    isLoanInstallment(ev) &&
    isEventForTimeline(ev, timeline) &&
    !isPositiveStatus(ev.status) &&
    !isCancelledStatus(ev.status) &&
    !isAbated(ev)
  );
}

/**
 * REDUCE_INSTALLMENT (Diminuir Parcela)
 * Mantém o prazo e reduz o valor das parcelas abertas proporcionalmente.
 * Função 100% isolada e independente de cálculo.
 */
export function applyAmortizationReduceInstallment(
  currentEvents,
  amortEv,
  timeline
) {
  const amortVal = Number(
    amortEv.amortizationAmount ||
    amortEv.installmentAmount ||
    amortEv.amount ||
    0
  );

  if (isNaN(amortVal) || amortVal <= 0) {
    return currentEvents;
  }

  const amortDateStr = (amortEv.date || '1900-01-01').substring(0, 10);

  const isSubsequentInstallment = (ev) => {
    if (!isLoanInstallment(ev)) return false;
    if (!isEventForTimeline(ev, timeline)) return false;
    if (isCancelledStatus(ev.status)) return false;
    const evDateStr = (ev.date || '').substring(0, 10);
    return evDateStr >= amortDateStr;
  };

  const future = currentEvents.filter(isSubsequentInstallment);

  if (future.length === 0) {
    return currentEvents;
  }

  // Ordenar as parcelas restantes cronologicamente
  future.sort((a, b) => {
    const na = Number(a.installmentNumber || 0);
    const nb = Number(b.installmentNumber || 0);
    if (na && nb) return na - nb;
    return (a.date || '').localeCompare(b.date || '');
  });

  const totalPrincipalBefore = future.reduce(
    (sum, ev) => sum + (ev.originalInstallmentCapital ?? getPrincipal(ev)),
    0
  );

  if (totalPrincipalBefore <= 0) {
    return currentEvents;
  }

  const newPrincipal = Math.max(
    0,
    Math.round((totalPrincipalBefore - amortVal) * 100) / 100
  );
  const n = future.length;

  const isSac = isSacSystem(
    timeline?.system ||
    timeline?.amortizationSystem ||
    timeline?.loanContract?.system ||
    timeline?.loanContract?.amortizationSystem
  );

  // Extrair a taxa de juros mensal do contrato (i)
  const firstEv = future[0];
  const firstOrigInt =
    firstEv.originalInstallmentInterest ??
    firstEv.installmentInterest ??
    getInstallmentInterest(firstEv);

  let monthlyRate = 0;
  const tan =
    Number(timeline?.tanRate || 0) + Number(timeline?.spread || 0) ||
    Number(
      timeline?.interestRate ||
      timeline?.annualInterestRate ||
      timeline?.loanContract?.annualInterestRate ||
      0
    );

  if (tan > 0) {
    monthlyRate = (tan / 100) / 12;
  } else if (totalPrincipalBefore > 0 && firstOrigInt > 0) {
    monthlyRate = firstOrigInt / totalPrincipalBefore;
  }

  // Recalcular prestação base Price (PMT) ou cota SAC sobre o novo saldo devedor
  let pmt = 0;
  const sacCapital = n > 0 ? Math.round((newPrincipal / n) * 100) / 100 : 0;

  if (!isSac) {
    if (newPrincipal > 0 && n > 0) {
      if (monthlyRate > 0) {
        const compound = Math.pow(1 + monthlyRate, n);
        pmt = (newPrincipal * (monthlyRate * compound)) / (compound - 1);
      } else {
        pmt = newPrincipal / n;
      }
    }
    pmt = Math.round(pmt * 100) / 100;
  }

  // Simular mês a mês a partir do novo saldo
  let runningBalance = newPrincipal;
  const patch = new Map();

  for (let k = 0; k < future.length; k++) {
    const ev = future[k];
    const isLast = k === future.length - 1;

    const origCap =
      ev.originalInstallmentCapital ??
      ev.installmentCapital ??
      getPrincipal(ev);
    const origInt =
      ev.originalInstallmentInterest ??
      ev.installmentInterest ??
      getInstallmentInterest(ev);
    const origFee =
      ev.originalInstallmentFee ??
      ev.installmentFee ??
      getInstallmentFee(ev);
    const origTotal =
      ev.originalInstallmentAmount ??
      ev.installmentAmount ??
      getInstallmentAmount(ev);

    let interest = Math.round(runningBalance * monthlyRate * 100) / 100;
    let capital = isSac ? sacCapital : Math.round((pmt - interest) * 100) / 100;

    if (isLast || runningBalance <= capital) {
      capital = runningBalance;
    }

    runningBalance = Math.max(
      0,
      Math.round((runningBalance - capital) * 100) / 100
    );

    const fee = origFee;
    const amount = Math.round((capital + interest + fee) * 100) / 100;
    const isFullyAmortized =
      newPrincipal === 0 || (capital === 0 && interest === 0 && amount === 0);

    patch.set(ev.id, {
      originalInstallmentAmount: origTotal,
      originalInstallmentCapital: origCap,
      originalInstallmentInterest: origInt,
      originalInstallmentFee: origFee,
      savedInterest: Math.max(
        0,
        Math.round((origInt - interest) * 100) / 100
      ),
      amount: amount,
      installmentAmount: amount,
      installmentCapital: capital,
      installmentInterest: interest,
      installmentFee: fee,
      status: isFullyAmortized ? EventStatus.ABATED : ev.status,
      isAbated: isFullyAmortized ? true : Boolean(ev.isAbated),
      isCompleted: isFullyAmortized ? true : Boolean(ev.isCompleted)
    });
  }

  return currentEvents.map((ev) =>
    patch.has(ev.id)
      ? {
        ...ev,
        ...patch.get(ev.id)
      }
      : ev
  );
}

/**
 * REDUCE_TERM (Diminuir Prazo)
 * Abate as parcelas do fim para trás a 0, mantendo as iniciais abertas intactas.
 * Função 100% isolada e independente de cálculo.
 */
export function applyAmortizationReduceTerm(
  currentEvents,
  amortEv,
  timeline
) {
  const amortVal = Number(
    amortEv.amortizationAmount ||
    amortEv.installmentAmount ||
    amortEv.amount ||
    0
  );

  if (isNaN(amortVal) || amortVal <= 0) {
    return currentEvents;
  }

  const futureCandidates = currentEvents.filter((ev) =>
    isOpenInstallmentForAmortization(ev, timeline)
  );

  const future = futureCandidates.sort((a, b) => {
    const na = Number(a.installmentNumber || 0);
    const nb = Number(b.installmentNumber || 0);

    return na && nb
      ? nb - na
      : (b.date || '').localeCompare(a.date || '');
  });

  let remaining = amortVal;
  const patch = new Map();

  for (const inst of future) {
    if (remaining <= 0) {
      break;
    }

    const origCap =
      inst.originalInstallmentCapital ??
      inst.installmentCapital ??
      getPrincipal(inst);
    const origInt =
      inst.originalInstallmentInterest ??
      inst.installmentInterest ??
      getInstallmentInterest(inst);
    const origFee =
      inst.originalInstallmentFee ??
      inst.installmentFee ??
      getInstallmentFee(inst);
    const origTotal =
      inst.originalInstallmentAmount ??
      inst.installmentAmount ??
      getInstallmentAmount(inst);

    const principal = origCap;

    if (principal <= 0) {
      continue;
    }

    if (remaining >= principal) {
      patch.set(inst.id, {
        status: EventStatus.ABATED,
        isAbated: true,
        isCompleted: true,
        originalInstallmentAmount: origTotal,
        originalInstallmentCapital: origCap,
        originalInstallmentInterest: origInt,
        originalInstallmentFee: origFee,
        savedInterest: origInt,
        amount: 0,
        installmentAmount: 0,
        installmentCapital: 0,
        installmentInterest: 0,
        installmentFee: 0
      });

      remaining -= principal;
    } else {
      const newCapital = Math.max(
        0,
        Math.round((principal - remaining) * 100) / 100
      );

      const interest = origInt;
      const fee = origFee;
      const newAmount =
        Math.round((newCapital + interest + fee) * 100) / 100;

      patch.set(inst.id, {
        originalInstallmentAmount: origTotal,
        originalInstallmentCapital: origCap,
        originalInstallmentInterest: origInt,
        originalInstallmentFee: origFee,
        savedInterest: 0,
        amount: newAmount,
        installmentAmount: newAmount,
        installmentCapital: newCapital
      });

      remaining = 0;
    }
  }

  return currentEvents.map((ev) =>
    patch.has(ev.id)
      ? {
        ...ev,
        ...patch.get(ev.id)
      }
      : ev
  );
}

export function applyAmortizationsInMemory(
  timeline,
  eventsList
) {
  const amortEvents = eventsList
    .filter((ev) => {
      if (!isEventForTimeline(ev, timeline)) return false;
      if (isCancelledStatus(ev.status)) return false;
      const isAmort =
        ev.eventType === EventType.AMORTIZATION ||
        ev.category === AmortizationEventCategory.REDUCE_TERM ||
        ev.category === AmortizationEventCategory.REDUCE_INSTALLMENT ||
        Boolean(ev.isAmortization);

      return isAmort;
    })
    .sort((a, b) =>
      (a.date || '').localeCompare(
        b.date || ''
      )
    );

  if (amortEvents.length === 0) {
    return eventsList;
  }

  // Reset timeline installments to original un-amortized state before applying the chain of amortizations
  let currentEvents = eventsList.map((ev) => {
    if (!isLoanInstallment(ev) || !isEventForTimeline(ev, timeline)) {
      return ev;
    }
    if (ev.originalInstallmentCapital !== undefined && ev.originalInstallmentCapital !== null) {
      return {
        ...ev,
        installmentCapital: ev.originalInstallmentCapital,
        installmentInterest: ev.originalInstallmentInterest ?? ev.installmentInterest,
        installmentFee: ev.originalInstallmentFee ?? ev.installmentFee,
        installmentAmount: ev.originalInstallmentAmount ?? ev.installmentAmount,
        amount: ev.originalInstallmentAmount ?? ev.amount,
        isAbated: false
      };
    }
    return { ...ev };
  });

  for (const amortEv of amortEvents) {
    const strategy =
      amortEv.strategy ||
      amortEv.amortizationStrategy ||
      amortEv.category ||
      AmortizationStrategy.REDUCE_TERM;

    const isReduceInstallment =
      strategy === AmortizationStrategy.REDUCE_INSTALLMENT ||
      strategy === AmortizationEventCategory.REDUCE_INSTALLMENT ||
      strategy === 'reduce_installment';

    if (isReduceInstallment) {
      currentEvents = applyAmortizationReduceInstallment(
        currentEvents,
        amortEv,
        timeline
      );
    } else {
      currentEvents = applyAmortizationReduceTerm(
        currentEvents,
        amortEv,
        timeline
      );
    }
  }

  return currentEvents;
}

export function applyExtraordinaryAmortization({
  eventsList,
  existingAmortEvent,
  amortizationAmount,
  amortizationDateStr,
  strategy,
  notes
}) {
  if (existingAmortEvent) {
    return eventsList;
  }

  const amount =
    Number(amortizationAmount || 0);

  const ev = {
    id: generateUUID(),

    date: amortizationDateStr,
    time: '12:00',

    title:
      `Extraordinary Amortization: ` +
      `${formatCurrency(amount)}`,

    description:
      notes ||
      'Extraordinary amortization record',

    category:
      LoanEventCategory.AMORTIZATION,

    eventType:
      EventType.AMORTIZATION,

    status:
      EventStatus.AMORTIZED,

    priority:
      EventPriority.HIGH,

    // Entity field
    installmentAmount: amount,

    strategy,

    isCompleted: true
  };

  return eventsList.some(
    (e) => e.id === ev.id
  )
    ? eventsList
    : [...eventsList, ev];
}
