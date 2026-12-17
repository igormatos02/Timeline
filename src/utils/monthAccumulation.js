import { TimelineType, isWalletTimelineType, normalizeTimelineType } from '../enums/index.js';
import { accountInitialTotal, accountInitialValue } from '../../shared/finance/savingsSpaces.js';
import { getMonthRowFlows, MonthFlowView } from '../../shared/finance/financialPosition.js';

// Views of the whole board (also narrowed to some lines): the chosen lines are the ones counted
const BOARD_VIEWS = new Set([MonthFlowView.BOARD, MonthFlowView.BOARD_WALLET, MonthFlowView.BOARD_ACCOUNT]);

const cents = (value) => Math.round(value * 100) / 100 + 0;

/**
 * Initial value under the accumulated balance of the month rows: of the wallet, of the account with its pockets, or of
 * both for the board (only of the `selectedTimelineIds`, when the board is narrowed to some lines). The movements of one
 * person (`selectedEntityId`) have none: their balance starts at zero.
 */
export function accumulationInitial({ view, timelines = [], pockets = [], selectedTimelineIds = [], selectedEntityId = null }) {
  if (selectedEntityId) return 0;
  const isCounted = (timeline) => Boolean(timeline)
    && (!BOARD_VIEWS.has(view) || !selectedTimelineIds?.length || selectedTimelineIds.includes(timeline.id));
  const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
  const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
  const ofWallet = view !== MonthFlowView.ACCOUNT && isCounted(wallet) ? accountInitialValue(wallet) : 0;
  const ofAccount = view !== MonthFlowView.WALLET && isCounted(account) ? accountInitialTotal({ account, pockets }) : 0;
  return ofWallet + ofAccount;
}

/**
 * Accumulated balance of each month ('yyyy-MM'), with what was already paid and received, from the flows of
 * computeMonthlyFlows: { opening, balance } — balance = opening + income - outflows of the month, and the opening is the
 * balance of the month before.
 */
export function accumulateMonths(flows, { view, initial = 0, months = [] }) {
  const results = [...(flows || new Map())].map(([month, entry]) => [month, getMonthRowFlows(entry.realized, view).result]);
  const upTo = (isBefore) => cents(results.reduce((sum, [month, result]) => (isBefore(month) ? sum + result : sum), initial));
  return new Map(months.map((month) => [month, { opening: upTo((key) => key < month), balance: upTo((key) => key <= month) }]));
}
