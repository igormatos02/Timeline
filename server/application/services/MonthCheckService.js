import { createT } from '../../../shared/i18n/index.js';

const t = createT('en');
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const invalid = (key) => Object.assign(new Error(t(`backend.validation.${key}`)), { status: 400 });
const amountOf = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) >= 1e12) throw invalid('monthCheckAmount');
  return Math.round(value * 100) / 100;
};

/** The real money at the end of a month, to compare with the calculated balances of the month closing. */
export class MonthCheckService {
  constructor({ repository }) {
    this.repository = repository;
  }

  async get(timeboardId, month) {
    if (!MONTH.test(month)) throw invalid('monthInvalid');
    return this.repository.find(timeboardId, month);
  }

  /** wallet / account: number, or null when that place was not checked. */
  async save(timeboardId, month, { wallet, account } = {}, { userId = null } = {}) {
    if (!MONTH.test(month)) throw invalid('monthInvalid');
    return this.repository.save({ timeboardId, month, wallet: amountOf(wallet), account: amountOf(account), userId });
  }
}
