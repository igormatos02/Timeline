import { futureUntilOf } from '../../shared/finance/futureHorizon.js';
import * as api from '../services/api';

const listOrNull = (value) => (Array.isArray(value) ? value : null);

/**
 * Everything a board needs, asked at the same time (the server shares the work of the timelines and the events):
 * { timelines, events, ledgerRows } — events null when they could not be read, so the timelines still open.
 * - futureYears: how many years ahead of the series (loans always come whole)
 */
export async function loadBoard(timeboardId, futureYears) {
  const [timelines, events, ledgerRows] = await Promise.all([
    api.fetchTimelines({ timeboardId }),
    api.fetchEvents({ timeboardId, futureUntil: futureUntilOf(futureYears) }).catch((err) => {
      console.error('Error fetching events of the board:', err);
      return null;
    }),
    api.fetchLedger(timeboardId)
  ]);
  return { timelines: listOrNull(timelines), events: listOrNull(events), ledgerRows };
}

/**
 * The board as it is wanted when the answer arrives: `getWanted()` gives { timeboardId, futureYears }. Asked again when
 * more future was wanted meanwhile; null when the person is already on another board. Adds `futureYears` to the answer.
 */
export async function loadWantedBoard(timeboardId, getWanted) {
  for (;;) {
    const { futureYears } = getWanted();
    const board = await loadBoard(timeboardId, futureYears);
    const wanted = getWanted();
    if (wanted.timeboardId !== timeboardId) return null;
    if (futureYears >= wanted.futureYears) return { ...board, futureYears };
  }
}
