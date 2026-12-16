import { format } from 'date-fns';
import { EventType, LoanAmortizationSystem, MovementKind, TimelineType, isLoanTimelineType, isWalletTimelineType, normalizeTimelineType } from '../../../shared/enums/index.js';
import { accountingStartMonthOf, ledgerSinceStart, markNotComputed } from '../../../shared/finance/accountingStart.js';
import { computeFinancialPosition, computeMonthlyFlows } from '../../../shared/finance/financialPosition.js';
import { ledgerAvailable, ledgerMonths, ledgerSpaces } from '../../../shared/finance/ledgerTotals.js';
import { recalculateLoanState } from '../../../shared/finance/loanCalculations.js';
import { accountInitialValue, computeSpaceBalances } from '../../../shared/finance/savingsSpaces.js';
import { ledgerEntriesFor } from '../../../shared/finance/ledgerEntries.js';
import { ledgerRepository } from '../../infrastructure/database/supabase/SupabaseLedgerRepository.js';
import { pocketRepository } from '../../infrastructure/database/supabase/SupabasePocketRepository.js';
import { timeboardRepository } from '../../infrastructure/database/supabase/SupabaseTimeboardRepository.js';
import { eventService } from './EventService.js';
import { timelineService } from './TimelineService.js';

const cents = (value) => Math.round((Number(value) || 0) * 100);
const FLOW_OF_KIND = {
  [MovementKind.INCOME]: 'income',
  [MovementKind.EXPENSE]: 'expensesFromAvailable',
  [MovementKind.SAVINGS_EXPENSE]: 'savingsExpenses',
  [MovementKind.DEPOSIT_INTERNAL]: 'depositsInternal',
  [MovementKind.DEPOSIT_EXTERNAL]: 'depositsExternal',
  [MovementKind.WITHDRAWAL]: 'allWithdrawals',
  [MovementKind.LOAN_INSTALLMENT]: 'installments',
  [MovementKind.AMORTIZATION]: 'amortizations'
};

// Part of a board, but never money: they are not in the ledger
const WITHOUT_MONEY = new Set([EventType.TODO, EventType.FOLLOWUP, EventType.REMINDER, EventType.REGISTER]);

/**
 * Compares the balances the screens calculate (shared/finance over every movement of the board, loans recalculated)
 * with the ones summed from the ledger. Reads only (server/scripts/compareLedger.js).
 */
export class LedgerCompareService {
  async compare(timeboardId) {
    const [timeboard, timelines, pockets, stored, boardEvents] = await Promise.all([
      timeboardRepository.getById(timeboardId),
      timelineService.getAllTimelines(timeboardId),
      pocketRepository.getByTimeboardId(timeboardId),
      ledgerRepository.entriesOfBoard(timeboardId),
      eventService.getAllEvents({ timeboardId })
    ]);
    return this.compareWith({ timeboard, timelines: timelines || [], pockets: pockets || [], entries: stored, boardEvents });
  }

