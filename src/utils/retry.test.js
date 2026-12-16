import { describe, expect, it, vi } from 'vitest';
import { withRetry } from './retry.js';

describe('trying a failed request again', () => {
  const wait = vi.fn(async () => {});

  it('gives the answer once the API is back', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(['pocket']);

    expect(await withRetry(request, { wait })).toEqual(['pocket']);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('stops after the last attempt, with its error', async () => {
    const request = vi.fn().mockRejectedValue(new Error('down'));

    await expect(withRetry(request, { attempts: 3, wait })).rejects.toThrow('down');
    expect(request).toHaveBeenCalledTimes(3);
  });
});
