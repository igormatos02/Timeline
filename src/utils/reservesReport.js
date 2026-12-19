import { format, parseISO, subDays } from 'date-fns';
import { computeSpaceBalances, spaceHistory } from '../../shared/finance/savingsSpaces.js';

const cents = (value) => Math.round(value * 100) / 100;
const sum = (rows, key) => cents(rows.reduce((total, row) => total + row[key], 0));

/**
 * State of the reserves in a period, as Manage reserves counts them (only what was done): for each reserve its
 * balance at the start, what came in and went out (by date) and its balance at the end. A reserve with nothing in
 * the period and no money is left out.
 */
export function reservesReport({ events = [], pockets = [], timelineTypeMap = new Map(), from, to }) {
  const dayBefore = format(subDays(parseISO(from), 1), 'yyyy-MM-dd');
  const openings = computeSpaceBalances({ events, pockets, timelineTypeMap, side: 'realized', upToDate: dayBefore });
  const closings = computeSpaceBalances({ events, pockets, timelineTypeMap, side: 'realized', upToDate: to });
  const reserves = (pockets || []).map((pocket) => {
    const id = String(pocket.id);
    const rows = spaceHistory({ events, pocketId: id, timelineTypeMap })
      .filter((row) => row.isEffective && row.day >= from && row.day <= to)
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((row) => ({
        day: row.day,
        title: row.event.title || row.event.name || '',
        kind: row.kind,
        category: row.event.category || '',
        isExternal: Boolean(row.event.isExternal ?? row.event.is_external),
        in: row.amount > 0 ? cents(row.amount) : 0,
        out: row.amount < 0 ? cents(-row.amount) : 0
      }));
    return {
      id,
      name: pocket.name || '',
      opening: cents(openings.get(id) || 0),
      totalIn: sum(rows, 'in'),
      totalOut: sum(rows, 'out'),
      closing: cents(closings.get(id) || 0),
      rows
    };
  }).filter((reserve) => reserve.rows.length > 0 || Math.abs(reserve.opening) >= 0.005 || Math.abs(reserve.closing) >= 0.005);
  return {
    reserves,
    opening: sum(reserves, 'opening'),
    totalIn: sum(reserves, 'totalIn'),
    totalOut: sum(reserves, 'totalOut'),
    closing: sum(reserves, 'closing')
  };
}
