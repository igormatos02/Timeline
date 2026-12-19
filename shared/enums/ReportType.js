// Reports available in the timeboard settings (Reports tab)
export const ReportType = Object.freeze({
  DEBTORS: 'debtors',
  CLOSINGS: 'closings',
  RECEIPTS: 'receipts', // register of the receipts issued in a period (printed for the condominium's book)
  EXPENSES: 'expenses', // what was paid in a period, by year and category
  IMPROVEMENTS: 'improvements', // building improvements paid in a period, by year and entity
  MOVEMENTS: 'movements', // statement of a period: movements by month with the balance at the start and the end
  RESERVES: 'reserves', // each reserve: balance at the start, what came in and went out, balance at the end
  UNIT_FEES: 'unit_fees' // what each unit (fração) paid and owes in a year, month by month (condominiums)
});

// Parts of a printed receipt: the receipt (the payer's copy) and the stub (canhoto, kept by the administration)
export const ReceiptPart = Object.freeze({
  BOTH: 'both',
  RECEIPT: 'receipt',
  STUB: 'stub'
});

// How the rows of a report are grouped
export const ReportGroupBy = Object.freeze({
  TIMELINE: 'timeline',
  DEBTOR: 'debtor',
  DATE: 'date'
});

// Period of a closing report: a month, a year or everything up to a date
export const ClosingPeriod = Object.freeze({
  MONTH: 'month',
  YEAR: 'year',
  GENERAL: 'general'
});
