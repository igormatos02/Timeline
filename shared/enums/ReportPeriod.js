// Periods of the spending reports: the months up to today, or one calendar year
export const ReportPeriod = Object.freeze({
  LAST_MONTH: 'last_month',
  LAST_6_MONTHS: 'last_6_months',
  LAST_12_MONTHS: 'last_12_months',
  LAST_5_YEARS: 'last_5_years',
  YEAR: 'year'
});

// Number of months covered by each period up to today (YEAR is a calendar year)
export const REPORT_PERIOD_MONTHS = Object.freeze({
  [ReportPeriod.LAST_MONTH]: 1,
  [ReportPeriod.LAST_6_MONTHS]: 6,
  [ReportPeriod.LAST_12_MONTHS]: 12,
  [ReportPeriod.LAST_5_YEARS]: 60
});

// Where the money of a report was: everywhere, the wallet (cash) or the bank account
export const ReportPlace = Object.freeze({
  ALL: 'all',
  WALLET: 'wallet',
  ACCOUNT: 'account'
});

/** How the debtors report names each debtor: by name, or only by unit (a list shown to the whole building). */
export const DebtorDisplay = Object.freeze({
  NAME: 'name',
  UNIT: 'unit'
});
