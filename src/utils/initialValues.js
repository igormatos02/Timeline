import { isWalletTimelineType, normalizeTimelineType, TimelineType } from '../enums/index.js';
import { accountInitialValue } from '../../shared/finance/savingsSpaces.js';

export const InitialValueKind = Object.freeze({ WALLET: 'wallet', ACCOUNT: 'account', POCKET: 'pocket' });

/** Amount typed by the user ("1.234,56", "1234.56", "-20 €"), empty = 0; null when it is not a number. */
export function parseMoneyInput(text) {
  const raw = String(text ?? '').replace(/[\s€]/g, '');
  if (!raw) return 0;
  const isThousands = raw.includes(',') || /^-?\d{1,3}(\.\d{3})+$/.test(raw);
  const plain = isThousands ? raw.replace(/\./g, '').replace(',', '.') : raw;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(plain) ? Math.round(Number(plain) * 100) / 100 : null;
}

/** Initial values of a timeboard: the wallet, the account (its General space) and each pocket. */
export function initialValueRows({ timelines = [], pockets = [] }) {
  const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
  const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
  return [
    wallet && { kind: InitialValueKind.WALLET, id: wallet.id, name: wallet.name, value: accountInitialValue(wallet), source: wallet },
    account && { kind: InitialValueKind.ACCOUNT, id: account.id, name: account.name, value: accountInitialValue(account), source: account },
    ...(account ? pockets : []).map((pocket) => ({ kind: InitialValueKind.POCKET, id: pocket.id, name: pocket.name, value: accountInitialValue(pocket), source: pocket }))
  ].filter(Boolean);
}

/** What has to be saved: { row, updates } of the rows whose typed value (drafts: id -> text) is another one. */
export function initialValueChanges(rows, drafts) {
  return rows
    .filter((row) => drafts[row.id] !== undefined && parseMoneyInput(drafts[row.id]) !== null && parseMoneyInput(drafts[row.id]) !== row.value)
    .map((row) => {
      const initialValue = parseMoneyInput(drafts[row.id]);
      // The server clears the dates of a timeline when they are not sent
      const dates = row.kind === InitialValueKind.POCKET ? {} : {
        startDate: row.source.startDate ?? row.source.start_date ?? null, endDate: row.source.endDate ?? row.source.end_date ?? null
      };
      return { row, updates: { initialValue, ...dates } };
    });
}