  /** The comparison itself, without reading anything. */
  compareWith({ timeboard, timelines, pockets, entries: allEntries, boardEvents }) {
    // Both sides since the accounting start, as the screens count them
    const entries = ledgerSinceStart(allEntries, timeboard);
    let events = markNotComputed(boardEvents, timeboard, new Map(timelines.map((tl) => [String(tl.id), tl.type])));
    timelines.filter((tl) => isLoanTimelineType(tl.type)).forEach((tl) => {
      const system = tl.system || tl.amortizationSystem || tl.loanContract?.system || tl.loanContract?.amortizationSystem || LoanAmortizationSystem.PRICE;
      events = recalculateLoanState({ ...tl, system, amortizationSystem: system }, events);
    });
    const timelineTypeMap = new Map(timelines.map((tl) => [String(tl.id), tl.type]));
    const wallet = timelines.find((tl) => isWalletTimelineType(tl.type));
    const account = timelines.find((tl) => normalizeTimelineType(tl.type) === TimelineType.INVESTMENT);
    const initial = accountInitialValue(wallet);
    const generalInitial = accountInitialValue(account);
    const fromMonth = accountingStartMonthOf(timeboard);
    const thisMonth = format(new Date(), 'yyyy-MM');

    const differences = [];
    let checks = 0;
    const check = (month, what, app, ledger) => {
      checks += 1;
      if (cents(app) !== cents(ledger)) differences.push({ month, what, app: cents(app) / 100, ledger: cents(ledger) / 100 });
    };

    const appMonths = computeMonthlyFlows({ events, timelineTypeMap });
    const bookMonths = ledgerMonths(entries);
    // Months with something done on either side, and the current one
    const movements = events.filter((ev) => !WITHOUT_MONEY.has(ev?.eventType) || Number(ev.amount || 0) !== 0);
    const done = ledgerEntriesFor(movements, timelineTypeMap);
    const months = [...new Set([...done.map((entry) => entry.occurrence_date.substring(0, 7)), ...bookMonths.keys(), thisMonth])].sort();
    let current = null;
    months.forEach((month) => {
      const flows = appMonths.get(month)?.realized || {};
      const book = bookMonths.get(month) || { kinds: {}, available: 0, account: 0 };
      Object.entries(FLOW_OF_KIND).forEach(([kind, field]) => check(month, kind, flows[field], book.kinds[kind]));
      check(month, 'month result: available', flows.availableNet, book.available);
      check(month, 'month result: account', flows.savingsNet, book.account);

      const { realized } = computeFinancialPosition({ events, timelineTypeMap, fromMonth, asOfMonth: month, horizonMonth: month });
      const available = { app: initial + realized.availableNet, ledger: ledgerAvailable(entries, { initial, fromMonth, upToMonth: month }) };
      check(month, 'balance: available', available.app, available.ledger);

      const appSpaces = computeSpaceBalances({ events, pockets, timelineTypeMap, side: 'realized', upToMonth: month, generalInitial });
      const bookSpaces = ledgerSpaces(entries, { pockets, generalInitial, upToMonth: month });
      new Set([...appSpaces.keys(), ...bookSpaces.keys()]).forEach((key) => {
        const pocket = pockets.find((item) => String(item.id) === key);
        check(month, `balance: space ${pocket?.name || key}`, appSpaces.get(key), bookSpaces.get(key));
      });
      const total = (spaces) => [...spaces.values()].reduce((sum, value) => sum + value, 0);
      if (month === thisMonth) current = { available, account: { app: total(appSpaces), ledger: total(bookSpaces) } };
    });

    return { checks, months: months.length, differences, movements: this._movements(movements, done, entries, timelineTypeMap), current };
  }

  // The movements behind the differences: in one side only, repeated, or with another value or kind
  _movements(events, done, entries, timelineTypeMap) {
    const book = new Map(entries.map((entry) => [`${entry.event_id} ${String(entry.occurrence_date).substring(0, 10)}`, entry]));
    const seen = new Set();
    const result = [];
    events.forEach((ev) => {
      const [entry] = ledgerEntriesFor([ev], timelineTypeMap);
      if (!entry) return;
      const key = `${ev.eventId || ev.id} ${entry.occurrence_date}`;
      const row = book.get(key);
      const app = { kind: entry.kind, amount: entry.amount };
      const ledger = row ? { kind: row.kind, amount: Number(row.amount) } : null;
      if (seen.has(key)) result.push({ key, problem: 'repeated in the app', app, ledger });
      else if (!row) result.push({ key, problem: 'not in the ledger', app, ledger });
      else if (row.kind !== entry.kind || cents(row.amount) !== cents(entry.amount)) result.push({ key, problem: 'different', app, ledger });
      seen.add(key);
    });
    book.forEach((row, key) => {
      if (!seen.has(key)) result.push({ key, problem: 'only in the ledger', app: null, ledger: { kind: row.kind, amount: Number(row.amount) } });
    });
    return { app: done.length, ledger: entries.length, problems: result };
  }
}

export const ledgerCompareService = new LedgerCompareService();
