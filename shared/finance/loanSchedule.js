import { format, parseISO } from 'date-fns';
import { generateUUID } from '../utils/uuid.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { EventType, EventStatus, LoanEventCategory, EventPriority, EventPeriodicity, LoanAmortizationSystem } from '../enums/index.js';
import { computeDueDate, isSacSystem, periodsPerYear } from './loanEventRules.js';

// Installment plan of a loan contract (French or SAC system).

/**
 * Generate the full amortization schedule (French system).
 */
export function generateLoanInstallments({
  totalAmountFinanced,
  totalDebt,
  monthlyInstallment,
  numberOfInstallments,
  totalInstallments,
  tanRate = 0,
  spread = 0,
  interestStampTaxRate = 0,
  startDate,
  debtStartDate,
  dueDay,
  periodicity = EventPeriodicity.MONTHLY,
  amortizationSystem = LoanAmortizationSystem.PRICE
}) {
  const pv = Number(
    totalAmountFinanced ?? totalDebt ?? 0
  );

  const n =
    parseInt(
      numberOfInstallments ?? totalInstallments ?? 1,
      10
    ) || 1;

  const pLower = (
    periodicity || EventPeriodicity.MONTHLY
  ).toLowerCase();

  const tan =
    Number(tanRate || 0) +
    Number(spread || 0);

  const i =
    (tan / 100) /
    periodsPerYear(pLower);

  // PMT — French constant installment formula
  let pmt = Number(monthlyInstallment || 0);

  if (pmt <= 0 && pv > 0 && n > 0) {
    pmt =
      i > 0
        ? (
          pv *
          (i * Math.pow(1 + i, n))
        ) /
        (Math.pow(1 + i, n) - 1)
        : pv / n;
  }

  pmt = Math.round(pmt * 100) / 100;

  const stampTax = Number(
    interestStampTaxRate || 0
  );

  const baseDate = parseISO(
    debtStartDate || startDate
  );

  const preferredDueDay =
    dueDay != null && !isNaN(dueDay)
      ? parseInt(dueDay, 10)
      : baseDate.getDate();

  // Negative amortization guard
  const firstInterest =
    Math.round(pv * i * 100) / 100;

  if (pmt > 0 && pmt <= firstInterest) {
    throw new Error(
      'Os parâmetros fornecidos não permitem amortizar o capital. Verifique a TAN, prazo ou periodicidade.'
    );
  }

  const events = [];

  let balance = pv;

  const isSac = isSacSystem(amortizationSystem);
  const sacMonthlyCapital = n > 0 && pv > 0 ? Math.round((pv / n) * 100) / 100 : 0;

  for (let k = 1; k <= n; k++) {
    const interest =
      Math.round(balance * i * 100) / 100;

    let capital;
    if (isSac) {
      capital = sacMonthlyCapital;
    } else {
      capital =
        Math.round((pmt - interest) * 100) / 100;
    }

    // Last installment pays remaining capital
    if (k === n || balance <= capital) {
      capital = balance;
    }

    const totalPayment =
      Math.round(
        (capital + interest + stampTax) * 100
      ) / 100;

    balance = Math.max(
      0,
      Math.round((balance - capital) * 100) / 100
    );

    const dueDate = computeDueDate(
      baseDate,
      k,
      pLower,
      preferredDueDay
    );

    events.push({
      id: generateUUID(),

      date: format(dueDate, 'yyyy-MM-dd'),
      time: '09:00',

      title: `Installment #${k} of ${n}`,

      description:
        `${formatCurrency(capital)} capital + ` +
        `${formatCurrency(interest)} interest + ` +
        `${formatCurrency(stampTax)} fees`,

      category: LoanEventCategory.LOAN_INSTALLMENT,
      eventType: EventType.LOAN_INSTALLMENT,

      status: EventStatus.PENDING,
      priority: EventPriority.NORMAL,

      // Entity fields
      amount: totalPayment,
      dueDate: format(dueDate, 'yyyy-MM-dd'),
      installmentAmount: totalPayment,
      installmentCapital: capital,
      installmentInterest: interest,
      installmentFee: stampTax,

      balanceAfter: balance,

      installmentNumber: k,
      totalInstallments: n,

      isSystemLoanEvent: true,
      isCompleted: false
    });

    if (balance <= 0) {
      break;
    }
  }

  return events;
}
