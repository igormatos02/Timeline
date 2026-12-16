import { beforeEach, expect, it, vi } from 'vitest';

// Mock data only: nothing reaches the API
vi.mock('../services/api', () => ({ fetchTimelines: vi.fn(), fetchEvents: vi.fn(), fetchLedger: vi.fn() }));
const api = await import('../services/api');
const { loadBoard, loadWantedBoard } = await import('./loadBoard.js');

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchTimelines.mockResolvedValue([{ id: 't1' }]);
  api.fetchEvents.mockResolvedValue([{ id: 'e1' }]);
  api.fetchLedger.mockResolvedValue(null);
});

it('asks for everything at once, without waiting for the timelines', async () => {
  let answer;
  api.fetchTimelines.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const loading = loadBoard('b1', 1);

  expect(api.fetchEvents).toHaveBeenCalledWith({ timeboardId: 'b1', futureUntil: `${new Date().getFullYear() + 1}-12-31` });
  expect(api.fetchLedger).toHaveBeenCalledWith('b1');
  answer([{ id: 't1' }]);
  expect(await loading).toEqual({ timelines: [{ id: 't1' }], events: [{ id: 'e1' }], ledgerRows: null });
});

it('still opens the timelines when the events fail, and fails when the timelines do', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  api.fetchEvents.mockRejectedValue(new Error('down'));
  expect(await loadBoard('b1')).toMatchObject({ timelines: [{ id: 't1' }], events: null });

  api.fetchTimelines.mockRejectedValue(new Error('down'));
  await expect(loadBoard('b1')).rejects.toThrow('down');
});

it('loads again when more future is asked for while waiting, and only then', async () => {
  const wanted = { timeboardId: 'b1', futureYears: 1 };
  api.fetchEvents.mockImplementationOnce(async () => { wanted.futureYears = 10; return [{ id: 'near' }]; });

  expect(await loadWantedBoard('b1', () => wanted)).toMatchObject({ events: [{ id: 'e1' }], futureYears: 10 });
  expect(api.fetchEvents).toHaveBeenCalledTimes(2);
  expect(api.fetchEvents).toHaveBeenLastCalledWith({ timeboardId: 'b1', futureUntil: null });

  await loadWantedBoard('b1', () => wanted);
  expect(api.fetchEvents).toHaveBeenCalledTimes(3);
});

it('throws away the answer of a board that is no longer open', async () => {
  const wanted = { timeboardId: 'b1', futureYears: 1 };
  api.fetchEvents.mockImplementationOnce(async () => { wanted.timeboardId = 'b2'; return [{ id: 'old' }]; });

  expect(await loadWantedBoard('b1', () => wanted)).toBeNull();
});
