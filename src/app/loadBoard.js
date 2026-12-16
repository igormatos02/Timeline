import * as api from '../services/api';

const listOrNull = (value) => (Array.isArray(value) ? value : null);

/**
 * Everything a board needs, asked at the same time (the server shares the work of the timelines and the events):
 * { timelines, events, ledgerRows } — events null when they could not be read, so the timelines still open.
 */
export async function loadBoard(timeboardId) {
  const [timelines, events, ledgerRows] = await Promise.all([
    api.fetchTimelines({ timeboardId }),
    api.fetchEvents({ timeboardId }).catch((err) => {
      console.error('Error fetching events of the board:', err);
      return null;
    }),
    api.fetchLedger(timeboardId)
  ]);
  return { timelines: listOrNull(timelines), events: listOrNull(events), ledgerRows };
}
