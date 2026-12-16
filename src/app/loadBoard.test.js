import { beforeEach, expect, it, vi } from 'vitest';

// Mock data only: nothing reaches the API
vi.mock('../services/api', () => ({ fetchTimelines: vi.fn(), fetchEvents: vi.fn(), fetchLedger: vi.fn() }));
const api = await import('../services/api');
const { loadBoard } = await import('./loadBoard.js');

beforeEach(() => {
  api.fetchTimelines.mockResolvedValue([{ id: 't1' }]);
  api.fetchEvents.mockResolvedValue([{ id: 'e1' }]);
  api.fetchLedger.mockResolvedValue(null);
});

it('asks for everything at once, without waiting for the timelines', async () => {
  let answer;
  api.fetchTimelines.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const loading = loadBoard('b1');

  expect(api.fetchEvents).toHaveBeenCalledWith({ timeboardId: 'b1' });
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
